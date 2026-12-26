import { fileURLToPath } from "node:url";
import { dashboard } from "./build/dashboard.js";
process.env.CHROME_PATH = fileURLToPath(
  new URL("./browser/chrome.exe", import.meta.url),
);
await dashboard();
