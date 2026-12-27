// Opt-in controlled fixture. No external sites, credentials or writes.
import { createServer } from "node:http";
import { chromium } from "playwright-core";
import { scan } from "../build/engine.js";
import { crawl } from "../build/site.js";
import assert from "node:assert/strict";
let origin;
const mode = process.argv[2];
const size = Number(process.argv[3] || 41);
assert.ok(Number.isInteger(size) && size >= 1 && size <= 200);
const server = createServer((req, res) => {
  const end = (text, type = "text/html") => {
    res.setHeader("Content-Type", type);
    res.end(text);
  };
  if (req.url === "/robots.txt")
    return end("User-agent: *\nAllow: /", "text/plain");
  if (req.url === "/sitemap.xml")
    return end(
      "<urlset>" +
        Array.from(
          { length: mode === "crawl" ? size : 1 },
          (_, i) => "<url><loc>" + origin + "/" + (i || "") + "</loc></url>",
        ).join("") +
        "</urlset>",
      "application/xml",
    );
  if (req.url === "/gone") {
    res.statusCode = 404;
    return end("gone");
  }
  if (req.url === "/real" && req.method === "HEAD") {
    res.statusCode = 405;
    return end("");
  }
  end(
    '<!doctype html><html lang="en"><title>Deployment review</title><meta name="viewport" content="width=device-width"><main><h1>Launch</h1>' +
      (mode === "crawl"
        ? ""
        : '<p>Lorem ipsum dolor sit amet</p><a href="#absent">Details</a> <a href="/gone">Gone</a> <a href="/real">Real</a><script>throw Error("fixture")</script>') +
      "</main></html>",
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
origin = "http://127.0.0.1:" + server.address().port;
const opts = { local: true, authorized: true };
try {
  if (mode === "crawl") {
    const start = performance.now();
    const r = await crawl(
      { url: origin, limit: size, id: "test", images: false, authorized: true },
      (s) => {
        if (s.startsWith("Checked "))
          console.error(s, process.memoryUsage().rss);
      },
      () => false,
      undefined,
      true,
    );
    console.log(
      JSON.stringify({
        pages: r.pages.length,
        state: r.state,
        ms: Math.round(performance.now() - start),
        rendered: r.pages.filter((p) => p.report?.status === 200).length,
      }),
    );
    assert.equal(r.pages.filter((p) => p.report?.status === 200).length, size);
  } else
    for (let round = 0; round < 3; round++) {
      const start = performance.now();
      let detected;
      if (mode === "engine") {
        const r = await scan(origin, opts);
        const has = (s) => r.issues.some((i) => i.title.includes(s));
        detected = [
          has("uncaught JavaScript"),
          has("404 · /gone"),
          has("fragment targets"),
          has("unfinished text"),
          r.links.find((l) => l.path === "/real")?.status === 200,
        ];
      } else {
        assert.equal(mode, "playwright");
        const browser = await chromium.launch({
          executablePath: process.env.CHROME_PATH,
        });
        let errors = 0,
          missing = false,
          placeholder = false;
        try {
          for (const [width, height] of [
            [1440, 900],
            [390, 844],
          ]) {
            const page = await browser.newPage({
              viewport: { width, height },
              isMobile: width === 390,
            });
            page.on("pageerror", () => errors++);
            await page.goto(origin);
            missing ||= await page.evaluate(() =>
              [...document.links].some(
                (a) => a.hash && !document.getElementById(a.hash.slice(1)),
              ),
            );
            placeholder ||= (await page.locator("main").innerText()).includes(
              "Lorem ipsum dolor sit amet",
            );
            await page.screenshot();
            await page.close();
          }
          const statuses = await Promise.all(
            ["gone", "real"].map(
              async (route) => (await fetch(origin + "/" + route)).status,
            ),
          );
          detected = [
            errors > 0,
            statuses[0] === 404,
            missing,
            placeholder,
            statuses[1] === 200,
          ];
        } finally {
          await browser.close();
        }
      }
      console.log(
        JSON.stringify({
          mode,
          round,
          ms: Math.round(performance.now() - start),
          detected,
        }),
      );
      assert.ok(detected.every(Boolean));
    }
} finally {
  server.close();
}
