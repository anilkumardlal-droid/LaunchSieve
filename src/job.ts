import { crawl, type Batch, reportHTML } from "./site.js";
import { writeFile, readFile, lstat, rename } from "node:fs/promises";
import { join } from "node:path";
import { launch, shutdownBrowsers } from "./engine.js";
let stopped = false;
const abort = async () => {
  stopped = true;
  await shutdownBrowsers();
  process.exit(1);
};
process.on("disconnect", abort);
process.on("message", async (msg: any) => {
  if (msg === "cancel") return abort();
  if (msg === "stop") {
    stopped = true;
    return;
  }
  try {
    const { input, root } = msg;
    if (input.base) {
      const file = await lstat(join(root, input.base + ".json"));
      if (!file.isFile() || file.size > 36e6) throw Error("Invalid baseline");
    }
    const base: Batch | undefined = input.base
      ? JSON.parse(await readFile(join(root, input.base + ".json"), "utf8"))
      : undefined;
    const send = (step: string) => process.send?.(step);
    const b = await crawl(
      input,
      send,
      () => stopped,
      base,
      msg.fixture === true,
    );
    if (!b.pages.some((p) => p.report)) throw Error();
    send("Building exports");
    const dest = join(root, input.id);
    await writeFile(dest + ".json", JSON.stringify(b), { mode: 0o600 });
    const html = reportHTML(b, base);
    await writeFile(dest + ".html", html, { mode: 0o600 });
    const browser = await launch(!input.images);
    try {
      const page = await browser.newPage({ javaScriptEnabled: false });
      await page.route("**/*", (r) => r.abort());
      await page.setContent(html);
      const pdf = await page.pdf({ format: "A4", printBackground: true });
      await writeFile(dest + ".pdf", pdf, { mode: 0o600 });
    } finally {
      await browser.close();
    }
    await writeFile(
      dest + ".pending",
      JSON.stringify({
        ...b,
        diagnostics: {
          version: 1,
          durationMs: Math.max(0, Date.now() - Date.parse(b.time)),
          attempted: b.pages.length,
          failed: b.pages.filter((p) => !p.report || p.report.status >= 400)
            .length,
          blocked: b.pages.reduce((n, p) => n + (p.report?.blocked || 0), 0),
          state: b.state,
        },
        pages: b.pages.map((p) => ({
          path: p.path,
          status: p.report?.status,
          count: p.report?.issues.length,
        })),
      }),
      { mode: 0o600 },
    );
    await rename(dest + ".pending", dest + ".meta");
    process.exit(0);
  } catch {
    process.exit(1);
  }
});
