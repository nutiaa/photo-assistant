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
export function createAuthService(db, { secure = false } = {}) {
  const cookie = (token, age) =>
    `photo_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${secure ? "; Secure" : ""}`;
  function session(req) {
    const token = (req.headers.cookie || "")
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith("photo_session="))
      ?.slice(14);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const row = db
      .prepare(
        "SELECT users.* FROM sessions JOIN users ON sessions.user_id=users.id WHERE token_hash=? AND expires_at>?",
      )
      .get(digest(token), Date.now());
    return publicUser(row);
  }
  function establish(res, user) {
    const token = randomBytes(32).toString("hex");
    db.prepare("DELETE FROM sessions WHERE expires_at<=?").run(Date.now());
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
      digest(token),
      user.id,
      Date.now() + sessionAge,
    );
    res.setHeader("Set-Cookie", cookie(token, sessionAge / 1000));
    return { user: publicUser(user) };
  }
  return {
    current: session,
    require(req) {
      const user = session(req);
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
        db.prepare("INSERT INTO users VALUES(?,?,?,?,?,?)").run(
          user.id,
          email,
          name,
          hash,
          salt,
          Date.now(),
        );
      } catch (error) {
        if (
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
      const row = db.prepare("SELECT * FROM users WHERE email=?").get(email);
      const hash = await scrypt(password, row?.salt || "dummy-user-salt", 64);
      if (!row || !timingSafeEqual(hash, Buffer.from(row.password_hash, "hex")))
        throw new HttpError(401, "Почта или пароль не подошли.");
      return establish(res, row);
    },
    logout(req, res) {
      const token = (req.headers.cookie || "")
        .split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith("photo_session="))
        ?.slice(14);
      if (token)
        db.prepare("DELETE FROM sessions WHERE token_hash=?").run(
          digest(token),
        );
      res.setHeader("Set-Cookie", cookie("", 0));
      return { ok: true };
    },
  };
}
