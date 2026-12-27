import test from "node:test";
import assert from "node:assert/strict";
import { dashboard } from "../build/dashboard.js";
import { chromium } from "playwright-core";
import { mkdtemp, rm, readFile, copyFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

// Only the project-owned static site. Never use arbitrary CI inputs here.
test(
  "local dashboard checks the public project site",
  { skip: process.env.LAUNCHSIEVE_LIVE !== "yes", timeout: 100000 },
  async (t) => {
    const folder = await mkdtemp(join(tmpdir(), "ls-live-"));
    const { server, url } = await dashboard(folder, undefined, false);
    t.after(async () => {
      server.close();
      await rm(folder, { recursive: true, force: true });
    });
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH,
    });
    t.after(() => browser.close());
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await p.goto(url);
    await p.locator(".empty button").click();
    await p.fill("[name=url]", "https://launchsieve.pages.dev/");
    await p.check("[name=authorized]");
    await p.locator("#scan button").click();
    await p.locator("#filter").waitFor({ timeout: 70000 });
    const e = p.waitForEvent("download");
    await p.locator('[data-file$=":json"]').click();
    const batch = JSON.parse(await readFile(await (await e).path(), "utf8"));
    const r = batch.pages[0].report;
    console.log(
      "Live dashboard",
      r.status,
      r.views.map((v) => v.device),
      r.issues.map((i) => i.title),
    );
    assert.equal(r.status, 200);
    assert.equal(r.views.length, 2);
    assert.ok(r.expires);
    assert.equal(batch.target, "https://launchsieve.pages.dev/");
    const prefix = join(folder, "runs", batch.id);
    const html = await readFile(prefix + ".html", "utf8");
    assert.match(html, /Website quality review/);
    assert.match(html, /Pages rendered/);
    assert.equal((html.match(/<img /g) || []).length, 2);
    assert.equal(
      (await readFile(prefix + ".pdf")).subarray(0, 5).toString(),
      "%PDF-",
    );
    if (process.env.LAUNCHSIEVE_SAMPLE === "yes") {
      for (const ext of [".pdf", ".html"])
        await copyFile(prefix + ext, "LaunchSieve-Audit" + ext);
    }
    assert.ok(
      !r.issues.some(
        (i) =>
          i.level === "Error" || i.title.includes("strict-transport-security"),
      ),
    );
  },
);
test(
  "published website navigation, assets and official download links",
  { skip: process.env.LAUNCHSIEVE_LIVE !== "yes", timeout: 120000 },
  async (t) => {
    const base = "https://launchsieve.pages.dev/";
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH,
    });
    t.after(() => browser.close());
    const p = await browser.newPage();
    await p.route("**/*", (route) =>
      route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );
    const doc = await p.goto(base);
    assert.equal(doc.status(), 200);
    const hrefs = await p
      .locator("a")
      .evaluateAll((nodes) => nodes.map((a) => a.getAttribute("href")));
    const links = new Set(["/favicon.svg", "/robots.txt", "/sitemap.xml"]);
    for (const href of hrefs) {
      if (href.startsWith("#")) {
        assert.ok(
          await p.evaluate(
            (id) => !!document.getElementById(id),
            href.slice(1),
          ),
        );
        continue;
      }
      const link = new URL(href, base);
      assert.ok(
        link.origin === new URL(base).origin ||
          link.href.startsWith(
            "https://github.com/anilkumardlal-droid/LaunchSieve",
          ),
      );
      links.add(link.href);
    }
    for (const href of links) {
      const u = new URL(href, base);
      const r = await fetch(u, {
        method: "HEAD",
        signal: AbortSignal.timeout(12000),
      });
      console.log("Website", r.status, u.pathname);
      assert.ok(r.ok);
    }
    for (const width of [320, 390, 768, 1440]) {
      await p.setViewportSize({ width, height: 850 });
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    await p.locator("#screens").scrollIntoViewIfNeeded();
    await p.evaluate(() =>
      Promise.all([...document.images].map((i) => i.decode())),
    );
  },
);
