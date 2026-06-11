/**
 * Web video player — uses HTML5 <video> with playsInline + controls=false.
 * Prevents Safari from showing its native overlay UI.
 * Exposes play/pause/replace via imperative ref.
 */
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import { StyleProp, ViewStyle } from "react-native";

export interface VideoPlayerRef {
  play: () => void;
  pause: () => void;
  replace: (source: { uri: string; headers?: Record<string, string> }) => void;
}

interface VideoSource {
  uri?: string;
  headers?: Record<string, string>;
  // drm is silently ignored on web (browser handles DRM via EME separately)
  [key: string]: unknown;
}

interface Props {
  source: VideoSource | null;
  style?: StyleProp<ViewStyle>;
  onPlaying?: (playing: boolean) => void;
  onStatus?: (status: "loading" | "ready" | "error", errorMsg?: string) => void;
}

const VideoPlayer = forwardRef<VideoPlayerRef, Props>(function VideoPlayer(
  { source, style, onPlaying, onStatus },
  ref
) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useImperativeHandle(ref, () => ({
    play: () => {
      videoRef.current?.play().catch(() => {});
    },
    pause: () => {
      videoRef.current?.pause();
    },
    replace: (src) => {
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

  // Build inline style from RN StyleProp (best-effort flat object)
  const flatStyle: React.CSSProperties = {
    width: "100%",
    height: "100%",
    objectFit: "contain",
    display: "block",
    backgroundColor: "#000",
    outline: "none",
    // Prevent Safari from showing its video overlay / status bar
    WebkitAppearance: "none",
  } as React.CSSProperties;
  void style; // not applied to HTML element (RN ViewStyle ≠ CSS)

  return React.createElement("video", {
    ref: (el: HTMLVideoElement | null) => {
      videoRef.current = el;
      if (!el) return;

      el.addEventListener("playing",  () => onPlayingRef.current?.(true));
      el.addEventListener("pause",    () => onPlayingRef.current?.(false));
      el.addEventListener("ended",    () => onPlayingRef.current?.(false));
      el.addEventListener("waiting",  () => onStatusRef.current?.("loading"));
      el.addEventListener("canplay",  () => onStatusRef.current?.("ready"));
      el.addEventListener("error",    () => {
        const code = el.error?.code;
        const msg  = el.error?.message || "Stream failed to load";
        onPlayingRef.current?.(false);
        onStatusRef.current?.("error", `${msg} (code ${code})`);
      });
    },
    src:          source?.uri ?? "",
    autoPlay:     true,
    playsInline:  true,               // Prevents iOS fullscreen takeover
    controls:     false,              // Hide Safari's native controls
    loop:         true,
    style:        flatStyle,
    // Extra Safari / iOS attributes (must be passed as props for React to set them)
    "x-webkit-airplay":        "allow",
    "webkit-playsinline":      true,
    "disablePictureInPicture": true,
  });
});

export default VideoPlayer;
