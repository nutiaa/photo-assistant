const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
fs.mkdirSync(path.join(root, "vendor"), { recursive: true });
fs.copyFileSync(
  path.join(root, "node_modules/bootstrap/dist/css/bootstrap.min.css"),
  path.join(root, "vendor/bootstrap.min.css"),
);
fs.copyFileSync(
  path.join(root, "node_modules/bootstrap/LICENSE"),
  path.join(root, "vendor/BOOTSTRAP-LICENSE.txt"),
);
console.log("Bootstrap CSS and license copied to vendor/.");
