import { request } from "./api.js";

// Identity comes only from the server; neither passwords nor session tokens enter localStorage.
export function createAuth() {
  let user = null;
  const listeners = new Set();
  async function emit() {
    await Promise.all([...listeners].map((listener) => listener(user)));
  }
  return {
    get user() {
      return user;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async restore() {
      const response = await request("/api/auth/me");
      user = response.user;
      await emit();
      return user;
    },
    async login(email, password) {
      const response = await request("/api/auth/login", {
        method: "POST",
        body: { email, password },
      });
      user = response.user;
      await emit();
    },
    async register(name, email, password) {
      const response = await request("/api/auth/register", {
        method: "POST",
        body: { name, email, password },
      });
      user = response.user;
      await emit();
    },
    async logout() {
      await request("/api/auth/logout", { method: "POST", body: {} });
      user = null;
      await emit();
    },
    expire() {
      user = null;
      emit();
    },
  };
}
