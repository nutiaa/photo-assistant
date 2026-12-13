import http from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, dirname, extname, sep, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { openStore } from "./store.js";
import { createAuthService } from "./auth.js";
import { HttpError } from "./errors.js";
import { securityHeaders, checkOrigin, createRateLimiter } from "./security.js";
import { validateCollection } from "./validation.js";
import { createInitialCollection } from "../shared/schema.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".ttf": "font/ttf",
};
async function body(req) {
  if (!req.headers["content-type"]?.startsWith("application/json"))
    throw new HttpError(415, "Нужен JSON-запрос.");
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 6 * 1024 * 1024)
      throw new HttpError(
        413,
        "Коллекция слишком большая. Удали лишние фотографии.",
      );
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Некорректный JSON.");
  }
}
export async function createApplication({
  dbFile = process.env.DATABASE_PATH || resolve(root, ".data/photo.sqlite"),
  port = Number(process.env.PORT) || 3000,
  production = process.env.NODE_ENV === "production",
  origin = process.env.APP_ORIGIN || process.env.RENDER_EXTERNAL_URL,
  databaseUrl = process.env.DATABASE_URL,
  requireRemoteDatabase = process.env.REQUIRE_REMOTE_DATABASE === "true",
  rateLimitOptions,
} = {}) {
  let appOrigin;
  try {
    appOrigin = origin ? new URL(origin).origin : undefined;
  } catch {
    throw Error("A valid APP_ORIGIN or RENDER_EXTERNAL_URL is required.");
  }
  if (production && (!appOrigin || !appOrigin.startsWith("https://")))
    throw Error("Production requires HTTPS APP_ORIGIN.");
  const store = await openStore({
      dbFile,
      databaseUrl,
      requireRemote: requireRemoteDatabase,
      production,
    }),
    auth = createAuthService(store, { secure: production });
  const allowed = new Set(
    appOrigin
      ? [appOrigin]
      : [`http://127.0.0.1:${port}`, `http://localhost:${port}`],
  );
  const limit = createRateLimiter(rateLimitOptions);
  const server = http.createServer(async (req, res) => {
    securityHeaders(res, production);
    const json = (status, value) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(value));
    };
    try {
      const path = new URL(req.url, "http://local").pathname;
      if (path.startsWith("/api/")) {
        if (!["GET", "POST", "PUT"].includes(req.method))
          throw new HttpError(405, "Метод не поддерживается.");
        if (req.method !== "GET") checkOrigin(req, allowed);
        if (path === "/api/health" && req.method === "GET")
          return json(200, {
            ok: true,
            revision:
              process.env.RENDER_GIT_COMMIT || process.env.APP_REVISION || null,
          });
        if (path === "/api/auth/me" && req.method === "GET")
          return json(200, await auth.describe(req));
        if (path === "/api/auth/logout" && req.method === "POST") {
          await auth.requireContext(req);
          return json(200, await auth.logout(req, res));
        }
        if (
          (path === "/api/auth/login" || path === "/api/auth/register") &&
          req.method === "POST"
        ) {
          limit(req.socket.remoteAddress);
          const input = await body(req);
          return json(
            path.endsWith("register") ? 201 : 200,
            await (path.endsWith("register")
              ? auth.register(res, input)
              : auth.login(res, input)),
          );
        }
        if (path === "/api/collection") {
          const { user, context } = await auth.requireContext(req);
          if (req.method === "GET") {
            const row = await store.getOrCreateCollection(
              user.id,
              JSON.stringify(createInitialCollection()),
              Date.now(),
            );
            return json(200, {
              userId: user.id,
              context,
              data: JSON.parse(row.data_json),
              revision: row.revision,
            });
          }
          if (req.method === "PUT") {
            const input = await body(req);
            if (!Number.isInteger(input.revision) || input.revision < 0)
              throw new HttpError(400, "Неверная версия коллекции.");
            const data = validateCollection(input.data);
            const changed = await store.updateCollection(
              user.id,
              JSON.stringify(data),
              input.revision,
              Date.now(),
            );
            if (!changed)
              throw new HttpError(
                409,
                "Коллекция изменилась в другой вкладке. Данные обновлены, повтори действие.",
              );
            return json(200, {
              userId: user.id,
              context,
              data,
              revision: input.revision + 1,
            });
          }
        }
        throw new HttpError(404, "Страница API не найдена.");
      }
      if (req.method !== "GET" && req.method !== "HEAD")
        throw new HttpError(405, "Метод не поддерживается.");
      let pathname;
      try {
        pathname = decodeURIComponent(path);
      } catch {
        throw new HttpError(400, "Некорректный адрес.");
      }
      const file = resolve(
        root,
        "." + (pathname === "/" ? "/index.html" : pathname),
      );
      const normalized = "/" + relative(root, file).split(sep).join("/");
      const isPublic =
        normalized === "/index.html" ||
        ["/src/", "/shared/", "/assets/", "/vendor/"].some((prefix) =>
          normalized.startsWith(prefix),
        );
      if (!isPublic || !file.startsWith(root + sep) || !types[extname(file)])
        throw new HttpError(404, "Файл не найден.");
      let content;
      try {
        content = await readFile(file);
      } catch {
        throw new HttpError(
          404,
          "Файл не найден. Выполни npm run build перед запуском.",
        );
      }
      res.writeHead(200, {
        "Content-Type": types[extname(file)],
        "Cache-Control": "no-cache",
      });
      res.end(req.method === "HEAD" ? undefined : content);
    } catch (error) {
      json(error instanceof HttpError ? error.status : 500, {
        ...(error instanceof HttpError && error.code
          ? { code: error.code }
          : {}),
        error:
          error instanceof HttpError
            ? error.message
            : "Ошибка сервера. Попробуй позже.",
      });
    }
  });
  let closing;
  server.closeDatabase = () => (closing ||= store.close());
  server.on("close", () => {
    server
      .closeDatabase()
      .catch(() => console.error("Database shutdown failed."));
  });
  return server;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  let server;
  try {
    server = await createApplication({ port });
  } catch {
    console.error(
      "Startup failed. Check DATABASE_URL, database availability and HTTPS APP_ORIGIN/RENDER_EXTERNAL_URL in hosting settings.",
    );
    process.exit(1);
  }
  server.listen(port, "0.0.0.0", () => console.log(`http://127.0.0.1:${port}`));
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () => {
      server.close(async () => {
        await server.closeDatabase();
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 15000).unref();
    });
}
