import { scan, type Report, type Finding } from "./engine.js";
import { validate, eligible } from "./net.js";
import { safePath } from "./compare.js";
import { createHash } from "node:crypto";
export type PageResult = {
  key: string;
  path: string;
  report?: Report;
  matched?: boolean;
  findings?: ReturnType<typeof changes>;
};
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
  baselineTarget?: string;
  missing?: string[];
};
export function severity(i: Finding) {
  if (i.level === "Info") return "Informational";
  if (i.level === "Error")
    return i.group === "HTTP" || i.title.endsWith("uses GET")
      ? "Critical"
      : "High";
  return ["SEO", "Visual"].includes(i.group) ? "Low" : "Medium";
}
export function reason(i: Finding) {
  const help: Record<string, string> = {
    Runtime:
      "Chromium recorded a script or console failure during page load. Blocked dependencies can contribute.",
    Links:
      "The link check observed a changed or unsuccessful HEAD response, or could not confirm the destination.",
    Layout:
      "The rendered page exceeds the viewport or lacks a device-width viewport declaration.",
    Performance:
      "A measured load exceeded the absolute or baseline threshold. The sample includes the scanner’s request queue.",
    Visual:
      "The captured pixels differ from the baseline or a required capture is unavailable. Dynamic content can change between visits.",
    HTTP: "The response or a page resource did not meet the expected HTTP or routing behavior.",
    Images: "A same-origin image completed without a decodable image.",
    Policy:
      "The response or rendered document contains a policy condition requiring review.",
    SEO: "The scanner found missing, invalid or changed search metadata or crawl directives.",
    Accessibility:
      "An automated accessibility rule flagged rendered elements or the audit did not complete.",
    Scope: "The isolation policy prevented requests from being sent.",
  };
  if (i.title.startsWith("Missing "))
    return (
      "The scanner did not find " +
      i.title.slice(8) +
      " in the " +
      (i.group === "Policy" ? "HTTP response headers." : "rendered document.")
    );
  if (i.title.startsWith("Changed "))
    return (
      "The rendered " +
      i.title.slice(8) +
      " differs from the approved baseline."
    );
  return (
    help[i.group] || "This check returned a condition that requires review."
  );
}
function identity(v: Finding) {
  let title = v.title;
  if (v.group === "Accessibility") title = title.split(" · ")[0];
  if (
    ["Runtime", "Layout", "Scope"].includes(v.group) ||
    /resource failure|H1 headings/.test(title)
  )
    title = title.replace(/\d+/g, "#");
  if (v.group === "Links") title = title.replace(/^\d+ · /, "HTTP · ");
  if (v.group === "HTTP" && /^Page returned \d+$/.test(title))
    title = "Page returned error";
  return JSON.stringify([v.group, v.device, title]);
}
const intrinsic = (v: Finding) =>
  v.group !== "Visual" &&
  !/^(Changed |New script provider|Status changed|Load time increased)/.test(
    v.title,
  );
export function changes(curr: Report, old?: Report) {
  const before = new Map(
    old?.issues.filter(intrinsic).map((i) => [identity(i), i]),
  );
  const after = new Set(curr.issues.map(identity));
  const rows = curr.issues.map((i) => {
    const prev = before.get(identity(i));
    return {
      ...i,
      cause: reason(i),
      previous: prev?.title,
      severity: severity(i),
      change: !old
        ? "Observed"
        : !prev
          ? "New"
          : prev.title !== i.title || prev.level !== i.level
            ? "Changed"
            : "Existing",
    };
  });
  if (old)
    for (const i of old.issues.filter(intrinsic)) {
      if (after.has(identity(i))) continue;
      const uncertain =
        curr.status >= 400 ||
        (i.group === "Performance" &&
          !curr.views?.some((v) => v.device === i.device && v.ms > 0)) ||
        (i.group === "Images" &&
          curr.issues.some(
            (j) =>
              j.group === "HTTP" &&
              j.device === i.device &&
              /resource failure/.test(j.title),
          )) ||
        curr.issues.length >= 150 ||
        curr.issues.some(
          (j) =>
            j.group === i.group && /incomplete|limit|unverified/i.test(j.title),
        ) ||
        (i.group === "Links" &&
          !curr.links.some(
            (l) => i.title.endsWith(" · " + l.path) && l.status < 400,
          )) ||
        i.group === "Scope" ||
        i.level === "Info" ||
        /incomplete|unverified|limit reached/i.test(i.title);
      rows.push({
        ...i,
        previous: i.title,
        severity: severity(i),
        cause: uncertain
          ? "The current run lacks comparable evidence."
          : "Previously observed on the same path and device. No longer reported in this scan.",
        change: uncertain ? "Unverified" : "Resolved",
      });
    }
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
    input.limit > 40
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
    baselineTarget: base?.target,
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
  let bytes = 0;
  for (const href of queue) {
    if (stop()) {
      batch.state = "Stopped";
      break;
    }
    if (batch.pages.length >= input.limit) {
      if (batch.state === "Complete") batch.state = "Page limit";
      break;
    }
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
    const prev = base?.pages.find((p) => p.key === key)?.report;
    item.matched = !!prev;
    if (item.report) item.findings = changes(item.report, prev);
    batch.pages.push(item);
    bytes += Buffer.byteLength(JSON.stringify(item));
    progress(
      "Checked " +
        batch.pages.length +
        " of " +
        batch.discovered +
        " discovered · " +
        batch.pages.filter((p) => !p.report).length +
        " unverified",
    );
    batch.discovered = queue.size;
    if (bytes > 35e6) {
      batch.pages.pop();
      batch.state = "Size limit";
      break;
    }
  }
  if (stop()) batch.state = "Stopped";
  if (!batch.pages.length) throw Error("No pages");
  batch.missing = base?.pages
    .filter((p) => !batch.pages.some((q) => q.key === p.key))
    .map((p) => p.path);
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
    for (const i of p.findings ?? changes(r, prev))
      body +=
        "<article><b>" +
        e([i.change, i.severity, i.group, i.device].join(" · ")) +
        "</b><h3>" +
        e(i.title) +
        "</h3>" +
        e(i.cause) +
        "<br><b>Recommendation</b> " +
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
