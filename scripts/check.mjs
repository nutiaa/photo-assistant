import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(join(dir, entry.name))
      : [join(dir, entry.name)],
  );
}
for (const file of ["server", "shared", "src"]
  .flatMap(files)
  .filter((file) => file.endsWith(".js"))) {
  const result = spawnSync(process.execPath, ["--check", file], {
    stdio: "inherit",
  });
  if (result.status) process.exit(result.status);
}
for (const file of files("src").filter((file) => file.endsWith(".js"))) {
  const source = readFileSync(file, "utf8");
  if (/innerHTML\s*=|eval\(/.test(source))
    throw Error(`Unsafe DOM code: ${file}`);
}
console.log("Syntax and unsafe-DOM checks passed.");
