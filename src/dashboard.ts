import { createServer } from "node:http";
import { randomUUID, randomBytes } from "node:crypto";
import { fork, spawn, type ChildProcess } from "node:child_process";
import {
  constants,
  copyFile,
  mkdir,
  readFile,
  readdir,
  rm,
  lstat,
  statfs,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { validate } from "./net.js";
import { MAX_PAGES, coverage, changes, type Batch } from "./site.js";
const valid = (id: unknown) =>
  typeof id === "string" &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);
export async function dashboard(
  folder?: string,
  fixture?: string,
  open = true,
) {
  const root = resolve(folder || join(homedir(), ".launchsieve"), "runs");
  await mkdir(root, { recursive: true, mode: 0o700 });
  // A committed manifest is the visibility boundary. Recover only complete pending runs.
  for (const name of await readdir(root)) {
    const id = name.slice(0, -8);
    if (!name.endsWith(".pending") || !valid(id)) continue;
    try {
      const file = join(root, name);
      const st = await lstat(file);
      if (!st.isFile() || st.size > 250000 || Date.now() - st.mtimeMs < 3600000)
        continue;
      const meta = JSON.parse(await readFile(file, "utf8"));
      if (
        meta.id !== id ||
        !Array.isArray(meta.pages) ||
        meta.pages.length > 200
      )
        continue;
      const parts = await Promise.all(
        ["json", "html", "pdf"].map((ext) => lstat(join(root, id + "." + ext))),
      );
      if (parts.every((x) => x.isFile() && x.size > 0 && x.size <= 100e6)) {
        await copyFile(file, join(root, id + ".meta"), constants.COPYFILE_EXCL);
        await rm(file);
      }
    } catch {
      /* Preserve incomplete or conflicting files for manual recovery. */
    }
  }
  const key = randomBytes(32).toString("hex");
  let origin = "",
    worker: ChildProcess | undefined,
    step = "",
    error = "",
    last = "",
    next = 0,
    cancel = false,
    stopping = false;
  const read = async (file: string, max: number) => {
    const path = join(root, file),
      info = await lstat(path);
    if (!info.isFile() || info.size > max) throw Error("Invalid local file");
    return readFile(path);
  };
  async function storage() {
    let used = 0;
    for (const file of await readdir(root)) {
      if (!valid(file.split(".")[0]) || !/[.](meta|pdf|html|json)$/.test(file))
        continue;
      const info = await lstat(join(root, file)).catch(() => undefined);
      if (info?.isFile()) used += info.size;
    }
    const fs = await statfs(root);
    return used < 1024 ** 3 && fs.bavail * fs.bsize > 256 * 1024 ** 2;
  }
  const load = async (id: string): Promise<Batch> =>
    JSON.parse((await read(id + ".json", 36e6)).toString());
  const purge = async (id: string) =>
    Promise.all(
      ["json", "meta", "pdf", "html", "pending"].map((ext) =>
        rm(join(root, id + "." + ext), { force: true }),
      ),
    );
  const server = createServer(
    { maxHeaderSize: 8192, requestTimeout: 8000 },
    async (req, res) => {
      const reply = (data: unknown, status = 200) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(data));
      };
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src data:",
      );
      try {
        if ("http://" + req.headers.host !== origin) return reply({}, 403);
        if (req.method === "GET" && ["/", "/desk.js"].includes(req.url || "")) {
          const js = req.url === "/desk.js";
          const asset = await readFile(
            new URL(js ? "desk.js" : "desk.html", import.meta.url),
          );
          res.writeHead(200, {
            "Content-Type": js ? "text/javascript" : "text/html; charset=utf-8",
          });
          res.end(asset);
          return;
        }
        if (
          req.method !== "POST" ||
          req.headers.origin !== origin ||
          req.headers["x-session"] !== key ||
          req.headers["content-type"] !== "application/json"
        )
          return reply({}, 403);
        let raw = "";
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 4096) return reply({}, 413);
        }
        const data = JSON.parse(raw),
          id = data.id;
        if (req.url === "/status")
          return reply({ busy: !!worker, step, error, last, stopping });
        if (req.url === "/shutdown" && !worker) {
          reply({});
          server.close();
          return;
        }
        if (req.url === "/history") {
          const rows = [];
          for (const name of await readdir(root))
            if (name.endsWith(".meta") && valid(name.slice(0, -5)))
              try {
                const meta = JSON.parse((await read(name, 250000)).toString());
                if (
                  meta.id + ".meta" === name &&
                  Array.isArray(meta.pages) &&
                  meta.pages.length <= MAX_PAGES &&
                  typeof meta.target === "string" &&
                  Number.isFinite(Date.parse(meta.time)) &&
                  ["http:", "https:"].includes(new URL(meta.target).protocol)
                )
                  rows.push(meta);
              } catch {}
          return reply(rows.sort((a, b) => b.time.localeCompare(a.time)));
        }
        if (req.url === "/start") {
          if (worker || Date.now() < next)
            return reply({ error: "Busy. Wait a moment and retry." }, 429);
          const { url, limit, images, authorized, base } = data;
          if (
            authorized !== true ||
            typeof url !== "string" ||
            typeof images !== "boolean" ||
            !Number.isInteger(limit) ||
            limit < 1 ||
            limit > MAX_PAGES ||
            (base && !valid(base))
          )
            return reply({}, 400);
          validate(url, !!fixture);
          if (fixture && new URL(url).origin !== fixture) throw Error();
          if (data.api) {
            if (
              fixture ||
              data.apiConsent !== true ||
              typeof data.api !== "string"
            )
              return reply(
                { error: "Approve the exact public JSON endpoint separately." },
                400,
              );
            validate(data.api);
          }
          next = Date.now() + 2000;
          if (!(await storage()))
            return reply(
              {
                error:
                  "Storage limit. Export and delete old runs or free at least 256 MiB.",
              },
              507,
            );
          if (worker) return reply({ error: "Scan already running." }, 429);
          const uid = randomUUID();
          next = Date.now() + 2000;
          cancel = stopping = false;
          step = "Starting browser checks";
          error = last = "";
          const child = (worker = fork(new URL("job.js", import.meta.url), [], {
            execArgv: ["--max-old-space-size=512"],
            env: Object.fromEntries(
              Object.entries(process.env).filter(([name]) =>
                /^(PATH|SYSTEMROOT|WINDIR|TEMP|TMP|TMPDIR|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|CHROME_PATH|PLAYWRIGHT_BROWSERS_PATH|LANG|LD_LIBRARY_PATH|FONTCONFIG_PATH|XDG_CACHE_HOME|XDG_RUNTIME_DIR)$/i.test(
                  name,
                ),
              ),
            ),
            silent: true,
          }));
          child.stdout?.resume();
          child.stderr?.resume();
          const timeout = setTimeout(
            () => {
              error = "Scan worker deadline reached";
              if (child.connected) child.send("cancel", () => {});
              setTimeout(() => {
                if (worker === child) child.kill("SIGKILL");
              }, 3000).unref();
            },
            Math.min(1800000, 600000 + Math.max(0, limit - 40) * 8000),
          );
          child.on("message", (s) => {
            if (!stopping && !cancel) step = String(s);
          });
          child.on("error", () => {
            error = "Worker failed to start";
          });
          child.once("close", async (code) => {
            clearTimeout(timeout);
            if (code !== 0 || cancel) {
              await purge(uid).catch(() => {});
              if (!error)
                error = cancel
                  ? "Cancelled. Results discarded."
                  : "Could not complete the scan. Check DNS, certificate, read access and Chromium installation.";
            } else last = uid;
            step = "";
            worker = undefined;
            stopping = false;
          });
          child.send({
            root,
            input: {
              id: uid,
              api: data.api || undefined,
              apiConsent: data.apiConsent === true,
              url,
              limit,
              images,
              authorized,
              base: base || undefined,
            },
            fixture: !!fixture,
          });
          return reply({ id: uid });
        }
        if (req.url === "/stop" && worker) {
          stopping = true;
          step = "Finishing current page";
          worker.send("stop");
          return reply({});
        }
        if (req.url === "/cancel" && worker) {
          cancel = true;
          step = "Cancelling";
          const job = worker;
          job.send("cancel", () => {});
          setTimeout(() => {
            if (worker === job) job.kill("SIGKILL");
          }, 3000).unref();
          return reply({});
        }
        if (!valid(id)) return reply({}, 400);
        if (req.url === "/delete" && !worker) {
          await purge(id);
          return reply({});
        }
        if (req.url === "/visual") {
          const { index, device } = data;
          if (
            !Number.isInteger(index) ||
            index < 0 ||
            index >= MAX_PAGES ||
            !["Mobile", "Desktop"].includes(device)
          )
            return reply({}, 400);
          const view = (await load(id)).pages[index]?.report?.views.find(
            (v) => v.device === device,
          );
          if (!view?.image) return reply({}, 404);
          return reply({
            current: view.image,
            before: view.previous,
            delta: view.delta?.image,
          });
        }
        if (req.url === "/result") {
          const b = await load(id);
          const old =
            !b.baselineTarget && b.base && valid(b.base)
              ? await load(b.base).catch(() => undefined)
              : undefined;
          return reply({
            ...b,
            pages: b.pages.map((p) => {
              const r = p.report,
                prev = old?.pages.find((x) => x.key === p.key)?.report;
              return {
                path: p.path,
                coverage: coverage(r),
                status: r?.status,
                chain: r?.chain,
                issues: p.findings ?? (r ? changes(r, prev) : []),
                links: r?.links,
                scripts: r?.scripts,
                expires: r?.expires,
                blocked: r?.blocked,
                views: r?.views.map((v) => ({
                  device: v.device,
                  image: !!v.image,
                  ms: v.ms,
                  old: v.oldMs,
                  percent: v.delta?.percent,
                })),
                matched: p.matched ?? !!prev,
              };
            }),
            missing:
              b.missing ??
              old?.pages
                .filter((p) => !b.pages.some((q) => q.key === p.key))
                .map((p) => p.path),
          });
        }
        if (
          req.url === "/export" &&
          ["html", "pdf", "json"].includes(data.format)
        ) {
          const file = await read(id + "." + data.format, 100e6);
          res.writeHead(200, { "Content-Type": "application/octet-stream" });
          res.end(file);
          return;
        }
        reply({}, 404);
      } catch {
        reply(
          {
            error:
              "Invalid request or missing file. Use a public HTTPS page without credentials, query, fragment or sensitive paths.",
          },
          400,
        );
      }
    },
  );
  server.headersTimeout = 8000;
  server.keepAliveTimeout = 2000;
  server.setTimeout(12000, (socket) => socket.destroy());
  server.maxConnections = 12;
  server.on("close", () => worker?.kill("SIGKILL"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error();
  origin = "http://127.0.0.1:" + addr.port;
  const url = origin + "/#" + key;
  if (open) {
    console.log(
      "Private local dashboard (do not share)\n" +
        url +
        "\nKeep this window open. Ctrl+C to exit.",
    );
    const [cmd, ...args] =
      process.platform === "win32"
        ? ["rundll32.exe", "url.dll,FileProtocolHandler", url]
        : [process.platform === "darwin" ? "open" : "xdg-open", url];
    spawn(cmd, args, { stdio: "ignore" })
      .on("error", () => console.log("Open the printed URL manually."))
      .unref();
  }
  return { server, url };
}
