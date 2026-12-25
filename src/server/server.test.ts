import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './db.ts';
import {
  authenticate,
  createResetToken,
  createSession,
  createUser,
  destroySession,
  getSessionUser,
  getAvatarFile,
  hashPassword,
  isValidResetToken,
  parseDisplayName,
  parseLogin,
  parseRegistration,
  resetPassword,
  seedAdmin,
  setAvatarFile,
  verifyPassword,
} from './auth.ts';
import {
  addLesson,
  canAccessContent,
  enrollmentStatus,
  getCourse,
  listCourses,
  listLessons,
  moveLesson,
  parseCourse,
  parseLesson,
  requestAccess,
  safeVideoUrl,
  saveCourse,
  setEnrollment,
  slugify,
  updateLesson,
} from './repo.ts';
import { checkUpload, safeName } from './uploads.ts';
import { buildResetMail } from '../util/mailer.ts';

const fresh = () => openDb(':memory:');
const creds = (email: string) => ({ name: 'Ana', email, password: 'una-clave-larga-1' });

test('passwords: hash is salted and verifies only the right one', async () => {
  const a = await hashPassword('clave-correcta-1');
  const b = await hashPassword('clave-correcta-1');
  assert.notEqual(a, b);
  assert.ok(await verifyPassword('clave-correcta-1', a));
  assert.ok(!(await verifyPassword('otra-clave-123', a)));
  assert.ok(!(await verifyPassword('x', 'basura')));
});

test('registration rules: short password, bad email, short name', () => {
  assert.ok(parseRegistration(creds('ana@example.com')));
  assert.equal(parseRegistration({ ...creds('ana@example.com'), password: 'corta' }), null);
  assert.equal(parseRegistration(creds('no-es-correo')), null);
  assert.equal(parseRegistration({ ...creds('ana@example.com'), name: 'A' }), null);
  assert.equal(parseRegistration({ ...creds('a@b.co'), email: 'a@b.co\r\nBcc: x@y.com' }), null);
  assert.equal(parseRegistration(null), null);
  assert.equal(parseRegistration(creds('ANA@Example.com'))?.email, 'ana@example.com');
  assert.ok(parseLogin({ email: 'ana@example.com', password: 'x' }));
});

test('users: unique email (case-insensitive), authenticate, no password in the user object', async () => {
  const db = fresh();
  const user = await createUser(db, parseRegistration(creds('ana@example.com'))!);
  assert.ok(user);
  assert.equal(user.role, 'student');
  assert.equal(await createUser(db, parseRegistration(creds('ANA@example.com'))!), null);
  const ok = await authenticate(db, 'ana@example.com', 'una-clave-larga-1');
  assert.equal(ok?.id, user.id);
  assert.ok(!('password_hash' in (ok as object)));
  assert.equal(await authenticate(db, 'ana@example.com', 'mala-clave-123'), null);
  assert.equal(await authenticate(db, 'nadie@example.com', 'una-clave-larga-1'), null);
});

test('sessions: token is stored hashed, expires, and logout invalidates it', async () => {
  const db = fresh();
  const user = (await createUser(db, parseRegistration(creds('ana@example.com'))!))!;
  const token = createSession(db, user.id, 1000);
  const stored = db.prepare('SELECT token_hash FROM sessions').get() as { token_hash: string };
  assert.notEqual(stored.token_hash, token);
  assert.equal(getSessionUser(db, token, 2000)?.email, 'ana@example.com');
  assert.equal(getSessionUser(db, 'inventado', 2000), null);
  assert.equal(getSessionUser(db, undefined), null);
  assert.equal(getSessionUser(db, token, 1000 + 15 * 86_400_000), null); // expired
  const second = createSession(db, user.id);
  destroySession(db, second);
  assert.equal(getSessionUser(db, second), null);
});

test('courses: parse, slug, save, list published only', () => {
  const db = fresh();
  assert.equal(slugify('Backend con C# y .NET'), 'backend-con-c-y-net');
  assert.equal(parseCourse({ title: 'ab' }), null);
  const draft = parseCourse({ title: 'Curso borrador', summary: 'x' })!;
  const live = parseCourse({ title: 'Curso publicado', published: true, level: 'avanzado' })!;
  assert.equal(parseCourse({ title: 'Curso', level: '<script>' })?.level, 'inicial');
  saveCourse(db, draft);
  saveCourse(db, live);
  assert.equal(listCourses(db, false).length, 2);
  assert.deepEqual(listCourses(db, true).map((c) => c.slug), ['curso-publicado']);
  saveCourse(db, { ...live, title: 'Nuevo título' });
  assert.equal(getCourse(db, 'curso-publicado')?.title, 'Nuevo título');
});

