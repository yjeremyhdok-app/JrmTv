/**
 * Web video player — Shaka Player for DASH + HLS + EME ClearKey.
 *
 * Architecture:
 *   - Shaka handles DASH/HLS manifest parsing, segment fetching, and ClearKey EME.
 *   - A network request filter proxies all external URLs through /api/proxy/stream
 *     (resolves CORS and forwards auth headers).
 *   - A response filter sets response.uri to the original upstream URL (via the
 *     X-Original-URL header set by the proxy) so Shaka resolves relative segment
 *     URLs against the correct base.
 *   - ClearKey inline keys → player.configure({ drm: { clearKeys } })
 *   - ClearKey license server → proxied through /api/proxy/license
 */
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import { StyleProp, ViewStyle } from "react-native";

export interface DrmOptions {
  type: string;
  clearKeys?: Record<string, string>;
  licenseServer?: string;
  headers?: Record<string, string>;
  base64CertificateData?: string;
}

export interface VideoPlayerRef {
  play: () => void;
  pause: () => void;
  replace: (source: {
    uri?: string;
    headers?: Record<string, string>;
    drm?: DrmOptions;
  }) => void;
}

interface VideoSource {
  uri?: string;
  headers?: Record<string, string>;
  drm?: DrmOptions;
  [key: string]: unknown;
}

interface Props {
  source: VideoSource | null;
  style?: StyleProp<ViewStyle>;
  onPlaying?: (playing: boolean) => void;
  onStatus?: (status: "loading" | "ready" | "error", errorMsg?: string) => void;
}

// Shaka Player is loaded via a <script> tag at runtime to avoid Metro bundler
// symlink issues with pnpm workspaces. The compiled bundle is served by the API
// server at /api/shaka-player.js so no CDN dependency is needed.

let _shakaLoadPromise: Promise<void> | null = null;

function ensureShaka(): Promise<void> {
  // Already on window (loaded by a previous call)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if ((window as any).shaka?.Player) return Promise.resolve();
  if (_shakaLoadPromise) return _shakaLoadPromise;

  _shakaLoadPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/api/shaka-player.js";
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error("Failed to load Shaka Player from /api/shaka-player.js"));
    document.head.appendChild(script);
  });
  return _shakaLoadPromise;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getShaka(): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (window as any).shaka;
}

