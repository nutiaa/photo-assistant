import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function openDatabase(file) {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,name TEXT NOT NULL,password_hash TEXT NOT NULL,salt TEXT NOT NULL,created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS collections(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,data_json TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL);`);
  // Backward-compatible migration: cookies remain valid, but requests bind to this login context.
  const columns = db.prepare("PRAGMA table_info(sessions)").all();
  if (!columns.some((column) => column.name === "context_id"))
    db.exec("ALTER TABLE sessions ADD COLUMN context_id TEXT");
  db.exec(
    "UPDATE sessions SET context_id=lower(hex(randomblob(16))) WHERE context_id IS NULL",
  );
  return db;
}