test('lessons: ordered, only http(s) videos, title required', () => {
  const db = fresh();
  saveCourse(db, parseCourse({ title: 'Curso uno', published: true })!);
  assert.equal(parseLesson({ title: 'x' }), null);
  assert.equal(safeVideoUrl('javascript:alert(1)'), null);
  assert.equal(safeVideoUrl('data:text/html,hola'), null);
  assert.equal(safeVideoUrl('https://youtu.be/abc'), 'https://youtu.be/abc');
  addLesson(db, 'curso-uno', parseLesson({ title: 'Primera', body: 'hola' })!);
  addLesson(db, 'curso-uno', parseLesson({ title: 'Segunda' })!);
  const rows = db.prepare('SELECT title, position FROM lessons ORDER BY position').all() as { title: string; position: number }[];
  assert.deepEqual(rows.map((r) => r.position), [1, 2]);
});

test('access: only an active enrollment (or an admin) opens the content; drafts stay hidden', async () => {
  const db = fresh();
  const student = (await createUser(db, parseRegistration(creds('ana@example.com'))!))!;
  const admin = (await createUser(db, parseRegistration(creds('admin@example.com'))!, 'admin'))!;
  saveCourse(db, parseCourse({ title: 'Curso uno', published: true })!);
  saveCourse(db, parseCourse({ title: 'Curso oculto' })!);

  assert.equal(canAccessContent(db, null, 'curso-uno'), false);
  assert.equal(canAccessContent(db, student, 'curso-uno'), false);
  assert.equal(requestAccess(db, student.id, 'curso-uno'), 'pending');
  assert.equal(canAccessContent(db, student, 'curso-uno'), false, 'pending is not access');
  assert.equal(requestAccess(db, student.id, 'curso-oculto'), null, 'cannot request a draft');
  assert.equal(requestAccess(db, student.id, 'no-existe'), null);

  setEnrollment(db, student.id, 'curso-uno', 'active');
  assert.equal(canAccessContent(db, student, 'curso-uno'), true);
  assert.equal(requestAccess(db, student.id, 'curso-uno'), 'active', 'requesting again never downgrades');
  assert.equal(canAccessContent(db, student, 'curso-oculto'), false);
  assert.equal(canAccessContent(db, admin, 'curso-oculto'), true);

  setEnrollment(db, student.id, 'curso-uno', 'none');
  assert.equal(enrollmentStatus(db, student.id, 'curso-uno'), null);
  assert.equal(canAccessContent(db, student, 'curso-uno'), false);
});

test('uploads: allowlist by extension and magic bytes, size, safe names', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 1]);
  assert.equal(checkUpload('portada.png', png, 'cover')?.mime, 'image/png');
  assert.equal(checkUpload('guia.pdf', pdf, 'resource')?.inline, false);
  assert.equal(checkUpload('guia.pdf', pdf, 'cover'), null, 'a PDF is not a cover');
  assert.equal(checkUpload('malo.png', pdf, 'cover'), null, 'extension and content must agree');
  assert.equal(checkUpload('virus.exe', png, 'resource'), null);
  assert.equal(checkUpload('pagina.html', new Uint8Array([60, 104]), 'resource'), null);
  assert.equal(checkUpload('vacio.png', new Uint8Array(), 'cover'), null);
  assert.equal(safeName('..\\..\\etc/passwd'), 'passwd');
  assert.equal(safeName('a"b\r\nc.pdf'), 'a_b_c.pdf');
});

test('seedAdmin: creates the admin from env, is idempotent, never resets a password, blocks takeover', async () => {
  const db = fresh();
  const env = { PORTAL_ADMIN_EMAIL: 'Dueno@Example.com', PORTAL_ADMIN_PASSWORD: 'clave-del-dueno-1' };
  assert.equal(seedAdmin(db, {}), 'skipped');
  assert.equal(seedAdmin(db, { ...env, PORTAL_ADMIN_PASSWORD: 'corta' }), 'skipped');
  assert.equal(seedAdmin(db, env), 'created');
  const admin = await authenticate(db, 'dueno@example.com', 'clave-del-dueno-1');
  assert.equal(admin?.role, 'admin');
  assert.equal(seedAdmin(db, { ...env, PORTAL_ADMIN_PASSWORD: 'otra-clave-nueva-2' }), 'unchanged');
  assert.ok(await authenticate(db, 'dueno@example.com', 'clave-del-dueno-1'), 'password is kept');
  // Nobody can register the owner's email afterwards.
  assert.equal(await createUser(db, parseRegistration({ name: 'Intruso', email: 'dueno@example.com', password: 'clave-intruso-123' })!), null);
  // An existing student with that email is promoted.
  const other = fresh();
  await createUser(other, parseRegistration({ name: 'Ana', email: 'ana@example.com', password: 'una-clave-larga-1' })!);
  assert.equal(seedAdmin(other, { PORTAL_ADMIN_EMAIL: 'ana@example.com' }), 'promoted');
  assert.equal((await authenticate(other, 'ana@example.com', 'una-clave-larga-1'))?.role, 'admin');
});

