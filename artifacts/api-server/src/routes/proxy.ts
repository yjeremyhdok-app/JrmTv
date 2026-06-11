import { readFileSync } from "fs";
import { gunzipSync } from "zlib";
import path from "path";
import { Router } from "express";
import { logger } from "../lib/logger";

const router = Router();

// ── Serve Shaka Player compiled bundle ──────────────────────────────────────
// Loaded by VideoPlayer.web.tsx via <script> injection (avoids Metro bundler).
let _shakaJs: Buffer | null = null;
// __dirname in the built output is artifacts/api-server/dist/
// Two levels up reaches the workspace root, then into iptv-player/node_modules.
const SHAKA_FILE = path.resolve(
  __dirname,
  "../../iptv-player/node_modules/shaka-player/dist/shaka-player.compiled.js"
);

router.get("/shaka-player.js", (_req, res) => {
  try {
    if (!_shakaJs) _shakaJs = readFileSync(SHAKA_FILE);
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.send(_shakaJs);
  } catch {
    res.status(404).json({ error: "Shaka Player bundle not found on server" });
  }
});

const FETCH_TIMEOUT_MS = 20_000;
const MAX_CONTENT_LENGTH = 50 * 1024 * 1024;

const DEFAULT_UA =
  "Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/90.0.4430.91 Mobile Safari/537.36";

router.get("/proxy/playlist", async (req, res) => {
  const url = req.query["url"] as string | undefined;
  if (!url) {
    res.status(400).json({ error: "Missing url parameter" });
    return;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    res.status(400).json({ error: "Invalid URL" });
    return;
  }

  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    res.status(400).json({ error: "Only http/https URLs are allowed" });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; IPTV-Player/1.0)",
        "Accept": "*/*",
        "Accept-Encoding": "gzip, deflate",
        "Cache-Control": "no-cache",
      },
    });

    if (!response.ok) {
      res.status(502).json({ error: `Upstream returned HTTP ${response.status}` });
      return;
    }

    const contentType = response.headers.get("content-type") ?? "";

    // Many EPG sources are distributed as gzipped XML (.xml.gz).
    // The upstream server may serve them as application/gzip (or similar)
    // without Content-Encoding, so Node fetch won't auto-decompress.
    // Detect by magic bytes (1f 8b) or content-type/URL so we can gunzip.
    const rawBuf = Buffer.from(await response.arrayBuffer());

    if (rawBuf.byteLength > MAX_CONTENT_LENGTH) {
      res.status(413).json({ error: "Playlist too large" });
      return;
    }

    const isGzip =
      contentType.includes("gzip") ||
      contentType.includes("x-gzip") ||
      url.toLowerCase().endsWith(".gz") ||
      (rawBuf[0] === 0x1f && rawBuf[1] === 0x8b);

    let text: string;
    try {
      text = isGzip ? gunzipSync(rawBuf).toString("utf-8") : rawBuf.toString("utf-8");
    } catch {
      res.status(502).json({ error: "Failed to decompress gzip content" });
      return;
    }

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.send(text);
  } catch (e: unknown) {
    const isAbort = e instanceof Error && e.name === "AbortError";
    if (isAbort) {
      res.status(504).json({ error: "Request timed out" });
    } else {
      logger.error({ err: e, url }, "Proxy fetch failed");
      res.status(502).json({ error: "Failed to fetch playlist" });
    }
  } finally {
    clearTimeout(timer);
  }
});

/**
 * License proxy — forwards DRM license POST requests to avoid browser CORS.
 * Used by VideoPlayer.web.tsx for ClearKey license server mode.
 *
 * Query params:
 *   server — license server URL (required)
 *   h      — JSON-serialised extra request headers (optional)
 */
router.post("/proxy/license", async (req, res) => {
  const server = req.query["server"] as string | undefined;
  const headersParam = req.query["h"] as string | undefined;

  if (!server) { res.status(400).json({ error: "Missing server parameter" }); return; }

  let parsedUrl: URL;
  try { parsedUrl = new URL(server); } catch { res.status(400).json({ error: "Invalid server URL" }); return; }
  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    res.status(400).json({ error: "Only http/https URLs are allowed" }); return;
  }

  let customHeaders: Record<string, string> = {};
  if (headersParam) { try { customHeaders = JSON.parse(headersParam); } catch { /* ignore */ } }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    // Collect the raw request body bytes
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const bodyBuf = Buffer.concat(chunks);

    const upstream = await fetch(server, {
      method: "POST",
      headers: {
        "Content-Type": req.headers["content-type"] ?? "application/octet-stream",
        ...customHeaders,
      },
      body: bodyBuf,
      signal: controller.signal,
    });

    if (!upstream.ok) {
      res.status(upstream.status).json({ error: `License server returned HTTP ${upstream.status}` });
      return;
    }

    const ct = upstream.headers.get("content-type") ?? "application/octet-stream";
    res.setHeader("Content-Type", ct);
    res.setHeader("Access-Control-Allow-Origin", "*");
    const buf = await upstream.arrayBuffer();
    res.send(Buffer.from(buf));
  } catch (e: unknown) {
    const isAbort = e instanceof Error && e.name === "AbortError";
    if (isAbort) { res.status(504).json({ error: "Request timed out" }); }
    else { logger.error({ err: e, server }, "License proxy failed"); res.status(502).json({ error: "Failed to reach license server" }); }
  } finally {
    clearTimeout(timer);
  }
});

