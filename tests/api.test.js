import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { createApplication } from "../server/index.js";

const password = "Only-for-tests-123!";
const pgTestUrl = process.env.PG_TEST_URL || undefined;

// Refuse any non-local or non-test target before opening a database connection.
function checkedPgTestOptions(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      "PG_TEST_URL must be a loopback PostgreSQL test database URL.",
    );
  }
  let database, user, secret;
  try {
    database = decodeURIComponent(url.pathname.slice(1));
    user = decodeURIComponent(url.username);
    secret = decodeURIComponent(url.password);
  } catch {
    throw new Error("PG_TEST_URL contains invalid URL encoding.");
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname.toLowerCase()) ||
    !/^[a-z][a-z0-9_]*_test$/.test(database) ||
    !user ||
    url.hash ||
    [...url.searchParams].some(
      ([key, value]) => key !== "sslmode" || value !== "disable",
    )
  )
    throw new Error(
      "PG_TEST_URL is allowed only for a loopback PostgreSQL database whose name ends in _test.",
    );
  return {
    host: url.hostname.replace(/^\[|\]$/g, ""),
    port: Number(url.port) || 5432,
    user,
    password: secret,
    database,
    ssl: false,
    max: 2,
  };
}
const pgOptions = pgTestUrl ? checkedPgTestOptions(pgTestUrl) : null;
if (!pgTestUrl && process.env.DATABASE_URL)
  throw new Error(
    "API tests refuse DATABASE_URL. Unset it or use an explicit loopback PG_TEST_URL test database.",
  );

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "photo-test-"));
  const dbFile = join(dir, "test.sqlite");
  const namespace = randomUUID();
  const createdUsers = new Set();
  let server;
  let base;
  let inspectionPool;
  const bindings = new Map();
  async function pgPool() {
    if (!inspectionPool) {
      const { default: pg } = await import("pg");
      inspectionPool = new pg.Pool(pgOptions);
    }
    return inspectionPool;
  }
  async function start() {
    server = await createApplication({
      dbFile,
      origin: "http://test.local",
      production: false,
      databaseUrl: process.env.PG_TEST_URL || undefined,
      requireRemoteDatabase: false,
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    base = "http://127.0.0.1:" + server.address().port;
  }
  async function stop() {
    if (server?.listening) {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    }
    if (server) await server.closeDatabase();
  }
  t.after(async () => {
    try {
      await stop();
      if (pgOptions && createdUsers.size) {
        const pool = await pgPool();
        for (const userId of createdUsers)
          await pool.query("DELETE FROM users WHERE id=$1", [userId]);
      }
    } finally {
      if (inspectionPool) await inspectionPool.end();
      await rm(dir, { recursive: true, force: true });
    }
  });
  await start();
  async function request(
    path,
    {
      method = "GET",
      cookie,
      body,
      origin = "http://test.local",
      binding,
    } = {},
  ) {
    const response = await fetch(base + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        ...(cookie ? { Cookie: cookie } : {}),
        ...(binding || bindings.get(cookie)
          ? {
              "X-Photo-User": (binding || bindings.get(cookie)).userId,
              "X-Photo-Session":
                (binding || bindings.get(cookie)).context || "",
            }
          : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (
      path === "/api/auth/register" &&
      response.status === 201 &&
      data.user?.id
    )
      createdUsers.add(data.user.id);
    return { status: response.status, headers: response.headers, data };
  }
  async function register(email) {
    const [local, domain] = email.split("@");
    const result = await request("/api/auth/register", {
      method: "POST",
      body: {
        email: `${local}-${namespace}@${domain}`,
        password,
        name: "Тестовый фотограф",
      },
    });
    assert.equal(result.status, 201);
    const cookie = result.headers.get("set-cookie").split(";")[0];
    const binding = {
      userId: result.data.user.id,
      context: result.data.context,
    };
    bindings.set(cookie, binding);
    return { cookie, user: result.data.user, binding };
  }
  async function inspectUser(userId) {
    if (pgOptions) {
      const pool = await pgPool();
      return (await pool.query("SELECT * FROM users WHERE id=$1", [userId]))
        .rows[0];
    }
    const db = new DatabaseSync(dbFile);
    try {
      return db.prepare("SELECT * FROM users WHERE id=?").get(userId);
    } finally {
      db.close();
    }
  }
  return {
    request,
    register,
    inspectUser,
    dbFile,
    restart: async () => {
      await stop();
      await start();
    },
  };
}
test("smoke: health and source modules work; private server files stay private", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.request("/api/health")).status, 200);
  assert.equal((await f.request("/api/collection")).status, 401);
  for (const file of [
    "/.env",
    "/server/auth.js",
    "/.data/photo.sqlite",
    "/package.json",
    "/assets/%2e%2e%2fserver%2fauth.js",
  ])
    assert.equal((await f.request(file)).status, 404);
  const index = await f.request("/");
  assert.equal(index.status, 200);
  assert.match(
    index.headers.get("content-security-policy"),
    /script-src 'self'/,
  );
  assert.equal((await f.request("/src/main.js")).status, 200);
});
test("register, hashed passwords, session and logout", async (t) => {
  const f = await fixture(t);
  const a = await f.register("first@example.test");
  const me = await f.request("/api/auth/me", { cookie: a.cookie });
  assert.equal(me.data.user.id, a.user.id);
  const row = await f.inspectUser(a.user.id);
  assert.notEqual(row.password_hash, password);
  assert.equal(row.password_hash.length, 128);
  assert.equal(row.salt.length, 32);
  const logout = await f.request("/api/auth/logout", {
    method: "POST",
    cookie: a.cookie,
    body: {},
  });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get("set-cookie"), /HttpOnly; SameSite=Lax/);
  assert.equal(
    (await f.request("/api/collection", { cookie: a.cookie })).status,
    401,
  );
});
test("account B cannot read or overwrite account A, including forged owner query", async (t) => {
  const f = await fixture(t);
  const a = await f.register("a@example.test"),
    b = await f.register("b@example.test");
  const ca = await f.request("/api/collection", { cookie: a.cookie });
  const idea = {
    id: "private-a",
    title: "Только А",
    description: "Личная заметка",
    tag: "Свет",
    favorite: false,
    photo: "",
    created: Date.now(),
  };
  ca.data.data.ideas.unshift(idea);
  const saved = await f.request("/api/collection", {
    method: "PUT",
    cookie: a.cookie,
    body: ca.data,
  });
  assert.equal(saved.status, 200);
  const cb = await f.request("/api/collection?userId=" + a.user.id, {
    cookie: b.cookie,
  });
  assert(!cb.data.data.ideas.some((i) => i.id === "private-a"));
  cb.data.data.ideas.unshift({ ...idea, id: "private-b", title: "Только Б" });
  assert.equal(
    (
      await f.request("/api/collection", {
        method: "PUT",
        cookie: b.cookie,
        body: { ...cb.data, user_id: a.user.id },
      })
    ).status,
    200,
  );
  const again = await f.request("/api/collection", { cookie: a.cookie });
  assert(again.data.data.ideas.some((i) => i.id === "private-a"));
  assert(!again.data.data.ideas.some((i) => i.id === "private-b"));
});
test("persistence survives server restart; stale revision cannot lose newer changes", async (t) => {
  const f = await fixture(t);
  const a = await f.register("persist@example.test");
  const initial = await f.request("/api/collection", { cookie: a.cookie });
  initial.data.data.tasks[0].done = true;
  assert.equal(
    (
      await f.request("/api/collection", {
        method: "PUT",
        cookie: a.cookie,
        body: initial.data,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await f.request("/api/collection", {
        method: "PUT",
        cookie: a.cookie,
        body: initial.data,
      })
    ).status,
    409,
  );
  await f.restart();
  const restored = await f.request("/api/collection", { cookie: a.cookie });
  assert.equal(restored.status, 200);
  assert.equal(restored.data.data.tasks[0].done, true);
});
test("invalid records and image URLs rejected, cross-origin writes blocked", async (t) => {
  const f = await fixture(t);
  const a = await f.register("valid@example.test");
  const initial = await f.request("/api/collection", { cookie: a.cookie });
  initial.data.data.ideas[0].title = " ";
  assert.equal(
    (
      await f.request("/api/collection", {
        method: "PUT",
        cookie: a.cookie,
        body: initial.data,
      })
    ).status,
    400,
  );
  initial.data.data.ideas[0].title = "valid";
  initial.data.data.ideas[0].photo = "javascript:alert(1)";
  assert.equal(
    (
      await f.request("/api/collection", {
        method: "PUT",
        cookie: a.cookie,
        body: initial.data,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await f.request("/api/auth/logout", {
        method: "POST",
        cookie: a.cookie,
        body: {},
        origin: "https://evil.example",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await f.request("/api/auth/register", {
        method: "POST",
        body: { email: "bad", password: "short", name: "X" },
      })
    ).status,
    400,
  );
});
test("login rate limit prevents unlimited password guesses", async (t) => {
  const f = await fixture(t);
  let result;
  for (let i = 0; i < 16; i++)
    result = await f.request("/api/auth/login", {
      method: "POST",
      body: { email: "nobody@example.test", password },
    });
  assert.equal(result.status, 429);
});
test("production refuses missing HTTPS origin and issues Secure cookies", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "photo-secure-"));
  let server;
  t.after(async () => {
    if (server?.listening) {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    }
    if (server) await server.closeDatabase();
    await rm(dir, { recursive: true, force: true });
  });
  await assert.rejects(
    () =>
      createApplication({
        dbFile: join(dir, "a.sqlite"),
        databaseUrl: null,
        production: true,
        origin: null,
      }),
    /HTTPS APP_ORIGIN/,
  );
  // Production PostgreSQL correctly refuses loopback. Cookie policy is tested
  // with an isolated temporary SQLite database even during the PG suite.
  server = await createApplication({
    dbFile: join(dir, "b.sqlite"),
    databaseUrl: null,
    requireRemoteDatabase: false,
    production: true,
    origin: "https://example.test",
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const response = await fetch(
    "http://127.0.0.1:" + server.address().port + "/api/auth/register",
    {
      method: "POST",
      headers: {
        Origin: "https://example.test",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Защищённый аккаунт",
        email: "secure@example.test",
        password,
      }),
    },
  );
  assert.equal(response.status, 201);
  assert.match(response.headers.get("set-cookie"), /; Secure/);
  assert.match(response.headers.get("strict-transport-security"), /max-age/);
});

test("stale tab binding cannot read or overwrite another account at equal revisions", async (t) => {
  const f = await fixture(t);
  const a = await f.register("stale-a@example.test"),
    b = await f.register("stale-b@example.test");
  const ca = await f.request("/api/collection", { cookie: a.cookie });
  const cb = await f.request("/api/collection", { cookie: b.cookie });
  ca.data.data.ideas[0].title = "Private A";
  cb.data.data.ideas[0].title = "Private B";
  const savedA = await f.request("/api/collection", {
    method: "PUT",
    cookie: a.cookie,
    body: ca.data,
  });
  const savedB = await f.request("/api/collection", {
    method: "PUT",
    cookie: b.cookie,
    body: cb.data,
  });
  assert.equal(savedA.status, 200);
  assert.equal(savedB.status, 200);
  ca.data.revision = savedA.data.revision;
  assert.equal(savedA.data.revision, savedB.data.revision);
  const read = await f.request("/api/collection", {
    cookie: b.cookie,
    binding: a.binding,
  });
  assert.equal(read.status, 409);
  assert.equal(read.data.code, "SESSION_CHANGED");
  assert(!("data" in read.data));
  const write = await f.request("/api/collection", {
    method: "PUT",
    cookie: b.cookie,
    binding: a.binding,
    body: ca.data,
  });
  assert.equal(write.status, 409);
  assert.equal(write.data.code, "SESSION_CHANGED");
  const after = await f.request("/api/collection", { cookie: b.cookie });
  assert.deepEqual(after.data.data, savedB.data.data);
});
test("re-login to same account invalidates stale session binding", async (t) => {
  const f = await fixture(t);
  const a = await f.register("relogin@example.test");
  const before = await f.request("/api/collection", { cookie: a.cookie });
  const login = await f.request("/api/auth/login", {
    method: "POST",
    body: { email: a.user.email, password },
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const write = await f.request("/api/collection", {
    method: "PUT",
    cookie,
    binding: a.binding,
    body: before.data,
  });
  assert.equal(write.status, 409);
  assert.equal(write.data.code, "SESSION_CHANGED");
  assert.equal(
    (
      await f.request("/api/collection", {
        cookie,
        binding: { userId: a.user.id, context: login.data.context },
      })
    ).status,
    200,
  );
});

test("stale tab cannot log out the newer account", async (t) => {
  const f = await fixture(t);
  const a = await f.register("logout-a@example.test"),
    b = await f.register("logout-b@example.test");
  const result = await f.request("/api/auth/logout", {
    method: "POST",
    cookie: b.cookie,
    binding: a.binding,
    body: {},
  });
  assert.equal(result.status, 409);
  assert.equal(result.data.code, "SESSION_CHANGED");
  assert.equal(result.headers.get("set-cookie"), null);
  assert.equal(
    (await f.request("/api/auth/me", { cookie: b.cookie })).data.user.id,
    b.user.id,
  );
});

test("concurrent first reads and same-revision writes are atomic", async (t) => {
  const f = await fixture(t);
  const a = await f.register("concurrent@example.test");
  const [first, second] = await Promise.all([
    f.request("/api/collection", { cookie: a.cookie }),
    f.request("/api/collection", { cookie: a.cookie }),
  ]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(first.data.revision, 0);
  assert.equal(second.data.revision, 0);
  assert.deepEqual(
    first.data.data,
    second.data.data,
    "both initial reads see the same persisted seed",
  );
  const left = structuredClone(first.data),
    right = structuredClone(second.data);
  left.data.ideas[0].title = "Concurrent one";
  right.data.ideas[0].title = "Concurrent two";
  const results = await Promise.all([
    f.request("/api/collection", {
      method: "PUT",
      cookie: a.cookie,
      body: left,
    }),
    f.request("/api/collection", {
      method: "PUT",
      cookie: a.cookie,
      body: right,
    }),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  const winner = results.find((result) => result.status === 200);
  const actual = await f.request("/api/collection", { cookie: a.cookie });
  assert.equal(actual.data.revision, 1);
  assert.deepEqual(actual.data.data, winner.data.data);
});

test("duplicate registration returns conflict without altering the existing account", async (t) => {
  const f = await fixture(t);
  const a = await f.register("duplicate@example.test");
  const result = await f.request("/api/auth/register", {
    method: "POST",
    body: {
      email: `  ${a.user.email.toUpperCase()}  `,
      password,
      name: "Another name",
    },
  });
  assert.equal(result.status, 409);
  assert.equal(result.headers.get("set-cookie"), null);
  const me = await f.request("/api/auth/me", { cookie: a.cookie });
  assert.equal(me.data.user.id, a.user.id);
  assert.equal(me.data.user.name, a.user.name);
});

test("PostgreSQL test target guard rejects remote hosts, ordinary databases and host overrides", () => {
  for (const target of [
    "postgresql://test:test@db.example.org/photo_test",
    "postgresql://test:test@127.0.0.1/production",
    "postgresql://test:test@127.0.0.1/photo_test?host=db.example.org",
    "postgresql://test:test@127.0.0.1/photo_test?sslmode=no-verify",
  ])
    assert.throws(() => checkedPgTestOptions(target), /PG_TEST_URL/);
  const local = checkedPgTestOptions(
    "postgresql://test:test@127.0.0.1:55432/photo_test",
  );
  assert.equal(local.host, "127.0.0.1");
  assert.equal(local.database, "photo_test");
  assert.equal(local.ssl, false);
});
