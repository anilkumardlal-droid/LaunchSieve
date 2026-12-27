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
  $("#mode").setAttribute(
    "aria-pressed",
    String(document.body.classList.contains("dark")),
  );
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
      ? (r.diagnostics ? button("diagnostics", r.id, "Diagnostics") : "") +
        button("delete", r.id, "Delete")
      : "") +
  "</div></article>";
const fields = () =>
  '<label>Page limit (1–200)<input name="limit" type="number" required min="1" max="200" value="' +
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
      '<section class="hero"><small>DEPLOYMENT REVIEW</small><h2>What changed since the last release?</h2><p>Compare layouts, policy headers, search metadata and page load times.</p>' +
      (rows.length
        ? button("compare", rows[0].id, "Compare with latest scan")
        : button("go", "New scan", "Capture a baseline")) +
      '</section><div class="metrics">' +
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
                    esc(r.id) +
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
          '<p>For low-memory mode, turn off screenshots and start with 3 pages. This also limits renderer resources. Reports stop at 35 MB. Public HTTPS only. No query, fragment or credentials. Same-origin links and sitemap entries may be requested. Avoid sensitive paths and pages with side effects.</p><details><summary>Optional public JSON access</summary><label>Exact HTTPS URL<input type="url" name="api" autocomplete="off"></label><label><input type="checkbox" name="apiConsent"> I have permission for this anonymous read-only endpoint. Its public data may appear in screenshots. No secrets, queries or redirects. Cross-origin responses must allow public CORS.</label></details><label><input name="authorized" type="checkbox" required> I am authorized to check this site and its read-only pages.</label><button class="primary">' +
          (compare ? "Scan and compare" : "Start scan") +
          "</button></form>";
  }
  screenEl.innerHTML = content;
  if ($("#scan") && id) {
    const prev = rows.find((x) => x.id === id);
    if (prev) {
      $("#scan [name=limit]").value = prev.limit;
      $("#scan [name=images]").checked = prev.images;
    }
  }
  if ($("#scan select"))
    $("#scan select").onchange = (e) => {
      const t = rows.find((r) => r.id === e.target.value).target;
      $("#scan input[name=url]").value = t.includes("[") ? "" : t;
    };
}
const category = (i) => (i.group === "Policy" ? "Security" : i.group);
const compareLabels = [
  "New",
  "Changed",
  "Resolved",
  "Existing",
  "Unverified",
  "Observed",
];
async function result(id) {
  show("Reports", id);
  screenEl.textContent = "Opening evidence…";
  const r = await api("result", { id });
  if (selected !== id) return;
  const all = r.pages.flatMap((p) => p.issues);
  const baseline =
    r.baselineTarget || rows.find((t) => t.id === r.base)?.target;
  const options = (values) =>
    values.map((v) => "<option>" + esc(v) + "</option>").join("");
  screenEl.innerHTML = `
  <div class="row"><div><small>REPORT / ${date(r.time)}</small><h1>${r.base ? "Deployment changes" : "Scan report"}</h1></div><div class="actions">${downloads(id)}</div></div>
  <section class="compareHead"><div class="pair">${r.base ? "<div><small>BEFORE</small><h3>" + esc(baseline || "Baseline unavailable") + "</h3></div>" : ""}<div><small>${r.base ? "AFTER" : "WEBSITE"}</small><h3>${esc(r.target)}</h3></div></div>
  <div class="row"><span>${esc(r.state)} · ${r.pages.length} attempted / ${esc(r.discovered)} discovered · ${r.pages.filter((p) => !p.status).length} unverified</span><div class="actions">${button("again", id, "Rescan")}${button("compare", id, "Compare")}</div></div></section>
  <p>Failed: ${r.pages.filter((p) => p.coverage === "Failed").length} · Skipped routes: ${Math.max(0, r.discovered - r.pages.length)} · Unverified: ${r.pages.filter((p) => p.coverage === "Unverified").length}</p>
  ${r.base ? '<div class="deltaCards">' + compareLabels.map((c) => '<button data-change="' + c + '"><b>' + all.filter((i) => i.change === c).length + "</b>" + c + "</button>").join("") + "</div><p>Resolved means no longer observed. Unmatched routes are excluded from the new issue count.</p>" : ""}
  ${r.missing?.length ? "<details><summary>Not revisited · " + r.missing.length + "</summary>" + r.missing.map(esc).join("<br>") + "</details>" : ""}
  <div class="filters"><input id="filter" aria-label="Filter findings" type="search" placeholder="Search issues, paths and fixes"><select aria-label="Change" id="change"><option value="">All changes</option>${options(compareLabels)}</select><select id="area" aria-label="Category"><option value="">All categories</option>${options([...new Set(all.map(category))].sort())}</select></div>
  <p id="total" role="status"></p>
  ${r.pages
    .map(
      (
        p,
        j,
      ) => `<article><div class="row"><h2>${esc(p.path)}</h2><em>${esc(p.coverage)} · ${p.status ? "HTTP " + esc(p.chain.join(" → ")) : "Unverified"}</em></div>
  ${
    p.status
      ? `
  <p>${r.base && !p.matched ? "No matching baseline · " : ""}${esc(p.blocked)} requests blocked · TLS expiry ${esc(p.expires || "unavailable")}</p>
  <div class="viewgrid">${p.views.map((v) => `<div><strong>${esc(v.device)}</strong><p>${v.old != null ? esc(v.old) + " → " : ""}${esc(v.ms)} ms ${v.percent != null ? " · " + esc(v.percent) + "% pixels changed" : ""}</p>${v.image ? button("visual", j + ":" + v.device, v.percent != null ? "Inspect difference" : "View screenshot") : "Capture disabled"}</div>`).join("")}</div>
  <details><summary>Link responses (${p.links.length}) and external scripts (${p.scripts.length})</summary>${p.links.map((l) => "<p>" + esc(l.path) + " · " + esc(l.chain.join(" → ")) + "</p>").join("")}${p.scripts.map(esc).join("<br>")}</details>`
      : "<p>Could not check this route. Verify access, DNS, response size and HTTPS.</p>"
  }
  ${p.issues
    .map(
      (
        i,
      ) => `<div class="item" data-area="${esc(category(i))}" data-state="${esc(i.change)}"><em class="${esc(i.severity)}">${esc(i.severity)}</em> <em>${esc(i.change)}</em> ${esc(category(i))} · ${esc(i.device)}
  <b>${esc(i.title)}</b>${i.change === "Changed" ? "<small>Before · " + esc(i.previous) + "</small>" : ""}
  <p>${esc(i.cause)}</p><div class="fix">${i.change === "Resolved" ? "Previous recommendation" : "Recommended action"} · ${esc(i.fix)}</div>${["Resolved", "Unverified"].includes(i.change) || i.level === "Info" ? "" : `<details><summary>AI fix prompt</summary><textarea readonly rows="5" style="width:100%" aria-label="Fix prompt">${esc(promptText(i))}</textarea><button type="button" data-copy="prompt">Copy prompt</button></details>`}</div>`,
    )
    .join("")}
  </article>`,
    )
    .join("")}`;
  const apply = () => {
    let count = 0;
    for (const x of document.querySelectorAll(".item")) {
      x.hidden = !!(
        ($("#area").value && $("#area").value !== x.dataset.area) ||
        ($("#change").value && $("#change").value !== x.dataset.state) ||
        !(
          x.closest("article").querySelector("h2").textContent +
          " " +
          x.textContent
        )
          .toLowerCase()
          .includes($("#filter").value.toLowerCase())
      );
      if (!x.hidden) count++;
    }
    $("#total").textContent =
      count +
      " of " +
      all.length +
      " findings · timings include interception delays";
  };
  for (const x of document.querySelectorAll(".filters>*")) x.oninput = apply;
  for (const x of document.querySelectorAll("[data-change]"))
    x.onclick = () => {
      $("#change").value =
        $("#change").value === x.dataset.change ? "" : x.dataset.change;
      apply();
    };
  apply();
}
async function visual(button) {
  const [n, device] = button.dataset.visual.split(":");
  const modal = $("dialog");
  modal.innerHTML =
    '<button id="close">Close</button><h2>' +
    esc(device) +
    ' evidence</h2><div id="images">Loading captures…</div>';
  modal.onclose = () => {
    if (!modal.open) modal.replaceChildren();
  };
  modal.showModal();
  $("#close").onclick = () => modal.close();
  const container = $("#images");
  try {
    const data = await api("visual", {
      id: selected,
      index: Number(n),
      device,
    });
    if (!modal.open || !container.isConnected) return;
    container.innerHTML = "";
    for (const [key, name] of [
      ["before", "Before"],
      ["current", "Current"],
      ["delta", "Pixel difference"],
    ]) {
      if (!data[key]) continue;
      const figure = document.createElement("figure"),
        image = new Image();
      image.src = "data:image/png;base64," + data[key];
      image.alt = name + " " + device;
      figure.textContent = name;
      figure.append(image);
      container.append(figure);
    }
    if (!data.before || !data.current) return;
    const [before, current, difference] = container.querySelectorAll("figure");
    const toolbar = document.createElement("div");
    toolbar.className = "actions reviewModes";
    toolbar.innerHTML =
      '<button data-mode="grid">Side by side</button><button data-mode="split">Before / after</button>' +
      (difference ? '<button data-mode="diff">Difference</button>' : "");
    const control = document.createElement("div");
    control.className = "wipeControl";
    control.innerHTML =
      '<label>Before <output>50%</output> · Current<input aria-label="Before image width" type="range" min="0" max="100" value="50"></label>';
    container.before(toolbar, control);
    const range = control.querySelector("input");
    function slide() {
      container.style.setProperty("--split", range.value + "%");
      control.querySelector("output").textContent = range.value + "%";
      range.setAttribute(
        "aria-valuetext",
        range.value + "% before, " + (100 - Number(range.value)) + "% current",
      );
    }
    range.oninput = slide;
    slide();
    function mode(view) {
      container.dataset.view = view;
      for (const b of toolbar.children)
        b.setAttribute("aria-pressed", String(b.dataset.mode === view));
      control.hidden = view !== "split";
      before.hidden = current.hidden = view === "diff";
      if (difference) difference.hidden = view === "split";
      if (view === "split") range.focus();
    }
    for (const b of toolbar.children) b.onclick = () => mode(b.dataset.mode);
    mode("grid");
  } catch (e) {
    container.textContent = e.message;
  }
}
document.onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target,
    d = Object.fromEntries(new FormData(f));
  d.limit = Number(d.limit);
  d.images = !!d.images;
  d.authorized = !!d.authorized;
  d.apiConsent = !!d.apiConsent;
  if (f.id === "settings") {
    localStorage.pages = d.limit;
    localStorage.images = d.images ? "on" : "off";
    f.querySelector("p").textContent = "Saved for this browser session.";
    return;
  }
  try {
    if (d.api && !d.apiConsent)
      throw Error(
        "Open Optional public JSON access and confirm permission, or remove the endpoint.",
      );
    if (busy) throw Error("A scan is already running.");
    await api("start", d);
    busy = true;
    show("Overview");
    await poll();
  } catch (err) {
    fail(err);
  }
};
function promptText(i) {
  const issue = i.title
    .split(" · ")[0]
    .replace(/[^a-zA-Z0-9 .%()_-]/g, "")
    .slice(0, 95);
  return (
    "Review this LaunchSieve observation in my codebase (" +
    i.device +
    "): " +
    issue +
    ". " +
    i.fix +
    " Confirm it is reproducible first. Propose a minimal accessible fix and regression test. Preserve existing behavior and security policies. Do not deploy, send data or use real credentials."
  );
}
document.onclick = async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  try {
    if (d.copy) {
      const t = b.previousElementSibling;
      t.select();
      try {
        await navigator.clipboard.writeText(t.value);
        b.textContent = "Copied";
      } catch {
        b.textContent = "Selected — copy manually";
      }
      return;
    }
    if (d.diagnostics) {
      const v = rows.find((x) => x.id === d.diagnostics)?.diagnostics;
      const json = { schema: 1 };
      for (const k of ["durationMs", "attempted", "failed", "blocked"])
        if (Number.isSafeInteger(v?.[k]) && v[k] >= 0) json[k] = v[k];
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(json)], { type: "application/json" }),
      );
      a.download = "LaunchSieve-diagnostics.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      return;
    }
    if (d.visual) await visual(b);
    if (
      b.id === "exit" &&
      confirm("Stop the local server? Close this tab after shutdown.")
    ) {
      await api("shutdown");
      document.body.textContent =
        "LaunchSieve has stopped. You can close this tab.";
      return;
    }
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
      const match = /^Page (\d+) \/ (\d+)/.exec(s.step);
      $("#live").innerHTML =
        "<section><b>" +
        esc(s.step) +
        '</b><progress aria-label="Scan in progress" ' +
        (match
          ? 'value="' + (Number(match[1]) - 1) + '" max="' + match[2] + '"'
          : "") +
        '></progress><div class="actions">' +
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
    let pending = false;
    const timer = setInterval(async () => {
      if (!$("#live")) {
        clearInterval(timer);
        return;
      }
      if (pending) return;
      pending = true;
      try {
        await poll();
      } catch (e) {
        fail(e);
      } finally {
        pending = false;
      }
    }, 850);
  })
  .catch(fail);
