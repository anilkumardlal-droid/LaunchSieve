// Executed by the installed runtime, without system Node or a developer browser.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const home = await mkdtemp(join(tmpdir(), "launchsieve-install-"));
const start = performance.now();
const app = spawn(process.execPath, ["desktop.mjs"], {
  env: {
    ...process.env,
    USERPROFILE: home,
    HOME: home,
    NODE_PATH: "",
    CHROME_PATH: "",
    PLAYWRIGHT_BROWSERS_PATH: join(home, "empty"),
  },
  stdio: ["ignore", "pipe", "inherit"],
});
const exit = once(app, "exit");
try {
  let output = "";
  app.stdout.on("data", (chunk) => {
    output += chunk;
  });
  for (let i = 0; i < 150 && !output.includes("/#"); i++) await wait(100);
  const match = output.match(/http:\/\/127\.0\.0\.1:\d+\/#\w{64}/);
  assert.ok(match, "Server did not issue a local link");
  const url = new URL(match[0]);
  const root = await fetch(url.origin);
  assert.equal(root.status, 200);
  assert.match(await root.text(), /Local workspace/);
  console.log(
    "Installed cold start to HTML (ms)",
    Math.round(performance.now() - start),
  );
  async function api(route, body = {}, secret = url.hash.slice(1)) {
    return fetch(url.origin + "/" + route, {
      method: "POST",
      headers: {
        Origin: url.origin,
        "Content-Type": "application/json",
        "X-Session": secret,
      },
      body: JSON.stringify(body),
    });
  }
  assert.equal((await api("status", {}, "wrong")).status, 403);
  assert.equal(
    (
      await api("start", {
        url: "http://127.0.0.1:9999/",
        images: false,
        limit: 1,
        authorized: true,
      })
    ).status,
    400,
  );
  const t = performance.now();
  const begin = await api("start", {
    url: "https://launchsieve.pages.dev/",
    images: true,
    limit: 1,
    authorized: true,
  });
  assert.ok(begin.ok);
  const { id } = await begin.json();
  let state;
  for (let i = 0; i < 240; i++) {
    await wait(500);
    state = await (await api("status")).json();
    if (!state.busy) break;
  }
  assert.equal(state.last, id, state.error || "Scan failed");
  const r = await (await api("result", { id })).json();
  assert.equal(r.pages[0].status, 200);
  assert.equal(r.pages[0].views.length, 2);
  assert.ok(r.pages[0].expires);
  assert.ok(!r.pages[0].issues.some((i) => i.level === "Error"));
  for (const format of ["pdf", "json", "html"]) {
    const response = await api("export", { id, format });
    assert.ok(response.ok);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.length > 100);
    if (format === "pdf") assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
  }
  console.log(
    "Installed live scan plus exports (ms)",
    Math.round(performance.now() - t),
  );
  assert.ok((await api("delete", { id })).ok);
  assert.ok((await api("shutdown")).ok);
  const timer = setTimeout(() => app.kill(), 10000);
  const [code] = await exit;
  clearTimeout(timer);
  assert.equal(code, 0);
} finally {
  if (app.exitCode === null) app.kill();
  await rm(home, { recursive: true, force: true, maxRetries: 4 });
}
