import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { createApplication } from "../server/index.js";

test("existing SQLite sessions gain a stable context without deleting users or sessions", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "photo-context-migration-"));
  const file = join(dir, "old.sqlite");
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,name TEXT NOT NULL,password_hash TEXT NOT NULL,salt TEXT NOT NULL,created_at INTEGER NOT NULL); CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires_at INTEGER NOT NULL);",
  );
  const token = "a".repeat(64);
  db.prepare("INSERT INTO users VALUES(?,?,?,?,?,?)").run(
    "legacy-user",
    "old@example.test",
    "Old user",
    "synthetic-hash",
    "synthetic-salt",
    Date.now(),
  );
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
    createHash("sha256").update(token).digest("hex"),
    "legacy-user",
    Date.now() + 60000,
  );
  db.close();
  let server;
  async function stop() {
    if (server?.listening) {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    }
  }
  t.after(async () => {
    await stop();
    await rm(dir, { recursive: true, force: true });
  });
  async function start() {
    server = await createApplication({
      dbFile: file,
      origin: "http://migration.local",
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    return "http://127.0.0.1:" + server.address().port;
  }
  let base = await start();
  const me = await fetch(base + "/api/auth/me", {
    headers: { cookie: "photo_session=" + token },
  }).then((r) => r.json());
  assert.equal(me.user.id, "legacy-user");
  assert.equal(typeof me.context, "string");
  assert(me.context.length >= 32);
  const collection = await fetch(base + "/api/collection", {
    headers: {
      cookie: "photo_session=" + token,
      "X-Photo-User": me.user.id,
      "X-Photo-Session": me.context,
    },
  }).then((r) => r.json());
  assert.equal(collection.userId, "legacy-user");
  assert.equal(collection.context, me.context);
  await stop();
  base = await start();
  const again = await fetch(base + "/api/auth/me", {
    headers: { cookie: "photo_session=" + token },
  }).then((r) => r.json());
  assert.equal(again.context, me.context);
});
