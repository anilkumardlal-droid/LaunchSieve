import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dashboard } from "../build/dashboard.js";
import { launch, scan } from "../build/engine.js";
import { validate } from "../build/net.js";
import { changes, reportHTML } from "../build/site.js";
test("sensitive routes, incomplete coverage and report escaping", () => {
  for (const path of ["/sign-out", "/re%73et", "/checkout", "/x?token=1"])
    assert.throws(() => validate("https://example.org" + path));
  const i = {
    title: "Missing title",
    level: "Warning",
    group: "SEO",
    device: "Site",
  };
  assert.equal(
    changes({ status: 200, issues: [] }, { issues: [i] })[0].change,
    "Resolved",
  );
  assert.equal(
    changes({ status: 404, issues: [] }, { issues: [i] })[0].change,
    "Unverified",
  );
  assert.ok(
    !reportHTML({ pages: [], target: "<script>alert(1)</script>" }).includes(
      "<script>",
    ),
  );
});
test(
  "dashboard lifecycle, crawl, exports, comparison and isolated workflow",
  { timeout: 160000 },
  async (t) => {
    let brokenWorkflow = false,
      origin,
      after = false,
      writes = 0;
    const site = createServer((q, r) => {
      if (q.method === "POST" || q.url === "/write") writes++;
      if (q.url === "/robots.txt") return r.end("User-agent: *\nAllow: /");
      if (q.url === "/sitemap.xml")
        return r.end(
          "<sitemapindex><sitemap><loc>" +
            origin +
            "/part.xml</loc></sitemap></sitemapindex>",
        );
      if (q.url === "/part.xml")
        return r.end(
          "<urlset><url><loc>" + origin + "/map</loc></url></urlset>",
        );
      if (q.url === "/broken.png") {
        r.statusCode = 404;
        return r.end();
      }
      if (!after) r.setHeader("x-content-type-options", "nosniff");
      r.setHeader("content-type", "text/html");
      r.end(
        '<!doctype html><html lang="en"><title>Shop ' +
          after +
          '</title><meta name="viewport" content="width=device-width"><body style="background:' +
          (after ? "#ccc" : "white") +
          '"><main><h1>Check</h1><a href="/link">Next</a>' +
          (after ? '<img src="/broken.png">' : "") +
          '<form action="/write" method="post"><input id="mail" type="email" required><button ' +
          (brokenWorkflow ? "disabled" : "") +
          ' id="go" type="button" onclick="document.getElementById(\'ok\').hidden=false;fetch(\'/write\')">Save</button><p hidden id="ok">Ready</p></form></main></body></html>',
      );
    });
    await new Promise((r) => site.listen(0, "127.0.0.1", r));
    origin = "http://127.0.0.1:" + site.address().port;
    const dir = await mkdtemp(join(tmpdir(), "launch-"));
    const { url, server } = await dashboard(dir, origin, false);
    t.after(async () => {
      server.close();
      site.close();
      await rm(dir, { recursive: true, force: true });
    });
    const base = new URL(url).origin;
    for (const [originValue, key] of [
      [base, "bad"],
      ["https://example.invalid", url.split("#")[1]],
    ])
      assert.equal(
        (
          await fetch(base + "/start", {
            method: "POST",
            headers: {
              Origin: originValue,
              "Content-Type": "application/json",
              "X-Session": key,
            },
            body: "{}",
          })
        ).status,
        403,
      );
    const b = await (
      await import("playwright-core")
    ).chromium.launch({ executablePath: process.env.CHROME_PATH });
    t.after(() => b.close());
    const p = await b.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(40000);
    await p.goto(url);
    const click = (s) => p.locator(s).first().click();
    await p.locator(".empty").waitFor();
    for (const width of [320, 390, 768, 1440]) {
      await p.setViewportSize({ width, height: 850 });
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    if (process.env.REVIEW_SHOTS)
      await p.screenshot({ path: "artifacts/overview.png" });
    await click("#mode");
    await click('[data-go="Settings"]');
    await p.fill("[name=limit]", "3");
    await click("#settings button");
    await click('[data-go="New scan"]');
    await p.fill("[name=url]", origin);
    await p.check("[name=authorized]");
    await click("#scan button");
    await p.locator("#live section").waitFor();
    await p.locator("#filter").waitFor();
    assert.match(await p.innerText("main"), /3 attempted/);
    await click(".item details summary");
    assert.match(
      await p.locator(".item textarea").first().inputValue(),
      /regression test/,
    );
    await click("[data-copy]");
    await p
      .getByRole("button", { name: /Copied|Selected/ })
      .first()
      .waitFor({ timeout: 4000 });
    assert.match(
      await p.locator("[data-copy]").first().innerText(),
      /Copied|Selected/,
    );
    for (const format of ["pdf", "html", "json"]) {
      const event = p.waitForEvent("download");
      await click('[data-file$=":' + format + '"]');
      const bytes = await readFile(await (await event).path());
      if (format === "pdf")
        assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
      if (format === "html")
        assert.match(bytes.toString(), /LaunchSieve report/);
      if (format === "json")
        assert.deepEqual(
          JSON.parse(bytes)
            .pages.map((x) => x.path)
            .sort(),
          ["/", "/link", "/map"],
        );
    }
    after = true;
    await click("[data-compare]");
    await p.fill("[name=limit]", "1");
    await p.check("[name=authorized]");
    await click("#scan button");
    await p.getByText("Deployment changes").waitFor();
    assert.match(await p.innerText("main"), /Image failed/);
    assert.match(await p.innerText("main"), /pixels changed/);
    if (process.env.REVIEW_SHOTS)
      await p.screenshot({ path: "artifacts/changes.png" });
    await click("[data-visual]");
    await p.locator("dialog img").nth(2).waitFor();
    await p.waitForFunction(() =>
      [...document.querySelectorAll("dialog img")].every(
        (i) => i.naturalWidth > 0,
      ),
    );
    await click('[data-mode="split"]');
    const range = p.getByRole("slider");
    await range.press("ArrowRight");
    assert.equal(await range.inputValue(), "51");
    for (const width of [320, 1440]) {
      await p.setViewportSize({ width, height: 830 });
      const images = p.locator("dialog img:visible");
      assert.equal(await images.count(), 2);
      const [a, b] = await Promise.all([
        images.first().boundingBox(),
        images.last().boundingBox(),
      ]);
      assert.ok(
        Math.abs(a.width - b.width) < 1 &&
          Math.abs(a.height - b.height) < 1 &&
          a.width > 0,
      );
      assert.ok(
        await p
          .locator("dialog")
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      );
    }
    await range.press("Home");
    assert.equal(await range.inputValue(), "0");
    await range.press("End");
    assert.equal(await range.inputValue(), "100");
    await click('[data-mode="diff"]');
    assert.equal(await p.locator("dialog img:visible").count(), 1);
    await click('[data-mode="grid"]');
    assert.equal(await p.locator("dialog img:visible").count(), 3);
    await click("#close");
    await p.locator("dialog img").first().waitFor({ state: "detached" });
    await p.selectOption("#area", "Security");
    await click('[data-change="New"]');
    assert.match(await p.innerText("main"), /Missing x-content-type-options/);
    assert.equal(
      await p.locator('.item:visible:not([data-area="Security"])').count(),
      0,
    );
    for (const width of [320, 390, 768, 1440]) {
      await p.setViewportSize({ width, height: 850 });
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (process.env.REVIEW_SHOTS)
        await p.screenshot({ path: "artifacts/review-" + width + ".png" });
    }
    await click("[data-again]");
    await p.check("[name=authorized]");
    await click("#scan button");
    await click("[data-control=stop]");
    await p.getByText(/Stopped ·/).waitFor();
    await click("[data-again]");
    await p.check("[name=authorized]");
    await click("#scan button");
    await click("[data-control=cancel]");
    await p.getByText(/Cancelled/).waitFor();
    await click("[data-go=History]");
    assert.equal(await p.locator("article").count(), 3);
    const diag = p.waitForEvent("download");
    await click("[data-diagnostics]");
    const summary = JSON.parse(
      await readFile(await (await diag).path(), "utf8"),
    );
    assert.deepEqual(Object.keys(summary).sort(), [
      "attempted",
      "blocked",
      "durationMs",
      "failed",
      "schema",
    ]);
    assert.ok(Object.values(summary).every(Number.isSafeInteger));
    await click("[data-view]");
    await p.locator("#filter").waitFor();
    await click("[data-go=History]");
    p.once("dialog", (x) => x.accept());
    await click("[data-delete]");
    await p.waitForFunction(
      () => document.querySelectorAll("article").length === 2,
    );
    const report = await scan(origin, {
      authorized: true,
      local: true,
      forms: true,
      workflow: ["email mail", "click go", "visible ok"],
    });
    assert.equal(
      report.issues.filter((i) => i.group === "Workflow" && i.level === "Info")
        .length,
      6,
    );
    brokenWorkflow = true;
    const recipe = ["email mail", "click go", "visible ok"];
    const first = await scan(origin, {
      authorized: true,
      local: true,
      workflow: recipe,
      baseline: report,
    });
    assert.ok(
      first.issues.some((i) => i.group === "Regression" && i.level === "Error"),
    );
    assert.equal(writes, 0);
    assert.deepEqual(errors, []);
  },
);

test("Count changes and unverified links are not reported as fixes", () => {
  const finding = {
    group: "Accessibility",
    device: "Mobile",
    level: "Warning",
    title: "image-alt · 4 affected",
  };
  const old = {
    issues: [finding, { ...finding, group: "Links", title: "404 · /help" }],
  };
  const rows = changes(
    {
      status: 200,
      links: [],
      issues: [{ ...finding, title: "image-alt · 2 affected" }],
    },
    old,
  );
  assert.deepEqual(
    rows.map((x) => x.change),
    ["Changed", "Unverified"],
  );
  assert.ok(rows.every((x) => x.cause));
});

test("failed page status changes and missing measurement are not fixes", () => {
  const issue = {
    group: "HTTP",
    level: "Error",
    device: "Site",
    title: "Page returned 404",
  };
  const old = {
    issues: [
      issue,
      {
        ...issue,
        group: "Performance",
        device: "Mobile",
        title: "Load exceeded 3 s",
      },
    ],
  };
  assert.equal(
    changes(
      { status: 500, issues: [{ ...issue, title: "Page returned 500" }] },
      old,
    )[0].change,
    "Changed",
  );
  assert.equal(
    changes({ status: 200, issues: [], views: [] }, old)[1].change,
    "Unverified",
  );
});
test("bounded scan settings and comparable workflow evidence", async () => {
  const { crawl, MAX_PAGES } = await import("../build/site.js");
  assert.equal(MAX_PAGES, 200);
  for (const limit of [0, 1.2, 201, "41"])
    await assert.rejects(
      crawl(
        {
          url: "https://example.org/",
          authorized: true,
          images: false,
          id: "test",
          limit,
        },
        () => {},
        () => false,
      ),
      /Invalid scan/,
    );
  const failure = {
    title: "Step 2 failed",
    group: "Workflow",
    device: "Mobile",
    level: "Error",
  };
  const old = { workflowId: "one", issues: [failure] };
  const now = {
    workflowId: "two",
    status: 200,
    issues: [{ ...failure, title: "Step 2 passed", level: "Info" }],
  };
  assert.equal(changes(now, old).at(-1).change, "Unverified");
  now.workflowId = "one";
  assert.equal(changes(now, old).at(-1).change, "Resolved");
});
test("review hints, HEAD fallback and mobile-only discovery", async (t) => {
  let writes = 0;
  const site = createServer((q, r) => {
    if (q.method === "POST" || q.url === "/write") writes++;
    if (q.url === "/real" && q.method === "HEAD") r.statusCode = 405;
    r.setHeader("content-type", "text/html");
    r.end(
      '<html lang="en"><meta name="viewport" content="width=device-width"><title>QA</title><main><h1>Page</h1><p>Lorem ipsum dolor sit amet</p><p hidden>Your headline here</p><a href="#nowhere">Go</a><a href="#ok">OK</a><div id="ok"></div><a href="/real">Real</a><button onclick="fetch(\'/write\')"></button><script>if(innerWidth<500)document.body.insertAdjacentHTML("beforeend",\'<a href="/mobile">Mobile</a>\')</script></main></html>',
    );
  });
  await new Promise((r) => site.listen(0, "127.0.0.1", r));
  t.after(() => site.close());
  const paths = new Set();
  const result = await scan("http://127.0.0.1:" + site.address().port, {
    authorized: true,
    local: true,
    discover: (x) => paths.add(new URL(x).pathname),
  });
  assert.ok(paths.has("/mobile"));
  assert.ok(paths.has("/real"));
  assert.equal(result.links.find((l) => l.path === "/real").status, 200);
  assert.equal(writes, 0);
  const hints = result.issues.filter((i) => i.group === "Readiness");
  assert.equal(hints.length, 6);
  assert.ok(hints.every((i) => i.title.startsWith("1 ")));
});
