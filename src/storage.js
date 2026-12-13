import { request, ApiError } from "./api.js";
import { createInitialCollection } from "../shared/schema.js";

export function createStore(auth, onError, { request: send = request } = {}) {
  let value = createInitialCollection(),
    revision = 0,
    loaded = false,
    storeEpoch = 0;
  let queue = Promise.resolve();
  const listeners = new Set();
  function emit() {
    for (const listener of listeners) listener(value);
  }
  function capture() {
    return {
      userId: auth.user?.id,
      context: auth.context,
      generation: auth.generation,
      storeEpoch,
    };
  }
  function current(scope) {
    return Boolean(
      scope.userId &&
        scope.context &&
        auth.user?.id === scope.userId &&
        auth.context === scope.context &&
        auth.generation === scope.generation &&
        storeEpoch === scope.storeEpoch,
    );
  }
  function headers(scope) {
    return { "X-Photo-User": scope.userId, "X-Photo-Session": scope.context };
  }
  function checkBinding(result, scope) {
    if (result.userId !== scope.userId || result.context !== scope.context)
      throw new ApiError(
        "Контекст входа изменился. Действие отменено, обнови страницу.",
        409,
        "SESSION_CHANGED",
      );
  }
  return {
    get state() {
      return value;
    },
    get loaded() {
      return loaded;
    },
    capture,
    isCurrent: current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    clear() {
      storeEpoch++;
      value = createInitialCollection();
      revision = 0;
      loaded = false;
      emit();
    },
    async load() {
      const scope = capture();
      if (!current(scope)) return false;
      try {
        const result = await send("/api/collection", {
          headers: headers(scope),
        });
        if (!current(scope)) return false;
        checkBinding(result, scope);
        value = result.data;
        revision = result.revision;
        loaded = true;
        emit();
        return true;
      } catch (error) {
        if (!current(scope)) return false;
        if (error.status === 401 || error.code === "SESSION_CHANGED")
          auth.expire();
        throw error;
      }
    },
    update(change, { scope = capture() } = {}) {
      const operation = queue
        .then(async () => {
          if (!current(scope)) return false;
          if (!loaded) throw new Error("Войди и дождись загрузки коллекции.");
          const next = structuredClone(value);
          change(next);
          const result = await send("/api/collection", {
            method: "PUT",
            headers: headers(scope),
            body: { data: next, revision },
          });
          if (!current(scope)) return false;
          checkBinding(result, scope);
          value = result.data;
          revision = result.revision;
          emit();
          return true;
        })
        .catch(async (error) => {
          // A late A response must neither display A data nor log the newer B session out.
          if (!current(scope)) return false;
          if (error.status === 401 || error.code === "SESSION_CHANGED")
            auth.expire();
          else if (error.status === 409) {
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
