import { test } from "node:test";
import assert from "node:assert/strict";
import { createAuth } from "../src/auth.js";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const signedIn = (id, context = `ctx-${id}`) => ({
  user: { id, name: `Photographer ${id}`, email: `${id}@example.test` },
  context,
});

test("a refresh during pending sign-in cannot strand a successful login on the signed-out screen", async (t) => {
  const post = deferred();
  const started = deferred();
  let cookieIdentity = { user: null, context: null };
  const auth = createAuth({
    events: false,
    request: async (path) => {
      if (path === "/api/auth/login") {
        started.resolve();
        return post.promise;
      }
      if (path === "/api/auth/me") return cookieIdentity;
      throw new Error("Unexpected route: " + path);
    },
  });
  t.after(() => auth.dispose());
  const signingIn = auth.login("A@example.test", "Synthetic-password-123");
  await started.promise;
  // Focus/visibility revalidation observes the old cookie before Set-Cookie arrives.
  await auth.restore();
  assert.equal(auth.user, null);
  cookieIdentity = signedIn("A");
  post.resolve(cookieIdentity);
  await signingIn;
  assert.equal(auth.user?.id, "A");
  assert.equal(auth.context, "ctx-A");
});

test("out-of-order identity refreshes apply only the newest response", async (t) => {
  const slow = deferred();
  const fast = deferred();
  let reads = 0;
  const seen = [];
  const auth = createAuth({
    events: false,
    request: async () => (++reads === 1 ? slow.promise : fast.promise),
  });
  t.after(() => auth.dispose());
  auth.subscribe((user) => seen.push(user?.id ?? null));
  const oldRefresh = auth.restore();
  const newestRefresh = auth.restore();
  fast.resolve(signedIn("B"));
  await newestRefresh;
  slow.resolve(signedIn("A"));
  await oldRefresh;
  assert.equal(auth.user.id, "B");
  assert.equal(auth.context, "ctx-B");
  assert.deepEqual(seen, ["B"]);
});

test("a delayed pre-logout identity response cannot restore the old session", async (t) => {
  const stale = deferred();
  let reads = 0;
  const auth = createAuth({
    events: false,
    request: async (path) => {
      if (path === "/api/auth/logout") return { ok: true };
      return ++reads === 1 ? signedIn("A") : stale.promise;
    },
  });
  t.after(() => auth.dispose());
  await auth.restore();
  const oldRefresh = auth.restore();
  await auth.logout();
  assert.equal(auth.user, null);
  stale.resolve(signedIn("A"));
  await oldRefresh;
  assert.equal(auth.user, null);
  assert.equal(auth.context, null);
});

test("a new session for the same user invalidates drafts, unchanged refresh does not", async (t) => {
  let server = signedIn("A", "ctx-first");
  let changes = 0;
  const auth = createAuth({ events: false, request: async () => server });
  t.after(() => auth.dispose());
  auth.subscribe(() => changes++);
  await auth.restore();
  const firstGeneration = auth.generation;
  server = signedIn("A", "ctx-new-login");
  await auth.restore();
  assert.equal(auth.user.id, "A");
  assert.equal(auth.context, "ctx-new-login");
  assert(auth.generation > firstGeneration);
  assert.equal(changes, 2);
  const currentGeneration = auth.generation;
  await auth.restore();
  assert.equal(auth.generation, currentGeneration);
  assert.equal(
    changes,
    2,
    "ordinary refocus must not clear current form drafts",
  );
});

test("an identity without a server session context is rejected before use", async (t) => {
  const auth = createAuth({
    events: false,
    request: async () => ({ user: signedIn("A").user }),
  });
  t.after(() => auth.dispose());
  await assert.rejects(auth.restore(), /контекст входа/);
  assert.equal(auth.user, null);
  assert.equal(auth.context, null);
});
