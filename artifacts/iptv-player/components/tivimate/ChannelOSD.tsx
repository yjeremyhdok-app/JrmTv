import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Channel } from "@/utils/parsers";
import { XMLTVProgram } from "@/utils/xmltvParser";

interface Props {
  channel: Channel | null;
  channelIndex: number;
  program: XMLTVProgram | null;
  visible: boolean;
  playlistName?: string;
  resolution?: string;
}

function formatTime(ms: number): string {
  const d = new Date(ms);
  return `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
}

function progressPercent(prog: XMLTVProgram): number {
  const now = Date.now();
  if (now < prog.startTime) return 0;
  if (now >= prog.endTime) return 100;
  return ((now - prog.startTime) / (prog.endTime - prog.startTime)) * 100;
}

const RES_COLORS: Record<string, string> = {
  "4K": "#8B5CF6", FHD: "#10B981", HD: "#3B82F6", SD: "#6B7280",
};

export function ChannelOSD({ channel, channelIndex, program, visible, playlistName, resolution }: Props) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    if (visible && channel) {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: false }),
        Animated.timing(translateY, { toValue: 0, duration: 180, useNativeDriver: false }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: false }),
        Animated.timing(translateY, { toValue: 20, duration: 220, useNativeDriver: false }),
      ]).start();
    }
  }, [visible, channel]);

  if (!channel) return null;

  const pct = program ? progressPercent(program) : 0;

  return (
    <Animated.View style={[s.container, { opacity, transform: [{ translateY }] }]}>
      <View style={s.inner}>
        {/* Channel number + logo */}
        <View style={s.channelInfo}>
          <Text style={s.channelNum}>{channelIndex}</Text>
          {channel.logo ? (
            <Image source={{ uri: channel.logo }} style={s.logo} contentFit="contain" />
          ) : (
            <View style={s.logoFallback}>
              <Text style={s.logoFallbackText}>{channel.name.slice(0, 2).toUpperCase()}</Text>
            </View>
          )}
          <View style={s.channelNameBlock}>
            <View style={s.nameRow}>
              <Text style={s.channelName} numberOfLines={1}>{channel.name}</Text>
              {resolution && (
                <View style={[s.resBadge, { backgroundColor: (RES_COLORS[resolution.toUpperCase()] ?? RES_COLORS.SD) + "33", borderColor: (RES_COLORS[resolution.toUpperCase()] ?? RES_COLORS.SD) + "88" }]}>
                  <Text style={[s.resBadgeText, { color: RES_COLORS[resolution.toUpperCase()] ?? RES_COLORS.SD }]}>{resolution.toUpperCase()}</Text>
                </View>
              )}
            </View>
            {(playlistName || channel.group) ? (
              <Text style={s.groupName} numberOfLines={1}>{playlistName || channel.group}</Text>
            ) : null}
          </View>
        </View>

        {/* Program info */}
        {program && (
          <View style={s.programBlock}>
            <View style={s.programHeaderRow}>
              <Text style={s.programTitle} numberOfLines={1}>{program.title}</Text>
              <Text style={s.programTime}>
                {formatTime(program.startTime)} — {formatTime(program.endTime)}
              </Text>
            </View>
            {program.description ? (
              <Text style={s.programDesc} numberOfLines={1}>{program.description}</Text>
            ) : null}
            {/* Progress bar */}
            <View style={s.progressBg}>
              <View style={[s.progressFill, { width: `${pct}%` as any }]} />
            </View>
          </View>
        )}

        {!program && (
          <View style={s.programBlock}>
            <Text style={s.noProgramText}>No EPG information</Text>
          </View>
        )}
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  container: {
    position: "absolute",
    bottom: 28,
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 1000,
    pointerEvents: "none",
  } as any,
  inner: {
    backgroundColor: "rgba(10,12,24,0.92)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#1e2535",
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 10,
    maxWidth: 560,
    width: "90%",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 20,
  },
  channelInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  channelNum: {
    fontSize: 22,
    fontWeight: "700",
    color: "#8899aa",
    minWidth: 28,
    textAlign: "right",
  },
  logo: {
    width: 48,
    height: 32,
    borderRadius: 4,
  },
  logoFallback: {
    width: 48,
    height: 32,
    borderRadius: 4,
    backgroundColor: "#1e2535",
    alignItems: "center",
    justifyContent: "center",
  },
  logoFallbackText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#5a6b7c",
  },
  channelNameBlock: {
    flex: 1,
    gap: 2,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "nowrap",
  },
  channelName: {
    fontSize: 18,
    fontWeight: "700",
    color: "#e8edf2",
    flexShrink: 1,
  },
  resBadge: {
    borderRadius: 5,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  resBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  groupName: {
    fontSize: 12,
    color: "#5a6b7c",
  },
  programBlock: {
    gap: 5,
  },
  programHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  programTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600",
    color: "#c8d4e0",
  },
  programTime: {
    fontSize: 12,
    color: "#5a6b7c",
  },
  programDesc: {
    fontSize: 12,
    color: "#5a6b7c",
    lineHeight: 16,
  },
  progressBg: {
    height: 3,
    backgroundColor: "#1e2535",
    borderRadius: 2,
    overflow: "hidden",
    marginTop: 2,
  },
  progressFill: {
    height: 3,
    backgroundColor: "#3B82F6",
    borderRadius: 2,
  },
  noProgramText: {
    fontSize: 13,
    color: "#3a4555",
    fontStyle: "italic",
  },
});
