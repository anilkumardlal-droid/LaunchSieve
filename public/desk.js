const $ = (q) => document.querySelector(q),
  screenEl = $("#screen"),
  esc = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
const icons = {
  Overview: "M3 3h7v8H3zM14 3h7v5h-7zM3 15h7v6H3zM14 12h7v9h-7z",
  Projects: "M2 6h8l2 3h10v11H2z",
  "New scan": "M3 9V3h6M15 3h6v6M3 15v6h6M21 15v6h-6M7 12h10",
  History: "M3 10a9 9 0 1 1 1 7M3 4v6h6M12 7v6l4 2",
  Compare: "M9 4 4 9l5 5M4 9h14M15 12l5 5-5 5M20 17H6",
  Reports: "M5 2h10l4 4v16H5zM9 11h6M9 15h6",
  Settings: "M3 7h9m4 0h5M3 17h4m4 0h10M12 5h4v4h-4zM7 15h4v4H7z",
  Documentation: "M2 4h7l3 3 3-3h7v16h-7l-3 2-3-2H2zM12 7v14",
};
const icon = (d) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + d + '"/></svg>';
$("nav").innerHTML = Object.entries(icons)
  .map(([n, d]) => '<button data-go="' + n + '">' + icon(d) + n + "</button>")
  .join("");
const key = location.hash.slice(1) || sessionStorage.keyToken;
if (key) sessionStorage.keyToken = key;
history.replaceState(null, "", "/");
let rows = [],
  page = "Overview",
  busy = false,
  selected = "",
  lastStep = "";
function theme() {
  document.body.classList.toggle("dark", localStorage.theme === "dark");
  $("#mode").innerHTML = icon("M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z");
}
theme();
$("#mode").onclick = () => {
  localStorage.theme = localStorage.theme === "dark" ? "light" : "dark";
  theme();
};
const fail = (e) => ($("#error").textContent = e.message);
async function api(route, data = {}, file = false) {
  const res = await fetch("/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Session": key || "" },
    body: JSON.stringify(data),
  });
  if (!res.ok)
    throw Error(
      (await res.json()).error ||
        "Request rejected. Reopen the private dashboard link from the launcher.",
    );
  return file ? res.blob() : res.json();
}
const date = (t) => new Date(t).toLocaleString(),
  button = (op, id, label) =>
    "<button data-" + op + '="' + esc(id) + '">' + label + "</button>";
const downloads = (id) =>
  ["pdf", "html", "json"]
    .map((f) => button("file", id + ":" + f, f.toUpperCase()))
    .join("");
const empty = () =>
  '<section class="empty">' +
  icon(icons["New scan"]) +
  '<h2>No scans yet</h2><p>Check a website you own. Reports stay on this computer.</p><button class="primary" data-go="New scan">Start your first scan</button></section>';
const panel = (r) =>
  '<article><div class="row"><h3>' +
  esc(r.target) +
  "</h3><em>" +
  esc(r.state) +
  "</em></div><p>" +
  date(r.time) +
  " · " +
  r.pages.length +
  " pages attempted · " +
  r.pages.filter((p) => !p.status).length +
  ' unverified</p><div class="actions">' +
  button("view", r.id, "View report") +
  button("again", r.id, "Rescan") +
  button("compare", r.id, "Compare") +
  (page === "Reports"
    ? downloads(r.id)
    : page === "History"
      ? button("delete", r.id, "Delete")
      : "") +
  "</div></article>";
const fields = () =>
  '<label>Page limit (1–12)<input name="limit" type="number" required min="1" max="12" value="' +
  esc(localStorage.pages || 3) +
  '"></label><label><input name="images" type="checkbox" ' +
  (localStorage.images === "off" ? "" : "checked") +
  "> Capture screenshots for visual comparison</label>";
