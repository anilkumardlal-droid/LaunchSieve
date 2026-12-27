import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
export function checkPNG(s: string) {
  if (
    typeof s !== "string" ||
    s.length > 9_000_000 ||
    !/^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(s)
  )
    throw Error("Invalid screenshot");
  const h = Buffer.from(s.slice(0, 44), "base64");
  if (
    h.length < 29 ||
    h.readUInt32BE(8) !== 13 ||
    h.toString("ascii", 12, 16) !== "IHDR" ||
    !h.readUInt32BE(16) ||
    !h.readUInt32BE(20) ||
    h.readUInt32BE(16) > 1920 ||
    h.readUInt32BE(20) > 1080 ||
    h[24] !== 8 ||
    h[28] !== 0
  )
    throw Error("Unsupported screenshot");
}
export function diff(a: string, b: string) {
  checkPNG(a);
  checkPNG(b);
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
