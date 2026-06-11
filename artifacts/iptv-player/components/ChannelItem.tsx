import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import React from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { Channel } from "@/utils/parsers";

interface Props {
  channel: Channel;
  onPress: () => void;
  isPlaying?: boolean;
}

export function ChannelItem({ channel, onPress, isPlaying }: Props) {
  const colors = useColors();
  const scale = new Animated.Value(1);

  const handlePressIn = () =>
    Animated.spring(scale, { toValue: 0.97, useNativeDriver: true, speed: 60, bounciness: 3 }).start();
  const handlePressOut = () =>
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 60, bounciness: 3 }).start();

  const hasLogoOverlay = !!(channel.logoOverlays && channel.logoOverlays.length > 0);

  const styles = StyleSheet.create({
    container: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: isPlaying ? colors.surfaceHighlight : "transparent",
    },
    logo: {
      width: 44, height: 44, borderRadius: 8,
      backgroundColor: colors.muted,
      alignItems: "center", justifyContent: "center", overflow: "hidden",
    },
    logoImage: { width: 44, height: 44, borderRadius: 8 },
    info: { flex: 1, marginLeft: 12 },
    name: {
      fontSize: 15, fontWeight: "500" as const,
      color: isPlaying ? colors.primary : colors.foreground,
    },
    group: { fontSize: 12, color: colors.mutedForeground, marginTop: 2 },
    right: { flexDirection: "row", alignItems: "center", gap: 6 },
    playingDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
    logoDot: {
      width: 8, height: 8, borderRadius: 4,
      backgroundColor: colors.primary,
    },
  });

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={() => { Haptics.selectionAsync(); onPress(); }}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
      >
        <View style={styles.container}>
          <View style={styles.logo}>
            {channel.logo ? (
              <Image source={{ uri: channel.logo }} style={styles.logoImage} contentFit="contain" />
            ) : (
              <Feather name="tv" size={20} color={colors.mutedForeground} />
            )}
          </View>
          <View style={styles.info}>
            <Text style={styles.name} numberOfLines={1}>{channel.name}</Text>
            <Text style={styles.group} numberOfLines={1}>{channel.group}</Text>
          </View>
          <View style={styles.right}>
            {isPlaying && <View style={styles.playingDot} />}
            {hasLogoOverlay && !isPlaying && <View style={styles.logoDot} />}
            <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}
