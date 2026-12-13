import {
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import { HttpError } from "./errors.js";
import { credentials } from "./validation.js";
const derive = promisify(scryptCallback);
const scrypt = (password, salt, length) =>
  derive(password, salt, length, {
    N: 65536,
    r: 8,
    p: 2,
    maxmem: 128 * 1024 * 1024,
  });
const digest = (value) => createHash("sha256").update(value).digest("hex");
const sessionAge = 7 * 24 * 60 * 60 * 1000;
const publicUser = (row) =>
  row ? { id: row.id, email: row.email, name: row.name } : null;
export function createAuthService(store, { secure = false } = {}) {
  const cookie = (token, age) =>
    `photo_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${secure ? "; Secure" : ""}`;
  async function sessionContext(req) {
    const token = (req.headers.cookie || "")
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith("photo_session="))
      ?.slice(14);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const row = await store.findSession(digest(token), Date.now());
    return row ? { user: publicUser(row), context: row.session_context } : null;
  }
  async function establish(res, user) {
    const token = randomBytes(32).toString("hex");
    await store.deleteExpiredSessions(Date.now());
    const context = randomUUID();
    await store.insertSession({
      tokenHash: digest(token),
      userId: user.id,
      expiresAt: Date.now() + sessionAge,
      context,
    });
    res.setHeader("Set-Cookie", cookie(token, sessionAge / 1000));
    return { user: publicUser(user), context };
  }
  return {
    async current(req) {
      return (await sessionContext(req))?.user || null;
    },
    async describe(req) {
      return (await sessionContext(req)) || { user: null, context: null };
    },
    async requireContext(req) {
      const current = await sessionContext(req);
      if (!current)
        throw new HttpError(
          401,
          "Войди в аккаунт, чтобы открыть свою коллекцию.",
        );
      if (
        req.headers["x-photo-user"] !== current.user.id ||
        req.headers["x-photo-session"] !== current.context
      )
        throw new HttpError(
          409,
          "В другой вкладке изменился аккаунт или вход. Действие отменено, обнови страницу.",
          "SESSION_CHANGED",
        );
      return current;
    },
    async require(req) {
      const user = (await sessionContext(req))?.user;
      if (!user)
        throw new HttpError(
          401,
          "Войди в аккаунт, чтобы открыть свою коллекцию.",
        );
      return user;
    },
    async register(res, body) {
      const { name, email, password } = credentials(body, true);
      const salt = randomBytes(16).toString("hex");
      const hash = (await scrypt(password, salt, 64)).toString("hex");
      const user = { id: randomUUID(), email, name };
      try {
        await store.insertUser({
          ...user,
          passwordHash: hash,
          salt,
          createdAt: Date.now(),
        });
      } catch (error) {
        if (
          error.code === "23505" ||
          String(error.code).includes("CONSTRAINT") ||
          String(error.message).includes("UNIQUE")
        )
          throw new HttpError(
            409,
            "Не удалось создать аккаунт. Попробуй другую почту или войди.",
          );
        throw error;
      }
      return establish(res, user);
    },
    async login(res, body) {
      const { email, password } = credentials(body);
      const row = await store.findUserByEmail(email);
      const hash = await scrypt(password, row?.salt || "dummy-user-salt", 64);
      if (!row || !timingSafeEqual(hash, Buffer.from(row.password_hash, "hex")))
        throw new HttpError(401, "Почта или пароль не подошли.");
      return establish(res, row);
    },
    async logout(req, res) {
      const token = (req.headers.cookie || "")
        .split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith("photo_session="))
        ?.slice(14);
      if (token) await store.deleteSession(digest(token));
      res.setHeader("Set-Cookie", cookie("", 0));
      return { ok: true };
    },
  };
}