test('password recovery: single-use, expires, replaces the password and signs out everywhere', async () => {
  const db = fresh();
  const user = (await createUser(db, parseRegistration(creds('ana@example.com'))!))!;
  const session = createSession(db, user.id);

  const token = createResetToken(db, user.id, 1000);
  assert.ok(isValidResetToken(db, token, 2000));
  assert.ok(!isValidResetToken(db, 'inventado', 2000));
  const stored = db.prepare('SELECT token_hash FROM password_resets').get() as { token_hash: string };
  assert.notEqual(stored.token_hash, token, 'only the hash is stored');

  assert.equal(await resetPassword(db, token, 'corta', 2000), false, 'short password refused');
  assert.ok(isValidResetToken(db, token, 2000), 'a refused password does not burn the token');
  assert.equal(await resetPassword(db, token, 'contrasena-nueva-1', 2000), true);
  assert.equal(await resetPassword(db, token, 'otra-contrasena-2', 2000), false, 'single use');
  assert.equal(await authenticate(db, 'ana@example.com', 'una-clave-larga-1'), null, 'old password stops working');
  assert.ok(await authenticate(db, 'ana@example.com', 'contrasena-nueva-1'));
  assert.equal(getSessionUser(db, session), null, 'existing sessions are closed');

  const late = createResetToken(db, user.id, 1000);
  assert.equal(await resetPassword(db, late, 'contrasena-nueva-2', 1000 + 61 * 60_000), false, 'expired');
  const first = createResetToken(db, user.id);
  const second = createResetToken(db, user.id);
  assert.ok(!isValidResetToken(db, first), 'a new request invalidates the previous link');
  assert.ok(isValidResetToken(db, second));
});

test('recovery mail goes only to the account, with the link and the expiry', () => {
  const config = { fromName: 'Alexander', fromAddress: 'a@example.com', adminEmails: ['admin@example.com'] } as never;
  const mail = buildResetMail(config, 'ana@example.com', 'https://apolanco.com/restablecer?token=abc', 60);
  assert.deepEqual(mail.to, ['ana@example.com']);
  assert.ok(mail.text.includes('https://apolanco.com/restablecer?token=abc'));
  assert.ok(mail.text.includes('60 minutos'));
});

test('profile: display name rules and avatar pointer', async () => {
  const db = fresh();
  const user = (await createUser(db, parseRegistration(creds('ana@example.com'))!))!;
  assert.equal(parseDisplayName(' A '), null);
  assert.equal(parseDisplayName('  Ana María  '), 'Ana María');
  assert.equal(getAvatarFile(db, user.id), null);
  setAvatarFile(db, user.id, 'x.png');
  assert.equal(getAvatarFile(db, user.id), 'x.png');
  setAvatarFile(db, user.id, null);
  assert.equal(getAvatarFile(db, user.id), null);
});

test('lessons: edit and reorder', () => {
  const db = fresh();
  saveCourse(db, parseCourse({ title: 'Curso uno', published: true })!);
  const a = addLesson(db, 'curso-uno', parseLesson({ title: 'A' + 'a' })!);
  const b = addLesson(db, 'curso-uno', parseLesson({ title: 'Bb' })!);
  const c = addLesson(db, 'curso-uno', parseLesson({ title: 'Cc' })!);
  assert.equal(moveLesson(db, 'curso-uno', a, 'up'), false, 'first cannot go up');
  assert.equal(moveLesson(db, 'curso-uno', c, 'down'), false, 'last cannot go down');
  assert.ok(moveLesson(db, 'curso-uno', c, 'up'));
  assert.deepEqual(listLessons(db, 'curso-uno').map((l) => l.id), [a, c, b]);
  updateLesson(db, 'curso-uno', b, { title: 'Nuevo', body: 'texto', video_url: null });
  assert.equal(listLessons(db, 'curso-uno').find((l) => l.id === b)?.title, 'Nuevo');
  updateLesson(db, 'otro-curso', b, { title: 'Hack', body: '', video_url: null });
  assert.equal(listLessons(db, 'curso-uno').find((l) => l.id === b)?.title, 'Nuevo', 'cannot edit through another course');
});
