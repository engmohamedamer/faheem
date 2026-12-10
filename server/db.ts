import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { config, ensureDirs, setting } from './config.ts';

export type DB = DatabaseSync;

/** Test mode (fake Google) keeps its own file so seeded tasks, reminders and memories never reach the real account. */
export function dbFile(fake = setting('FAHEEM_FAKE_GOOGLE') === '1'): string {
  return path.join(config.dataDir, fake ? 'faheem-test.sqlite' : 'faheem.sqlite');
}

export function openDb(file = dbFile()): DB {
  if (file !== ':memory:') ensureDirs();
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS memory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fact TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS actions (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      summary TEXT NOT NULL,
      payload TEXT NOT NULL,
      status TEXT NOT NULL,            -- pending | executed | rejected | failed
      created_at INTEGER NOT NULL,
      decided_by TEXT,                 -- ui | voice
      evidence TEXT,
      result TEXT
    );
    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL,
      due_at INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled',  -- scheduled | sent | cancelled | failed
      created_at INTEGER NOT NULL,
      sent_at INTEGER,
      error TEXT
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at INTEGER NOT NULL,
      kind TEXT NOT NULL,
      detail TEXT NOT NULL
    );
  `);
  // added after the first release: how many delivery attempts a reminder has had
  if (!(db.prepare('PRAGMA table_info(reminders)').all() as any[]).some(c => c.name === 'attempts')) db.exec('ALTER TABLE reminders ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0');
  return db;
}

export function getSetting(db: DB, key: string): string | undefined {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return r?.value;
}
export function setSetting(db: DB, key: string, value: string) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}
export function audit(db: DB, kind: string, detail: unknown) {
  db.prepare('INSERT INTO audit (at, kind, detail) VALUES (?, ?, ?)').run(Date.now(), kind, JSON.stringify(detail));
}
