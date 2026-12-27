#!/usr/bin/env node
import { scan, launch, type Report } from "./engine.js";
import { readFile, mkdir, writeFile, readdir, stat } from "node:fs/promises";
import { parseArgs } from "node:util";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { dashboard } from "./dashboard.js";

export async function html(data: Report) {
  const shell = await readFile(new URL("index.html", import.meta.url), "utf8");
  const json = JSON.stringify(data)
    .replaceAll("<", "\\u003c")
    .replaceAll("&", "\\u0026");
  return shell.replace(
    "<!--REPORT-->",
    () => '<script type="application/json" id="payload">' + json + "</script>",
  );
}
async function main() {
  const {
    values: v,
    positionals: [command, url],
  } = parseArgs({
    allowPositionals: true,
    options: {
      workflow: { type: "string" },
      forms: { type: "boolean" },
      authorized: { type: "boolean" },
      local: { type: "boolean" },
      baseline: { type: "string" },
      phase: { type: "string" },
      out: { type: "string" },
      pdf: { type: "boolean" },
      "no-images": { type: "boolean" },
      "fail-on": { type: "string" },
      config: { type: "string" },
    },
  });
  if (command === "dashboard") {
    await dashboard(v.out);
    return;
  }
  const root = resolve(v.out || ".launchsieve");
  if (command === "history") {
    for (const f of (await readdir(root)).sort().reverse())
      if (/^20.*Z$/.test(f)) console.log(f);
    return;
  }
  if (command !== "scan") {
    console.log(
      "launchsieve scan URL --authorized [--local] [--forms] [--phase pre|post] [--baseline path/report.json] [--pdf] [--no-images] [--out folder] [--config file.json] [--fail-on error|warning|never]\nlaunchsieve history [--out folder]\nlaunchsieve dashboard",
    );
    return;
  }
  if (!url || !v.authorized) throw Error("URL and --authorized required");
  for (const file of [v.config, v.workflow, v.baseline]) {
    if (!file) continue;
    const info = await stat(file);
    if (!info.isFile() || info.size > (file === v.baseline ? 40e6 : 16384))
      throw Error("Unsupported input");
  }
  const cfg = v.config ? JSON.parse(await readFile(v.config, "utf8")) : {};
  if (
    Object.keys(cfg).some(
      (k) => !["phase", "failOn", "screenshots"].includes(k),
    ) ||
    ("screenshots" in cfg && typeof cfg.screenshots !== "boolean")
  )
    throw Error("Invalid config");
  const phase = v.phase ?? cfg.phase ?? "pre",
    gate = v["fail-on"] ?? cfg.failOn ?? "error";
  if (
    !["pre", "post"].includes(phase) ||
    !["error", "warning", "never"].includes(gate)
  )
    throw Error("Invalid phase or gate");
  if (v.baseline && (await stat(v.baseline)).size > 40e6)
    throw Error("Baseline too large");
  const baseline = v.baseline
    ? JSON.parse(await readFile(v.baseline, "utf8"))
    : undefined;
  const r = await scan(url, {
    authorized: true,
    phase,
    local: v.local,
    workflow: v.workflow
      ? JSON.parse(await readFile(v.workflow, "utf8"))
      : undefined,
    forms: v.forms,
    baseline,
    screenshots: !v["no-images"] && cfg.screenshots !== false,
  });
  const dir = join(root, r.time.replaceAll(":", "-"));
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const pagePath = join(dir, "report.html");
  await writeFile(join(dir, "report.json"), JSON.stringify(r), { mode: 0o600 });
  await writeFile(pagePath, await html(r), { mode: 0o600 });
  if (v.pdf) {
    const b = await launch();
    try {
      const p = await b.newPage();
      await p.goto(pathToFileURL(pagePath).href);
      await p.locator("#target").waitFor({ timeout: 5000 });
      await p.evaluate(() =>
        document.querySelectorAll("details").forEach((d) => (d.open = true)),
      );
      await p.pdf({
        path: join(dir, "report.pdf"),
        format: "A4",
        printBackground: true,
      });
    } finally {
      await b.close();
    }
  }
  const errors = r.issues.filter((i) => i.level === "Error").length,
    warnings = r.issues.filter((i) => i.level === "Warning").length;
  console.log(
    r.status +
      " HTTP | " +
      errors +
      " errors | " +
      warnings +
      " warnings\n" +
      pagePath,
  );
  if (gate !== "never" && (errors || (gate === "warning" && warnings)))
    process.exitCode = 1;
}
main().catch((e) => {
  console.error(
    "Scan failed. Check authorization, HTTPS, configuration, baseline and browser installation.",
    e.code?.match?.(/^[A-Z_]+$/)?.[0] || "",
  );
  process.exitCode = 2;
});
