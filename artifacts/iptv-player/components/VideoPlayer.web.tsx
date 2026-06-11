/**
 * Web video player — uses HTML5 <video> with EME ClearKey support.
 * - ClearKey inline (kid→key map): keys provided directly from config
 * - ClearKey license server: POST to server, proxied through /api/proxy/license
 * - CORS for streams: all URLs go through /api/proxy/stream (see streamResolver.ts)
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

// ── ClearKey EME helpers ────────────────────────────────────────────────────

/** hex string → base64url (for building ClearKey license response) */
function hexToBase64Url(hex: string): string {
  let binary = "";
  for (let i = 0; i < hex.length; i += 2) {
    binary += String.fromCharCode(parseInt(hex.substring(i, i + 2), 16));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

/** base64url → hex string (for looking up KIDs in clearKeys map) */
function b64urlToHex(b64url: string): string {
  const std = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = std + "=".repeat((4 - (std.length % 4)) % 4);
  const binary = atob(padded);
  let hex = "";
  for (let i = 0; i < binary.length; i++) {
    hex += binary.charCodeAt(i).toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Set up ClearKey EME on a video element.
 * Returns a cleanup function (removes the encrypted listener).
 */
function setupClearKeyEME(
  el: HTMLVideoElement,
  drmRef: React.MutableRefObject<DrmOptions | null>
): (() => void) | null {
  if (
    !("requestMediaKeySystemAccess" in navigator) ||
    typeof (navigator as Navigator).requestMediaKeySystemAccess !== "function"
  ) {
    return null;
  }

  let cancelled = false;
  let encryptedHandler: ((e: Event) => void) | null = null;

  (navigator as Navigator)
    .requestMediaKeySystemAccess("org.w3.clearkey", [
      {
        initDataTypes: ["keyids", "cenc"],
        videoCapabilities: [
          { contentType: 'video/mp4; codecs="avc1.42E01E"' },
          { contentType: 'video/mp4; codecs="avc1.64001f"' },
          { contentType: 'video/mp4; codecs="avc1.640028"' },
          { contentType: 'video/webm; codecs="vp8"' },
        ],
        audioCapabilities: [
          { contentType: 'audio/mp4; codecs="mp4a.40.2"' },
          { contentType: 'audio/webm; codecs="opus"' },
        ],
      },
    ])
    .then(async (access) => {
      if (cancelled) return;
      const mediaKeys = await access.createMediaKeys();
      if (cancelled) return;
      await el.setMediaKeys(mediaKeys);
      if (cancelled) return;

      encryptedHandler = async (rawEvent: Event) => {
        const event = rawEvent as MediaEncryptedEvent;
        const drm = drmRef.current;
        if (!drm || drm.type !== "clearkey") return;

        const session = mediaKeys.createSession();
        try {
          if (!event.initData) return;
          await session.generateRequest(event.initDataType, event.initData);
        } catch {
          return;
        }

        session.addEventListener("message", async (msgEvent) => {
          // msgEvent.message is the license request bytes (JSON for ClearKey)
          try {
            if (drm.clearKeys && Object.keys(drm.clearKeys).length > 0) {
              // ── Inline keys ────────────────────────────────────────────────
              let kids: string[] = [];
              try {
                const req = JSON.parse(
                  new TextDecoder().decode(msgEvent.message)
                ) as { kids?: string[] };
                kids = req.kids ?? [];
              } catch {
                return;
              }

              const keys = kids.flatMap((b64Kid) => {
                const hexKid = b64urlToHex(b64Kid);
                const hexKey =
                  drm.clearKeys![hexKid] ??
                  drm.clearKeys![hexKid.toLowerCase()];
                if (!hexKey) return [];
                return [{ kty: "oct" as const, kid: b64Kid, k: hexToBase64Url(hexKey) }];
              });

              if (keys.length === 0) return;
              const license = JSON.stringify({ keys, type: "temporary" });
              await session.update(new TextEncoder().encode(license));
            } else if (drm.licenseServer) {
              // ── License server (proxied to avoid CORS) ─────────────────────
              const proxyUrl = `/api/proxy/license?server=${encodeURIComponent(drm.licenseServer)}&h=${encodeURIComponent(JSON.stringify(drm.headers ?? {}))}`;
              const resp = await fetch(proxyUrl, {
                method: "POST",
                headers: { "Content-Type": "application/octet-stream" },
                body: msgEvent.message,
              });
              if (resp.ok) {
                const licenseData = await resp.arrayBuffer();
                await session.update(new Uint8Array(licenseData));
              }
            }
          } catch {
            /* ignore key provision errors */
          }
        });
      };

      el.addEventListener("encrypted", encryptedHandler);
    })
    .catch(() => {
      /* ClearKey EME not available in this browser — silent fail */
    });

  return () => {
    cancelled = true;
    if (encryptedHandler) el.removeEventListener("encrypted", encryptedHandler);
  };
}

// ── Component ───────────────────────────────────────────────────────────────

const VideoPlayer = forwardRef<VideoPlayerRef, Props>(function VideoPlayer(
  { source, style, onPlaying, onStatus },
  ref
) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const drmRef = useRef<DrmOptions | null>(null);
  const emeCleanupRef = useRef<(() => void) | null>(null);

  // Keep DRM config in sync with source prop
  useEffect(() => {
    const drm = (source?.drm as DrmOptions | undefined) ?? null;
    drmRef.current = drm;
  }, [source]);

  // Set up EME once when the video element mounts (if ClearKey DRM is needed)
  const initEME = useCallback((el: HTMLVideoElement) => {
    emeCleanupRef.current?.();
    emeCleanupRef.current = setupClearKeyEME(el, drmRef);
  }, []);

  useImperativeHandle(ref, () => ({
    play: () => {
      videoRef.current?.play().catch(() => {});
    },
    pause: () => {
      videoRef.current?.pause();
    },
    replace: (src) => {
      // Update DRM ref so encrypted event handler uses the new config
      drmRef.current = src.drm ?? null;
      const el = videoRef.current;
      if (!el) return;
      el.src = src.uri ?? "";
      el.load();
      el.play().catch(() => {});
    },
  }));

  // Attach/update source
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const uri = source?.uri ?? "";
    if (!uri) return;
    el.src = uri;
    el.load();
    el.play().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source?.uri]);

  // Wire up events
  const onStatusRef = useRef(onStatus);
  const onPlayingRef = useRef(onPlaying);
  useEffect(() => { onStatusRef.current = onStatus; }, [onStatus]);
  useEffect(() => { onPlayingRef.current = onPlaying; }, [onPlaying]);

  // Build inline style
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
      videoRef.current = el;
      if (!el) return;

      el.addEventListener("playing", () => onPlayingRef.current?.(true));
      el.addEventListener("pause",   () => onPlayingRef.current?.(false));
      el.addEventListener("ended",   () => onPlayingRef.current?.(false));
      el.addEventListener("waiting", () => onStatusRef.current?.("loading"));
      el.addEventListener("canplay", () => onStatusRef.current?.("ready"));
      el.addEventListener("error", () => {
        const code = el.error?.code;
        const msg  = el.error?.message || "Stream failed to load";
        onPlayingRef.current?.(false);
        onStatusRef.current?.("error", `${msg} (code ${code})`);
      });

      // Set up ClearKey EME — must happen after element is in DOM
      initEME(el);
    },
    src:         source?.uri ?? "",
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