/**
 * Stream proxy — forwards any HTTP/HTTPS URL with custom headers and rewrites
 * HLS manifest segment/playlist URLs so they also go through this proxy.
 *
 * Query params:
 *   url  — target URL (required)
 *   h    — JSON-serialised extra request headers (optional)
 */
router.get("/proxy/stream", async (req, res) => {
  const url = req.query["url"] as string | undefined;
  const headersParam = req.query["h"] as string | undefined;

  if (!url) {
    res.status(400).json({ error: "Missing url parameter" });
    return;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    res.status(400).json({ error: "Invalid URL" });
    return;
  }

  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    res.status(400).json({ error: "Only http/https URLs are allowed" });
    return;
  }

  let customHeaders: Record<string, string> = {};
  if (headersParam) {
    try { customHeaders = JSON.parse(headersParam); } catch { /* ignore malformed */ }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  // Forward Range header so Shaka can do byte-range requests for init
  // segments and seeking without re-fetching the whole resource.
  const upstreamHeaders: Record<string, string> = {
    "User-Agent": DEFAULT_UA,
    ...customHeaders,
  };
  if (req.headers["range"]) {
    upstreamHeaders["Range"] = req.headers["range"] as string;
  }

  try {
    const upstream = await fetch(url, {
      headers: upstreamHeaders,
      signal: controller.signal,
      redirect: "follow",
    });

    // 206 Partial Content is valid for range requests; only fail on errors.
    if (!upstream.ok && upstream.status !== 206) {
      res.status(upstream.status).json({ error: `Upstream returned HTTP ${upstream.status}` });
      return;
    }

    const ct = upstream.headers.get("content-type") ?? "";
    const isHls =
      ct.toLowerCase().includes("mpegurl") ||
      ct.toLowerCase().includes("x-mpegurl") ||
      /\.m3u8?(\?|$)/i.test(url);

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");

    if (isHls) {
      // HLS: all segment/playlist URLs are rewritten to proxy paths by
      // rewriteHlsManifest. Do NOT set X-Original-URL — Shaka's response
      // filter would restore the upstream base URL and then try to resolve
      // the already-proxied "/api/proxy/stream?url=..." paths against the
      // upstream origin, producing doubled proxy URLs.
      const text = await upstream.text();
      if (text.length > MAX_CONTENT_LENGTH) {
        res.status(413).json({ error: "Manifest too large" });
        return;
      }
      const rewritten = rewriteHlsManifest(text, url, headersParam ?? "");
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
      res.send(rewritten);
      return;
    }

    // Non-HLS (DASH MPD, fMP4 init/segments, TS segments, keys, etc.)
    // Expose the original URL so Shaka can resolve relative segment URLs in
    // DASH manifests against the correct upstream base before the request
    // filter converts them back to proxy paths.
    res.setHeader("Access-Control-Expose-Headers", "X-Original-URL");
    res.setHeader("X-Original-URL", upstream.url || url);

    // Forward range-response headers so the browser/Shaka know the byte
    // boundaries it received.
    const cl = upstream.headers.get("content-length");
    if (cl) res.setHeader("Content-Length", cl);
    const cr = upstream.headers.get("content-range");
    if (cr) res.setHeader("Content-Range", cr);
    const ar = upstream.headers.get("accept-ranges");
    if (ar) res.setHeader("Accept-Ranges", ar);
    res.setHeader("Content-Type", ct || "application/octet-stream");
    res.status(upstream.status);

    if (!upstream.body) { res.end(); return; }

    // ── Stream-pipe: forward bytes as they arrive, no full-buffer wait ─────
    // Previously we did `await arrayBuffer()` which forced the browser to
    // wait for the ENTIRE segment to download before receiving byte 1.
    // Piping cuts first-byte latency to just the upstream round-trip.
    const reader = upstream.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        // Honour backpressure: if the socket buffer is full, wait for drain.
        if (!res.write(value)) {
          await new Promise<void>((resolve) => res.once("drain", resolve));
        }
      }
    } finally {
      res.end();
    }
  } catch (e: unknown) {
    const isAbort = e instanceof Error && e.name === "AbortError";
    if (isAbort) {
      res.status(504).json({ error: "Request timed out" });
    } else {
      logger.error({ err: e, url }, "Stream proxy fetch failed");
      res.status(502).json({ error: "Failed to fetch stream" });
    }
  } finally {
    clearTimeout(timer);
  }
});

/**
 * Rewrite all URLs inside an HLS playlist to go through /api/proxy/stream.
 * Handles:
 *   - Plain URL lines (segments, sub-playlists)
 *   - URI="..." attributes in EXT-X-KEY, EXT-X-MEDIA, etc.
 */
function rewriteHlsManifest(text: string, baseUrl: string, headersParam: string): string {
  const base = new URL(baseUrl);

  function toProxy(rawUri: string): string {
    let absolute: string;
    try {
      absolute = rawUri.startsWith("http") ? rawUri : new URL(rawUri, base).toString();
    } catch {
      return rawUri;
    }
    const params = new URLSearchParams({ url: absolute });
    if (headersParam) params.set("h", headersParam);
    return `/api/proxy/stream?${params.toString()}`;
  }

  return text
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      if (trimmed.startsWith("#")) {
        // Rewrite URI="..." attributes inside directives
        return line.replace(/URI="([^"]+)"/g, (_, uri: string) => `URI="${toProxy(uri)}"`);
      }

      // Plain URL line
      return toProxy(trimmed);
    })
    .join("\n");
}

export default router;
