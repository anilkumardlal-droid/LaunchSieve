import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { readFile, readdir, rm, writeFile, mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { validate, publicIP } from "../build/net.js";
import { safePath } from "../build/compare.js";
import { scan, launch } from "../build/engine.js";
test("reject credentials, network pivots and private ranges", async () => {
  for (const s of [
    "file:///x",
    "http://example.org",
    "https://a:b@example.org",
    "https://a.example/?pw=abc",
    "https://a.example:9000",
  ])
    assert.throws(() => validate(s));
  for (const s of [
    "127.0.0.1",
    "::1",
    "192.168.1.1",
    "100.64.0.2",
    "169.254.169.254",
    "::ffff:127.0.0.1",
    "10.1.1.1",
    "fc00::1",
  ])
    assert.ok(!publicIP(s));
  assert.ok(publicIP("8.8.8.8"));
  await assert.rejects(
    scan("https://127.0.0.1", { authorized: true }),
    /Blocked/,
  );
  await assert.rejects(
    scan("https://example.org", { authorized: false }),
    /authorization/,
  );
  assert.throws(() => validate("http://localhost:3000", true));
});
test("scrub identifiers", () =>
  assert.equal(safePath("/a/12345678?secret=yes"), "/a/[id]"));
const root = "artifacts/test";
const run = (args) =>
  new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ["build/cli.js", ...args, "--out", root],
      { stdio: "inherit" },
    );
    child.on("exit", resolve);
  });