function show(n, id = "") {
  page = n;
  selected = id;
  $("#error").textContent = "";
  document
    .querySelectorAll("nav button")
    .forEach((b) => b.classList.toggle("active", b.dataset.go === n));
  let content = "<h1>" + esc(n) + "</h1>";
  const projects = [...new Set(rows.map((r) => new URL(r.target).origin))];
  if (n === "Overview")
    content +=
      '<p>Deployment checks across your local projects</p><div class="metrics">' +
      ["Projects", "Scans", "Pages checked"]
        .map(
          (s, i) =>
            "<section><small>" +
            s +
            "</small><b>" +
            [
              projects.length,
              rows.length,
              rows.reduce(
                (a, r) => a + r.pages.filter((p) => p.status).length,
                0,
              ),
            ][i] +
            "</b></section>",
        )
        .join("") +
      '</div><div class="row"><h2>Recent activity</h2>' +
      button("go", "History", "All scans") +
      "</div>" +
      (rows.length ? rows.slice(0, 4).map(panel).join("") : empty());
  if (n === "Projects")
    content += projects.length
      ? projects
          .map((o) => {
            const list = rows.filter((r) => new URL(r.target).origin === o);
            return (
              "<details><summary>" +
              esc(o) +
              " · " +
              list.length +
              " scans</summary>" +
              list.map(panel).join("") +
              "</details>"
            );
          })
          .join("")
      : empty();
  if (["Reports", "History"].includes(n))
    content += rows.length ? rows.map(panel).join("") : empty();
  if (n === "Settings")
    content +=
      '<form id="settings"><h2>New scan defaults</h2>' +
      fields() +
      '<button>Save preferences</button><p role="status"></p></form>';
  if (n === "Documentation")
    content +=
      '<section><h2>Check a deployment</h2><p>Use New scan on an authorized, read-only HTTPS site. Projects group runs by origin. Stop saves completed work after the current page. Cancel discards it.</p><h2>Compare releases</h2><p>Choose an earlier run in Compare. Scan the same URL again or enter the staging host. Only identical paths are matched. Open the HTML or PDF export for visual differences. Missing coverage does not prove a fix.</p><h2>Privacy</h2><p>Storage defaults to .launchsieve/runs in your home folder. Delete runs in History. Exported copies remain. Screenshots can contain sensitive text. External resources and dynamic requests are restricted. Timing includes rate limits.</p><a href="https://github.com/anilkumardlal-droid/LaunchSieve" target="_blank" rel="noreferrer">Source and CLI guide ↗</a></section>';
  if (["New scan", "Compare"].includes(n)) {
    const compare = n === "Compare",
      prev = rows.find((r) => r.id === id) || (compare ? rows[0] : null);
    content +=
      compare && !rows.length
        ? empty()
        : '<form id="scan">' +
          (compare
            ? '<label>Baseline<select name="base">' +
              rows
                .map(
                  (r) =>
                    '<option value="' +
                    r.id +
                    '" ' +
                    (r === prev ? "selected" : "") +
                    ">" +
                    esc(r.target) +
                    " · " +
                    date(r.time) +
                    "</option>",
                )
                .join("") +
              "</select></label><p>Scan a new deployment or staging host. Matching uses the exact path.</p>"
            : "") +
          '<label>Website URL<input type="url" required name="url" placeholder="https://your-domain.com/" value="' +
          esc(prev && !prev.target.includes("[") ? prev.target : "") +
          '"></label>' +
          fields() +
          '<p>Public HTTPS only. No query, fragment or credentials. Same-origin links and sitemap entries may be requested. Avoid sensitive paths and pages with side effects.</p><label><input name="authorized" type="checkbox" required> I am authorized to check this site and its read-only pages.</label><button class="primary">' +
          (compare ? "Scan and compare" : "Start scan") +
          "</button></form>";
  }
  screenEl.innerHTML = content;
  if ($("#scan select"))
    $("#scan select").onchange = (e) => {
      const t = rows.find((r) => r.id === e.target.value).target;
      $("#scan input[name=url]").value = t.includes("[") ? "" : t;
    };
}
async function result(id) {
  show("Reports", id);
  screenEl.textContent = "Loading report…";
  const r = await api("result", { id });
  if (selected !== id) return;
  const all = r.pages.flatMap((p) => p.issues);
  screenEl.innerHTML =
    "<h1>Scan report</h1><h2>" +
    esc(r.target) +
    "</h2><p>" +
    esc(r.state) +
    " · " +
    date(r.time) +
    " · " +
    r.pages.length +
    " attempted / " +
    r.discovered +
    ' discovered</p><div class="actions">' +
    downloads(id) +
    button("again", id, "Rescan") +
    button("compare", id, "Compare") +
    "</div>" +
    (r.base
      ? "<section><h2>Deployment changes</h2><p>" +
        esc(
          rows.find((x) => x.id === r.base)?.target ||
            "Baseline deleted. See saved HTML.",
        ) +
        "</p>" +
        ["New", "Resolved", "Existing", "Unverified"]
          .map((c) => c + " " + all.filter((i) => i.change === c).length)
          .join(" · ") +
        "<p>Not revisited · " +
        esc(r.missing?.join(", ") || "—") +
        "</p>Resolved means no longer observed. Review screenshots and link chains in HTML.</section>"
      : "") +
    '<label>Filter findings<input id="filter" type="search" placeholder="Severity, change, issue or fix"></label>' +
    r.pages
      .map(
        (p) =>
          "<article><h2>" +
          esc(p.path) +
          "</h2>" +
          (p.status
            ? "<p>HTTP " +
              esc(p.chain.join(" → ")) +
              (r.base && !p.matched ? " · No baseline match" : "") +
              "</p>" +
              p.views
                .map(
                  (v) =>
                    esc(v.device) +
                    " · " +
                    (v.old != null ? v.old + " → " : "") +
                    v.ms +
                    " ms" +
                    (v.percent != null
                      ? " · " + v.percent + "% pixels changed"
                      : ""),
                )
                .join("<br>")
            : "Unverified. Check DNS, TLS and page availability.") +
          p.issues
            .map(
              (i) =>
                '<div class="item"><em class="' +
                i.severity +
                '">' +
                i.severity +
                "</em> " +
                esc([i.change, i.group, i.device].join(" · ")) +
                "<b>" +
                esc(i.title) +
                "</b>" +
                esc(i.fix) +
                "</div>",
            )
            .join("") +
          "</article>",
      )
      .join("");
  $("#filter").oninput = (e) =>
    document
      .querySelectorAll(".item")
      .forEach(
        (x) =>
          (x.hidden = !x.textContent
            .toLowerCase()
            .includes(e.target.value.toLowerCase())),
      );
}
document.onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target,
    d = Object.fromEntries(new FormData(f));
  d.limit = Number(d.limit);
  d.images = !!d.images;
  d.authorized = !!d.authorized;
  if (f.id === "settings") {
    localStorage.pages = d.limit;
    localStorage.images = d.images ? "on" : "off";
    f.querySelector("p").textContent = "Saved for this browser session.";
    return;
  }
  try {
    await api("start", d);
    busy = true;
    show("Overview");
    await poll();
  } catch (err) {
    fail(err);
  }
};
document.onclick = async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  try {
    if (d.go) show(d.go);
    if (d.view) await result(d.view);
    if (d.again) show("New scan", d.again);
    if (d.compare) show("Compare", d.compare);
    if (d.control) await api(d.control);
    if (d.delete && confirm("Delete this local run and its saved exports?")) {
      await api("delete", { id: d.delete });
      rows = await api("history");
      show("History");
    }
    if (d.file) {
      const [id, format] = d.file.split(":"),
        a = document.createElement("a");
      a.href = URL.createObjectURL(await api("export", { id, format }, true));
      a.download = "LaunchSieve-" + id + "." + format;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
  } catch (err) {
    fail(err);
  }
};
async function poll() {
  const s = await api("status");
  if (s.busy) {
    busy = true;
    if (lastStep !== s.step) {
      lastStep = s.step;
      $("#live").innerHTML =
        "<section><b>" +
        esc(s.step) +
        '</b><progress aria-label="Scan in progress"></progress><div class="actions">' +
        (s.stopping ? "" : button("control", "stop", "Stop")) +
        button("control", "cancel", "Cancel") +
        "</div></section>";
    }
  } else if (busy) {
    busy = false;
    lastStep = "";
    $("#live").textContent = "";
    rows = await api("history");
    if (s.error) fail(Error(s.error));
    else if (s.last) await result(s.last);
  }
}
api("history")
  .then((r) => {
    rows = r;
    show(page);
    poll().catch(fail);
    setInterval(() => poll().catch(fail), 1000);
  })
  .catch(fail);
