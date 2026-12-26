import { crawl, type Batch, reportHTML } from "./site.js";
import { writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { launch } from "./engine.js";
let stopped = false;
process.on("disconnect", () => process.exit(1));
process.on("message", async (msg: any) => {
  if (msg === "stop") {
    stopped = true;
    return;
  }
  try {
    const { input, root } = msg;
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
    const browser = await launch();
    try {
      const page = await browser.newPage({ javaScriptEnabled: false });
      await page.setContent(html);
      const pdf = await page.pdf({ format: "A4", printBackground: true });
      await writeFile(dest + ".pdf", pdf, { mode: 0o600 });
    } finally {
      await browser.close();
    }
    await writeFile(
      dest + ".meta",
      JSON.stringify({
        ...b,
        pages: b.pages.map((p) => ({
          path: p.path,
          status: p.report?.status,
          count: p.report?.issues.length,
        })),
      }),
      { mode: 0o600 },
    );
    process.exit(0);
  } catch {
    process.exit(1);
  }
});
