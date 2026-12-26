import { chromium } from "playwright-core";
import { writeFile } from "node:fs/promises";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  chromiumSandbox: true,
});
try {
  const p = await browser.newPage();
  await p.goto("chrome://credits/");
  const text = await p.locator("body").textContent();
  if (!text || text.length < 1000)
    throw Error("Chromium license notices missing");
  await writeFile("windows/payload/Chromium-credits.txt", text);
  console.log("Bundling Chromium", browser.version());
} finally {
  await browser.close();
}
