/**
 * Native video player (iOS / Android) — wraps expo-video VideoView.
 * Exposes play/pause/replace via imperative ref.
 */
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
} from "react";
import { StyleProp, ViewStyle } from "react-native";
import { VideoView, useVideoPlayer, VideoSource } from "expo-video";

export interface VideoPlayerRef {
  play: () => void;
  pause: () => void;
  replace: (source: VideoSource) => void;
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
  const player = useVideoPlayer(source, (p) => {
    p.loop = true;
    if (source) p.play();
  });

  useImperativeHandle(ref, () => ({
    play:    () => player.play(),
    pause:   () => player.pause(),
    replace: (src) => { player.replace(src); player.play(); },
  }));

  useEffect(() => {
    if (!source) return;
    player.replace(source);
    player.play();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source?.uri]);

  useEffect(() => {
    const sub = player.addListener("statusChange", ({ status, error }) => {
      if (status === "readyToPlay") onStatus?.("ready");
      else if (status === "error")  onStatus?.("error", error?.message ?? "Playback error");
      else                          onStatus?.("loading");
    });
    return () => sub.remove();
  }, [player, onStatus]);

  useEffect(() => {
    const sub = player.addListener("playingChange", ({ isPlaying }) => onPlaying?.(isPlaying));
    return () => sub.remove();
  }, [player, onPlaying]);

  return (
    <VideoView
      player={player}
      style={style}
      nativeControls={false}
      contentFit="contain"
    />
  );
});

export default VideoPlayer;
