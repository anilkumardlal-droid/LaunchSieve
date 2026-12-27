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
    assert.equal((await readFile(prefix + ".pdf")).subarray(0, 5).toString(), "%PDF-");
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
