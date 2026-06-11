import { Feather } from "@expo/vector-icons";
import React, { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useColors } from "@/hooks/useColors";
import { Playlist } from "@/utils/parsers";

export interface GroupSelection {
  playlistId: string | null; // null = all playlists
  group: string; // "all", "favorites", or group name
}

interface Props {
  playlists: Playlist[];
  selected: GroupSelection;
  onSelect: (s: GroupSelection) => void;
  favoriteCount: number;
  onAddPlaylist?: () => void;
  accentColor?: string;
}

export function GroupPanel({
  playlists,
  selected,
  onSelect,
  favoriteCount,
  onAddPlaylist,
  accentColor = "#3B82F6",
}: Props) {
  const colors = useColors();
  // Track which playlists are expanded
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    playlists.forEach((p) => { init[p.id] = true; });
    return init;
  });

  function toggleExpanded(id: string) {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function isActive(playlistId: string | null, group: string) {
    return selected.playlistId === playlistId && selected.group === group;
  }

  const itemStyle = (active: boolean) => [
    s.item,
    active && { backgroundColor: `${accentColor}22` },
  ];

  const itemTextStyle = (active: boolean) => [
    s.itemText,
    { color: active ? accentColor : "#9aa5b4" },
  ];

  return (
    <View style={s.panel}>
      <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
        {/* Global: Favorites */}
        <Pressable
          style={itemStyle(isActive(null, "favorites"))}
          onPress={() => onSelect({ playlistId: null, group: "favorites" })}
        >
          <Feather name="star" size={13} color={isActive(null, "favorites") ? accentColor : "#9aa5b4"} />
          <Text style={itemTextStyle(isActive(null, "favorites"))}>
            Favorites {favoriteCount > 0 ? `(${favoriteCount})` : ""}
          </Text>
        </Pressable>

        {/* Playlists */}
        {playlists.map((pl) => {
          const isOpen = expanded[pl.id] !== false;
          // Collect unique groups from this playlist
          const groups = Array.from(new Set(pl.channels.map((c) => c.group))).sort();

          return (
            <View key={pl.id}>
              {/* Playlist header */}
              <TouchableOpacity style={s.playlistHeader} onPress={() => toggleExpanded(pl.id)}>
                <Text style={s.playlistName} numberOfLines={1}>{pl.name}</Text>
                <Feather name={isOpen ? "chevron-up" : "chevron-down"} size={14} color="#5a6b7c" />
              </TouchableOpacity>

              {isOpen && (
                <>
                  {/* All channels in this playlist */}
                  <Pressable
                    style={itemStyle(isActive(pl.id, "all"))}
                    onPress={() => onSelect({ playlistId: pl.id, group: "all" })}
                  >
                    <View style={{ width: 13 }} />
                    <Text style={itemTextStyle(isActive(pl.id, "all"))}>All channels</Text>
                  </Pressable>

                  {/* Groups */}
                  {groups.map((g) => (
                    <Pressable
                      key={g}
                      style={itemStyle(isActive(pl.id, g))}
                      onPress={() => onSelect({ playlistId: pl.id, group: g })}
                    >
                      <View style={{ width: 13 }} />
                      <Text style={itemTextStyle(isActive(pl.id, g))} numberOfLines={1}>{g}</Text>
                    </Pressable>
                  ))}
                </>
              )}
            </View>
          );
        })}

        {/* No playlists */}
        {playlists.length === 0 && (
          <View style={s.empty}>
            <Feather name="tv" size={28} color="#2a3040" />
            <Text style={s.emptyText}>No playlists yet</Text>
            {onAddPlaylist && (
              <TouchableOpacity style={s.emptyBtn} onPress={onAddPlaylist}>
                <Feather name="plus" size={13} color="#fff" />
                <Text style={s.emptyBtnText}>Add Playlist</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>

      {/* Add playlist button */}
      {playlists.length > 0 && onAddPlaylist && (
        <TouchableOpacity style={[s.addBtn, { borderTopColor: "#1a1d2e" }]} onPress={onAddPlaylist}>
          <Feather name="plus" size={14} color={accentColor} />
          <Text style={[s.addBtnText, { color: accentColor }]}>Add Playlist</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  panel: {
    width: 190,
    backgroundColor: "#111320",
    borderRightWidth: 1,
    borderRightColor: "#1a1d2e",
  },
  playlistHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  playlistName: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    color: "#6b7c8d",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 0,
  },
  itemText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "500",
  },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 24,
  },
  emptyText: {
    fontSize: 13,
    color: "#3a4555",
    textAlign: "center",
  },
  emptyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#3B82F6",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    marginTop: 4,
  },
  emptyBtnText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#fff",
  },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 12,
    borderTopWidth: 1,
  },
  addBtnText: {
    fontSize: 13,
    fontWeight: "600",
  },
});
