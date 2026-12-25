import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { seedAdmin } from './auth.ts';

// SQLite through node:sqlite (Node 22.13+). One file on a persistent volume.
const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE courses (
    slug TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE lessons (
    id INTEGER PRIMARY KEY,
    course_slug TEXT NOT NULL REFERENCES courses(slug) ON DELETE CASCADE ON UPDATE CASCADE,
    position INTEGER NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    video_url TEXT
  );
  CREATE TABLE files (
    id TEXT PRIMARY KEY,
    course_slug TEXT NOT NULL REFERENCES courses(slug) ON DELETE CASCADE ON UPDATE CASCADE,
    lesson_id INTEGER REFERENCES lessons(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('cover', 'resource')),
    original_name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    stored_name TEXT NOT NULL
  );
  CREATE TABLE enrollments (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_slug TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'active')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, course_slug)
  );
  `,
  // Profile picture and password recovery.
  `
  ALTER TABLE users ADD COLUMN avatar_file TEXT;
  CREATE TABLE password_resets (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  `,
];

export const migrate = (db: DatabaseSync) => {
  db.exec('PRAGMA foreign_keys = ON');
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let version = row.user_version; version < MIGRATIONS.length; version++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[version]);
      db.exec(`PRAGMA user_version = ${version + 1}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
};

export const openDb = (file: string): DatabaseSync => {
  const db = new DatabaseSync(file);
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  migrate(db);
  return db;
};

export const dataDir = () => path.resolve(process.env.DATA_DIR || './data');

let shared: DatabaseSync | null = null;

export const getDb = (): DatabaseSync => {
  if (!shared) {
    fs.mkdirSync(dataDir(), { recursive: true });
    shared = openDb(path.join(dataDir(), 'portfolio.db'));
    try {
      seedAdmin(shared, { ...import.meta.env, ...process.env });
    } catch (error) {
      console.error('Portal: no se pudo preparar el administrador:', (error as Error).message);
    }
  }
  return shared;
};
