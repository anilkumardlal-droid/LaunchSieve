import { chromium } from "playwright-core";
import { writeFile, readdir, readFile } from "node:fs/promises";
const root = "windows/payload/browser/";
const bundled = (await readdir(root)).filter((f) =>
  /license|credits|copyright/i.test(f),
);
console.log("Bundled notices", bundled);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  chromiumSandbox: true,
});
try {
  const p = await browser.newPage();
  console.log("Bundling Chromium", browser.version());
  let text = "";
  const valid = (s) => s.length > 10000 && /copyright/i.test(s);
  for (const f of bundled) {
    const raw = await readFile(root + f, "utf8").catch(() => "");
    if (valid(raw)) {
      text = raw;
      break;
    }
  }
  if (!valid(text)) {
    await p.goto("chrome://credits/");
    for (let tries = 0; tries < 20; tries++) {
      const pieces = [];
      for (const frame of p.frames()) {
        pieces.push(
          await frame
            .evaluate(() => {
              const collect = (node) =>
                Array.from(node.childNodes, (n) => {
                  if (n.nodeType === Node.TEXT_NODE) return n.nodeValue;
                  if (["SCRIPT", "STYLE"].includes(n.nodeName)) return "";
                  return collect(n.shadowRoot || n.content || n);
                }).join("\n");
              return collect(document.body);
            })
            .catch(() => ""),
        );
      }
      text = pieces.join("\n");
      if (valid(text)) break;
      await p.waitForTimeout(300);
    }
    console.log(
      "Credits document",
      await p.title(),
      text.length,
      text.slice(0, 180),
    );
  }
  if (!valid(text)) throw Error("Missing Chromium notices");
  await writeFile("windows/payload/Chromium-credits.txt", text);
} finally {
  await browser.close();
}
