import { createHash, randomBytes, scrypt as scryptCb, scryptSync, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { DatabaseSync } from 'node:sqlite';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const SESSION_COOKIE = 'session';
export const SESSION_DAYS = 14;

export type User = { id: number; email: string; name: string; role: 'student' | 'admin' };

export const hashPassword = async (password: string): Promise<string> => {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
};

export const verifyPassword = async (password: string, stored: string): Promise<boolean> => {
  const [scheme, saltB64, hashB64] = stored.split('$');
  if (scheme !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export const createSession = (db: DatabaseSync, userId: number, now = Date.now()): string => {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash(token),
    userId,
    now + SESSION_DAYS * 86_400_000,
  );
  return token;
};

export const getSessionUser = (db: DatabaseSync, token: string | undefined, now = Date.now()): User | null => {
  if (!token || token.length > 200) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, s.expires_at FROM sessions s
       JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    )
    .get(tokenHash(token)) as (User & { expires_at: number }) | undefined;
  if (!row) return null;
  if (row.expires_at < now) {
    destroySession(db, token);
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, role: row.role };
};

export const destroySession = (db: DatabaseSync, token: string | undefined) => {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token));
};

export const purgeExpiredSessions = (db: DatabaseSync, now = Date.now()) =>
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);

// ---- validation -----------------------------------------------------------

const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,255}\.[A-Za-z]{2,}$/;
const clean = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export type Credentials = { name: string; email: string; password: string };

export const parseRegistration = (input: unknown): Credentials | null => {
  const data = (input ?? {}) as Record<string, unknown>;
  const name = clean(data.name, 80);
  const email = clean(data.email, 254).toLowerCase();
  const password = typeof data.password === 'string' ? data.password : '';
  if (name.length < 2 || !EMAIL.test(email)) return null;
  if (password.length < 10 || password.length > 128) return null;
  return { name, email, password };
};

export const parseLogin = (input: unknown): { email: string; password: string } | null => {
  const data = (input ?? {}) as Record<string, unknown>;
  const email = clean(data.email, 254).toLowerCase();
  const password = typeof data.password === 'string' ? data.password : '';
  if (!EMAIL.test(email) || !password || password.length > 128) return null;
  return { email, password };
};

// ---- users ----------------------------------------------------------------

export const findUserByEmail = (db: DatabaseSync, email: string) =>
  db.prepare('SELECT id, email, name, role, password_hash FROM users WHERE email = ?').get(email) as
    | (User & { password_hash: string })
    | undefined;

export const createUser = async (
  db: DatabaseSync,
  { name, email, password }: Credentials,
  role: User['role'] = 'student',
): Promise<User | null> => {
  if (findUserByEmail(db, email)) return null;
  const hash = await hashPassword(password);
  try {
    const result = db
      .prepare('INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(email, name, hash, role);
    return { id: Number(result.lastInsertRowid), email, name, role };
  } catch {
    return null; // lost a race on the UNIQUE email
  }
};

// Bootstrap admin from the environment (PORTAL_ADMIN_EMAIL + PORTAL_ADMIN_PASSWORD), run when the DB opens.
// Creates the account when missing and makes sure it is an admin; never resets the password of an existing one.
// Because it exists before anyone can register, nobody else can take that email.
export const seedAdmin = (
  db: DatabaseSync,
  env: Record<string, string | undefined>,
): 'created' | 'promoted' | 'unchanged' | 'skipped' => {
  const email = (env.PORTAL_ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = env.PORTAL_ADMIN_PASSWORD ?? '';
  if (!email) return 'skipped';
  const existing = findUserByEmail(db, email);
  if (existing) {
    if (existing.role === 'admin') return 'unchanged';
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(existing.id);
    return 'promoted';
  }
  if (!EMAIL.test(email) || password.length < 10 || password.length > 128) return 'skipped';
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  db.prepare("INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, 'admin')").run(
    email,
    'Administrador',
    `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`,
  );
  return 'created';
};

// Compared against when the user does not exist, so timing does not reveal registered emails.
export const DUMMY_HASH =
  'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

export const authenticate = async (
  db: DatabaseSync,
  email: string,
  password: string,
): Promise<User | null> => {
  const row = findUserByEmail(db, email);
  const ok = await verifyPassword(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) return null;
  return { id: row.id, email: row.email, name: row.name, role: row.role };
};

export const sessionCookie = (token: string, secure: boolean) =>
  `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`;

export const clearCookie = (secure: boolean) =>
  `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