const VideoPlayer = forwardRef<VideoPlayerRef, Props>(function VideoPlayer(
  { source, style, onPlaying, onStatus },
  ref
) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const playerRef = useRef<any>(null);
  const drmRef = useRef<DrmOptions | null>(null);
  const customHeadersRef = useRef<Record<string, string>>({});
  const sourceRef = useRef(source);

  const onStatusRef = useRef(onStatus);
  const onPlayingRef = useRef(onPlaying);
  useEffect(() => { onStatusRef.current = onStatus; }, [onStatus]);
  useEffect(() => { onPlayingRef.current = onPlaying; }, [onPlaying]);

  // Keep sourceRef, drmRef, customHeadersRef in sync with props (runs before
  // source-URI effects below, because useEffect order = declaration order).
  useEffect(() => {
    sourceRef.current = source;
    drmRef.current = (source?.drm as DrmOptions | undefined) ?? null;
    customHeadersRef.current = {
      ...(source?.headers ?? {}),
      ...(source?.drm?.headers ?? {}),
    };
  }, [source]);

  // Load a stream URI.
  // On iOS Safari, MSE/Shaka is unreliable — use native <video> for non-DRM
  // streams (HLS plays natively). Only route through Shaka when DRM is set.
  const loadStream = useCallback(async (uri: string) => {
    if (!uri) return;
    const player = playerRef.current;
    const el    = videoRef.current;
    const drm   = drmRef.current;
    const hasDrm = !!drm?.type;

    const isIOS =
      typeof navigator !== "undefined" &&
      /iPad|iPhone|iPod/.test(navigator.userAgent);

    // ── iOS non-DRM path: native <video> ────────────────────────────────────
    if (isIOS && !hasDrm) {
      if (!el) return;
      onStatusRef.current?.("loading");
      // Unload Shaka so MSE doesn't conflict with the native src assignment
      if (player) { try { await player.unload(); } catch { /* ignore */ } }
      el.src = uri;
      el.load();
      el.play().catch(() => {});
      return;
    }

    // ── Shaka path (desktop + iOS DRM) ──────────────────────────────────────
    if (!player) return;

    const hasInlineKeys =
      drm?.type === "clearkey" &&
      drm.clearKeys &&
      Object.keys(drm.clearKeys).length > 0;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const drmCfg: Record<string, any> = {
      clearKeys: hasInlineKeys ? drm!.clearKeys! : {},
    };
    if (drm?.type === "clearkey" && drm.licenseServer) {
      drmCfg.servers = { "org.w3.clearkey": drm.licenseServer };
    }

    player.configure({ drm: drmCfg });

    try {
      onStatusRef.current?.("loading");
      await player.load(uri);
      await videoRef.current?.play().catch(() => {});
    } catch (e: unknown) {
      const err = e as { code?: number; message?: string; data?: unknown[] } | null;
      // Include any extra data Shaka attaches (HTTP status, URL) for debugging
      const extra = err?.data
        ? ` [${(err.data as unknown[]).slice(0, 2).join(", ")}]`
        : "";
      const msg = `Load failed${err?.code != null ? ` (code ${err.code})` : ""}${err?.message ? `: ${err.message}` : ""}${extra}`;
      onStatusRef.current?.("error", msg);
      onPlayingRef.current?.(false);
    }
  }, []);

  // Initialise Shaka Player once, when the component mounts.
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    let active = true;

    (async () => {
      await ensureShaka();
      const shaka = getShaka();
      if (!shaka || !active) return;

      shaka.polyfill.installAll();

      if (!shaka.Player.isBrowserSupported()) {
        // Fallback for unsupported browsers: native <video> (HLS only on Safari).
        const uri = sourceRef.current?.uri ?? "";
        if (uri) { el.src = uri; el.load(); el.play().catch(() => {}); }
        return;
      }

      const player = new shaka.Player();
      await player.attach(el);
      if (!active) { player.destroy().catch(() => {}); return; }
      playerRef.current = player;

      const net = player.getNetworkingEngine();
      const RequestType = shaka.net.NetworkingEngine.RequestType;

      // ── Request filter: proxy every external URL ──────────────────────────
      net.registerRequestFilter(
        (type: number, request: { uris: string[] }) => {
          for (let i = 0; i < request.uris.length; i++) {
            const uri = request.uris[i];
            if (
              !uri ||
              uri.startsWith("/") ||
              uri.startsWith(window.location.origin)
            ) continue;

            const h = customHeadersRef.current;
            const hParam =
              Object.keys(h).length > 0
                ? `&h=${encodeURIComponent(JSON.stringify(h))}`
                : "";

            if (type === RequestType.LICENSE) {
              // License requests → license proxy (POST-capable)
              request.uris[i] =
                `/api/proxy/license?server=${encodeURIComponent(uri)}${hParam}`;
            } else {
              // Manifest + segment requests → stream proxy
              request.uris[i] =
                `/api/proxy/stream?url=${encodeURIComponent(uri)}${hParam}`;
            }
          }
        }
      );

      // ── Response filter: restore original URL for relative-URL resolution ─
      net.registerResponseFilter(
        (
          _type: number,
          response: { headers: Record<string, string>; uri: string }
        ) => {
          const orig = response.headers?.["x-original-url"];
          if (orig) response.uri = orig;
        }
      );

      // ── Error events ──────────────────────────────────────────────────────
      player.addEventListener(
        "error",
        (event: { detail?: { code?: number; message?: string } }) => {
          const code = event.detail?.code ?? "?";
          const msg = event.detail?.message ?? "Playback error";
          onPlayingRef.current?.(false);
          onStatusRef.current?.("error", `${msg} (code ${code})`);
        }
      );

      // Load the source that was set before the player was ready.
      const src = sourceRef.current;
      if (src?.uri) await loadStream(src.uri);
    })().catch((e: unknown) => {
      if (active)
        onStatusRef.current?.("error", `Player init failed: ${String(e)}`);
    });

    return () => {
      active = false;
      const p = playerRef.current;
      playerRef.current = null;
      p?.destroy().catch(() => {});
    };
  }, [loadStream]);

  // Re-load when the stream URI changes after initial mount.
  // On iOS, Shaka may not initialise (playerRef stays null) but native video
  // still needs to be updated, so allow the call when videoRef is available.
  useEffect(() => {
    const isIOS =
      typeof navigator !== "undefined" &&
      /iPad|iPhone|iPod/.test(navigator.userAgent);
    const hasDrm = !!drmRef.current?.type;
    const canLoadNative = isIOS && !hasDrm && !!videoRef.current;
    if (source?.uri && (playerRef.current || canLoadNative)) {
      loadStream(source.uri);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source?.uri]);

  useImperativeHandle(ref, () => ({
    play: () => {
      videoRef.current?.play().catch(() => {});
    },
    pause: () => {
      videoRef.current?.pause();
    },
    replace: (src) => {
      drmRef.current = src.drm ?? null;
      customHeadersRef.current = {
        ...(src.headers ?? {}),
        ...(src.drm?.headers ?? {}),
      };
      if (src.uri) loadStream(src.uri);
    },
  }));

  const flatStyle: React.CSSProperties = {
    width: "100%",
    height: "100%",
    objectFit: "contain",
    display: "block",
    backgroundColor: "#000",
    outline: "none",
    WebkitAppearance: "none",
  } as React.CSSProperties;
  void style;

  return React.createElement("video", {
    ref: (el: HTMLVideoElement | null) => {
      if (el === videoRef.current) return;
      videoRef.current = el;
      if (!el) return;

      // Wire up HTML5 media events (once, when element first mounts).
      el.addEventListener("playing", () => onPlayingRef.current?.(true));
      el.addEventListener("pause",   () => onPlayingRef.current?.(false));
      el.addEventListener("ended",   () => onPlayingRef.current?.(false));
      el.addEventListener("waiting", () => onStatusRef.current?.("loading"));
      el.addEventListener("canplay", () => onStatusRef.current?.("ready"));
      el.addEventListener("error", () => {
        const code = el.error?.code;
        const msg = el.error?.message || "Stream failed to load";
        onPlayingRef.current?.(false);
        onStatusRef.current?.("error", `${msg} (code ${code})`);
      });
    },
    autoPlay:    true,
    playsInline: true,
    controls:    false,
    loop:        true,
    style:       flatStyle,
    "x-webkit-airplay":        "allow",
    "webkit-playsinline":      true,
    "disablePictureInPicture": true,
  });
});

export default VideoPlayer;
