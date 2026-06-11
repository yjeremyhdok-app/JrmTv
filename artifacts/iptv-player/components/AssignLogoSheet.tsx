import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useLogos, OverlayLogo, LogoCorner } from "@/context/LogoContext";
import { usePlaylists, BulkLogoUpdate } from "@/context/PlaylistContext";
import { ChannelLogoOverlay } from "@/utils/parsers";

const CORNER_OPTIONS: { key: LogoCorner; label: string; icon: string }[] = [
  { key: "topLeft",     label: "Trên trái",  icon: "↖" },
  { key: "topRight",    label: "Trên phải",  icon: "↗" },
  { key: "bottomLeft",  label: "Dưới trái",  icon: "↙" },
  { key: "bottomRight", label: "Dưới phải",  icon: "↘" },
];

interface FlatChannel {
  playlistId: string;
  playlistName: string;
  channelId: string;
  channelName: string;
  group: string;
  currentOverlays: ChannelLogoOverlay[];
}

interface Props {
  visible: boolean;
  onClose: () => void;
  logo: OverlayLogo;
}

// Default corner for newly assigned logo
const DEFAULT_CORNER: LogoCorner = "topRight";

export function AssignLogoSheet({ visible, onClose, logo }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { playlists, bulkUpdateLogoOverlays } = usePlaylists();

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  // Map of channelId → chosen corner (undefined = not selected)
  const [selected, setSelected] = useState<Record<string, LogoCorner>>({});
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setDebouncedSearch(search), 150);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [search]);

  // Flatten all channels from all playlists into one list
  const allChannels = useMemo<FlatChannel[]>(() => {
    const out: FlatChannel[] = [];
    for (const p of playlists) {
      for (const ch of p.channels) {
        out.push({
          playlistId: p.id,
          playlistName: p.name,
          channelId: ch.id,
          channelName: ch.name,
          group: ch.group,
          currentOverlays: ch.logoOverlays ?? [],
        });
      }
    }
    return out;
  }, [playlists]);

  // Initialise selection state from current overlay assignments
  useEffect(() => {
    if (!visible) return;
    const init: Record<string, LogoCorner> = {};
    for (const fc of allChannels) {
      const existing = fc.currentOverlays.find((o) => o.logoId === logo.id);
      if (existing) init[fc.channelId] = existing.corner;
    }
    setSelected(init);
    setSearch("");
    setDebouncedSearch("");
  }, [visible, logo.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo<FlatChannel[]>(() => {
    if (!debouncedSearch.trim()) return allChannels;
    const q = debouncedSearch.toLowerCase();
    return allChannels.filter(
      (c) => c.channelName.toLowerCase().includes(q) || c.group.toLowerCase().includes(q) || c.playlistName.toLowerCase().includes(q)
    );
  }, [allChannels, debouncedSearch]);

  const selectedCount = Object.keys(selected).length;

  const toggle = useCallback((channelId: string) => {
    Haptics.selectionAsync();
    setSelected((prev) => {
      if (prev[channelId] !== undefined) {
        const next = { ...prev };
        delete next[channelId];
        return next;
      }
      return { ...prev, [channelId]: DEFAULT_CORNER };
    });
  }, []);

  const setCorner = useCallback((channelId: string, corner: LogoCorner) => {
    Haptics.selectionAsync();
    setSelected((prev) => ({ ...prev, [channelId]: corner }));
  }, []);

  const handleSave = useCallback(() => {
    const updates: BulkLogoUpdate[] = [];

    for (const fc of allChannels) {
      const wasAssigned = fc.currentOverlays.some((o) => o.logoId === logo.id);
      const newCorner = selected[fc.channelId];
      const isNowAssigned = newCorner !== undefined;

      if (wasAssigned === isNowAssigned && (!isNowAssigned || fc.currentOverlays.find((o) => o.logoId === logo.id)?.corner === newCorner)) {
        continue; // no change
      }

      // Build the new overlays list for this channel:
      // keep all other logos, replace/add/remove this logo's entry
      const otherOverlays = fc.currentOverlays.filter((o) => o.logoId !== logo.id);
      const newOverlays: ChannelLogoOverlay[] = isNowAssigned
        ? [...otherOverlays, { logoId: logo.id, corner: newCorner }]
        : otherOverlays;

      updates.push({ playlistId: fc.playlistId, channelId: fc.channelId, overlays: newOverlays });
    }

    bulkUpdateLogoOverlays(updates);
    onClose();
  }, [allChannels, selected, logo.id, bulkUpdateLogoOverlays, onClose]);

  const s = StyleSheet.create({
    backdrop:  { flex: 1, backgroundColor: "rgba(0,0,0,0.72)", justifyContent: "flex-end" },
    sheet:     { backgroundColor: colors.card, borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: Platform.OS === "web" ? 600 : "92%", paddingBottom: insets.bottom + 12 },
    handle:    { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: "center", marginTop: 12 },
    header:    { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border },
    title:     { fontSize: 17, fontWeight: "700" as const, color: colors.foreground },
    sub:       { fontSize: 12, color: colors.mutedForeground, marginTop: 2 },
    searchRow: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 16, marginTop: 12, marginBottom: 6, backgroundColor: colors.muted, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border },
    searchInput: { flex: 1, paddingVertical: 10, fontSize: 14, color: colors.foreground },
    countRow:  { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 8 },
    countText: { fontSize: 12, color: colors.mutedForeground },
    selectAll: { fontSize: 12, color: colors.primary, fontWeight: "600" as const },
    emptyBox:  { alignItems: "center", padding: 48, gap: 10 },
    emptyText: { fontSize: 14, color: colors.mutedForeground },
    item:      { paddingHorizontal: 16, paddingVertical: 10 },
    itemTop:   { flexDirection: "row", alignItems: "center", gap: 12 },
    check:     { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: "center", justifyContent: "center" },
    itemInfo:  { flex: 1 },
    itemName:  { fontSize: 14, fontWeight: "500" as const },
    itemMeta:  { fontSize: 11, marginTop: 1 },
    cornerRow: { flexDirection: "row", gap: 6, marginTop: 8, marginLeft: 36 },
    cornerBtn: { flex: 1, paddingVertical: 6, borderRadius: 8, borderWidth: 1, alignItems: "center", justifyContent: "center", gap: 1 },
    cornerIcon:  { fontSize: 13 },
    cornerLabel: { fontSize: 10, fontWeight: "600" as const },
    sep:       { height: 1, backgroundColor: colors.border, marginHorizontal: 16 },
    footer:    { paddingHorizontal: 16, paddingTop: 10, gap: 8 },
    saveBtn:   { backgroundColor: colors.primary, borderRadius: colors.radius, paddingVertical: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
    saveTxt:   { fontSize: 15, fontWeight: "700" as const, color: "#fff" },
    noPlaylists: { alignItems: "center", padding: 48, gap: 12 },
    noPlaylistsTxt: { fontSize: 14, color: colors.mutedForeground, textAlign: "center" },
  });

  const renderItem = useCallback(({ item: fc }: { item: FlatChannel }) => {
    const isSelected = selected[fc.channelId] !== undefined;
    const corner = selected[fc.channelId];

    return (
      <View>
        <TouchableOpacity style={s.item} onPress={() => toggle(fc.channelId)} activeOpacity={0.7}>
          <View style={s.itemTop}>
            <View style={[s.check, { borderColor: isSelected ? colors.primary : colors.border, backgroundColor: isSelected ? colors.primary : "transparent" }]}>
              {isSelected && <Feather name="check" size={13} color="#fff" />}
            </View>
            <View style={s.itemInfo}>
              <Text style={[s.itemName, { color: isSelected ? colors.primary : colors.foreground }]} numberOfLines={1}>
                {fc.channelName}
              </Text>
              <Text style={[s.itemMeta, { color: colors.mutedForeground }]} numberOfLines={1}>
                {fc.playlistName} · {fc.group}
              </Text>
            </View>
            {isSelected && (
              <View style={{ paddingHorizontal: 8, paddingVertical: 3, backgroundColor: "rgba(59,130,246,0.12)", borderRadius: 6 }}>
                <Text style={{ fontSize: 11, fontWeight: "600" as const, color: colors.primary }}>
                  {CORNER_OPTIONS.find((c) => c.key === corner)?.icon} {CORNER_OPTIONS.find((c) => c.key === corner)?.label}
                </Text>
              </View>
            )}
          </View>

          {isSelected && (
            <View style={s.cornerRow}>
              {CORNER_OPTIONS.map((opt) => {
                const active = corner === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={[s.cornerBtn, { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primary : colors.muted }]}
                    onPress={(e) => { e.stopPropagation?.(); setCorner(fc.channelId, opt.key); }}
                  >
                    <Text style={s.cornerIcon}>{opt.icon}</Text>
                    <Text style={[s.cornerLabel, { color: active ? "#fff" : colors.mutedForeground }]}>{opt.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </TouchableOpacity>
        <View style={s.sep} />
      </View>
    );
  }, [selected, colors, toggle, setCorner, s]);

  if (allChannels.length === 0 && visible) {
    return (
      <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
        <Pressable style={s.backdrop} onPress={onClose}>
          <Pressable onPress={(e) => e.stopPropagation()} style={s.sheet}>
            <View style={s.handle} />
            <View style={s.header}>
              <View>
                <Text style={s.title}>Gán logo vào kênh</Text>
                <Text style={s.sub}>{logo.name}</Text>
              </View>
              <TouchableOpacity onPress={onClose}><Feather name="x" size={22} color={colors.mutedForeground} /></TouchableOpacity>
            </View>
            <View style={s.noPlaylists}>
              <Feather name="tv" size={36} color={colors.mutedForeground} />
              <Text style={s.noPlaylistsTxt}>Chưa có playlist nào.{"\n"}Thêm playlist trước rồi gán logo.</Text>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose}>
        <Pressable onPress={(e) => e.stopPropagation()} style={s.sheet}>
            <View style={s.handle} />

            {/* Header */}
            <View style={s.header}>
              <View style={{ flex: 1 }}>
                <Text style={s.title}>Gán logo vào kênh</Text>
                <Text style={s.sub} numberOfLines={1}>{logo.name} · {selectedCount > 0 ? `${selectedCount} kênh được chọn` : "Chưa chọn kênh nào"}</Text>
              </View>
              <TouchableOpacity onPress={onClose}><Feather name="x" size={22} color={colors.mutedForeground} /></TouchableOpacity>
            </View>

            {/* Search */}
            <View style={s.searchRow}>
              <Feather name="search" size={15} color={colors.mutedForeground} />
              <TextInput
                style={s.searchInput}
                value={search}
                onChangeText={setSearch}
                placeholder="Tìm kênh, nhóm, playlist…"
                placeholderTextColor={colors.mutedForeground}
                clearButtonMode="while-editing"
                autoCorrect={false}
              />
              {Platform.OS !== "ios" && search.length > 0 && (
                <TouchableOpacity onPress={() => setSearch("")}><Feather name="x" size={15} color={colors.mutedForeground} /></TouchableOpacity>
              )}
            </View>

            {/* Count bar */}
            <View style={s.countRow}>
              <Text style={s.countText}>{filtered.length} kênh</Text>
              {filtered.length > 0 && (
                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    const allSelected = filtered.every((fc) => selected[fc.channelId] !== undefined);
                    if (allSelected) {
                      // Deselect all visible
                      setSelected((prev) => {
                        const next = { ...prev };
                        for (const fc of filtered) delete next[fc.channelId];
                        return next;
                      });
                    } else {
                      // Select all visible with default corner
                      setSelected((prev) => {
                        const next = { ...prev };
                        for (const fc of filtered) {
                          if (next[fc.channelId] === undefined) next[fc.channelId] = DEFAULT_CORNER;
                        }
                        return next;
                      });
                    }
                  }}
                >
                  <Text style={s.selectAll}>
                    {filtered.every((fc) => selected[fc.channelId] !== undefined) ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Channel list */}
            {filtered.length === 0 ? (
              <View style={s.emptyBox}>
                <Feather name="search" size={32} color={colors.mutedForeground} />
                <Text style={s.emptyText}>Không tìm thấy kênh</Text>
              </View>
            ) : (
              <FlatList
                data={filtered}
                keyExtractor={(fc) => `${fc.playlistId}:${fc.channelId}`}
                renderItem={renderItem}
                initialNumToRender={20}
                maxToRenderPerBatch={15}
                windowSize={8}
                removeClippedSubviews={Platform.OS !== "web"}
                keyboardShouldPersistTaps="handled"
                style={{ maxHeight: Platform.OS === "web" ? 320 : 420 }}
              />
            )}

            {/* Footer */}
            <View style={s.footer}>
              <TouchableOpacity style={s.saveBtn} onPress={handleSave}>
                <Feather name="check" size={16} color="#fff" />
                <Text style={s.saveTxt}>
                  {selectedCount > 0 ? `Lưu (${selectedCount} kênh)` : "Lưu"}
                </Text>
              </TouchableOpacity>
            </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
