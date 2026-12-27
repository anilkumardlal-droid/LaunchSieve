import { scan, type Report, type Finding } from "./engine.js";
import { validate, eligible } from "./net.js";
import { safePath } from "./compare.js";
import { createHash } from "node:crypto";
export const MAX_PAGES = 200;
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
export function coverage(r?: Report) {
  if (!r || r.status >= 400 || r.status < 200) return "Failed";
  if (
    r.status >= 300 ||
    r.blocked ||
    r.issues.length >= 150 ||
    r.issues.some((i) =>
      /incomplete|limit reached|unverified|not observed|resource failure|unavailable|unreadable/i.test(
        i.title,
      ),
    )
  )
    return "Unverified";
  return "Checked";
}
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
    Readiness:
      "A visible control or text matches a common unfinished pattern. Confirm intended behavior manually.",
    Workflow:
      "A local workflow step was evaluated with network requests blocked.",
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
    ["Runtime", "Layout", "Scope", "Readiness"].includes(v.group) ||
    /resource failure|H1 headings/.test(title)
  )
    title = title.replace(/\d+/g, "#");
  if (v.group === "Links") title = title.replace(/^\d+ · /, "HTTP · ");
  if (v.group === "HTTP" && /^Page returned \d+$/.test(title))
    title = "Page returned error";
  return JSON.stringify([v.group, v.device, title]);
}
const intrinsic = (v: Finding) =>
  v.group !== "Regression" &&
  v.group !== "Visual" &&
  !(v.group === "Workflow" && v.level === "Info") &&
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
      change:
        !old ||
        (i.group === "Workflow" &&
          (i.level === "Info" ||
            !curr.workflowId ||
            old.workflowId !== curr.workflowId))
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
        curr.status < 200 ||
        curr.status >= 300 ||
        old.apiId !== curr.apiId ||
        ([
          "Runtime",
          "Images",
          "Readiness",
          "Layout",
          "Accessibility",
          "Performance",
          "SEO",
          "Workflow",
        ].includes(i.group) &&
          (curr.blocked > 0 ||
            curr.issues.some((j) =>
              /resource failure|Approved endpoint not observed|uncaught JavaScript/.test(
                j.title,
              ),
            ))) ||
        (i.group === "Links" && /\[(id|private)\]/.test(i.title)) ||
        (i.group === "Workflow" &&
          (!old.workflowId ||
            old.workflowId !== curr.workflowId ||
            !curr.issues.some(
              (j) =>
                j.device === i.device &&
                j.group === "Workflow" &&
                j.title === i.title.replace(/failed$/, "passed"),
            ))) ||
        (curr.blocked > 0 &&
          ["Runtime", "Images", "Readiness", "Layout"].includes(i.group)) ||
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
            (l) =>
              i.title.endsWith(" · " + l.path) &&
              l.status >= 200 &&
              l.status < 300,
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
    api?: string;
    apiConsent?: boolean;
  },
  progress: (step: string) => void,
  stop: () => boolean,
  base?: Batch,
  local = false,
) {
  if (
    input.authorized !== true ||
    typeof input.images !== "boolean" ||
    !Number.isInteger(input.limit) ||
    input.limit < 1 ||
    input.limit > MAX_PAGES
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
        u.origin === start.origin &&
        eligible(u) &&
        !/[.](pdf|zip|css|js|jpg|png|gif|svg|mp4|xml|json|webp|exe|woff2?)$/i.test(
          u.pathname,
        )
      ) {
        if (queue.size < 1000) queue.add(u.href);
        else if (!queue.has(u.href) && batch.state === "Complete")
          batch.state = "Discovery limit";
      }
    } catch {}
  };
  const deadline =
    Date.now() +
    Math.min(25 * 60000, 480000 + Math.max(0, input.limit - 40) * 8000);
  let bytes = 0;
  for (const href of queue) {
    if (Date.now() >= deadline) {
      batch.state = "Time limit";
      break;
    }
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
        api: input.api,
        apiConsent: input.apiConsent,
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
    batch.discovered = queue.size;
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
  const esc = (s: unknown) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const date = (t: string) =>
    Number.isFinite(Date.parse(t))
      ? new Date(t).toISOString().slice(0, 16).replace("T", " ") + " UTC"
      : "Date unavailable";
  const pages = b.pages.map((p) => {
    const previous = base?.pages.find((q) => q.key === p.key)?.report;
    return {
      ...p,
      findings: p.findings ?? (p.report ? changes(p.report, previous) : []),
    };
  });
  const verified = pages.filter((p) => p.report);
  const all = pages.flatMap((p) =>
    p.findings.map((i) => ({ ...i, path: p.path })),
  );
  const active = all.filter(
    (i) => !["Resolved", "Unverified"].includes(i.change) && i.level !== "Info",
  );
  const urgent = active.filter((i) =>
    ["Critical", "High"].includes(i.severity),
  );
  const uncertain = all.filter((i) => i.change === "Unverified");
  const missing =
    b.missing ??
    base?.pages
      .filter((p) => !pages.some((q) => q.key === p.key))
      .map((p) => p.path) ??
    [];
  const partial =
    pages.some((p) => coverage(p.report) !== "Checked") ||
    b.state !== "Complete" ||
    verified.length !== b.discovered ||
    missing.length ||
    uncertain.length ||
    !verified.length;
  const metrics = (items: [string, number][]) =>
    '<div class="metrics">' +
    items
      .map(
        ([name, count]) =>
          "<div><strong>" + count + "</strong>" + name + "</div>",
      )
      .join("") +
    "</div>";
  const image = (s: string | undefined, name: string) =>
    s && /^[A-Za-z0-9+/]+=*$/.test(s)
      ? "<figure><figcaption>" +
        name +
        '</figcaption><img alt="' +
        name +
        '" src="data:image/png;base64,' +
        s +
        '"></figure>'
      : "";
  const shots = (r: Report) => {
    if (!r.views.some((v) => v.image))
      return "<p>Screenshot evidence unavailable for this run.</p>";
    if (r.views.some((v) => v.previous))
      return r.views
        .map(
          (v) =>
            `<div class="shots"><h3>${esc(v.device)} · ${v.delta ? esc(v.delta.percent) + "% pixels changed" : "No pixel comparison"}</h3><div class="gallery">${image(v.previous, "Before")}${image(v.image, "Current")}${image(v.delta?.image, "Pixel difference")}</div></div>`,
        )
        .join("");
    return (
      '<div class="gallery single">' +
      r.views
        .map((v) =>
          image(
            v.image,
            esc(v.device) + " · " + esc(v.width) + " × " + esc(v.height),
          ),
        )
        .join("") +
      "</div>"
    );
  };
  const headline = urgent.length
    ? "Investigate high-priority findings"
    : partial
      ? "Review coverage gaps"
      : active.length
        ? "Review the flagged items"
        : "No actionable findings in this sample";
  const next = urgent[0] ?? active[0];
  const heading = b.base ? "Deployment comparison" : "Website quality review";
  const body = `<header><b>◈ &nbsp; LaunchSieve</b><span>${date(b.time)}</span></header>
 <main><small>01 &nbsp; / &nbsp; SUMMARY</small><h1>${heading}</h1><p class="target">${esc(b.target)}</p>
 ${b.base ? "<p>Baseline · " + esc(b.baselineTarget || base?.target || "Unavailable") + (base ? " · " + date(base.time) : "") + "</p>" : ""}
 ${metrics([
   ["Pages rendered", verified.length],
   ["High or critical", urgent.length],
   ["Other actions", active.length - urgent.length],
   ["Unverified findings", uncertain.length],
 ])}
 <aside><h2>${headline}</h2>${next ? esc(next.path) + " · " + esc(next.title) + "<br>" + esc(next.fix) : partial ? "Check incomplete or unmatched routes before deciding whether to release." : "Manually check navigation, forms and the main user journey before release."}</aside>
 ${b.base ? metrics(["New", "Changed", "Existing", "Resolved"].map((name) => [name, all.filter((i) => i.change === name && i.level !== "Info").length])) : ""}
 <h2>Coverage</h2><p>${esc(b.state)} · ${pages.length} attempted / ${esc(b.discovered)} discovered · limit ${esc(b.limit)} · ${pages.reduce((n, p) => n + (Number(p.report?.blocked) || 0), 0)} requests blocked by policy</p><p>Failed: ${pages.filter((p) => coverage(p.report) === "Failed").length} · Skipped routes: ${Math.max(0, (b.discovered || 0) - pages.length)} · Unverified: ${pages.filter((p) => coverage(p.report) === "Unverified").length}</p>
 ${missing.length ? "<p>Not revisited · " + missing.map(esc).join(", ") + "</p>" : ""}
 <p class="note">Automated, anonymous Chromium checks on sampled routes only. Timing includes request throttling. Dynamic resources, third-party content and authenticated flows may be absent. The results do not certify security, accessibility or release readiness.</p>
 ${pages
   .map((p, n) => {
     const r = p.report;
     if (!r)
       return (
         "<section><h2>" +
         esc(p.path) +
         "</h2>Unverified. Review DNS, permissions, certificate and response size.</section>"
       );
     return `<section><small>${String(n + 2).padStart(2, "0")} &nbsp; / &nbsp; PAGE EVIDENCE</small><h2>${esc(p.path)} &nbsp; · ${coverage(r)} &nbsp; HTTP ${esc(r.chain.join(" → "))}</h2>
 ${b.base && !p.matched ? "<p>Baseline path not matched. These observations are not confirmed regressions.</p>" : ""}
 <table><tbody>${r.views.map((v) => "<tr><th>" + esc(v.device) + "</th><td>" + esc(v.width) + " × " + esc(v.height) + "</td><td>" + (v.oldMs != null ? esc(v.oldMs) + " → " : "") + esc(v.ms) + " ms load</td><td>" + esc(v.overflow) + " px overflow</td></tr>").join("")}</tbody></table>
 <p class="note">Chromium ${esc(r.browser)} · TLS expiry ${esc(r.expires || "unavailable")} · ${r.links.length} internal link responses · ${esc(r.blocked)} blocked requests</p>
 ${r.scripts.length ? "<p>Third-party script hosts · " + r.scripts.map(esc).join(", ") + "</p>" : ""}
 ${shots(r)}
 ${p.findings.map((i) => `<article><b>${esc([i.change, i.severity, i.group, i.device].join(" · "))}</b><h3>${esc(i.title)}</h3>${i.change === "Changed" ? "Previously · " + esc(i.previous) + "<br>" : ""}${esc(i.cause)}<p><b>${i.change === "Resolved" ? "Previous recommendation" : "Recommended action"}</b> &nbsp;${esc(i.fix)}</p></article>`).join("")}
 ${r.links.length ? "<h3>Link checks · HEAD / GET</h3>" + r.links.map((l) => "<div>" + esc(l.path) + " · " + esc(l.chain.join(" → ")) + "</div>").join("") : ""}</section>`;
   })
   .join("")}
 <footer>LaunchSieve &nbsp; / &nbsp; Automated QA &nbsp; · &nbsp; Review screenshots and paths before sharing.</footer></main>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';img-src data:"><title>LaunchSieve report</title><style>
 *{box-sizing:border-box}body{font:15px/1.48 system-ui,sans-serif;color:#162d40;max-width:940px;margin:auto;overflow-wrap:anywhere}header{display:flex;align-items:center;justify-content:space-between;background:#10283c;color:#eaf5fa;padding:18px 4%;gap:12px}header b{color:#89f2cb;font-size:21px}header span,small,footer,.note{font-size:13px}small,b{font-weight:700;color:#006753}small{letter-spacing:1.5px}main{padding:22px 4%}h1,h2,h3,p{margin:5px 0 10px;line-height:1.35}h1{font-size:32px;letter-spacing:-1px}h2{font-size:19px}h3{font-size:16px}.target{font-size:18px}.metrics,.gallery{display:grid;gap:12px;margin:16px 0}.metrics{grid-template-columns:repeat(4,1fr)}.metrics div{padding:12px;background:#edf3f6;border-radius:8px;font-size:13px}.metrics strong{display:block;font-size:24px}aside{background:#e2f6ef;border-left:4px solid #008466;padding:13px 18px;margin:14px 0}aside h2{margin-top:0}.note,footer{color:#4c6374}section,article,footer{border-top:1px solid #c8d7df;margin-top:18px;padding-top:14px}section{break-inside:auto}table{width:100%;border-collapse:collapse;text-align:left}th,td{padding:8px 6px;background:#f3f7f9;border-bottom:2px solid white}figure{margin:0}figcaption{font-size:12px;color:#4c6374;margin-bottom:6px}img{display:block;width:100%;border:1px solid #d3e1ea}.gallery{grid-template-columns:repeat(3,minmax(0,1fr))}.single{grid-template-columns:2.8fr 1fr}.gallery img{max-height:320px;object-fit:contain;object-position:top left}article,aside,.gallery,figure,.metrics,table,.shots{break-inside:avoid}h2,h3,small{break-after:avoid}
 @media screen and (max-width:600px){.metrics{grid-template-columns:1fr 1fr}.gallery{grid-template-columns:1fr}img{max-width:100%;width:auto}header{flex-wrap:wrap}table{font-size:12px}}
 @media print{@page{size:A4;margin:13mm}body{font-size:10pt}main{padding:14px 0}header{padding:12px 18px}.metrics{margin:10px 0}h1{font-size:24px}.gallery img{max-height:218px}footer{margin-top:8px;padding-top:6px;font-size:11px}section{margin-top:12px;padding-top:10px}section+section{break-before:page}}
 </style><body>${body}</body></html>`;
}
