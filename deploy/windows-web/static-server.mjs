// 정적 사이트 서버 (의존성 없음) — 미니PC에서 Vercel 정적 배포를 대신한다.
//
//   node static-server.mjs --dir <폴더> --port <포트> [--config <vercel.json>]
//
// vercel.json 에서 쓰는 것만 흉내 낸다:
//   cleanUrls  /page → page.html, /page.html → /page (308)
//   headers    [{ source: "/(.*)", headers: [{ key, value }] }]  (source 는 (.*) · :name · :name* 형태만)
// 그 밖: 폴더는 index.html, 없으면 404.html(있을 때), ETag/Last-Modified 304, HEAD, 경로 탈출 차단.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const ROOT = path.resolve(arg("dir", "."));
const PORT = Number(arg("port", "3100"));
const CONFIG = arg("config", path.join(ROOT, "vercel.json"));

let cfg = {};
try {
  cfg = JSON.parse(fs.readFileSync(CONFIG, "utf8"));
} catch {
  cfg = {};
}
const cleanUrls = cfg.cleanUrls === true;

function toRegex(source) {
  const s = source
    .split("(.*)")
    .map((part) =>
      part
        .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
        .replace(/:(\w+)\*/g, "(.*)")
        .replace(/:(\w+)/g, "([^/]+)"),
    )
    .join("(.*)");
  return new RegExp(`^${s}$`);
}
const headerRules = (cfg.headers ?? []).map((r) => ({ re: toRegex(r.source), headers: r.headers ?? [] }));

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wasm": "application/wasm",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".webmanifest": "application/manifest+json",
};

function statFile(p) {
  try {
    const st = fs.statSync(p);
    return st.isFile() ? st : null;
  } catch {
    return null;
  }
}

/** URL 경로 → 실제 파일. 없으면 null */
function resolveFile(urlPath) {
  // 설정·숨김 파일은 내보내지 않는다 (Vercel 도 vercel.json 은 서비스하지 않음)
  if (/(^|\/)(\.[^/]*|vercel\.json)$/.test(urlPath) || urlPath.includes("/.")) return null;
  const rel = path.normalize(urlPath).replace(/^([/\\])+/, "");
  const abs = path.join(ROOT, rel);
  if (abs !== ROOT && !abs.startsWith(ROOT + path.sep)) return null;
  const candidates = [];
  if (urlPath.endsWith("/")) candidates.push(path.join(abs, "index.html"));
  else {
    candidates.push(abs);
    if (cleanUrls && !path.extname(abs)) candidates.push(abs + ".html");
    candidates.push(path.join(abs, "index.html"));
  }
  for (const c of candidates) {
    const st = statFile(c);
    if (st) return { file: c, st };
  }
  return null;
}

function applyHeaders(res, urlPath) {
  for (const r of headerRules) {
    if (r.re.test(urlPath)) for (const h of r.headers) res.setHeader(h.key, h.value);
  }
}

function send(req, res, status, found, urlPath) {
  const { file, st } = found;
  const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  res.setHeader("Content-Type", TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream");
  res.setHeader("ETag", etag);
  res.setHeader("Last-Modified", st.mtime.toUTCString());
  // Vercel 정적 기본값과 같게 — 브라우저는 매번 확인(304), Vite 해시 파일만 오래 캐시
  res.setHeader("Cache-Control", /\/assets\/.+-[\w-]{8,}\.\w+$/.test(urlPath) ? "public, max-age=31536000, immutable" : "public, max-age=0, must-revalidate");
  applyHeaders(res, urlPath);
  if (status === 200 && req.headers["if-none-match"] === etag) {
    res.statusCode = 304;
    return res.end();
  }
  res.statusCode = status;
  res.setHeader("Content-Length", st.size);
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
}

const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.statusCode = 405;
    res.setHeader("Allow", "GET, HEAD");
    return res.end();
  }
  let urlPath;
  try {
    const u = new URL(req.url ?? "/", "http://x");
    urlPath = decodeURIComponent(u.pathname);
    if (urlPath.includes("\0")) throw new Error("bad");
    // cleanUrls: /page.html, /page/index.html → /page
    if (cleanUrls && /\.html$/.test(urlPath)) {
      const to = urlPath.replace(/(\/index)?\.html$/, "") || "/";
      res.statusCode = 308;
      res.setHeader("Location", to + u.search);
      return res.end();
    }
  } catch {
    res.statusCode = 400;
    return res.end();
  }
  const found = resolveFile(urlPath);
  if (found) return send(req, res, 200, found, urlPath);
  const nf = statFile(path.join(ROOT, "404.html"));
  if (nf) return send(req, res, 404, { file: path.join(ROOT, "404.html"), st: nf }, urlPath);
  res.statusCode = 404;
  applyHeaders(res, urlPath);
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end("404 Not Found");
});

server.keepAliveTimeout = 65_000;
server.listen(PORT, "127.0.0.1", () => {
  console.log(`static ${ROOT} → http://127.0.0.1:${PORT} (cleanUrls=${cleanUrls}, headers=${headerRules.length})`);
});
