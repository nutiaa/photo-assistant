import { spawnSync } from "node:child_process";

if (!process.env.PG_TEST_URL) {
  console.error(
    "Set PG_TEST_URL to a loopback PostgreSQL database whose name ends in _test. Production databases are not accepted.",
  );
  process.exit(1);
}
const result = spawnSync(process.execPath, ["--test", "tests/api.test.js"], {
  stdio: "inherit",
  env: process.env,
});
process.exit(result.status ?? 1);
