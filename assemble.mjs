import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const read = (p) =>
  readFileSync("public/" + p, "utf8").replaceAll("\r\n", "\n");
let shell = read("index.html");
for (const [k, f] of [
  ["STYLE", "style.css"],
  ["SCRIPT", "app.js"],
]) {
  const t = read(f);
  shell = shell
    .replace(
      "sha256-" + k,
      "sha256-" + createHash("sha256").update(t).digest("base64"),
    )
    .replace(new RegExp(">\\s*" + k + "_TEXT;?\\s*<"), () => ">" + t + "<");
}
writeFileSync("build/index.html", shell);
for (const f of ["desk.html", "desk.js"]) writeFileSync("build/" + f, read(f));
