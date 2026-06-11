import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useColors } from "@/hooks/useColors";
import { Playlist } from "@/utils/parsers";

interface Props {
  playlist: Playlist;
  onPress: () => void;
  onRefresh: () => Promise<void>;
  onDelete: () => void;
  onDrmConfig: () => void;
}

const FORMAT_LABEL: Record<string, string> = {
  m3u: "M3U",
  xspf: "XSPF",
  json: "JSON",
  unknown: "AUTO",
};

export function PlaylistCard({ playlist, onPress, onRefresh, onDelete, onDrmConfig }: Props) {
  const colors = useColors();
  const [refreshing, setRefreshing] = useState(false);
  const scale = new Animated.Value(1);

  const handlePressIn = () => {
    Animated.spring(scale, { toValue: 0.97, useNativeDriver: true, speed: 50, bounciness: 4 }).start();
  };
  const handlePressOut = () => {
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 50, bounciness: 4 }).start();
  };

  const handleDelete = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert("Remove Playlist", `Remove "${playlist.name}"?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: onDelete },
    ]);
  };

  const handleRefresh = async () => {
    if (!playlist.url) return;
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await onRefresh();
    setRefreshing(false);
  };

  const timeAgo = (ts: number) => {
    const diff = Date.now() - ts;
    const m = Math.floor(diff / 60000);
    const h = Math.floor(m / 60);
    const d = Math.floor(h / 24);
    if (d > 0) return `${d}d ago`;
    if (h > 0) return `${h}h ago`;
    if (m > 0) return `${m}m ago`;
    return "just now";
  };

  const styles = StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 12,
      overflow: "hidden",
    },
    accentBar: {
      height: 3,
      backgroundColor: colors.primary,
    },
    body: {
      padding: 16,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      flex: 1,
    },
    iconWrap: {
      width: 42,
      height: 42,
      borderRadius: 10,
      backgroundColor: colors.muted,
      alignItems: "center",
      justifyContent: "center",
    },
    name: {
      fontSize: 16,
      fontWeight: "600" as const,
      color: colors.foreground,
      flex: 1,
    },
    meta: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginTop: 10,
    },
    chip: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      backgroundColor: colors.muted,
    },
    chipText: {
      fontSize: 11,
      fontWeight: "600" as const,
      color: colors.accent,
      letterSpacing: 0.5,
    },
    metaText: {
      fontSize: 12,
      color: colors.mutedForeground,
    },
    channelCount: {
      fontSize: 12,
      color: colors.mutedForeground,
    },
    actions: {
      flexDirection: "row",
      gap: 8,
      marginTop: 14,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    actionBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 8,
      backgroundColor: colors.muted,
    },
    actionBtnDanger: {
      backgroundColor: "rgba(239,68,68,0.12)",
    },
    actionText: {
      fontSize: 13,
      color: colors.mutedForeground,
    },
    actionTextDanger: {
      color: colors.destructive,
    },
    drmBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      backgroundColor: "rgba(245,158,11,0.15)",
    },
    drmText: {
      fontSize: 11,
      fontWeight: "600" as const,
      color: colors.warning,
    },
  });

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={() => { Haptics.selectionAsync(); onPress(); }}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
      >
        <View style={styles.card}>
          <View style={styles.accentBar} />
          <View style={styles.body}>
            <View style={styles.row}>
              <View style={styles.titleRow}>
                <View style={styles.iconWrap}>
                  <Feather name="tv" size={20} color={colors.primary} />
                </View>
                <Text style={styles.name} numberOfLines={1}>{playlist.name}</Text>
              </View>
            </View>

            <View style={styles.meta}>
              <View style={styles.chip}>
                <Text style={styles.chipText}>{FORMAT_LABEL[playlist.format] || "M3U"}</Text>
              </View>
              <Text style={styles.channelCount}>
                {playlist.channels.length} channels
              </Text>
              {playlist.drmConfig && (
                <View style={styles.drmBadge}>
                  <Feather name="lock" size={10} color={colors.warning} />
                  <Text style={styles.drmText}>DRM</Text>
                </View>
              )}
              {playlist.lastLoaded && (
                <Text style={styles.metaText}>{timeAgo(playlist.lastLoaded)}</Text>
              )}
            </View>

            <View style={styles.actions}>
              {playlist.url && (
                <TouchableOpacity style={styles.actionBtn} onPress={handleRefresh} disabled={refreshing}>
                  {refreshing
                    ? <ActivityIndicator size="small" color={colors.primary} />
                    : <Feather name="refresh-cw" size={13} color={colors.mutedForeground} />}
                  <Text style={styles.actionText}>Refresh</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.actionBtn} onPress={onDrmConfig}>
                <Feather name="shield" size={13} color={colors.mutedForeground} />
                <Text style={styles.actionText}>DRM</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, styles.actionBtnDanger]}
                onPress={handleDelete}
              >
                <Feather name="trash-2" size={13} color={colors.destructive} />
                <Text style={[styles.actionText, styles.actionTextDanger]}>Remove</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}
