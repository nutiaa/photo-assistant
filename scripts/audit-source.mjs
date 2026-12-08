import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const paths = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const forbidden =
  /(^|\/)(node_modules|\.data|vendor)\/|\.sqlite(?:-|$)|(^|\/)\.env(?:$|\.(?!example$))/;
const secrets = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\b(?:ghp_|github_pat_)[A-Za-z0-9_]{24,}/,
];
let bad = false;
for (const path of paths) {
  if (forbidden.test(path)) {
    console.error("Forbidden tracked path:", path);
    bad = true;
  }
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    continue;
  }
  if (secrets.some((pattern) => pattern.test(text))) {
    console.error("Potential secret in:", path);
    bad = true;
  }
}
if (bad) process.exit(1);
console.log(
  "Tracked files: no database, installed dependencies, .env or recognized private keys/tokens.",
);
