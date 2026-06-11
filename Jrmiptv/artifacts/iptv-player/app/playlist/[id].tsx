import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChannelItem } from "@/components/ChannelItem";
import { usePlaylists } from "@/context/PlaylistContext";
import { useLogos } from "@/context/LogoContext";
import { useColors } from "@/hooks/useColors";
import { filterChannels, getGroups, Channel } from "@/utils/parsers";

export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors  = useColors();
  const insets  = useSafeAreaInsets();
  const { playlists } = usePlaylists();
  const { getLogoById } = useLogos();
  const playlist = playlists.find((p) => p.id === id);

  const [search,        setSearch]        = useState("");
  const [selectedGroup, setSelectedGroup] = useState("All");

  const groups = useMemo(() => {
    if (!playlist) return [];
    return ["All", ...getGroups(playlist.channels)];
  }, [playlist]);

  const filtered = useMemo(() => {
    if (!playlist) return [];
    return filterChannels(playlist.channels, search, selectedGroup);
  }, [playlist, search, selectedGroup]);

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      paddingTop: topPad + 8, paddingHorizontal: 16,
      paddingBottom: 12, backgroundColor: colors.background,
    },
    headerRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 14 },
    backBtn: {
      width: 38, height: 38, borderRadius: 19,
      backgroundColor: colors.muted, alignItems: "center", justifyContent: "center",
    },
    titleBlock: { flex: 1 },
    title: { fontSize: 20, fontWeight: "700" as const, color: colors.foreground },
    subtitle: { fontSize: 12, color: colors.mutedForeground, marginTop: 1 },
    searchRow: {
      flexDirection: "row", alignItems: "center",
      backgroundColor: colors.muted, borderRadius: 12,
      paddingHorizontal: 12, gap: 8, marginBottom: 12,
      borderWidth: 1, borderColor: colors.border,
    },
    searchInput: { flex: 1, paddingVertical: 11, fontSize: 14, color: colors.foreground },
    groupScroll: { marginBottom: 4 },
    groupScrollContent: { paddingHorizontal: 0, gap: 6 },
    groupChip: {
      paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20,
      backgroundColor: colors.muted, borderWidth: 1, borderColor: colors.border,
    },
    groupChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    groupChipText: { fontSize: 13, fontWeight: "500" as const, color: colors.mutedForeground },
    groupChipTextActive: { color: "#fff", fontWeight: "600" as const },
    divider: { height: 1, backgroundColor: colors.border },
    empty: { paddingTop: 80, alignItems: "center", gap: 12 },
    emptyText: { fontSize: 15, color: colors.mutedForeground },
    countBar: {
      paddingHorizontal: 16, paddingVertical: 8,
      borderBottomWidth: 1, borderBottomColor: colors.border,
      backgroundColor: colors.background,
    },
    countText: { fontSize: 12, color: colors.mutedForeground },
  });

  if (!playlist) {
    return (
      <View style={[styles.container, { alignItems: "center", justifyContent: "center" }]}>
        <Feather name="alert-circle" size={40} color={colors.mutedForeground} />
        <Text style={{ color: colors.mutedForeground, marginTop: 12 }}>Playlist not found</Text>
        <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 16 }}>
          <Text style={{ color: colors.primary }}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const buildLogoOverlaysJson = (channel: Channel): string => {
    if (!channel.logoOverlays?.length) return "";
    const resolved = channel.logoOverlays
      .map((o) => {
        const logo = getLogoById(o.logoId);
        if (!logo) return null;
        return { imageUrl: logo.imageUrl, corner: o.corner, size: logo.size ?? 1 };
      })
      .filter(Boolean);
    return resolved.length ? JSON.stringify(resolved) : "";
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => { Haptics.selectionAsync(); router.back(); }}
          >
            <Feather name="arrow-left" size={20} color={colors.foreground} />
          </TouchableOpacity>
          <View style={styles.titleBlock}>
            <Text style={styles.title} numberOfLines={1}>{playlist.name}</Text>
            <Text style={styles.subtitle}>{playlist.channels.length} channels</Text>
          </View>
          {playlist.drmConfig && (
            <View style={{
              flexDirection: "row", alignItems: "center", gap: 4,
              paddingHorizontal: 10, paddingVertical: 5,
              backgroundColor: "rgba(245,158,11,0.12)", borderRadius: 8,
            }}>
              <Feather name="lock" size={12} color={colors.warning} />
              <Text style={{ fontSize: 12, fontWeight: "600" as const, color: colors.warning }}>DRM</Text>
            </View>
          )}
        </View>

        <View style={styles.searchRow}>
          <Feather name="search" size={16} color={colors.mutedForeground} />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Search channels..."
            placeholderTextColor={colors.mutedForeground}
            clearButtonMode="while-editing"
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")}>
              <Feather name="x" size={16} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>

        <FlatList
          horizontal
          data={groups}
          keyExtractor={(g) => g}
          style={styles.groupScroll}
          contentContainerStyle={styles.groupScrollContent}
          showsHorizontalScrollIndicator={false}
          renderItem={({ item: group }) => (
            <Pressable
              style={[styles.groupChip, selectedGroup === group && styles.groupChipActive]}
              onPress={() => { Haptics.selectionAsync(); setSelectedGroup(group); }}
            >
              <Text style={[styles.groupChipText, selectedGroup === group && styles.groupChipTextActive]}>
                {group}
              </Text>
            </Pressable>
          )}
        />
      </View>

      <View style={styles.countBar}>
        <Text style={styles.countText}>
          {filtered.length} channel{filtered.length !== 1 ? "s" : ""}
          {selectedGroup !== "All" ? ` in ${selectedGroup}` : ""}
        </Text>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(ch) => ch.id}
        scrollEnabled={!!filtered.length}
        contentContainerStyle={{
          paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 16,
        }}
        ItemSeparatorComponent={() => <View style={styles.divider} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Feather name="tv" size={36} color={colors.mutedForeground} />
            <Text style={styles.emptyText}>No channels found</Text>
          </View>
        }
        renderItem={({ item: channel }) => (
          <ChannelItem
            channel={channel}
            onPress={() =>
              router.push({
                pathname: "/player",
                params: {
                  url: channel.url,
                  name: channel.name,
                  logo: channel.logo || "",
                  headersJson: channel.headers ? JSON.stringify(channel.headers) : "",
                  drmType: playlist.drmConfig?.type || "",
                  drmLicense: playlist.drmConfig?.licenseServer || "",
                  drmCert: playlist.drmConfig?.certificateUrl || "",
                  drmHeadersJson: playlist.drmConfig?.headers ? JSON.stringify(playlist.drmConfig.headers) : "",
                  clearKeysJson: playlist.drmConfig?.clearKeys ? JSON.stringify(playlist.drmConfig.clearKeys) : "",
                  logoOverlaysJson: buildLogoOverlaysJson(channel),
                },
              })
            }
          />
        )}
      />
    </View>
  );
}
