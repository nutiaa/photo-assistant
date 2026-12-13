import { request } from "./api.js";

// Login context is not a credential. Only the server's HttpOnly cookie authenticates requests.
export function createAuth({ request: send = request, events = true } = {}) {
  let user = null,
    context = null,
    generation = 0,
    requestVersion = 0;
  const listeners = new Set();
  let channel = null,
    lastSignal = null,
    mutations = 0;
  const signalKey = "photo-assistant-auth-change";
  async function emit() {
    await Promise.all([...listeners].map((listener) => listener(user)));
  }
  function invalidate() {
    generation++;
    requestVersion++;
    user = null;
    context = null;
    return emit(); // listeners clear private views synchronously, before any network wait
  }
  async function apply(response) {
    const nextUser = response.user || null;
    const nextContext = nextUser ? response.context : null;
    if (
      nextUser &&
      (typeof nextUser.id !== "string" || typeof nextContext !== "string")
    )
      throw new Error("Сервер не подтвердил контекст входа. Обнови страницу.");
    if (user?.id === nextUser?.id && context === nextContext) return;
    generation++;
    user = nextUser;
    context = nextContext;
    await emit();
  }
  function notify() {
    const id = crypto.randomUUID();
    try {
      channel?.postMessage({ id });
    } catch {}
    try {
      localStorage.setItem(signalKey, id);
    } catch {}
  }
  async function restore({ passive = false } = {}) {
    if (passive && mutations) return user;
    const version = ++requestVersion,
      epoch = generation;
    const response = await send("/api/auth/me");
    if (version !== requestVersion || epoch !== generation) return user;
    await apply(response);
    return user;
  }
  function externalChange(id) {
    if (typeof id !== "string" || id === lastSignal) return;
    lastSignal = id;
    void invalidate()
      .then(restore)
      .catch(() => {});
  }
  const onStorage = (event) => {
    if (event.key === signalKey && event.newValue)
      externalChange(event.newValue);
  };
  const onFocus = () => {
    void restore({ passive: true }).catch(() => {});
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") onFocus();
  };
  if (events && typeof window !== "undefined") {
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel("photo-assistant-auth");
        channel.addEventListener("message", (event) =>
          externalChange(event.data?.id),
        );
      }
    } catch {}
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
  }
  async function authenticate(path, body) {
    await invalidate();
    const version = ++requestVersion,
      epoch = generation;
    let response;
    mutations++;
    try {
      response = await send(path, { method: "POST", body });
    } finally {
      mutations--;
    }
    // The cookie may already have changed in another tab even if our response became stale.
    notify();
    if (version !== requestVersion || epoch !== generation) {
      await restore();
      return;
    }
    await apply(response);
  }
  return {
    get user() {
      return user;
    },
    get context() {
      return context;
    },
    get generation() {
      return generation;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    restore,
    login(email, password) {
      return authenticate("/api/auth/login", { email, password });
    },
    register(name, email, password) {
      return authenticate("/api/auth/register", { name, email, password });
    },
    async logout() {
      const headers = {
        "X-Photo-User": user?.id || "",
        "X-Photo-Session": context || "",
      };
      await invalidate(); // drop drafts and queued work before waiting for the server
      try {
        await send("/api/auth/logout", { method: "POST", body: {}, headers });
        notify();
      } catch (error) {
        if (error.status === 401) notify();
        throw error;
      }
    },
    expire() {
      void invalidate().catch(() => {});
    },
    dispose() {
      channel?.close();
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", onStorage);
        window.removeEventListener("focus", onFocus);
        document.removeEventListener("visibilitychange", onVisibility);
      }
      listeners.clear();
    },
  };
}
