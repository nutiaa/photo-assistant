import { HttpError } from "./errors.js";
export function securityHeaders(res, secure) {
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  if (secure) res.setHeader("Strict-Transport-Security", "max-age=31536000");
}
export function checkOrigin(req, allowed) {
  if (!allowed.has(req.headers.origin))
    throw new HttpError(403, "Запрос с другого сайта отклонён.");
}
export function createRateLimiter({
  limit = 15,
  windowMs = 15 * 60 * 1000,
} = {}) {
  const entries = new Map();
  return (key) => {
    const now = Date.now();
    for (const [id, value] of entries)
      if (value.until <= now) entries.delete(id);
    let value = entries.get(key);
    if (!value) {
      value = { count: 0, until: now + windowMs };
      entries.set(key, value);
    }
    if (++value.count > limit)
      throw new HttpError(
        429,
        "Слишком много попыток. Попробуй через 15 минут.",
      );
  };
}
