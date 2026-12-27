import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { TLSSocket } from "node:tls";
import ip from "ipaddr.js";
import { setTimeout as sleep } from "node:timers/promises";

export function publicIP(address: string) {
  const a = ip.parse(address);
  return (
    a.range() === "unicast" &&
    (a.kind() === "ipv4" || a.match(ip.parse("2000::"), 3))
  );
}
export function validate(value: string, local = false) {
  const url = new URL(value);
  if (
    typeof value !== "string" ||
    !eligible(url) ||
    value.length > 2048 ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(local
      ? url.hostname === "127.0.0.1" &&
        url.protocol === "http:" &&
        Number(url.port) >= 1024
      : url.protocol === "https:" && !url.port)
  )
    throw Error(
      "Expected HTTPS on 443 without credentials, query or fragment. Local mode requires http://127.0.0.1:PORT above 1023.",
    );
  return url;
}
export type Result = {
  code: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  expires?: string;
};
// Pin the exact address once per transport. A later page must pass a fresh check.
export function pin(
  answers: { address: string; family: number }[],
  local = false,
) {
  if (
    !answers.length ||
    answers.some((a) =>
      local ? a.address !== "127.0.0.1" : !publicIP(a.address),
    )
  )
    throw Error("Blocked address");
  return Object.freeze({ ...answers[0] });
}
export async function transport(url: URL, local: boolean) {
  validate(url.href, local);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const answers = await lookup(host, { all: true });
  const addr = pin(answers, local);
  const origin = url.origin;
  let count = 0,
    total = 0,
    next = 0;
  function request(u: URL, method = "GET"): Promise<Result> {
    if (
      u.origin !== origin ||
      !eligible(u) ||
      u.username ||
      u.password ||
      !["GET", "HEAD"].includes(method) ||
      ++count > 110 ||
      total > 24e6
    )
      throw Error("Outside scan budget or scope");
    return new Promise((resolve, reject) => {
      const req = (local ? http : https).request(
        u,
        {
          method,
          agent: false,
          family: addr.family,
          lookup: (_h, _o, cb) => cb(null, addr.address, addr.family),
          headers: {
            "user-agent": "LaunchSieve/1.0",
            "accept-encoding": "identity",
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          let n = 0;
          const expires =
            res.socket instanceof TLSSocket
              ? res.socket.getPeerCertificate().valid_to
              : undefined;
          if (
            res.headers["content-encoding"] &&
            res.headers["content-encoding"] !== "identity"
          ) {
            res.destroy();
            reject(Error("Unsupported encoded response"));
            return;
          }
          res.on("data", (b: Buffer) => {
            total += b.length;
            n += b.length;
            if (n > 4e6 || total > 24e6) res.destroy(Error("Body limit"));
            else chunks.push(b);
          });
          res.on("error", reject);
          res.on("end", () =>
            resolve({
              code: res.statusCode || 0,
              headers: res.headers,
              body: Buffer.concat(chunks),
              expires,
            }),
          );
        },
      );
      const timer = setTimeout(() => req.destroy(Error("Timeout")), 8000);
      req.on("close", () => clearTimeout(timer));
      req.on("error", reject);
      req.end();
    });
  }
  let queue = Promise.resolve();
  let scheduled = 0;
  function get(u: URL, method = "GET") {
    if (++scheduled > 110 || total >= 24e6) throw Error("Budget exhausted");
    const target = new URL(u.href);
    const work = queue.then(async () => {
      await sleep(Math.max(0, next - Date.now()));
      next = Date.now() + 150;
      return request(target, method);
    });
    queue = work.then(
      () => {},
      () => {},
    );
    return work;
  }
  async function follow(start: URL, method = "GET") {
    let u = start;
    const chain: number[] = [];
    for (let i = 0; i < 7; i++) {
      const r = await get(u, method);
      chain.push(r.code);
      if (![301, 302, 303, 307, 308].includes(r.code))
        return { ...r, url: u, chain };
      if (!r.headers.location) break;
      u = new URL(r.headers.location, u);
    }
    throw Error("Redirect limit or missing location");
  }
  return { get, follow };
}

export function eligible(u: URL) {
  let path: string;
  try {
    path = decodeURIComponent(u.pathname);
  } catch {
    return false;
  }
  return (
    !/[\x00-\x1f\x7f\\]/.test(path) &&
    !u.username &&
    !u.password &&
    !u.search &&
    !u.hash &&
    u.href.length <= 2048 &&
    !/logout|sign[-_]?out|delete|unsubscribe|remove|confirm|activate|reset|purchase|checkout|payment|token|password|invite|revoke|destroy|callback|%|@/i.test(
      path,
    )
  );
}
