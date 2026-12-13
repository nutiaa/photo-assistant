import { test } from "node:test";
import assert from "node:assert/strict";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openPostgresStore } from "../server/postgres.js";
import { openStore } from "../server/store.js";

const invalidConnections = [
  ["invalid connection URL", "not-a-url", {}, /PostgreSQL connection URL/],
  [
    "non-PostgreSQL URL",
    "https://db.example.test/db",
    {},
    /postgres:\/\//,
  ],
  [
    "loopback database in production",
    "postgresql://test:test@localhost/test",
    { production: true },
    /remote PostgreSQL/,
  ],
  [
    "remote plaintext connection",
    "postgresql://test:test@db.example.test/test?sslmode=disable",
    {},
    /verified TLS/,
  ],
  [
    "remote TLS without certificate verification",
    "postgresql://test:test@db.example.test/test?sslmode=no-verify",
    {},
    /verified TLS/,
  ],
  [
    "hostname override in query parameters",
    "postgresql://test:test@db.example.test/test?host=localhost",
    {},
    /unsupported connection option/,
  ],
  [
    "conflicting TLS modes",
    "postgresql://test:test@db.example.test/test?sslmode=require&sslmode=disable",
    {},
    /verified TLS/,
  ],
  [
    "certificate override in query parameters",
    "postgresql://test:test@db.example.test/test?sslrootcert=unsafe",
    {},
    /unsupported connection option/,
  ],
];

for (const [label, url, options, expected] of invalidConnections)
  test(`PostgreSQL configuration rejects ${label} before connecting`, async () => {
    await assert.rejects(openPostgresStore(url, options), expected);
  });

test("hosting that requires a remote database never falls back to local SQLite", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "photo-no-local-fallback-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const dbFile = join(dir, "must-not-exist.sqlite");
  await assert.rejects(
    openStore({
      dbFile,
      databaseUrl: undefined,
      requireRemote: true,
      production: true,
    }),
    /DATABASE_URL is required/,
  );
  await assert.rejects(access(dbFile), { code: "ENOENT" });
});
