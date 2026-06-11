import type React from "react";
import type { StyleProp, ViewStyle } from "react-native";

export interface VideoPlayerRef {
  play: () => void;
  pause: () => void;
  replace: (source: { uri: string; headers?: Record<string, string>; [key: string]: unknown }) => void;
}

interface VideoPlayerProps {
  source: { uri?: string; headers?: Record<string, string>; [key: string]: unknown } | null;
  style?: StyleProp<ViewStyle>;
  onPlaying?: (playing: boolean) => void;
  onStatus?: (status: "loading" | "ready" | "error", errorMsg?: string) => void;
}

declare const VideoPlayer: React.ForwardRefExoticComponent<
  VideoPlayerProps & React.RefAttributes<VideoPlayerRef>
>;

export default VideoPlayer;
