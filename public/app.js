const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)];
const paths = {
  theme: "M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z",
  load: "M12 16V3m-5 5 5-5 5 5M4 13v7h16v-7",
  next: "m9 6 6 6-6 6",
  time: "M21 12A9 9 0 1 1 3 12a9 9 0 1 1 18 0M12 7v5l4 2",
  warn: "M12 3 2 21h20ZM12 9v5m0 2v2",
  stop: "M21 12A9 9 0 1 1 3 12a9 9 0 1 1 18 0M9 9l6 6m0-6-6 6",
  link: "M10 14l4-4M9 8l3-3a5 5 0 0 1 7 7l-3 3M15 16l-3 3a5 5 0 0 1-7-7l3-3",
};
function icon(k) {
  return (
    '<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" fill="none" aria-hidden="true"><path d="' +
    paths[k] +
    '"/></svg>'
  );
}
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const levels = ["Error", "Warning", "Info"];
const pill = (s, l = "") =>
  '<span class="pill ' +
  (levels.includes(l) ? l : "") +
  '">' +
  esc(s) +
  "</span>";
const runs = [];
let selected = 0,
  tab = 0;
$("#theme").innerHTML = icon("theme");
$("#theme").onclick = () => document.documentElement.classList.toggle("dark");
$("#load").insertAdjacentHTML("afterbegin", icon("load"));
$("#load").onclick = () => $("#files").click();
function safeCapture(s) {
  if (s === undefined || s === "") return true;
  if (
    typeof s !== "string" ||
    s.length > 9000000 ||
    !/^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(s)
  )
    return false;
  const bytes = Uint8Array.from(atob(s.slice(0, 44)), (x) => x.charCodeAt(0)),
    d = new DataView(bytes.buffer);
  return (
    bytes.length >= 29 &&
    d.getUint32(8) === 13 &&
    d.getUint32(12) === 0x49484452 &&
    d.getUint32(16) > 0 &&
    d.getUint32(16) <= 1920 &&
    d.getUint32(20) > 0 &&
    d.getUint32(20) <= 1080 &&
    bytes[24] === 8 &&
    !bytes[28]
  );
}
function accept(r) {
  if (
    !r ||
    r.schema !== 1 ||
    !Array.isArray(r.views) ||
    r.views.length !== 2 ||
    !r.views.every((v) => v && typeof v.device === "string") ||
    ![r.issues, r.links, r.scripts, r.chain].every(Array.isArray) ||
    r.issues.length > 200 ||
    r.links.length > 20 ||
    r.chain.length > 7 ||
    r.scripts.length > 100 ||
    !r.views.every(
      (v) =>
        Number.isFinite(v.ms) &&
        [v.image, v.previous, v.delta?.image].every(safeCapture),
    ) ||
    !r.chain.every(Number.isInteger) ||
    r.scripts.some((s) => typeof s !== "string") ||
    r.issues.some(
      (i) =>
        !i ||
        ![i.group, i.device, i.title, i.fix].every(
          (s) => typeof s === "string" && s.length <= 4096,
        ),
    ) ||
    r.issues.some((x) => !x || !levels.includes(x.level)) ||
    r.links.some(
      (x) =>
        !Array.isArray(x?.chain) ||
        x.chain.length > 7 ||
        !x.chain.every(Number.isInteger),
    ) ||
    typeof r.target !== "string" ||
    !Number.isFinite(Date.parse(r.time))
  )
    throw Error();
  runs.unshift(r);
  runs.splice(12);
  while (
    runs.length > 1 &&
    runs.reduce(
      (n, x) =>
        n +
        x.views.reduce(
          (sum, v) =>
            sum +
            (v.image?.length || 0) +
            (v.previous?.length || 0) +
            (v.delta?.image?.length || 0),
          0,
        ),
      0,
    ) > 60000000
  )
    runs.pop();
  selected = 0;
  tab = 0;
  render();
}
$("#files").onchange = async (e) => {
  $("#message").textContent = "";
  for (const f of [...e.target.files].slice(0, 12))
    try {
      if (f.size > 40e6) throw Error();
      accept(JSON.parse(await f.text()));
    } catch {
      $("#message").textContent =
        "Cannot open this report. Select a LaunchSieve v1 JSON file under 40 MB.";
    }
  e.target.value = "";
};
function save(text, name, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function image(s, title) {
  return typeof s === "string" && /^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(s)
    ? "<figure><figcaption>" +
        esc(title) +
        '</figcaption><img class="click" tabindex="0" role="button" alt="' +
        esc(title) +
        ' · toggle size" src="data:image/png;base64,' +
        s +
        '"></figure>'
    : "";
}
function render() {
  const r = runs[selected],
    app = $("#app");
  if (!r) {
    app.innerHTML =
      '<div class="empty"><div class="label">Deployment QA</div><h1>Inspect a deployment</h1><p>Run a scan on a site you own, then open its report here.</p><code>launchsieve scan https://your-site.example --authorized</code><button id="pick">Choose report.json</button><small>Open multiple reports to compare your scan history.</small></div>';
    $("#pick").onclick = $("#load").onclick;
    return;
  }
  const stats = [
    ["HTTP status", r.status, "link", r.status >= 400 ? "Error" : ""],
    [
      "Errors",
      r.issues.filter((i) => i.level === "Error").length,
      "stop",
      "Error",
    ],
    [
      "Warnings",
      r.issues.filter((i) => i.level === "Warning").length,
      "warn",
      "Warning",
    ],
    ["Desktop load", r.views[0].ms + " ms", "time", ""],
  ];
  const tabs = ["Findings", "Visual diff", "Links", "Run details", "History"];
  const dates = (s) => esc(new Date(s).toLocaleString("en-GB"));
  const row = (a) =>
    "<tr>" + a.map((t) => "<td>" + esc(t) + "</td>").join("") + "</tr>";
  app.innerHTML =
    (r.target.startsWith("http://127.0.0.1:")
      ? '<p class="notice">Local test environment · Results from an isolated loopback scan</p>'
      : "") +
    '<div class="row"><div><div class="label">' +
    esc(r.phase) +
    "-deployment · " +
    (r.baseline ? "Comparison" : "Single scan") +
    '</div><h1 id="target">' +
    esc(r.target) +
    '</h1><p class="muted">' +
    dates(r.time) +
    " · Chromium " +
    esc(r.browser) +
    '</p></div><div class="actions"><button id="json">Export JSON</button><button id="html">HTML</button><button id="print">Print / PDF</button></div></div>' +
    '<div class="stats">' +
    stats
      .map(
        ([k, n, i, l]) =>
          '<article><div class="row">' +
          k +
          '<span class="pill ' +
          l +
          '">' +
          icon(i) +
          "</span></div><b>" +
          esc(n) +
          "</b></article>",
      )
      .join("") +
    "</div>" +
    '<nav aria-label="Report sections">' +
    tabs.map((t) => "<button>" + t + "</button>").join("") +
    '</nav><div id="panels">' +
    '<div><section><div class="bar row"><h2 id="count">Findings</h2><div class="actions"><input aria-label="Search findings" placeholder="Search findings"><select aria-label="Severity"><option>All severities</option>' +
    levels.map((x) => "<option>" + x + "</option>").join("") +
    '</select></div></div><div id="items"></div></section></div>' +
    '<div><p class="notice">' +
    (r.baseline
      ? "Baseline · " + dates(r.baseline)
      : "No baseline attached. Run with --baseline to highlight changes.") +
    "</p>" +
    r.views
      .map(
        (v) =>
          '<section class="bar"><h2>' +
          esc(v.device) +
          " · " +
          esc(v.width) +
          " × " +
          esc(v.height) +
          '</h2><p class="notice">' +
          esc(
            v.delta
              ? v.delta.percent + "% changed · " + v.delta.changed + " pixels"
              : v.image
                ? "Current viewport"
                : "Screenshots off",
          ) +
          '</p><div class="split">' +
          image(v.previous, "Baseline") +
          image(v.image, "Current") +
          image(v.delta?.image, "Pixel difference") +
          "</div></section>",
      )
      .join("") +
    "</div>" +
    "<div><section><table><tr><th>Path</th><th>HTTP</th><th>Chain</th></tr>" +
    r.links.map((x) => row([x.path, x.status, x.chain.join(" → ")])).join("") +
    '</table><p class="bar">' +
    r.links.length +
    " same-origin HEAD results · first 20 eligible paths</p></section></div>" +
    "<div><section><table>" +
    [
      ["Document chain", r.chain.join(" → ")],
      ["TLS expires", r.expires || "Not available"],
      ["Declared third parties", r.scripts.join(", ") || "None observed"],
      ["Forms observed · no submission", r.forms],
      ["Requests blocked", r.blocked],
      ...r.views.map((v) => [
        v.device + " load",
        (v.oldMs != null ? v.oldMs + " → " : "") + v.ms + " ms",
      ]),
    ]
      .map(row)
      .join("") +
    "</table></section></div>" +
    '<div><section class="bar"><h2>Session history</h2><p class="notice">Open multiple JSON files to review up to 12 runs.</p>' +
    runs
      .map(
        (x, i) =>
          '<button class="history ' +
          (i === selected ? "active" : "") +
          '">' +
          dates(x.time) +
          " · " +
          esc(x.target) +
          "</button>",
      )
      .join("") +
    '</section></div></div><p class="notice">Scoped QA · One page, two viewports. Third-party and dynamic requests are blocked. Results require manual review.</p>';
  const filter = () => {
    const q = $(".bar input").value.toLowerCase(),
      level = $("select").selectedIndex;
    const list = r.issues
      .filter(
        (i) =>
          (!level || i.level === levels[level - 1]) &&
          [i.title, i.group, i.fix, i.device]
            .join(" ")
            .toLowerCase()
            .includes(q),
      )
      .sort((a, b) => levels.indexOf(a.level) - levels.indexOf(b.level));
    $("#count").textContent = "Findings (" + list.length + ")";
    $("#items").innerHTML =
      list
        .map(
          (i) =>
            "<details><summary>" +
            pill(i.level, i.level) +
            "<b>" +
            esc(i.title) +
            "</b><small>" +
            esc(i.group) +
            "</small><small>" +
            esc(i.device) +
            "</small>" +
            icon("next") +
            "</summary><p>" +
            esc(i.fix) +
            "</p></details>",
        )
        .join("") || '<p class="bar">No matching findings.</p>';
  };
  $(".bar input").oninput = $("select").onchange = filter;
  filter();
  const switchTo = (i) => {
    tab = i;
    all("nav button").forEach((b, n) => {
      b.classList.toggle("current", i === n);
      b.setAttribute("aria-pressed", String(i === n));
    });
    all("#panels>div").forEach((d, n) => d.classList.toggle("hide", i !== n));
  };
  all("nav button").forEach((b, i) => (b.onclick = () => switchTo(i)));
  switchTo(tab);
  all(".history").forEach(
    (b, i) =>
      (b.onclick = () => {
        selected = i;
        tab = 0;
        render();
      }),
  );
  all("img").forEach((el) => {
    el.onclick = () => el.classList.toggle("full");
    el.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        el.click();
      }
    };
  });
  $("#json").onclick = () =>
    save(JSON.stringify(r), "report.json", "application/json");
  $("#html").onclick = () => {
    const page = document.documentElement.cloneNode(true);
    page.querySelector("#app").replaceChildren();
    page.querySelector("#load").textContent = "Open JSON";
    page.querySelector("#message").replaceChildren();
    page.querySelector("#payload")?.remove();
    const data = document.createElement("script");
    data.type = "application/json";
    data.id = "payload";
    data.textContent = JSON.stringify(r).replaceAll("<", "\\u003c");
    page.querySelector("body").prepend(data);
    save("<!doctype html>" + page.outerHTML, "report.html", "text/html");
  };
  $("#print").onclick = () => {
    all("details").forEach((d) => (d.open = true));
    window.print();
  };
}
if ($("#payload")) accept(JSON.parse($("#payload").textContent));
else render();
