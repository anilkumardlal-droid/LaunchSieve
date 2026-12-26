import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
export function diff(a: string, b: string) {
  const [p, q] = [a, b].map((s) => PNG.sync.read(Buffer.from(s, "base64")));
  if (p.width !== q.width || p.height !== q.height)
    throw Error("Viewport mismatch");
  const out = new PNG({ width: p.width, height: p.height });
  const changed = pixelmatch(p.data, q.data, out.data, p.width, p.height, {
    threshold: 0.12,
  });
  return {
    changed,
    percent: Math.round((changed * 10000) / (p.width * p.height)) / 100,
    image: PNG.sync.write(out).toString("base64"),
  };
}
export function safePath(s: string) {
  return s
    .split("?")[0]
    .split("#")[0]
    .replace(/[^/]*(@|%40)[^/]*/gi, "[private]")
    .replace(/[\w%-]{20,}|\d{5,}/g, "[id]")
    .slice(0, 180);
}
