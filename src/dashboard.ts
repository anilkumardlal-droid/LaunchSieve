import { createServer } from "node:http";
import { randomUUID, randomBytes } from "node:crypto";
import { fork, spawn, type ChildProcess } from "node:child_process";
import { mkdir, readFile, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { validate } from "./net.js";
import { MAX_PAGES, changes, type Batch } from "./site.js";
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
  const key = randomBytes(32).toString("hex");
  let origin = "",
    worker: ChildProcess | undefined,
    step = "",
    error = "",
    last = "",
    next = 0,
    cancel = false,
    stopping = false;
  const load = async (id: string): Promise<Batch> =>
    JSON.parse(await readFile(join(root, id + ".json"), "utf8"));
  const purge = async (id: string) =>
    Promise.all(
      ["json", "meta", "pdf", "html"].map((ext) =>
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
                rows.push(JSON.parse(await readFile(join(root, name), "utf8")));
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
          const uid = randomUUID();
          next = Date.now() + 2000;
          cancel = stopping = false;
          step = "Starting browser checks";
          error = last = "";
          const child = (worker = fork(new URL("job.js", import.meta.url), [], {
            execArgv: ["--max-old-space-size=512"],
            silent: true,
          }));
          child.stdout?.resume();
          child.stderr?.resume();
          const timeout = setTimeout(
            () => {
              error = "Scan worker deadline reached";
              child.kill("SIGKILL");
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
          worker.kill("SIGKILL");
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
          const file = await readFile(join(root, id + "." + data.format));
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
