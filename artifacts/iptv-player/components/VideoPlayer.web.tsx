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
  // Set to true when shaka.Player.isBrowserSupported() is false (old iOS / unsupported
  // browser) so that channel-switch effects know to use native <video> directly.
  const isNativeFallbackRef = useRef(false);
  // true while native <video> is managing playback (not Shaka/MSE).
  // Prevents Shaka's MSE teardown from triggering the native error listener.
  const usingNativeRef = useRef(false);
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

  // Decode the original upstream URL from a proxy URI so we can inspect the
  // stream format (HLS vs DASH) without making a network request.
  function getOriginalUrl(proxyUri: string): string {
    try {
      return (
        new URL(proxyUri, window.location.origin).searchParams.get("url") ??
        proxyUri
      );
    } catch {
      return proxyUri;
    }
  }

  // Load a stream URI.
  //
  // Strategy:
  //   1. Old/unsupported browsers (isBrowserSupported = false): native <video>.
  //   2. iOS + HLS (detected by .m3u8 URL) + no DRM: native <video> directly.
  //      Safari's hardware-accelerated HLS is far faster than Shaka/MSE.
  //   3. Everything else (DASH, DRM, desktop): Shaka first.
  //      iOS Shaka failure + no DRM → native fallback (HLS still plays).
  //
  // usingNativeRef tracks which path is active so that Shaka's MSE teardown
  // cannot accidentally trigger the native <video> error listener.
  const loadStream = useCallback(async (uri: string) => {
    if (!uri) return;
    const player = playerRef.current;
    const el     = videoRef.current;
    const drm    = drmRef.current;
    const hasDrm = !!drm?.type;

    const isIOS =
      typeof navigator !== "undefined" &&
      /iPad|iPhone|iPod/.test(navigator.userAgent);

    // ── Path 1: isBrowserSupported = false (old iOS / unsupported browser) ──
    if (isNativeFallbackRef.current && !player) {
      if (!el) return;
      usingNativeRef.current = true;
      onStatusRef.current?.("loading");
      el.src = uri;
      el.load();
      el.play().catch(() => {});
      return;
    }

    if (!player) return;

    // ── Path 2: iOS + HLS + no DRM → native video (best performance) ────────
    // Shaka/MSE proxies every TS segment through /api/proxy which is much
    // slower than Safari's own HLS stack. Skip Shaka for plain HLS on iOS.
    if (isIOS && !hasDrm) {
      const originalUrl = getOriginalUrl(uri);
      if (/\.m3u8/i.test(originalUrl) && el) {
        usingNativeRef.current = true;
        onStatusRef.current?.("loading");
        try { await player.unload(); } catch { /* ignore */ }
        el.src = uri;
        el.load();
        el.play().catch(() => {});
        return;
      }
    }

    // ── Path 3: Shaka (DASH / DRM / non-HLS / desktop) ──────────────────────
    usingNativeRef.current = false; // Shaka owns the element now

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
      await el?.play().catch(() => {});
    } catch (e: unknown) {
      const err = e as { code?: number; message?: string; data?: unknown[] } | null;

      // iOS + ClearKey DRM + error 3016 (EME not available):
      // Best-effort: try loading the stream WITHOUT DRM config. Some IPTV
      // streams advertise ClearKey in the manifest but the content is also
      // reachable unencrypted (server doesn't enforce key usage). If that
      // also fails, Shaka will throw again and we surface the friendly msg.
      if (isIOS && hasDrm && err?.code === 3016) {
        try {
          player.configure({ drm: { clearKeys: {} } });
          await player.load(uri);
          await el?.play().catch(() => {});
          return; // stream playable without EME — we're done
        } catch {
          // Still failed — fall through to show the friendly error below.
        }
        onStatusRef.current?.(
          "error",
          "DRM not supported on iOS Safari (requires FairPlay). Use a desktop browser."
        );
        onPlayingRef.current?.(false);
        return;
      }

      // iOS + no DRM: Shaka failed (DASH on iOS, proxy issue, etc.).
      // Fall back to native <video>. HLS will play; DASH won't but there
      // is nothing better we can do.
      if (isIOS && !hasDrm && el) {
        usingNativeRef.current = true;
        try { await player.unload(); } catch { /* ignore */ }
        el.src = uri;
        el.load();
        el.play().catch(() => {});
        return;
      }

      // All other failures: surface the Shaka error.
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
        // Fallback for unsupported browsers (e.g. old iOS): native <video>.
        // Set both flags so channel-switch effects and error listener behave.
        isNativeFallbackRef.current = true;
        usingNativeRef.current = true;
        const uri = sourceRef.current?.uri ?? "";
        if (uri && el) {
          onStatusRef.current?.("loading");
          el.src = uri; el.load(); el.play().catch(() => {});
        }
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
          // 3016 = REQUESTED_KEY_SYSTEM_CONFIG_UNAVAILABLE.
          // iOS Safari only supports FairPlay — ClearKey/Widevine/PlayReady
          // EME are not available. Surface a clear message instead of the
          // opaque "Shaka Error 3016".
          const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
          if (code === 3016 && isIOS) {
            onStatusRef.current?.(
              "error",
              "DRM not supported on iOS Safari (requires FairPlay). Use a desktop browser."
            );
            return;
          }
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
  // The init IIFE handles the very first load; this only fires on channel
  // switches (when playerRef is already set) or when in native-fallback mode.
  useEffect(() => {
    if (source?.uri && (playerRef.current || isNativeFallbackRef.current)) {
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
        // Ignore native <video> errors while Shaka/MSE is managing the element.
        // Shaka's MSE teardown can trigger spurious native errors that would
        // overwrite the real Shaka error already shown to the user.
        if (!usingNativeRef.current) return;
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
