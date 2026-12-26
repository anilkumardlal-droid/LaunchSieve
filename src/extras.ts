import { XMLValidator, XMLParser } from "fast-xml-parser";
import robots from "robots-parser";
import type { transport } from "./net.js";
import type { Report, Finding } from "./engine.js";
type Client = Awaited<ReturnType<typeof transport>>;
export async function extras({
  net,
  discover,
  first,
  state,
  report,
  add,
}: {
  net: Client;
  discover?: (href: string) => void;
  first: Awaited<ReturnType<Client["follow"]>>;
  state: { canonical: string; scripts: string[]; insecure: boolean };
  report: Report;
  add: (
    level: Finding["level"],
    group: string,
    title: string,
    fix: string,
  ) => void;
}) {
  const u = first.url,
    h = first.headers;
  function warn(t: string, f: string) {
    add("Warning", "Policy", t, f);
  }
  if (first.expires && Date.parse(first.expires) - Date.now() < 30 * 86400000)
    warn("TLS expiry within 30 days", "Check certificate renewal.");
  for (const key of [
    "content-security-policy",
    "x-content-type-options",
    "referrer-policy",
    ...(u.protocol === "https:" ? ["strict-transport-security"] : []),
  ])
    if (!h[key])
      warn(
        "Missing " + key,
        "Review and set " + key + " at your server or CDN.",
      );
  for (const [i, cookie] of (h["set-cookie"] || []).slice(0, 10).entries()) {
    const absent = ["secure", "httponly", "samesite"].filter(
      (k) => !new RegExp(";\\s*" + k + "(?:=|;|$)", "i").test(cookie),
    );
    if (absent.length)
      warn(
        "Cookie " + (i + 1) + " lacks " + absent.join(", "),
        "Review purpose. Apply appropriate session cookie flags.",
      );
  }
  if (state.insecure)
    warn("Mixed content reference", "Use HTTPS for every embedded resource.");
  for (const s of state.scripts)
    try {
      const source = new URL(s);
      if (
        source.origin !== u.origin &&
        /^https?:$/.test(source.protocol) &&
        !report.scripts.includes(source.hostname)
      )
        report.scripts.push(source.hostname);
    } catch {}
  if (report.scripts.length)
    add(
      "Info",
      "Policy",
      "Third-party scripts declared",
      "Verify providers and restrict allowed script sources.",
    );
  const valid = (s: string) => {
    try {
      const x = new URL(s);
      return (
        /^https?:$/.test(x.protocol) && !x.username && !x.password && !x.hash
      );
    } catch {
      return false;
    }
  };
  if (
    state.canonical &&
    (!valid(state.canonical) || state.canonical !== u.href)
  )
    add(
      "Warning",
      "SEO",
      "Canonical differs or is invalid",
      "Confirm the expected public URL, especially on staging.",
    );
  for (const name of ["robots.txt", "sitemap.xml"]) {
    try {
      const loc = new URL("/" + name, u),
        r = await net.follow(loc),
        body = r.body.toString();
      if (r.code !== 200 || !body.trim() || body.length > 1e6) throw Error();
      if (name === "robots.txt") {
        if (!/^\s*user-agent\s*:\s*\S+/im.test(body) || /<html/i.test(body))
          throw Error();
        if (robots(loc.href, body).isDisallowed(u.href, "*"))
          add(
            "Warning",
            "SEO",
            "Robots blocks page",
            "Review rules for the public deployment.",
          );
      } else {
        if (
          /<!DOCTYPE|<!ENTITY/i.test(body) ||
          XMLValidator.validate(body) !== true
        )
          throw Error();
        const xml = new XMLParser({ processEntities: false }).parse(body);
        const items = xml.urlset?.url || xml.sitemapindex?.sitemap;
        if (
          !items ||
          ![items]
            .flat()
            .every((it) => typeof it.loc === "string" && valid(it.loc))
        )
          throw Error();
        if (xml.sitemapindex && discover && report.target === u.origin + "/") {
          for (const part of [items].flat().slice(0, 3)) {
            const sub = new URL(part.loc);
            if (sub.origin !== u.origin) continue;
            const child = await net.follow(sub),
              txt = child.body.toString();
            if (
              child.code !== 200 ||
              txt.length > 1e6 ||
              /<!DOCTYPE|<!ENTITY/i.test(txt) ||
              XMLValidator.validate(txt) !== true
            )
              throw Error();
            const entries = new XMLParser({ processEntities: false }).parse(txt)
              .urlset?.url;
            for (const item of [entries].flat().slice(0, 200))
              if (item && typeof item.loc === "string" && valid(item.loc))
                discover(item.loc);
          }
        }
        if (xml.urlset && discover)
          for (const item of [items].flat().slice(0, 200)) discover(item.loc);
      }
    } catch {
      add(
        "Warning",
        "SEO",
        name + " missing or unreadable",
        "Check HTTP 200, syntax and size at /" + name + ".",
      );
    }
  }
}
