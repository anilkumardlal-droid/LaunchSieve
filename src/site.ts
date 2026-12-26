import { scan, type Report, type Finding } from "./engine.js";
import { validate, eligible } from "./net.js";
import { safePath } from "./compare.js";
import { createHash } from "node:crypto";
export type PageResult = { key: string; path: string; report?: Report };
export type Batch = {
  id: string;
  target: string;
  time: string;
  limit: number;
  discovered: number;
  images: boolean;
  pages: PageResult[];
  state: string;
  base?: string;
};
export function severity(i: Finding) {
  if (i.level === "Info") return "Informational";
  if (i.level === "Error")
    return i.group === "HTTP" || i.title.endsWith("uses GET")
      ? "Critical"
      : "High";
  return ["SEO", "Visual"].includes(i.group) ? "Low" : "Medium";
}
const identity = (v: Finding) => JSON.stringify([v.group, v.device, v.title]);
const intrinsic = (v: Finding) =>
  v.group !== "Visual" &&
  !/^(Changed |New script provider|Status changed|Load time increased)/.test(
    v.title,
  );
export function changes(curr: Report, old?: Report) {
  const before = new Set(old?.issues.filter(intrinsic).map(identity)),
    after = new Set(curr.issues.map(identity));
  const rows = curr.issues.map((i) => ({
    ...i,
    severity: severity(i),
    change: old ? (before.has(identity(i)) ? "Existing" : "New") : "Observed",
  }));
  if (old)
    for (const i of old.issues.filter(intrinsic))
      if (!after.has(identity(i)))
        rows.push({
          ...i,
          severity: severity(i),
          change:
            curr.status >= 400 ||
            curr.issues.length >= 150 ||
            curr.issues.some(
              (j) =>
                j.group === i.group &&
                /incomplete|limit|unverified/i.test(j.title),
            )
              ? "Unverified"
              : "Resolved",
        });
  return rows;
}
export async function crawl(
  input: {
    url: string;
    limit: number;
    images: boolean;
    authorized: boolean;
    id: string;
  },
  progress: (step: string) => void,
  stop: () => boolean,
  base?: Batch,
  local = false,
) {
  if (
    !input.authorized ||
    !Number.isInteger(input.limit) ||
    input.limit < 1 ||
    input.limit > 12
  )
    throw Error("Invalid scan");
  const start = validate(input.url, local),
    queue = new Set([start.href]);
  const batch: Batch = {
    id: input.id,
    target: start.origin + safePath(start.pathname),
    time: new Date().toISOString(),
    limit: input.limit,
    images: input.images,
    discovered: 1,
    state: "Complete",
    pages: [],
    base: base?.id,
  };
  const discover = (s: string) => {
    try {
      const u = new URL(s);
      if (
        queue.size < 250 &&
        u.origin === start.origin &&
        eligible(u) &&
        !/[.](pdf|zip|css|js|jpg|png|gif|svg|mp4|xml|json|webp|exe|woff2?)$/i.test(
          u.pathname,
        )
      )
        queue.add(u.href);
    } catch {}
  };
  for (const href of queue) {
    if (stop()) {
      batch.state = "Stopped";
      break;
    }
    if (batch.pages.length >= input.limit) break;
    const path = new URL(href).pathname,
      key = createHash("sha256").update(path).digest("hex");
    const item: PageResult = { path: safePath(path), key };
    const tell = (s: string) =>
      progress(
        "Page " +
          (batch.pages.length + 1) +
          " / " +
          input.limit +
          " · " +
          item.path +
          " · " +
          s,
      );
    try {
      item.report = await scan(href, {
        authorized: true,
        local,
        discover,
        progress: tell,
        screenshots: input.images,
        phase: base ? "post" : "pre",
        baseline: base?.pages.find((p) => p.key === key)?.report,
      });
    } catch {
      batch.state = "Partial";
    }
    batch.pages.push(item);
    batch.discovered = queue.size;
    if (JSON.stringify(batch).length > 35e6) {
      batch.pages.pop();
      batch.state = "Size limit";
      break;
    }
  }
  if (stop()) batch.state = "Stopped";
  if (!batch.pages.length) throw Error("No pages");
  return batch;
}
export function reportHTML(b: Batch, base?: Batch) {
  const e = (s: unknown) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const img = (data?: string) =>
    data && /^[A-Za-z0-9+/]+=*$/.test(data)
      ? '<img alt="Viewport capture" src="data:image/png;base64,' + data + '">'
      : "";
  let body =
    "<h1>LaunchSieve</h1><h2>" +
    e(b.target) +
    "</h2>" +
    e(b.time) +
    " · " +
    e(b.state) +
    " · " +
    b.pages.length +
    " attempted / " +
    b.discovered +
    " discovered";
  if (base)
    body +=
      "<p>Compared with " + e(base.target) + " · " + e(base.time) + "</p>";
  body +=
    "<p>Coverage is limited to sampled pages. Resolved means no longer observed on the same path. Check changes manually. Load samples include network throttling.</p>";
  for (const p of b.pages) {
    const r = p.report,
      prev = base?.pages.find((x) => x.key === p.key)?.report;
    body += "<h2>" + e(p.path) + "</h2>";
    if (!r) {
      body +=
        "<p>Not verified. Check HTTPS, DNS, site access and browser installation.</p>";
      continue;
    }
    body +=
      "<p>HTTP " +
      e(r.chain.join(" → ")) +
      " · " +
      e(r.browser) +
      " · TLS expiry " +
      e(r.expires || "unavailable") +
      " · " +
      r.blocked +
      " blocked · external scripts " +
      e(r.scripts.join(", ") || "none detected") +
      "</p>";
    if (base && !prev) body += "<p>No matching baseline path</p>";
    for (const i of changes(r, prev))
      body +=
        "<article><b>" +
        e([i.change, i.severity, i.group, i.device].join(" · ")) +
        "</b><h3>" +
        e(i.title) +
        "</h3>" +
        e(i.fix) +
        "</article>";
    for (const l of r.links)
      body += "<div>" + e(l.path) + " · " + e(l.chain.join(" → ")) + "</div>";
    for (const v of r.views)
      body +=
        "<h3>" +
        e(v.device) +
        " · " +
        (v.oldMs != null ? e(v.oldMs) + " → " : "") +
        e(v.ms) +
        " ms " +
        (v.delta
          ? " · " +
            e(v.delta.percent) +
            "% changed · before / current / difference"
          : "") +
        "</h3>" +
        img(v.previous) +
        img(v.image) +
        img(v.delta?.image);
  }
  for (const p of base?.pages || [])
    if (!b.pages.some((x) => x.key === p.key))
      body += "<p>Not revisited · " + e(p.path) + "</p>";
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';img-src data:"><title>LaunchSieve report</title><style>body{font:16px/1.5 system-ui;color:#182846;max-width:1050px;margin:4% auto;padding:16px;overflow-wrap:anywhere}article{border-top:1px solid #ccd6e5;padding:12px 0;break-inside:avoid}b{color:#006455}h3{margin:6px 0}img{max-width:31%;vertical-align:top;margin:1%}h2{margin-top:32px}</style><body>${body}</body></html>`;
}
