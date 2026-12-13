import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../src/storage.js";
import { createInitialCollection } from "../shared/schema.js";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function identity(id = "A", context = "ctx-A") {
  return {
    user: { id },
    context,
    generation: 1,
    expirations: 0,
    expire() {
      this.expirations++;
      this.user = null;
      this.context = null;
      this.generation++;
    },
  };
}
function switchIdentity(auth, id, context) {
  auth.user = { id };
  auth.context = context;
  auth.generation++;
}
function collection(title) {
  const data = createInitialCollection();
  if (title)
    data.ideas.unshift({
      id: title,
      title,
      description: "Synthetic scoped-store fixture",
      tag: "Свет",
      favorite: false,
      photo: "",
      created: 1,
    });
  return data;
}
function response(auth, title, revision = 0) {
  return {
    userId: auth.user.id,
    context: auth.context,
    data: collection(title),
    revision,
  };
}
const hasTitle = (store, title) =>
  store.state.ideas.some((idea) => idea.title === title);

test("queued saves from an earlier login are discarded even for the same user", async () => {
  const auth = identity();
  const pending = deferred();
  const started = deferred();
  let writes = 0;
  const oldResponse = response(auth, "OLD_SESSION_WRITE", 1);
  const store = createStore(auth, () => {}, {
    request: async (_path, options = {}) => {
      if (options.method === "PUT") {
        writes++;
        started.resolve();
        return pending.promise;
      }
      return response(auth, "CURRENT_SESSION");
    },
  });
  await store.load();
  const first = store.update((next) => {
    next.tasks[0].done = true;
  });
  await started.promise;
  let queuedMutationCalls = 0;
  const second = store.update(() => queuedMutationCalls++);
  switchIdentity(auth, "A", "ctx-A-new-login");
  store.clear();
  pending.resolve(oldResponse);
  assert.equal(await first, false);
  assert.equal(await second, false);
  assert.equal(writes, 1, "queued pre-logout work must never reach the API");
  assert.equal(queuedMutationCalls, 0);
  assert.equal(hasTitle(store, "OLD_SESSION_WRITE"), false);
  await store.load();
  assert.equal(store.loaded, true);
  assert.equal(hasTitle(store, "CURRENT_SESSION"), true);
});

test("scope captured before an asynchronous photo operation cannot save into a new account", async () => {
  const auth = identity();
  let writes = 0;
  const store = createStore(auth, () => {}, {
    request: async (_path, options = {}) => {
      if (options.method === "PUT") {
        writes++;
        return response(auth, "SHOULD_NOT_BE_WRITTEN", 1);
      }
      return response(auth, "B_OWN_RECORD");
    },
  });
  await store.load();
  const formScope = store.capture();
  // Model a handler that already captured A's FormData, then awaited file decoding.
  await Promise.resolve();
  switchIdentity(auth, "B", "ctx-B");
  store.clear();
  await store.load();
  let mutationCalls = 0;
  const result = await store.update(
    (next) => {
      mutationCalls++;
      next.ideas.unshift(collection("A_PRIVATE_PHOTO").ideas[0]);
    },
    { scope: formScope },
  );
  assert.equal(result, false);
  assert.equal(mutationCalls, 0);
  assert.equal(writes, 0);
  assert.equal(hasTitle(store, "B_OWN_RECORD"), true);
  assert.equal(hasTitle(store, "A_PRIVATE_PHOTO"), false);
});

test("a collection GET bound to another user is never applied", async () => {
  const auth = identity();
  const errors = [];
  const store = createStore(auth, (message) => errors.push(message), {
    request: async () => ({
      userId: "B",
      context: "ctx-B",
      data: collection("B_PRIVATE_RECORD"),
      revision: 0,
    }),
  });
  await store.load().catch(() => {});
  assert.equal(store.loaded, false);
  assert.equal(hasTitle(store, "B_PRIVATE_RECORD"), false);
  assert.equal(
    auth.user,
    null,
    "identity mismatch must invalidate the cached login",
  );
});

test("a successful HTTP write with the wrong response context cannot replace local state", async () => {
  const auth = identity();
  const store = createStore(auth, () => {}, {
    request: async (_path, options = {}) =>
      options.method === "PUT"
        ? {
            userId: "A",
            context: "ctx-A-different-session",
            data: collection("WRONG_SESSION_RESPONSE"),
            revision: 1,
          }
        : response(auth, "CURRENT_RECORD"),
  });
  await store.load();
  const success = await store.update((next) => {
    next.tasks[0].done = true;
  });
  assert.equal(success, false);
  assert.equal(hasTitle(store, "WRONG_SESSION_RESPONSE"), false);
  assert.equal(auth.user, null);
});

test("a delayed GET from an earlier login is discarded after the same account signs in again", async () => {
  const auth = identity();
  const pending = deferred();
  const started = deferred();
  let reads = 0;
  const oldResponse = response(auth, "STALE_READ");
  const store = createStore(auth, () => {}, {
    request: async () => {
      if (++reads === 1) {
        started.resolve();
        return pending.promise;
      }
      return response(auth, "FRESH_READ");
    },
  });
  const staleLoad = store.load();
  await started.promise;
  switchIdentity(auth, "A", "ctx-A-new-login");
  store.clear();
  pending.resolve(oldResponse);
  assert.equal(await staleLoad, false);
  assert.equal(store.loaded, false);
  assert.equal(hasTitle(store, "STALE_READ"), false);
  assert.equal(auth.user.id, "A");
  await store.load();
  assert.equal(hasTitle(store, "FRESH_READ"), true);
});

test("an old request's delayed 401 cannot log out the new account", async () => {
  const auth = identity();
  const pending = deferred();
  const started = deferred();
  const store = createStore(auth, () => {}, {
    request: async (_path, options = {}) => {
      if (options.method === "PUT") {
        started.resolve();
        return pending.promise;
      }
      return response(auth, auth.user.id + "_OWN_RECORD");
    },
  });
  await store.load();
  const oldWrite = store.update((next) => {
    next.tasks[0].done = true;
  });
  await started.promise;
  switchIdentity(auth, "B", "ctx-B");
  store.clear();
  await store.load();
  const error = Object.assign(new Error("Old session expired"), {
    status: 401,
  });
  pending.reject(error);
  assert.equal(await oldWrite, false);
  assert.equal(auth.user.id, "B");
  assert.equal(auth.expirations, 0);
  assert.equal(hasTitle(store, "B_OWN_RECORD"), true);
});