test(
  "two deployment scans, isolated network, CI statuses and interactive exports",
  { timeout: 110000 },
  async (t) => {
    await rm(root, { force: true, recursive: true });
    await mkdir(root, { recursive: true });
    let broken = false,
      unsafe = 0,
      origin;
    const server = http.createServer((q, r) => {
      if (q.method === "POST" || q.url === "/write") unsafe++;
      const send = (status, body = "", type = "text/html") => {
        r.writeHead(status, { "Content-Type": type + "; charset=utf-8" });
        r.end(body);
      };
      if (q.url === "/robots.txt")
        return send(200, "User-agent: *\nAllow: /", "text/plain");
      if (q.url === "/sitemap.xml")
        return send(
          200,
          "<urlset><url><loc>" + origin + "/</loc></url></urlset>",
          "application/xml",
        );
      if (q.url === "/start") {
        r.setHeader("location", "/");
        return send(302);
      }
      if (q.url === "/exit") {
        r.setHeader("location", "http://127.0.0.1:1/write");
        return send(302);
      }
      if (q.url === "/guide") return send(broken ? 404 : 200);
      if (q.url === "/other") return send(200);
      r.setHeader("set-cookie", "sid=PRIVATE_SAMPLE_VALUE; Path=/");
      r.setHeader("x-content-type-options", "nosniff");
      r.setHeader("referrer-policy", "no-referrer");
      send(
        200,
        `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="canonical" href="${origin}/"><title>${broken ? "New" : "Original"} catalog</title>${broken ? "" : '<meta name="description" content="Catalog">'}<style>body{margin:0;font:20px system-ui;color:#13243e;background:#e5ecf4}main{padding:8%;background:${broken ? "#ffeab9" : "#b7edce"}}h1{font-size:clamp(38px,6vw,86px);letter-spacing:-2px;margin:45px 0 0}a{color:#122848;margin-right:15px}button{padding:14px}div{width:${broken ? 560 : 150}px;height:8px;background:#13463e}</style></head><body><main>FIELD NOTES / 01<div></div><h1>Trail journal</h1><p>Discover the hills on foot.</p><a href="/guide">Walking guide</a><a href="/other">About</a>${broken ? '<form><input aria-label="Password" type=password></form><form method=post><input required aria-label="Set password" type=password autocomplete=new-password></form><form><textarea aria-label="Contact"></textarea></form><a href="/exit">Outside</a><button></button><script src="https://example.invalid/test.js"></script><script>fetch("/write",{method:"POST"}).catch(()=>{});console.error("PRIVATE_SAMPLE_VALUE");throw Error("failure")</script>' : ""}</main></body></html>`,
      );
    });
    await new Promise((res) => server.listen(0, "127.0.0.1", res));
    t.after(() => server.close());
    origin = "http://127.0.0.1:" + server.address().port;
    const args = [
      "scan",
      origin + "/start",
      "--local",
      "--authorized",
      "--forms",
    ];
    assert.equal(await run(args), 0);
    const pre = root + "/" + (await readdir(root))[0] + "/report.json";
    broken = true;
    assert.equal(
      await run([...args, "--phase", "post", "--baseline", pre, "--pdf"]),
      1,
    );
    const post = root + "/" + (await readdir(root)).sort().at(-1);
    const str = await readFile(post + "/report.json", "utf8"),
      r = JSON.parse(str);
    assert.ok(!str.includes("PRIVATE_SAMPLE_VALUE"));
    assert.equal(unsafe, 0);
    assert.deepEqual(r.chain, [302, 200]);
    assert.ok(r.blocked >= 2);
    for (const text of [
      "404",
      "Unverified",
      "button-name",
      "uncaught",
      "console error",
      "overflow",
      "Changed title",
      "Missing description",
      "Cookie 1",
      "Login form",
      "Registration form",
      "Contact form",
      "New script provider",
      "Status changed",
    ])
      assert.ok(
        r.issues.some((i) => i.title.includes(text)),
        text,
      );
    assert.ok(!r.issues.some((i) => i.title.includes("unreadable")));
    assert.ok(r.views[1].overflow > 0);
    assert.ok(r.views.every((v) => v.delta.changed > 0));
    assert.deepEqual(r.scripts, ["example.invalid"]);
    assert.equal(
      (await readFile(post + "/report.pdf")).slice(0, 4).toString(),
      "%PDF",
    );
    const b = await launch();
    t.after(() => b.close());
    const p = await b.newPage();
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(pathToFileURL(post + "/report.html").href);
    await p.locator("#target").waitFor();
    await p.locator("summary").first().click();
    await p.locator("select").selectOption("Error");
    await p.fill("input[placeholder]", "404");
    assert.equal(await p.locator("summary").count(), 1);
    await p.getByText("Visual diff").click();
    assert.equal(await p.locator("img").count(), 6);
    await p.click("#theme");
    for (const width of [320, 390, 768, 1440]) {
      await p.setViewportSize({ width, height: 830 });
      for (const n of [0, 1, 2, 3, 4]) {
        await p.locator("nav button").nth(n).click();
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          width + " tab " + n,
        );
      }
    }
    await p.goto(pathToFileURL("build/index.html").href);
    await p.setInputFiles("#files", [pre, post + "/report.json"]);
    await p.waitForFunction(
      () => document.querySelectorAll(".history").length === 2,
    );
    await p.setInputFiles("#files", {
      name: "evil.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          ...r,
          target: "</script><img src=x onerror=alert(1)>",
        }),
      ),
    });
    await p.waitForFunction(() =>
      document.querySelector("#target").textContent.includes("onerror"),
    );
    assert.equal(await p.locator("#target img").count(), 0);
    const dl = p.waitForEvent("download");
    await p.click("#html");
    await (await dl).saveAs(root + "/export.html");
    await p.goto(pathToFileURL(root + "/export.html").href);
    await p.locator("#target").waitFor();
    assert.equal(await p.locator("[onerror]").count(), 0);
    assert.deepEqual(errors, []);
  },
);
test("unsafe schemes and non-local form requests fail before navigation", async () => {
  await assert.rejects(
    scan("https://example.org", { authorized: true, forms: true }),
    /local/,
  );
  for (const dest of [
    "http://10.0.0.1:3200",
    "http://127.0.0.1:80",
    "https://127.0.0.1:3000",
  ])
    assert.throws(() => validate(dest, true));
});
test("pixel comparison identifies exact and different screenshots", async () => {
  const { diff } = await import("../build/compare.js");
  const { PNG } = await import("pngjs");
  const img = new PNG({ width: 10, height: 10 });
  img.data.fill(255);
  const original = PNG.sync.write(img).toString("base64");
  assert.equal(diff(original, original).percent, 0);
  for (let i = 0; i < img.data.length; i += 4)
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
  assert.equal(
    diff(original, PNG.sync.write(img).toString("base64")).percent,
    100,
  );
});
test("redirect stays on the exact original origin", async (t) => {
  const { transport } = await import("../build/net.js");
  let hits = 0;
  const other = http
    .createServer((q, r) => {
      hits++;
      r.end();
    })
    .listen(0, "127.0.0.1");
  const first = http.createServer((q, r) => {
    r.writeHead(302, {
      Location: "http://127.0.0.1:" + other.address().port + "/",
    });
    r.end();
  });
  await new Promise((resolve) => first.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    first.close();
    other.close();
  });
  const url = validate("http://127.0.0.1:" + first.address().port, true);
  const net = await transport(url, true);
  await assert.rejects(net.follow(url), /scope/);
  assert.equal(hits, 0);
});
