import { Router } from "express";
import { logger } from "../lib/logger";

const router = Router();

const FETCH_TIMEOUT_MS = 20_000;
const MAX_CONTENT_LENGTH = 50 * 1024 * 1024;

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

    const contentType = response.headers.get("content-type") ?? "text/plain";
    const text = await response.text();

    if (text.length > MAX_CONTENT_LENGTH) {
      res.status(413).json({ error: "Playlist too large" });
      return;
    }

    res.setHeader("Content-Type", contentType.startsWith("text/") ? contentType : "text/plain; charset=utf-8");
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

export default router;
