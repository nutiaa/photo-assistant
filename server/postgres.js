import pg from "pg";

const { Pool } = pg;
const schemaLock = 173428021;

function connectionOptions(databaseUrl, production) {
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL must be a PostgreSQL connection URL.");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol))
    throw new Error("DATABASE_URL must use postgres:// or postgresql://.");
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(
    url.hostname.toLowerCase(),
  );
  if (!url.hostname || (production && loopback))
    throw new Error("Production requires a remote PostgreSQL database.");

  // Build the pg options explicitly: URL query parameters must not override
  // the checked hostname or disable certificate verification.
  const supported = new Set(["sslmode", "channel_binding"]);
  for (const key of url.searchParams.keys())
    if (!supported.has(key))
      throw new Error("DATABASE_URL contains an unsupported connection option.");
  const modes = url.searchParams.getAll("sslmode");
  const mode = modes[0];
  if (
    modes.length > 1 ||
    (mode &&
      !["require", "verify-full"].includes(mode) &&
      !(loopback && !production && mode === "disable"))
  )
    throw new Error("Remote PostgreSQL connections require verified TLS.");
  const bindings = url.searchParams.getAll("channel_binding");
  if (
    bindings.length > 1 ||
    (bindings[0] && !["require", "prefer"].includes(bindings[0]))
  )
    throw new Error("Unsupported PostgreSQL channel binding option.");

  let user, password, database;
  try {
    user = decodeURIComponent(url.username);
    password = decodeURIComponent(url.password);
    database = decodeURIComponent(url.pathname.slice(1));
  } catch {
    throw new Error("DATABASE_URL contains invalid URL encoding.");
  }
  if (!user || !database || url.hash)
    throw new Error("DATABASE_URL must include a user and database name.");
  return {
    host: url.hostname.replace(/^\[|\]$/g, ""),
    port: url.port ? Number(url.port) : 5432,
    user,
    password,
    database,
    ssl:
      loopback && !production && (!mode || mode === "disable")
        ? false
        : { rejectUnauthorized: true },
    enableChannelBinding: true,
    max: 3,
    connectionTimeoutMillis: 15000,
    query_timeout: 20000,
    statement_timeout: 20000,
    idleTimeoutMillis: 10000,
    application_name: "photo-assistant",
  };
}

export async function openPostgresStore(databaseUrl, { production = false } = {}) {
  const pool = new Pool(connectionOptions(databaseUrl, production));
  // pg removes failed idle clients. A later request can reconnect after the
  // free database wakes up; never log connection URLs or provider errors.
  pool.on("error", () => {});
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [schemaLock]);
    await client.query(`CREATE TABLE IF NOT EXISTS users(
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      created_at BIGINT NOT NULL
    )`);
    await client.query(`CREATE TABLE IF NOT EXISTS sessions(
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at BIGINT NOT NULL,
      context_id TEXT NOT NULL
    )`);
    await client.query(
      "CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)",
    );
    await client.query(`CREATE TABLE IF NOT EXISTS collections(
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      data_json TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 0,
      updated_at BIGINT NOT NULL
    )`);
    await client.query("COMMIT");
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    client?.release();
    await pool.end();
    throw error;
  }
  client.release();

  return {
    kind: "postgres",
    async findSession(tokenHash, now) {
      const { rows } = await pool.query(
        `SELECT users.*, sessions.context_id AS session_context
         FROM sessions JOIN users ON sessions.user_id=users.id
         WHERE token_hash=$1 AND expires_at>$2`,
        [tokenHash, now],
      );
      return rows[0] || null;
    },
    async deleteExpiredSessions(now) {
      await pool.query("DELETE FROM sessions WHERE expires_at<=$1", [now]);
    },
    async insertSession({ tokenHash, userId, expiresAt, context }) {
      await pool.query(
        `INSERT INTO sessions(token_hash,user_id,expires_at,context_id)
         VALUES($1,$2,$3,$4)`,
        [tokenHash, userId, expiresAt, context],
      );
    },
    async insertUser({ id, email, name, passwordHash, salt, createdAt }) {
      await pool.query(
        `INSERT INTO users(id,email,name,password_hash,salt,created_at)
         VALUES($1,$2,$3,$4,$5,$6)`,
        [id, email, name, passwordHash, salt, createdAt],
      );
    },
    async findUserByEmail(email) {
      const { rows } = await pool.query("SELECT * FROM users WHERE email=$1", [
        email,
      ]);
      return rows[0] || null;
    },
    async deleteSession(tokenHash) {
      await pool.query("DELETE FROM sessions WHERE token_hash=$1", [tokenHash]);
    },
    async getOrCreateCollection(userId, initialJson, now) {
      await pool.query(
        `INSERT INTO collections(user_id,data_json,revision,updated_at)
         VALUES($1,$2,0,$3) ON CONFLICT(user_id) DO NOTHING`,
        [userId, initialJson, now],
      );
      const { rows } = await pool.query(
        "SELECT data_json,revision FROM collections WHERE user_id=$1",
        [userId],
      );
      return rows[0] || null;
    },
    async updateCollection(userId, dataJson, expectedRevision, now) {
      const { rowCount } = await pool.query(
        `UPDATE collections
         SET data_json=$1,revision=revision+1,updated_at=$2
         WHERE user_id=$3 AND revision=$4`,
        [dataJson, now, userId, expectedRevision],
      );
      return rowCount === 1;
    },
    async close() {
      await pool.end();
    },
  };
}
