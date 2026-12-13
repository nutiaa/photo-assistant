import { openDatabase } from "./database.js";

// Both adapters expose the same asynchronous operations. Application code never
// chooses SQL syntax or a data owner based on a client-supplied identifier.
export async function openStore({
  dbFile,
  databaseUrl,
  requireRemote = false,
  production = false,
}) {
  if (databaseUrl) {
    const { openPostgresStore } = await import("./postgres.js");
    return openPostgresStore(databaseUrl, { production });
  }
  if (requireRemote)
    throw new Error(
      "DATABASE_URL is required; local storage is disabled on this host.",
    );
  const db = openDatabase(dbFile);
  return {
    kind: "sqlite",
    async findSession(tokenHash, now) {
      return db
        .prepare(
          "SELECT users.*, sessions.context_id AS session_context FROM sessions JOIN users ON sessions.user_id=users.id WHERE token_hash=? AND expires_at>?",
        )
        .get(tokenHash, now);
    },
    async deleteExpiredSessions(now) {
      db.prepare("DELETE FROM sessions WHERE expires_at<=?").run(now);
    },
    async insertSession({ tokenHash, userId, expiresAt, context }) {
      db.prepare(
        "INSERT INTO sessions(token_hash,user_id,expires_at,context_id) VALUES(?,?,?,?)",
      ).run(tokenHash, userId, expiresAt, context);
    },
    async insertUser({ id, email, name, passwordHash, salt, createdAt }) {
      db.prepare(
        "INSERT INTO users(id,email,name,password_hash,salt,created_at) VALUES(?,?,?,?,?,?)",
      ).run(id, email, name, passwordHash, salt, createdAt);
    },
    async findUserByEmail(email) {
      return db.prepare("SELECT * FROM users WHERE email=?").get(email);
    },
    async deleteSession(tokenHash) {
      db.prepare("DELETE FROM sessions WHERE token_hash=?").run(tokenHash);
    },
    async getOrCreateCollection(userId, initialJson, now) {
      db.prepare(
        "INSERT INTO collections(user_id,data_json,revision,updated_at) VALUES(?,?,0,?) ON CONFLICT(user_id) DO NOTHING",
      ).run(userId, initialJson, now);
      return db
        .prepare("SELECT data_json,revision FROM collections WHERE user_id=?")
        .get(userId);
    },
    async updateCollection(userId, dataJson, expectedRevision, now) {
      const result = db
        .prepare(
          "UPDATE collections SET data_json=?,revision=revision+1,updated_at=? WHERE user_id=? AND revision=?",
        )
        .run(dataJson, now, userId, expectedRevision);
      return result.changes > 0;
    },
    async close() {
      db.close();
    },
  };
}
