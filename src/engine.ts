import { chromium } from "playwright-core";
import { createHash } from "node:crypto";
import axe from "axe-core";
import { transport, validate, eligible } from "./net.js";
import { checkPNG, diff, safePath } from "./compare.js";
import { checkForms } from "./forms.js";
import { extras } from "./extras.js";
export type Finding = {
  level: "Error" | "Warning" | "Info";
  group: string;
  title: string;
  fix: string;
  device: string;
};
type View = {
  device: string;
  width: number;
  height: number;
  ms: number;
  image: string;
  overflow: number;
  previous?: string;
  delta?: ReturnType<typeof diff>;
  oldMs?: number;
};
export type Report = {
  schema: 1;
  apiId?: string;
  workflowId?: string;
  time: string;
  target: string;
  phase: string;
  status: number;
  chain: number[];
  expires?: string;
  views: View[];
  issues: Finding[];
  links: { path: string; status: number; chain: number[] }[];
  seo: Record<string, string>;
  baseline?: string;
  blocked: number;
  forms: number;
  scripts: string[];
  browser: string;
};
export function validateBaseline(b: Report) {
  if (
    !b ||
    b.schema !== 1 ||
    !Array.isArray(b.views) ||
    b.views.length !== 2 ||
    !Array.isArray(b.links) ||
    b.links.length > 20 ||
    !Array.isArray(b.scripts) ||
    b.scripts.length > 100 ||
    !Array.isArray(b.issues) ||
    b.issues.length > 150 ||
    !b.seo ||
    typeof b.target !== "string" ||
    !Number.isFinite(Date.parse(b.time))
  )
    throw Error("Invalid baseline");
  for (const [i, v] of b.views.entries()) {
    if (
      v.device !== ["Desktop", "Mobile"][i] ||
      !Number.isFinite(v.ms) ||
      v.ms < 0 ||
      typeof v.image !== "string"
    )
      throw Error("Invalid viewport");
    if (v.image) checkPNG(v.image);
  }
  if (
    b.links.some(
      (l) =>
        !Array.isArray(l.chain) ||
        l.chain.length > 7 ||
        !l.chain.every(Number.isInteger) ||
        !Number.isInteger(l.status) ||
        typeof l.path !== "string",
    )
  )
    throw Error("Invalid links");
}
const running = new Set<import("playwright-core").Browser>();
export async function shutdownBrowsers() {
  await Promise.allSettled([...running].map((b) => b.close()));
}
export async function launch(low = false) {
  const instance = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    chromiumSandbox: process.platform === "win32",
    proxy: { server: "http://127.0.0.1:1", bypass: "<-loopback>" },
    args: [
      "--disable-background-networking",
      "--disable-extensions",
      "--disable-sync",
      "--disable-breakpad",
      ...(low
        ? ["--renderer-process-limit=2", "--js-flags=--max-old-space-size=192"]
        : []),
      "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    ],
  });
  running.add(instance);
  instance.on("disconnected", () => running.delete(instance));
  return instance;
}
export async function scan(
  target: string,
  opt: {
    authorized: boolean;
    api?: string;
    apiConsent?: boolean;
    discover?: (href: string) => void;
    progress?: (step: string) => void;
    workflow?: string[];
    forms?: boolean;
    local?: boolean;
    baseline?: Report;
    phase?: "pre" | "post";
    screenshots?: boolean;
  },
) {
  if (opt.authorized !== true) throw Error("Owner authorization required");
  if (
    opt.workflow &&
    (!Array.isArray(opt.workflow) ||
      opt.workflow.length > 15 ||
      opt.workflow.some(
        (s) =>
          !/^(click|visible|email|text|password) [a-zA-Z][\w-]{0,63}$/.test(s),
      ))
  )
    throw Error("Invalid workflow");
  if ((opt.forms || opt.workflow) && !opt.local)
    throw Error("Form checks require a local test environment");
  if (opt.baseline) validateBaseline(opt.baseline);
  if (
    opt.api &&
    (opt.apiConsent !== true || opt.local || opt.workflow || opt.forms)
  )
    throw Error("Separate API permission required");
  const api = opt.api ? validate(opt.api) : undefined;
  const url = validate(target, !!opt.local),
    net = await transport(url, !!opt.local),
    base = opt.baseline;
  // Only a user-entered fixed JSON endpoint. No forwarded request headers, query, redirect or credentials.
  const apiNet = api ? await transport(api, false) : undefined;
  opt.progress?.("Checking response");
  const first = await net.follow(url);
  const report: Report = {
    schema: 1,
    apiId: api
      ? createHash("sha256").update(api.href).digest("hex")
      : undefined,
    workflowId: opt.workflow
      ? createHash("sha256").update(JSON.stringify(opt.workflow)).digest("hex")
      : undefined,
    target: url.origin + safePath(url.pathname),
    time: new Date().toISOString(),
    phase: opt.phase || "pre",
    status: first.code,
    chain: first.chain,
    expires: first.expires,
    views: [],
    links: [],
    issues: [],
    seo: {},
    baseline: base?.time,
    blocked: 0,
    forms: 0,
    scripts: [],
    browser: "",
  };
  function add(
    level: Finding["level"],
    group: string,
    title: string,
    fix: string,
    device = "Site",
  ) {
    if (report.issues.length < 150)
      report.issues.push({ level, group, title, fix, device });
  }
  if (first.code >= 400)
    add(
      "Error",
      "HTTP",
      "Page returned " + first.code,
      "Check the deployed route and fallback file.",
    );
  if (first.chain.length > 2)
    add(
      "Warning",
      "HTTP",
      "Multiple redirects",
      "Link directly to the final page.",
    );
  const browser = await launch(opt.screenshots === false);
  const watchdog = setTimeout(
    () => void browser.close().catch(() => {}),
    90000,
  );
  report.browser = browser.version();
  try {
    for (const [device, width, height] of [
      ["Desktop", 1440, 900],
      ["Mobile", 390, 844],
    ] as const) {
      opt.progress?.(device + " browser");
      const context = await browser.newContext({
        viewport: { width, height },
        isMobile: device === "Mobile",
        hasTouch: device === "Mobile",
        serviceWorkers: "block",
        acceptDownloads: false,
        reducedMotion: "reduce",
        locale: "en-US",
        timezoneId: "UTC",
      });
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      let apiUsed = false;
      let sealed = false;
      let js = 0,
        consoleErrors = 0,
        failed = 0,
        main = false;
      page.on("pageerror", () => js++);
      page.on("console", (m) => {
        if (m.type() === "error") consoleErrors++;
      });
      context.on("page", (p) => {
        if (p !== page) void p.close().catch(() => {});
      });
      await context.routeWebSocket("**/*", (ws) => {
        report.blocked++;
        return ws.close();
      });
      await context.route("**/*", async (route) => {
        const req = route.request(),
          u = new URL(req.url());
        try {
          if (
            !sealed &&
            !apiUsed &&
            api &&
            apiNet &&
            u.href === api.href &&
            req.method() === "GET" &&
            ["xhr", "fetch"].includes(req.resourceType()) &&
            req.frame() === page.mainFrame()
          ) {
            apiUsed = true;
            const response = await apiNet.get(api);
            if (
              response.code !== 200 ||
              response.body.length > 512000 ||
              !/^application\/json(?:;|$)/i.test(
                response.headers["content-type"] || "",
              ) ||
              (api.origin !== url.origin &&
                response.headers["access-control-allow-origin"] !== "*")
            )
              throw Error("Public JSON unavailable");
            JSON.parse(response.body.toString());
            await route.fulfill({
              status: 200,
              headers: {
                "content-type": "application/json",
                "access-control-allow-origin": "*",
                "x-content-type-options": "nosniff",
              },
              body: response.body,
            });
            return;
          }
          const nav = req.isNavigationRequest();
          if (
            sealed ||
            u.origin !== url.origin ||
            req.method() !== "GET" ||
            (nav && (main || u.href !== first.url.href)) ||
            ["xhr", "fetch", "eventsource", "ping"].includes(req.resourceType())
          ) {
            report.blocked++;
            return await route.abort();
          }
          if (nav) main = true;
          const r = nav ? first : await net.follow(u);
          if (r.code >= 400) failed++;
          const headers: Record<string, string> = {};
          for (const k of [
            "content-type",
            "content-security-policy",
            "content-encoding",
            "x-content-type-options",
            "referrer-policy",
            "content-language",
          ])
            if (typeof r.headers[k] === "string") headers[k] = r.headers[k];
          if (
            r.headers.location &&
            new URL(r.headers.location, u).origin === url.origin
          )
            headers.location = r.headers.location;
          await route.fulfill({ status: r.code, headers, body: r.body });
        } catch {
          failed++;
          await route.abort().catch(() => {});
        }
      });
      await page.goto(first.url.href, { waitUntil: "load", timeout: 30000 });
      await page.waitForTimeout(300);
      if (api && !apiUsed)
        add(
          "Info",
          "Scope",
          "Approved endpoint not observed",
          "Confirm the application makes an anonymous GET during the observation window.",
          device,
        );
      const state = await page.evaluate(() => {
        const meta = (name: string) =>
          document
            .querySelector<HTMLMetaElement>('meta[name="' + name + '"]')
            ?.content.trim() || "";
        const nav = performance.getEntriesByType(
          "navigation",
        )[0] as PerformanceNavigationTiming;
        return {
          readiness: (() => {
            const visible = (n: HTMLElement) =>
              n.getClientRects().length > 0 &&
              getComputedStyle(n).visibility === "visible" &&
              !n.closest("[hidden],[aria-hidden=true],pre,code,template");
            const anchors = Array.from(
              document.querySelectorAll<HTMLAnchorElement>("a[href]"),
            )
              .slice(0, 500)
              .filter(visible);
            let empty = 0,
              broken = 0;
            for (const a of anchors) {
              if (
                a.hasAttribute("onclick") ||
                a.hasAttribute("aria-controls") ||
                a.getAttribute("role") === "button" ||
                a.hasAttribute("download")
              )
                continue;
              const href = a.getAttribute("href")!.trim();
              if (
                !href ||
                href === "#" ||
                /^javascript:\s*void\(0\);?$/i.test(href)
              )
                empty++;
              else if (
                /^#[a-zA-Z][\w.-]*$/.test(href) &&
                !/^#top$/i.test(href) &&
                !document.getElementById(href.slice(1)) &&
                !document.getElementsByName(href.slice(1)).length
              )
                broken++;
            }
            const placeholders = Array.from(
              document.querySelectorAll<HTMLElement>("p,h1,h2,h3,button"),
            )
              .slice(0, 500)
              .filter(
                (n) =>
                  visible(n) &&
                  /^(lorem ipsum dolor sit amet\b|(?:insert (?:your )?(?:text|title) here|your headline here|todo: replace)\s*[.!]?$)/i.test(
                    n.innerText.trim(),
                  ),
              ).length;
            const buttons = Array.from(
              document.querySelectorAll<HTMLButtonElement>("button:enabled"),
            )
              .slice(0, 300)
              .filter(
                (n) =>
                  visible(n) &&
                  !n.innerText.trim() &&
                  !n.getAttribute("aria-label") &&
                  !n.getAttribute("aria-labelledby") &&
                  !n.title &&
                  !n.querySelector("img[alt],svg title"),
              ).length;
            return { empty, broken, placeholders, buttons };
          })(),
          title: document.title.trim(),
          description: meta("description"),
          robots: meta("robots"),
          viewport: meta("viewport"),
          canonical:
            document.querySelector<HTMLLinkElement>('link[rel~="canonical"]')
              ?.href || "",
          h1: document.querySelectorAll("h1").length,
          overflow: Math.max(
            0,
            document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          ),
          ms: Math.round(nav.loadEventEnd - nav.startTime),
          links: Array.from(document.links, (a) => a.href).slice(0, 500),
          missing: Array.from(document.images)
            .filter(
              (i) =>
                i.complete &&
                !i.naturalWidth &&
                i.currentSrc &&
                new URL(i.currentSrc).origin === location.origin,
            )
            .slice(0, 15)
            .map((i) => new URL(i.currentSrc).pathname),
          forms: document.forms.length,
          scripts: Array.from(document.scripts, (s) => s.src)
            .filter(Boolean)
            .slice(0, 100),
          insecure:
            location.protocol === "https:" &&
            Array.from(
              document.querySelectorAll(
                "img,script,iframe,video,audio,source,link[rel=stylesheet]",
              ),
            ).some((e) =>
              /^http:/i.test(
                e.getAttribute("src") || e.getAttribute("href") || "",
              ),
            ),
        };
      });
      if (
        ![state.ms, state.overflow, state.forms, state.h1].every(
          (n) => Number.isFinite(n) && n >= 0,
        ) ||
        !Array.isArray(state.links) ||
        state.links.length > 500 ||
        !Array.isArray(state.scripts) ||
        state.scripts.length > 100 ||
        !Array.isArray(state.missing) ||
        state.missing.length > 15
      )
        throw Error("Invalid page metrics");
      for (const [key, label, fix] of [
        [
          "empty",
          "possible placeholder links",
          "Replace empty destinations with real URLs or semantic buttons. Check delegated handlers first.",
        ],
        [
          "broken",
          "fragment targets not found",
          "Match each fragment with a rendered ID. Verify any lazy-loaded sections.",
        ],
        [
          "placeholders",
          "possible unfinished text blocks",
          "Replace sample copy or confirm the text is intentional.",
        ],
        [
          "buttons",
          "buttons without obvious labels",
          "Confirm the accessible name and add visible text or an accessible label.",
        ],
      ] as const)
        if (state.readiness[key])
          add(
            "Warning",
            "Readiness",
            state.readiness[key] + " " + label,
            fix,
            device,
          );
      if (device === "Mobile")
        for (const href of state.links) {
          try {
            const entry = new URL(href);
            entry.hash = "";
            if (eligible(entry) && entry.origin === url.origin)
              opt.discover?.(entry.href);
          } catch {}
        }
      for (const path of state.missing)
        add(
          "Error",
          "Images",
          "Image failed · " + safePath(path),
          "Check the image response, MIME type and deployed filename.",
          device,
        );
      if (state.ms > 3000)
        add(
          "Warning",
          "Performance",
          "Load exceeded 3 s",
          "Repeat without interception and inspect blocking assets.",
          device,
        );
      if (js)
        add(
          "Error",
          "Runtime",
          js + " uncaught JavaScript error(s)",
          "Reproduce with DevTools and fix the first uncaught exception.",
          device,
        );
      if (consoleErrors)
        add(
          "Warning",
          "Runtime",
          consoleErrors + " browser console error(s)",
          "Check DevTools, including resources blocked by scan policy.",
          device,
        );
      if (failed)
        add(
          "Warning",
          "HTTP",
          failed + " document or resource failure(s)",
          "Inspect missing assets or resource limits.",
          device,
        );
      if (
        state.overflow ||
        (device === "Mobile" &&
          !/width\s*=\s*device-width/i.test(state.viewport))
      )
        add(
          "Error",
          "Layout",
          "Viewport or overflow issue (" + state.overflow + "px)",
          "Set width=device-width and remove fixed minimum widths.",
          device,
        );
      const view: View = {
        device,
        width,
        height,
        ms: state.ms,
        overflow: state.overflow,
        image: "",
      };
      if (opt.screenshots !== false)
        view.image = (
          await page.screenshot({
            animations: "disabled",
            mask: [
              page.locator(
                "input,textarea,[contenteditable=true],[data-private]",
              ),
            ],
          })
        ).toString("base64");
      const prev = base?.views.find((v) => v.device === device);
      if (prev) {
        view.oldMs = prev.ms;
        if (prev.ms > 0 && state.ms > prev.ms * 1.3 + 250)
          add(
            "Warning",
            "Performance",
            "Load time increased",
            "Repeat under the same conditions and inspect blocking assets.",
            device,
          );
        if (prev.image && view.image) {
          view.previous = prev.image;
          view.delta = diff(prev.image, view.image);
          if (view.delta.percent > 0.5)
            add(
              "Warning",
              "Visual",
              view.delta.percent + "% of pixels changed",
              "Compare before and after. Approve only intended changes.",
              device,
            );
        } else
          add(
            "Info",
            "Visual",
            "Comparison unavailable",
            "Enable screenshots on both runs.",
            device,
          );
      }
      report.views.push(view);
      if (device === "Desktop") {
        const hash = (s: string) =>
          s ? createHash("sha256").update(s).digest("hex") : "";
        report.seo = {
          title: hash(state.title),
          description: hash(state.description),
          canonical: hash(state.canonical.replace(url.origin, "")),
          robots: hash(state.robots),
          h1: String(state.h1),
        };
        for (const field of ["title", "description", "canonical"] as const)
          if (!state[field])
            add(
              "Warning",
              "SEO",
              "Missing " + field,
              "Provide a unique " + field + " in the document head.",
            );
        if (state.h1 !== 1)
          add(
            "Warning",
            "SEO",
            state.h1 + " H1 headings",
            "Use one descriptive main heading.",
          );
        if (/noindex/i.test(state.robots))
          add(
            "Warning",
            "SEO",
            "Indexing disabled",
            "Confirm this is intentional for this environment.",
          );
        if (base)
          for (const k in report.seo)
            if (report.seo[k] !== base.seo[k])
              add(
                "Warning",
                "SEO",
                "Changed " + k,
                "Review the rendered " + k + " against the approved version.",
              );
        report.forms = state.forms;
        if (opt.forms) await checkForms(page, add);
        opt.progress?.("Metadata and links");
        await extras({
          discover: opt.discover,
          first,
          net,
          state,
          report,
          add,
        });
        const paths = new Set<string>();
        for (const href of state.links) {
          try {
            const u = new URL(href);
            u.hash = "";
            if (
              eligible(u) &&
              u.origin === url.origin &&
              u.protocol === url.protocol &&
              !u.search &&
              !u.username &&
              !u.password &&
              u.pathname !== first.url.pathname &&
              !/logout|signout|delete|unsubscribe|remove|confirm|activate|reset/i.test(
                u.pathname,
              )
            )
              paths.add(u.pathname);
          } catch {}
        }
        for (const path of [...paths].slice(20, 500))
          opt.discover?.(new URL(path, url).href);
        if (paths.size > 20)
          add(
            "Info",
            "Links",
            "Link limit reached",
            "Check remaining routes in separate scans.",
          );
        for (const path of [...paths].slice(0, 20)) {
          try {
            const link = new URL(path, url);
            let res = await net.follow(link, "HEAD");
            if ([403, 404, 405, 410, 501].includes(res.code))
              res = await net.follow(link, "GET");
            if (
              res.code < 400 &&
              /text\/html/i.test(res.headers["content-type"] || "")
            )
              opt.discover?.(link.href);
            report.links.push({
              path: safePath(path),
              status: res.code,
              chain: res.chain,
            });
            if (res.code >= 400)
              add(
                [404, 410].includes(res.code) ? "Error" : "Warning",
                "Links",
                res.code + " · " + safePath(path),
                "Verify the destination and update its href. Some servers reject HEAD.",
              );
          } catch {
            add(
              "Warning",
              "Links",
              "Unverified " + safePath(path),
              "Review redirects, timeouts and origin restrictions.",
            );
          }
        }
      }
      try {
        await page.evaluate(axe.source);
        const violations = await page.evaluate(async () => {
          const result = await (window as any).axe.run({
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
          });
          return result.violations.map((v: any) => ({
            id: v.id,
            help: v.help,
            n: v.nodes.length,
            impact: v.impact,
          }));
        });
        for (const v of violations)
          add(
            v.impact === "critical" ? "Error" : "Warning",
            "Accessibility",
            v.id + " · " + v.n + " affected",
            v.help,
            device,
          );
      } catch {
        add(
          "Warning",
          "Accessibility",
          "Audit incomplete",
          "Check CSP and run axe manually.",
          device,
        );
      }
      if (opt.workflow) {
        sealed = true;
        for (const [i, line] of opt.workflow.entries()) {
          const [action, id] = line.split(" ");
          const loc = page.locator("#" + id);
          try {
            if (action === "click") await loc.click({ timeout: 1500 });
            else if (
              action === "email" ||
              action === "text" ||
              action === "password"
            )
              await loc.fill(
                action === "email"
                  ? "qa@example.invalid"
                  : action === "password"
                    ? "Synthetic!42"
                    : "QA sample",
                { timeout: 1500 },
              );
            else await loc.waitFor({ state: "visible", timeout: 1500 });
            add(
              "Info",
              "Workflow",
              "Step " + (i + 1) + " passed",
              "Local DOM only. Network blocked.",
              device,
            );
          } catch {
            add(
              "Error",
              "Workflow",
              "Step " + (i + 1) + " failed",
              "Verify the control ID, visibility and preceding steps.",
              device,
            );
            break;
          }
        }
      }
      await context.close();
    }
    if (base) {
      if (base.workflowId && base.workflowId === report.workflowId) {
        for (const step of report.issues.filter(
          (i) => i.group === "Workflow" && i.level === "Error",
        )) {
          if (
            base.issues.some(
              (i) =>
                i.group === "Workflow" &&
                i.device === step.device &&
                i.title === step.title.replace(/failed$/, "passed"),
            )
          )
            add(
              "Error",
              "Regression",
              "Workflow regression · " + step.title,
              "Repeat the identical local recipe and inspect the first failing step.",
              step.device,
            );
        }
      }
      for (const item of report.links) {
        const old = base.links.find((l) => l.path === item.path);
        if (
          old &&
          old.status === item.status &&
          old.chain.join() !== item.chain.join()
        )
          add(
            "Warning",
            "Links",
            "Changed redirect chain · " + item.path,
            "Compare response codes " +
              old.chain.join(" → ") +
              " with " +
              item.chain.join(" → ") +
              ". Verify intended redirects.",
          );
        if (old && old.status !== item.status)
          add(
            "Warning",
            "Links",
            "Status changed · " + item.path,
            old.status + " → " + item.status + ". Check deployment routing.",
          );
      }
      for (const host of report.scripts)
        if (!base.scripts.includes(host))
          add(
            "Warning",
            "Policy",
            "New script provider · " + host,
            "Review ownership and privacy before shipping.",
          );
    }
    if (report.blocked)
      add(
        "Info",
        "Scope",
        report.blocked + " requests blocked",
        "Third-party resources, dynamic requests and additional navigation are isolated. Check interactive flows separately.",
      );
    return report;
  } finally {
    clearTimeout(watchdog);
    await browser.close();
  }
}
