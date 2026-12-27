import { test } from "node:test";
import assert from "node:assert/strict";
import { pin, validate, transport, publicIP } from "../build/net.js";
import { scan, validateBaseline } from "../build/engine.js";
import { changes, coverage, reportHTML } from "../build/site.js";
import { checkPNG } from "../build/compare.js";
import { dashboard } from "../build/dashboard.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile, utimes } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright-core";
test("DNS pin is immutable and every answer must be public", async () => {
  const good = { address: "8.8.8.8", family: 4 };
  const copy = pin([good]);
  good.address = "127.0.0.1";
  assert.equal(copy.address, "8.8.8.8");
  assert.ok(Object.isFrozen(copy));
  assert.throws(() => pin([]));
  for (const address of [
    "0.0.0.0",
    "127.0.0.1",
    "::1",
    "::ffff:127.0.0.1",
    "fe80::1",
    "192.168.0.1",
    "100.64.0.1",
    "169.254.169.254",
    "192.0.2.1",
    "198.18.0.1",
    "2001:db8::1",
    "fd00::1",
    "2002::1",
  ]) {
    assert.equal(publicIP(address), false);
    assert.throws(() =>
      pin([copy, { address, family: address.includes(":") ? 6 : 4 }]),
    );
  }
  for (const host of [
    "127.1",
    "0x7f000001",
    "2130706433",
    "[::1]",
    "[::ffff:127.0.0.1]",
  ])
    await assert.rejects(
      transport(validate("https://" + host + "/"), false),
      /Blocked/,
    );
  for (const path of [
    "/%00",
    "/%0D",
    "/a%5cb",
    "/re%73et",
    "/%252f",
    "/sign-out",
  ])
    assert.throws(() => validate("https://example.org" + path));
});
test("pending network requests retain the original validated destination", async (t) => {
  let hits = [];
  const server = createServer((req, res) => {
    hits.push(req.url);
    res.end("ok");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const u = validate("http://127.0.0.1:" + server.address().port + "/ok", true);
  const n = await transport(u, true);
  const r = n.get(u);
  u.pathname = "/other";
  await r;
  assert.deepEqual(hits, ["/ok"]);
  await assert.rejects(n.get(u, "POST"));
  assert.equal(hits.length, 1);
});
test("public JSON requires specific permission and rejects local or secret URLs", async () => {
  for (const api of [
    "https://test.invalid/data",
    "https://account.invalid/data",
  ]) {
    await assert.rejects(
      scan("https://test.invalid", { authorized: true, api }),
      /permission/,
    );
    await assert.rejects(
      scan("http://127.0.0.1:3000/", {
        authorized: true,
        local: true,
        api,
        apiConsent: true,
      }),
      /permission/,
    );
  }
  for (const api of [
    "https://name:pass@example.org",
    "http://example.org",
    "https://example.org/data?code=123",
  ])
    await assert.rejects(
      scan("https://test.invalid", { authorized: true, api, apiConsent: true }),
      /HTTPS/,
    );
});
test("incomplete evidence cannot establish a fix", () => {
  const old = {
    issues: [
      {
        title: "image-alt · 1 affected",
        level: "Warning",
        device: "Mobile",
        group: "Accessibility",
      },
    ],
  };
  for (const overrides of [
    { status: 302 },
    { blocked: 2 },
    { apiId: "other" },
    {
      issues: [
        {
          group: "HTTP",
          title: "2 resource failure(s)",
          device: "Desktop",
          level: "Warning",
        },
      ],
    },
  ]) {
    const report = { status: 200, issues: [], ...overrides };
    assert.equal(changes(report, old).at(-1).change, "Unverified");
  }
  assert.equal(coverage(), "Failed");
  assert.equal(coverage({ status: 500 }), "Failed");
  assert.equal(coverage({ status: 200, issues: [], blocked: 1 }), "Unverified");
});
test("reject oversized image metadata, invalid baselines and hostile markup", () => {
  const b = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjq",
    "base64",
  );
  b.writeUInt32BE(30000, 16);
  assert.throws(() => checkPNG(b.toString("base64")));
  assert.throws(() => validateBaseline({ schema: 1, views: [{}, {}] }));
  const injection = "<img src=x onerror=alert(1)>";
  const html = reportHTML({
    pages: [],
    discovered: injection,
    limit: injection,
    target: injection,
  });
  assert.ok(!html.includes(injection));
});
test("workspace rejects invalid sessions and corrupted history, handles navigation and exits", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "ls-check-"));
  const dir = join(folder, "runs");
  await mkdir(dir);
  const id = randomUUID();
  await writeFile(
    join(dir, id + ".meta"),
    JSON.stringify({
      id: "wrong",
      time: "2026-12-27",
      target: "not a URL",
      pages: [],
    }),
  );
  const { server, url } = await dashboard(folder, undefined, false);
  t.after(async () => {
    server.close();
    await rm(folder, { recursive: true, force: true });
  });
  const u = new URL(url);
  const headers = {
    "content-type": "application/json",
    origin: u.origin,
    "x-session": u.hash.slice(1),
  };
  const send = (route, data, extra = {}) =>
    fetch(u.origin + route, {
      method: "POST",
      headers: { ...headers, ...extra },
      body: JSON.stringify(data),
    });
  assert.equal(
    (await send("/history", {}, { "x-session": "bad" })).status,
    403,
  );
  assert.equal(
    (await send("/history", {}, { origin: "https://example.invalid" })).status,
    403,
  );
  assert.deepEqual(await (await send("/history", {})).json(), []);
  assert.equal(
    (
      await send("/start", {
        url: "https://test.invalid",
        limit: 1,
        images: false,
        authorized: true,
        api: "https://test.invalid/data",
      })
    ).status,
    400,
  );
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(url);
  await p.locator(".empty").waitFor();
  for (const name of [
    "Projects",
    "History",
    "Reports",
    "Compare",
    "Settings",
    "Documentation",
    "New scan",
    "Overview",
  ]) {
    await p.locator("nav [data-go='" + name + "']").click();
    assert.equal(await p.locator("h1").first().innerText(), name);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  p.on("dialog", (dialog) => dialog.accept());
  await p.click("#exit");
  await p
    .getByText("LaunchSieve has stopped.", { exact: false })
    .waitFor({ timeout: 5000 });
  assert.equal(server.listening, false);
});
test("dynamic rendering accepts only the approved public JSON response and never follows API redirects", async (t) => {
  const { default: https } = await import("node:https");
  const { EventEmitter } = await import("node:events");
  const { Readable } = await import("node:stream");
  const repeat = [];
  let redirect = false;
  t.mock.method(https, "request", (url, options, callback) => {
    const req = new EventEmitter();
    req.end = () => {
      const api = url.hostname === "8.8.8.8";
      repeat.push([url.href, options.headers, options.method]);
      const html =
        '<html lang="en"><title>fixture</title><meta name=viewport content="width=device-width"><main><script>fetch("https://8.8.8.8/data").then(r=>r.json()).then(r=>document.querySelector("main").insertAdjacentHTML("afterbegin","<h1>"+r.heading+"</h1>")).catch(()=>{});fetch("https://8.8.8.8/unapproved").catch(()=>{})</script></main></html>';
      const response = Readable.from([
        Buffer.from(api ? '{"heading":"ready"}' : html),
      ]);
      response.headers = api
        ? {
            "content-type": "application/json",
            "access-control-allow-origin": "*",
            ...(redirect ? { location: "/never" } : {}),
          }
        : { "content-type": "text/html" };
      response.statusCode = api && redirect ? 302 : 200;
      response.on("end", () => req.emit("close"));
      queueMicrotask(() => callback(response));
    };
    return req;
  });
  const opt = {
    authorized: true,
    api: "https://8.8.8.8/data",
    apiConsent: true,
    screenshots: false,
  };
  for (redirect of [false, true]) {
    const report = await scan("https://1.1.1.1/", opt);
    assert.equal(
      report.issues.some((i) => i.title === "0 H1 headings"),
      redirect,
    );
    assert.ok(report.blocked >= 2);
  }
  assert.equal(repeat.filter((x) => x[0] === opt.api).length, 4);
  assert.ok(
    repeat.every(
      ([url, h, method]) =>
        method === "GET" &&
        !h.cookie &&
        !h.authorization &&
        !url.endsWith("/never") &&
        !url.endsWith("/unapproved"),
    ),
  );
});

test("recover completed manifests only and preserve partial files", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "ls-recover-")),
    dir = join(folder, "runs");
  await mkdir(dir);
  for (const complete of [true, false]) {
    const id = randomUUID(),
      f = join(dir, id);
    await writeFile(
      f + ".pending",
      JSON.stringify({
        id,
        target: "https://example.org/",
        time: "2026-12-27",
        pages: [],
      }),
    );
    await utimes(f + ".pending", 1, 1);
    for (const ext of complete ? ["html", "json", "pdf"] : ["html"])
      await writeFile(f + "." + ext, "fixture");
  }
  const { server, url } = await dashboard(folder, undefined, false);
  t.after(async () => {
    server.close();
    await rm(folder, { recursive: true, force: true });
  });
  const u = new URL(url);
  const rows = await (
    await fetch(u.origin + "/history", {
      method: "POST",
      headers: {
        origin: u.origin,
        "content-type": "application/json",
        "x-session": u.hash.slice(1),
      },
      body: "{}",
    })
  ).json();
  assert.equal(rows.length, 1);
});
