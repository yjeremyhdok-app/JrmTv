import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useLogos, OverlayLogo, ChannelLogoOverlay, LogoCorner } from "@/context/LogoContext";

const CORNER_OPTIONS: { key: LogoCorner; label: string; icon: string }[] = [
  { key: "topLeft",     label: "Trên trái",  icon: "↖" },
  { key: "topRight",    label: "Trên phải",  icon: "↗" },
  { key: "bottomLeft",  label: "Dưới trái",  icon: "↙" },
  { key: "bottomRight", label: "Dưới phải",  icon: "↘" },
];

interface Props {
  visible: boolean;
  onClose: () => void;
  channelName: string;
  current: ChannelLogoOverlay[];
  onSave: (overlays: ChannelLogoOverlay[]) => void;
}

export function LogoOverlaySheet({ visible, onClose, channelName, current, onSave }: Props) {
  const colors  = useColors();
  const insets  = useSafeAreaInsets();
  const { logos } = useLogos();

  // selections: logoId → corner (null = selected but no corner yet)
  const [selections, setSelections] = useState<Record<string, LogoCorner | null>>({});

  useEffect(() => {
    if (visible) {
      const init: Record<string, LogoCorner | null> = {};
      for (const o of current) init[o.logoId] = o.corner;
      setSelections(init);
    }
  }, [visible, current]);

  const selectedCount = Object.keys(selections).length;

  const toggleLogo = (logo: OverlayLogo) => {
    setSelections((prev) => {
      const next = { ...prev };
      if (next[logo.id] !== undefined) {
        delete next[logo.id];
      } else {
        if (selectedCount >= 2) return prev; // max 2
        // Pick a corner not yet used
        const usedCorners = Object.values(next).filter(Boolean) as LogoCorner[];
        const available = CORNER_OPTIONS.find((c) => !usedCorners.includes(c.key));
        next[logo.id] = available?.key ?? null;
      }
      return next;
    });
  };

  const setCorner = (logoId: string, corner: LogoCorner) => {
    setSelections((prev) => {
      // Ensure no two logos share the same corner
      const next: Record<string, LogoCorner | null> = {};
      for (const [id, c] of Object.entries(prev)) {
        next[id] = id === logoId ? corner : (c === corner ? null : c);
      }
      return next;
    });
  };

  const handleSave = () => {
    const overlays: ChannelLogoOverlay[] = Object.entries(selections)
      .filter(([, c]) => c !== null)
      .map(([logoId, corner]) => ({ logoId, corner: corner as LogoCorner }));
    onSave(overlays);
    onClose();
  };

  const s = StyleSheet.create({
    overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
    sheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: 20, borderTopRightRadius: 20,
      paddingBottom: insets.bottom + 16,
      maxHeight: "85%",
    },
    handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: "center", marginTop: 12 },
    header: {
      flexDirection: "row", alignItems: "center", justifyContent: "space-between",
      paddingHorizontal: 20, paddingVertical: 16,
      borderBottomWidth: 1, borderBottomColor: colors.border,
    },
    title: { fontSize: 17, fontWeight: "700" as const, color: colors.foreground },
    subtitle: { fontSize: 12, color: colors.mutedForeground, marginTop: 1 },
    body: { padding: 16 },
    emptyBox: { alignItems: "center", padding: 40, gap: 10 },
    emptyText: { fontSize: 14, color: colors.mutedForeground, textAlign: "center" },
    emptyHint: { fontSize: 12, color: colors.mutedForeground, textAlign: "center" },
    logoRow: {
      borderWidth: 1, borderRadius: 12, marginBottom: 10, overflow: "hidden",
    },
    logoRowTop: {
      flexDirection: "row", alignItems: "center", padding: 12, gap: 12,
    },
    logoThumb: {
      width: 48, height: 48, borderRadius: 8,
      backgroundColor: colors.muted, overflow: "hidden",
    },
    logoThumbImg: { width: 48, height: 48 },
    logoInfo: { flex: 1 },
    logoName: { fontSize: 14, fontWeight: "600" as const, color: colors.foreground },
    logoUrl: { fontSize: 11, color: colors.mutedForeground, marginTop: 2 },
    checkBox: {
      width: 24, height: 24, borderRadius: 12, borderWidth: 2,
      alignItems: "center", justifyContent: "center",
    },
    cornerRow: {
      flexDirection: "row", paddingHorizontal: 12, paddingBottom: 12, gap: 6,
      borderTopWidth: 1, borderTopColor: colors.border,
      paddingTop: 10, backgroundColor: colors.muted,
    },
    cornerBtn: {
      flex: 1, paddingVertical: 7, borderRadius: 8, borderWidth: 1,
      alignItems: "center", justifyContent: "center", gap: 2,
    },
    cornerIcon: { fontSize: 14 },
    cornerLabel: { fontSize: 10, fontWeight: "600" as const },
    maxNote: {
      flexDirection: "row", gap: 6, backgroundColor: "rgba(59,130,246,0.08)",
      borderRadius: 8, padding: 10, marginBottom: 12, alignItems: "center",
    },
    maxNoteText: { fontSize: 12, color: colors.primary },
    saveBtn: {
      backgroundColor: colors.primary, borderRadius: colors.radius,
      paddingVertical: 14, alignItems: "center",
      flexDirection: "row", justifyContent: "center", gap: 8, marginTop: 4,
    },
    saveBtnText: { fontSize: 15, fontWeight: "700" as const, color: "#fff" },
    clearBtn: { paddingVertical: 12, alignItems: "center", marginTop: 6 },
    clearBtnText: { fontSize: 13, color: colors.mutedForeground },
  });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.overlay} onPress={onClose}>
        <Pressable onPress={() => {}}>
          <View style={s.sheet}>
            <View style={s.handle} />
            <View style={s.header}>
              <View>
                <Text style={s.title}>Logo Overlay</Text>
                <Text style={s.subtitle} numberOfLines={1}>{channelName}</Text>
              </View>
              <TouchableOpacity onPress={onClose}>
                <Feather name="x" size={22} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>

            <ScrollView style={s.body} keyboardShouldPersistTaps="handled">
              {selectedCount < 2 && logos.length > 0 && (
                <View style={s.maxNote}>
                  <Feather name="info" size={13} color={colors.primary} />
                  <Text style={s.maxNoteText}>Chọn tối đa 2 logo, mỗi logo ở một góc khác nhau</Text>
                </View>
              )}

              {logos.length === 0 ? (
                <View style={s.emptyBox}>
                  <Feather name="image" size={36} color={colors.mutedForeground} />
                  <Text style={s.emptyText}>Chưa có logo nào</Text>
                  <Text style={s.emptyHint}>Thêm logo trong tab Cài đặt → Logo Overlay</Text>
                </View>
              ) : (
                logos.map((logo) => {
                  const isSelected = selections[logo.id] !== undefined;
                  const selectedCorner = selections[logo.id] ?? null;
                  const canSelect = isSelected || selectedCount < 2;

                  return (
                    <View
                      key={logo.id}
                      style={[
                        s.logoRow,
                        {
                          borderColor: isSelected ? colors.primary : colors.border,
                          backgroundColor: isSelected ? "rgba(59,130,246,0.06)" : colors.card,
                          opacity: canSelect ? 1 : 0.5,
                        },
                      ]}
                    >
                      <TouchableOpacity
                        style={s.logoRowTop}
                        onPress={() => canSelect && toggleLogo(logo)}
                        disabled={!canSelect}
                      >
                        <View style={s.logoThumb}>
                          <Image source={{ uri: logo.imageUrl }} style={s.logoThumbImg} contentFit="contain" />
                        </View>
                        <View style={s.logoInfo}>
                          <Text style={s.logoName} numberOfLines={1}>{logo.name}</Text>
                          <Text style={s.logoUrl} numberOfLines={1}>{logo.imageUrl}</Text>
                        </View>
                        <View
                          style={[
                            s.checkBox,
                            {
                              borderColor: isSelected ? colors.primary : colors.border,
                              backgroundColor: isSelected ? colors.primary : "transparent",
                            },
                          ]}
                        >
                          {isSelected && <Feather name="check" size={14} color="#fff" />}
                        </View>
                      </TouchableOpacity>

                      {isSelected && (
                        <View style={s.cornerRow}>
                          {CORNER_OPTIONS.map((opt) => {
                            const active = selectedCorner === opt.key;
                            const usedByOther = Object.entries(selections).some(
                              ([id, c]) => id !== logo.id && c === opt.key
                            );
                            return (
                              <TouchableOpacity
                                key={opt.key}
                                style={[
                                  s.cornerBtn,
                                  {
                                    borderColor: active ? colors.primary : colors.border,
                                    backgroundColor: active ? colors.primary : colors.card,
                                    opacity: usedByOther ? 0.4 : 1,
                                  },
                                ]}
                                onPress={() => !usedByOther && setCorner(logo.id, opt.key)}
                                disabled={usedByOther}
                              >
                                <Text style={s.cornerIcon}>{opt.icon}</Text>
                                <Text style={[s.cornerLabel, { color: active ? "#fff" : colors.mutedForeground }]}>
                                  {opt.label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  );
                })
              )}

              <TouchableOpacity style={s.saveBtn} onPress={handleSave}>
                <Feather name="check" size={16} color="#fff" />
                <Text style={s.saveBtnText}>Lưu</Text>
              </TouchableOpacity>

              {current.length > 0 && (
                <TouchableOpacity style={s.clearBtn} onPress={() => { onSave([]); onClose(); }}>
                  <Text style={s.clearBtnText}>Xoá tất cả logo khỏi kênh này</Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
