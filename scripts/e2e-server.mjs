import { resolve } from "node:path";
import { createApplication } from "../server/index.js";

// Test accounts share one loopback address. Keep the real application's
// 15-attempt limit intact; only this local browser fixture allows the suite.
if (process.env.NODE_ENV === "production")
  throw new Error("The browser fixture must not run in production.");
const port = 3100;
const server = await createApplication({
  dbFile: resolve(".data/e2e.sqlite"),
  databaseUrl: null,
  requireRemoteDatabase: false,
  production: false,
  origin: `http://127.0.0.1:${port}`,
  port,
  rateLimitOptions: { limit: 1000 },
});
server.listen(port, "127.0.0.1");
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    server.close(async () => {
      await server.closeDatabase();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 15000).unref();
  });
