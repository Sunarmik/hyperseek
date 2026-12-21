import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { scanWorkspace } from "../../src/scanner.mjs";
const [, , source, target] = process.argv;
for (const repo of ["keycloak", "posthog", "Rocket.Chat", "metabase"]) {
  const root = path.resolve(source, repo);
  const dest = path.resolve(target, repo);
  fs.mkdirSync(dest);
  const hash = createHash("sha256");
  const files = scanWorkspace(root);
  for (const file of files) {
    const input = file.fullPath;
    const rel = path.relative(root, input);
    const out = path.join(dest, rel);
    const content = fs.readFileSync(input);
    hash.update(JSON.stringify([rel, content.length])).update(content);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.copyFileSync(input, out, fs.constants.COPYFILE_EXCL);
  }
  console.log(repo, files.length, hash.digest("hex"));
}
