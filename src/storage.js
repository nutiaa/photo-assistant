import { request } from "./api.js";
import { createInitialCollection } from "../shared/schema.js";

export function createStore(auth, onError) {
  let value = createInitialCollection(),
    revision = 0,
    loaded = false;
  let queue = Promise.resolve();
  const listeners = new Set();
  function emit() {
    for (const listener of listeners) listener(value);
  }
  return {
    get state() {
      return value;
    },
    get loaded() {
      return loaded;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    clear() {
      value = createInitialCollection();
      revision = 0;
      loaded = false;
      emit();
    },
    async load() {
      const owner = auth.user?.id;
      const result = await request("/api/collection");
      if (auth.user?.id !== owner) return;
      value = result.data;
      revision = result.revision;
      loaded = true;
      emit();
    },
    update(change) {
      const owner = auth.user?.id;
      const operation = queue
        .then(async () => {
          if (!owner || auth.user?.id !== owner || !loaded)
            throw new Error("Войди и дождись загрузки коллекции.");
          const next = structuredClone(value);
          change(next);
          const result = await request("/api/collection", {
            method: "PUT",
            body: { data: next, revision },
          });
          if (auth.user?.id !== owner) return false;
          value = result.data;
          revision = result.revision;
          emit();
          return true;
        })
        .catch(async (error) => {
          if (error.status === 401) auth.expire();
          if (error.status === 409 && auth.user?.id === owner) {
            try {
              await this.load();
            } catch {}
          }
          onError(error.message);
          return false;
        });
      queue = operation.then(() => {});
      return operation;
    },
  };
}
