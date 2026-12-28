// Encrypted SQLite (SQLCipher v4 format, AES-256) with full-text search.
const Database = require('better-sqlite3-multiple-ciphers');
const crypto = require('crypto');

const MIGRATIONS = [
  `
  CREATE TABLE entries (
    id TEXT PRIMARY KEY, day TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
    mood TEXT, tags TEXT NOT NULL DEFAULT '[]', source TEXT NOT NULL DEFAULT 'desktop',
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX entries_day ON entries(day);
  CREATE VIRTUAL TABLE entries_fts USING fts5(title, body, tags, content='entries', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2');
  CREATE TRIGGER entries_ai AFTER INSERT ON entries BEGIN
    INSERT INTO entries_fts(rowid, title, body, tags) VALUES (new.rowid, new.title, new.body, new.tags);
  END;
  CREATE TRIGGER entries_ad AFTER DELETE ON entries BEGIN
    INSERT INTO entries_fts(entries_fts, rowid, title, body, tags) VALUES ('delete', old.rowid, old.title, old.body, old.tags);
  END;
  CREATE TRIGGER entries_au AFTER UPDATE ON entries BEGIN
    INSERT INTO entries_fts(entries_fts, rowid, title, body, tags) VALUES ('delete', old.rowid, old.title, old.body, old.tags);
    INSERT INTO entries_fts(rowid, title, body, tags) VALUES (new.rowid, new.title, new.body, new.tags);
  END;

  CREATE TABLE locations (
    id TEXT PRIMARY KEY, day TEXT NOT NULL, name TEXT NOT NULL, region TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '', cc TEXT NOT NULL DEFAULT '', lat REAL, lon REAL,
    arrived TEXT, departed TEXT, note TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'desktop',
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX locations_day ON locations(day);

  CREATE TABLE calendars (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL DEFAULT '#4f46e5',
    kind TEXT NOT NULL DEFAULT 'local', url TEXT, enabled INTEGER NOT NULL DEFAULT 1,
    last_sync TEXT, last_error TEXT
  );
  CREATE TABLE events (
    id TEXT PRIMARY KEY, calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
    uid TEXT, title TEXT NOT NULL DEFAULT '', start TEXT NOT NULL, end TEXT, all_day INTEGER NOT NULL DEFAULT 0,
    location TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL
  );
  CREATE INDEX events_start ON events(start);
  CREATE INDEX events_cal ON events(calendar_id);

  CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT);
  INSERT INTO calendars(id, name, color, kind) VALUES ('local', 'My appointments', '#4f46e5', 'local');
  `,
  `
  CREATE TABLE email_accounts (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, provider TEXT NOT NULL DEFAULT 'imap', host TEXT NOT NULL, port INTEGER NOT NULL DEFAULT 993,
    secure INTEGER NOT NULL DEFAULT 1, username TEXT NOT NULL, password TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1,
    days_back INTEGER NOT NULL DEFAULT 365, state TEXT NOT NULL DEFAULT '{}', last_sync TEXT, last_error TEXT
  );
  CREATE TABLE emails (
    id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES email_accounts(id) ON DELETE CASCADE,
    mailbox TEXT NOT NULL, direction TEXT NOT NULL, uid INTEGER NOT NULL, message_id TEXT, day TEXT NOT NULL, date TEXT NOT NULL,
    from_name TEXT NOT NULL DEFAULT '', from_addr TEXT NOT NULL DEFAULT '', recipients TEXT NOT NULL DEFAULT '', subject TEXT NOT NULL DEFAULT '',
    UNIQUE(account_id, mailbox, uid)
  );
  CREATE INDEX emails_day ON emails(day);
  `,
  `
  CREATE TABLE todos (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', due TEXT, done INTEGER NOT NULL DEFAULT 0, done_at TEXT,
    source TEXT NOT NULL DEFAULT 'desktop', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX todos_open ON todos(done, due);
  CREATE TABLE merged_entries (id TEXT PRIMARY KEY, into_id TEXT NOT NULL, at TEXT NOT NULL);
  `,
  `
  ALTER TABLE todos ADD COLUMN time TEXT;
  ALTER TABLE todos ADD COLUMN kind TEXT NOT NULL DEFAULT 'task';
  ALTER TABLE todos ADD COLUMN due_end TEXT;
  `,
];

function open(file, masterKey) {
  const db = new Database(file);
  db.pragma("cipher='sqlcipher'");
  db.pragma('legacy=4');
  db.pragma(`key="x'${masterKey.toString('hex')}'"`);
  db.prepare('SELECT count(*) FROM sqlite_master').get(); // throws if key is wrong
  db.pragma('journal_mode=WAL');
  db.pragma('foreign_keys=ON');
  const v = db.pragma('user_version', { simple: true });
  for (let i = v; i < MIGRATIONS.length; i++) {
    db.transaction(() => { db.exec(MIGRATIONS[i]); db.pragma(`user_version=${i + 1}`); })();
  }
  return db;
}

const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

module.exports = { open, uuid, now };
