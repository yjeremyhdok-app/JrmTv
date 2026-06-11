import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useLogos, OverlayLogo } from "@/context/LogoContext";
import { useAppSettings, AccentColor } from "@/context/AppSettingsContext";
import { useEPG } from "@/context/EPGContext";
import { usePlaylists } from "@/context/PlaylistContext";
import { AssignLogoSheet } from "@/components/AssignLogoSheet";

const SIZE_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const BASE_W = 80;
const BASE_H = 48;

const CORNER_LABEL: Record<string, string> = {
  topLeft: "↖ Trên trái",
  topRight: "↗ Trên phải",
  bottomLeft: "↙ Dưới trái",
  bottomRight: "↘ Dưới phải",
};

const ACCENT_COLORS: { color: AccentColor; label: string }[] = [
  { color: "#3B82F6", label: "Blue" },
  { color: "#8B5CF6", label: "Purple" },
  { color: "#06B6D4", label: "Cyan" },
  { color: "#22C55E", label: "Green" },
  { color: "#14B8A6", label: "Teal" },
  { color: "#F59E0B", label: "Amber" },
  { color: "#EF4444", label: "Red" },
  { color: "#EC4899", label: "Pink" },
];

/* ─── Shared components ──────────────────────────────────── */
function SettingRow({
  icon, label, value, onPress, danger, right,
}: {
  icon: string; label: string; value?: string; onPress?: () => void; danger?: boolean; right?: React.ReactNode;
}) {
  const colors = useColors();
  return (
    <TouchableOpacity onPress={onPress} disabled={!onPress}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, gap: 14 }}>
        <View style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: danger ? "rgba(239,68,68,0.12)" : colors.muted, alignItems: "center", justifyContent: "center" }}>
          <Feather name={icon as keyof typeof Feather.glyphMap} size={18} color={danger ? colors.destructive : colors.primary} />
        </View>
        <Text style={{ flex: 1, fontSize: 15, color: danger ? colors.destructive : colors.foreground }}>{label}</Text>
        {right ?? (value ? <Text style={{ fontSize: 14, color: colors.mutedForeground }}>{value}</Text> : null)}
        {onPress && !right && <Feather name="chevron-right" size={16} color={colors.mutedForeground} />}
      </View>
    </TouchableOpacity>
  );
}

function Section({ title, children, headerRight }: { title: string; children: React.ReactNode; headerRight?: React.ReactNode }) {
  const colors = useColors();
  const childArray = React.Children.toArray(children);
  return (
    <View style={{ marginBottom: 24 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 20, marginBottom: 6 }}>
        <Text style={{ flex: 1, fontSize: 12, fontWeight: "600" as const, color: colors.mutedForeground, letterSpacing: 1 }}>{title}</Text>
        {headerRight}
      </View>
      <View style={{ backgroundColor: colors.card, borderRadius: 14, marginHorizontal: 16, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
        {childArray.map((child, i) => (
          <View key={i}>
            {child}
            {i < childArray.length - 1 && <View style={{ height: 1, backgroundColor: colors.border, marginHorizontal: 16 }} />}
          </View>
        ))}
      </View>
    </View>
  );
}

/* ─── EPG URL modal ──────────────────────────────────────── */
function AddEPGModal({ visible, onClose, onAdd }: { visible: boolean; onClose: () => void; onAdd: (name: string, url: string) => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [err, setErr] = useState("");

  const reset = () => { setName(""); setUrl(""); setErr(""); };
  const handleAdd = () => {
    if (!name.trim()) { setErr("Enter a name"); return; }
    if (!url.trim() || !url.startsWith("http")) { setErr("URL must start with http/https"); return; }
    onAdd(name.trim(), url.trim());
    reset(); onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => { reset(); onClose(); }}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" }} onPress={() => { reset(); onClose(); }}>
        <Pressable onPress={(e) => e.stopPropagation()} style={{ backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: insets.bottom + 16 }}>
          <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: "center", marginTop: 12, marginBottom: 4 }} />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <Text style={{ fontSize: 18, fontWeight: "700" as const, color: colors.foreground }}>Add EPG Source</Text>
            <TouchableOpacity onPress={() => { reset(); onClose(); }}>
              <Feather name="x" size={22} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>
          <View style={{ padding: 20, gap: 14 }}>
            {err ? (
              <View style={{ flexDirection: "row", gap: 8, backgroundColor: "rgba(239,68,68,0.1)", borderRadius: 8, padding: 10 }}>
                <Feather name="alert-circle" size={14} color={colors.destructive} />
                <Text style={{ flex: 1, fontSize: 13, color: colors.destructive }}>{err}</Text>
              </View>
            ) : null}
            <View>
              <Text style={{ fontSize: 12, fontWeight: "600" as const, color: colors.mutedForeground, marginBottom: 6, letterSpacing: 0.5 }}>NAME</Text>
              <TextInput style={{ backgroundColor: colors.muted, borderRadius: colors.radius, borderWidth: 1, borderColor: colors.border, color: colors.foreground, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 }}
                value={name} onChangeText={(t) => { setName(t); setErr(""); }} placeholder="e.g. Main EPG" placeholderTextColor={colors.mutedForeground} />
            </View>
            <View>
              <Text style={{ fontSize: 12, fontWeight: "600" as const, color: colors.mutedForeground, marginBottom: 6, letterSpacing: 0.5 }}>XMLTV URL</Text>
              <TextInput style={{ backgroundColor: colors.muted, borderRadius: colors.radius, borderWidth: 1, borderColor: colors.border, color: colors.foreground, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 }}
                value={url} onChangeText={(t) => { setUrl(t); setErr(""); }} placeholder="https://example.com/epg.xml.gz"
                placeholderTextColor={colors.mutedForeground} autoCapitalize="none" keyboardType="url" autoCorrect={false} />
            </View>
            <Text style={{ fontSize: 12, color: colors.mutedForeground, lineHeight: 18 }}>
              XMLTV format (.xml or .xml.gz). Programs are matched to channels using tvg-id.
            </Text>
            <TouchableOpacity
              style={{ backgroundColor: colors.primary, borderRadius: colors.radius, paddingVertical: 14, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8 }}
              onPress={handleAdd}
            >
              <Feather name="plus" size={16} color="#fff" />
              <Text style={{ fontSize: 15, fontWeight: "700" as const, color: "#fff" }}>Add EPG Source</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/* ─── Logo components (unchanged) ───────────────────────── */
function AddLogoModal({ visible, onClose, onAdd }: { visible: boolean; onClose: () => void; onAdd: (name: string, url: string) => void }) {
  const colors  = useColors();
  const insets  = useSafeAreaInsets();
  const [name,  setName]  = useState("");
  const [url,   setUrl]   = useState("");
  const [error, setError] = useState("");

  const reset = () => { setName(""); setUrl(""); setError(""); };
  const handleAdd = () => {
    if (!name.trim()) { setError("Nhập tên logo"); return; }
    if (!url.trim() || !url.startsWith("http")) { setError("URL phải bắt đầu bằng http/https"); return; }
    onAdd(name.trim(), url.trim()); reset(); onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => { reset(); onClose(); }}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" }} onPress={() => { reset(); onClose(); }}>
        <Pressable onPress={(e) => e.stopPropagation()} style={{ backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: insets.bottom + 16 }}>
          <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: "center", marginTop: 12, marginBottom: 4 }} />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <Text style={{ fontSize: 18, fontWeight: "700" as const, color: colors.foreground }}>Thêm Logo</Text>
            <TouchableOpacity onPress={() => { reset(); onClose(); }}><Feather name="x" size={22} color={colors.mutedForeground} /></TouchableOpacity>
          </View>
          <View style={{ padding: 20, gap: 14 }}>
            {error ? (
              <View style={{ flexDirection: "row", gap: 8, backgroundColor: "rgba(239,68,68,0.1)", borderRadius: 8, padding: 10 }}>
                <Feather name="alert-circle" size={14} color={colors.destructive} /><Text style={{ flex: 1, fontSize: 13, color: colors.destructive }}>{error}</Text>
              </View>
            ) : null}
            <View>
              <Text style={{ fontSize: 12, fontWeight: "600" as const, color: colors.mutedForeground, marginBottom: 6, letterSpacing: 0.5 }}>TÊN LOGO</Text>
              <TextInput style={{ backgroundColor: colors.muted, borderRadius: colors.radius, borderWidth: 1, borderColor: colors.border, color: colors.foreground, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 }}
                value={name} onChangeText={(t) => { setName(t); setError(""); }} placeholder="VD: Logo kênh A" placeholderTextColor={colors.mutedForeground} />
            </View>
            <View>
              <Text style={{ fontSize: 12, fontWeight: "600" as const, color: colors.mutedForeground, marginBottom: 6, letterSpacing: 0.5 }}>URL ẢNH (PNG / WebP với nền trong suốt)</Text>
              <TextInput style={{ backgroundColor: colors.muted, borderRadius: colors.radius, borderWidth: 1, borderColor: colors.border, color: colors.foreground, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 }}
                value={url} onChangeText={(t) => { setUrl(t); setError(""); }} placeholder="https://example.com/logo.png"
                placeholderTextColor={colors.mutedForeground} autoCapitalize="none" keyboardType="url" autoCorrect={false} />
            </View>
            {url.startsWith("http") && (
              <View style={{ alignItems: "center", backgroundColor: colors.muted, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: colors.border }}>
                <Text style={{ fontSize: 11, color: colors.mutedForeground, marginBottom: 8 }}>Preview</Text>
                <Image source={{ uri: url }} style={{ width: 120, height: 60 }} contentFit="contain" />
              </View>
            )}
            <TouchableOpacity style={{ backgroundColor: colors.primary, borderRadius: colors.radius, paddingVertical: 14, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8 }} onPress={handleAdd}>
              <Feather name="plus" size={16} color="#fff" />
              <Text style={{ fontSize: 15, fontWeight: "700" as const, color: "#fff" }}>Thêm Logo</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function LogoSampleFrame({ logo, corner, onCornerChange }: { logo: OverlayLogo; corner: "topLeft" | "topRight" | "bottomLeft" | "bottomRight"; onCornerChange: (c: "topLeft" | "topRight" | "bottomLeft" | "bottomRight") => void }) {
  const colors = useColors();
  const logoW = Math.round(BASE_W * (logo.size ?? 1));
  const logoH = Math.round(BASE_H * (logo.size ?? 1));
  const CORNER_POS: Record<string, object> = { topLeft: { top: 8, left: 8 }, topRight: { top: 8, right: 8 }, bottomLeft: { bottom: 8, left: 8 }, bottomRight: { bottom: 8, right: 8 } };
  const corners = ["topLeft", "topRight", "bottomLeft", "bottomRight"] as const;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000", borderRadius: 10, borderWidth: 1, borderColor: colors.border, overflow: "hidden", position: "relative" }}>
        <View style={{ flex: 1, backgroundColor: "#111", justifyContent: "center", alignItems: "center" }}>
          <Feather name="tv" size={28} color="rgba(255,255,255,0.08)" />
          <Text style={{ fontSize: 10, color: "rgba(255,255,255,0.12)", marginTop: 4 }}>Sample Frame</Text>
        </View>
        <View style={[{ position: "absolute" }, CORNER_POS[corner]]}>
          <Image source={{ uri: logo.imageUrl }} style={{ width: logoW, height: logoH, opacity: 0.92 }} contentFit="contain" />
        </View>
        {corners.map((c) => (
          <TouchableOpacity key={c} onPress={() => onCornerChange(c)} style={{ position: "absolute", width: 32, height: 32, ...(c.includes("top") ? { top: 0 } : { bottom: 0 }), ...(c.includes("Left") ? { left: 0 } : { right: 0 }), justifyContent: "center", alignItems: "center", backgroundColor: corner === c ? "rgba(59,130,246,0.35)" : "transparent", borderRadius: 6 }}>
            <Text style={{ fontSize: 14, color: corner === c ? "#fff" : "rgba(255,255,255,0.25)" }}>{c === "topLeft" ? "↖" : c === "topRight" ? "↗" : c === "bottomLeft" ? "↙" : "↘"}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={{ fontSize: 11, color: colors.mutedForeground, textAlign: "center" }}>Chạm vào góc để xem trước vị trí · {CORNER_LABEL[corner]}</Text>
    </View>
  );
}

function LogoCard({ logo, onDelete, onAssign }: { logo: OverlayLogo; onDelete: () => void; onAssign: () => void }) {
  const colors = useColors();
  const { updateLogoSize } = useLogos();
  const [expanded, setExpanded] = useState(false);
  const [previewCorner, setPreviewCorner] = useState<"topLeft" | "topRight" | "bottomLeft" | "bottomRight">("topRight");
  const currentSize = logo.size ?? 1;
  const sizeIdx = SIZE_STEPS.indexOf(currentSize);
  const canDecrease = sizeIdx > 0;
  const canIncrease = sizeIdx < SIZE_STEPS.length - 1;
  return (
    <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 52, height: 36, borderRadius: 6, backgroundColor: colors.muted, overflow: "hidden" }}>
          <Image source={{ uri: logo.imageUrl }} style={{ width: 52, height: 36 }} contentFit="contain" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 14, fontWeight: "600" as const, color: colors.foreground }} numberOfLines={1}>{logo.name}</Text>
          <Text style={{ fontSize: 11, color: colors.mutedForeground, marginTop: 1 }} numberOfLines={1}>{logo.imageUrl}</Text>
        </View>
        <TouchableOpacity onPress={onDelete} style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: "rgba(239,68,68,0.1)", alignItems: "center", justifyContent: "center" }}>
          <Feather name="trash-2" size={15} color={colors.destructive} />
        </TouchableOpacity>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TouchableOpacity onPress={onAssign} style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "rgba(59,130,246,0.10)", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: "rgba(59,130,246,0.20)" }}>
          <Feather name="tv" size={13} color={colors.primary} />
          <Text style={{ fontSize: 13, fontWeight: "600" as const, color: colors.primary }}>Gán vào kênh</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setExpanded((v) => !v)} style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: expanded ? colors.primary : colors.muted, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: expanded ? colors.primary : colors.border }}>
          <Feather name="maximize-2" size={13} color={expanded ? "#fff" : colors.mutedForeground} />
          <Text style={{ fontSize: 13, fontWeight: "600" as const, color: expanded ? "#fff" : colors.mutedForeground }}>{currentSize === 1 ? "Kích thước" : `${currentSize}×`}</Text>
        </TouchableOpacity>
      </View>
      {expanded && (
        <View style={{ gap: 12, paddingTop: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: colors.muted, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: colors.border }}>
            <Text style={{ fontSize: 13, color: colors.mutedForeground, fontWeight: "600" as const }}>Kích thước logo</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <TouchableOpacity onPress={() => { if (canDecrease) updateLogoSize(logo.id, SIZE_STEPS[sizeIdx - 1]); }} disabled={!canDecrease} style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: canDecrease ? colors.card : "transparent", borderWidth: 1, borderColor: canDecrease ? colors.border : "transparent", alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 18, fontWeight: "600" as const, color: canDecrease ? colors.foreground : colors.border }}>−</Text>
              </TouchableOpacity>
              <View style={{ minWidth: 46, alignItems: "center" }}>
                <Text style={{ fontSize: 16, fontWeight: "700" as const, color: colors.foreground }}>{currentSize}×</Text>
                <Text style={{ fontSize: 10, color: colors.mutedForeground, marginTop: 1 }}>{Math.round(BASE_W * currentSize)}×{Math.round(BASE_H * currentSize)}px</Text>
              </View>
              <TouchableOpacity onPress={() => { if (canIncrease) updateLogoSize(logo.id, SIZE_STEPS[sizeIdx + 1]); }} disabled={!canIncrease} style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: canIncrease ? colors.card : "transparent", borderWidth: 1, borderColor: canIncrease ? colors.border : "transparent", alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 18, fontWeight: "600" as const, color: canIncrease ? colors.foreground : colors.border }}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
          <LogoSampleFrame logo={logo} corner={previewCorner} onCornerChange={setPreviewCorner} />
        </View>
      )}
    </View>
  );
}

/* ─── Main Settings Screen ───────────────────────────────── */
export default function SettingsScreen() {
  const colors  = useColors();
  const insets  = useSafeAreaInsets();
  const { logos, addLogo, removeLogo } = useLogos();
  const { layoutMode, setLayoutMode, accentColor, setAccentColor, epgSources, addEPGSource, removeEPGSource } = useAppSettings();
  const { loading: epgLoading, error: epgError, loadFromUrl } = useEPG();
  const { playlists } = usePlaylists();
  // Playlists that carry an embedded EPG URL (url-tvg / x-tvg-url in header).
  const playlistEpgSources = playlists.filter((p) => !!p.epgUrl);
  const topPad  = Platform.OS === "web" ? 0 : insets.top;
  const [addLogoVisible, setAddLogoVisible] = useState(false);
  const [addEPGVisible, setAddEPGVisible] = useState(false);
  const [assignLogo, setAssignLogo] = useState<OverlayLogo | null>(null);
  const isTablet = layoutMode === "tablet";

  const handleDeleteLogo = (logo: OverlayLogo) => {
    Alert.alert("Xoá Logo", `Xoá "${logo.name}"?`, [
      { text: "Huỷ", style: "cancel" },
      { text: "Xoá", style: "destructive", onPress: () => removeLogo(logo.id) },
    ]);
  };

  const handleDeleteEPG = (id: string, name: string) => {
    Alert.alert("Remove EPG Source", `Remove "${name}"?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => removeEPGSource(id) },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Header */}
      <View style={{ paddingHorizontal: 20, paddingTop: topPad + 16, paddingBottom: 16, flexDirection: "row", alignItems: "center", gap: 12 }}>
        {isTablet && (
          <TouchableOpacity
            onPress={() => router.navigate("/(tabs)")}
            style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.muted, alignItems: "center", justifyContent: "center" }}
          >
            <Feather name="tv" size={18} color={accentColor} />
          </TouchableOpacity>
        )}
        <Text style={{ fontSize: 28, fontWeight: "700" as const, color: colors.foreground, letterSpacing: -0.5 }}>Settings</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: isTablet ? 40 : (Platform.OS === "web" ? 34 + 84 : insets.bottom + 84) }}>

        {/* ── INTERFACE ── */}
        <Section title="INTERFACE">
          <View style={{ padding: 16, gap: 12 }}>
            <Text style={{ fontSize: 13, color: colors.mutedForeground }}>Default layout when the app starts</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity
                style={[s.modeBtn, layoutMode === "tablet" && { backgroundColor: accentColor, borderColor: accentColor }]}
                onPress={() => setLayoutMode("tablet")}
              >
                <Feather name="monitor" size={16} color={layoutMode === "tablet" ? "#fff" : colors.mutedForeground} />
                <Text style={[s.modeBtnText, { color: layoutMode === "tablet" ? "#fff" : colors.mutedForeground }]}>TV Guide</Text>
                {layoutMode === "tablet" && (
                  <View style={{ marginLeft: "auto" }}>
                    <Feather name="check" size={14} color="#fff" />
                  </View>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modeBtn, layoutMode === "mobile" && { backgroundColor: accentColor, borderColor: accentColor }]}
                onPress={() => setLayoutMode("mobile")}
              >
                <Feather name="smartphone" size={16} color={layoutMode === "mobile" ? "#fff" : colors.mutedForeground} />
                <Text style={[s.modeBtnText, { color: layoutMode === "mobile" ? "#fff" : colors.mutedForeground }]}>Mobile List</Text>
                {layoutMode === "mobile" && (
                  <View style={{ marginLeft: "auto" }}>
                    <Feather name="check" size={14} color="#fff" />
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </Section>

        {/* ── ACCENT COLOR ── */}
        <Section title="ACCENT COLOR">
          <View style={{ padding: 16 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {ACCENT_COLORS.map(({ color, label }) => (
                <TouchableOpacity
                  key={color}
                  onPress={() => setAccentColor(color)}
                  style={[s.colorSwatch, { backgroundColor: color }, accentColor === color && s.colorSwatchActive]}
                >
                  {accentColor === color && <Feather name="check" size={14} color="#fff" />}
                </TouchableOpacity>
              ))}
            </View>
            <Text style={{ fontSize: 12, color: colors.mutedForeground, marginTop: 10 }}>
              Selected: {ACCENT_COLORS.find(c => c.color === accentColor)?.label ?? "Custom"}
            </Text>
          </View>
        </Section>

        {/* ── EPG DATA GUIDE ── */}
        <View style={{ marginBottom: 24 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, marginBottom: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: "600" as const, color: colors.mutedForeground, letterSpacing: 1 }}>EPG DATA GUIDE</Text>
            <TouchableOpacity
              style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: accentColor, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}
              onPress={() => setAddEPGVisible(true)}
            >
              <Feather name="plus" size={14} color="#fff" />
              <Text style={{ fontSize: 13, fontWeight: "600" as const, color: "#fff" }}>Add Source</Text>
            </TouchableOpacity>
          </View>
          <View style={{ backgroundColor: colors.card, borderRadius: 14, marginHorizontal: 16, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
            {epgSources.length === 0 && playlistEpgSources.length === 0 ? (
              <View style={{ alignItems: "center", padding: 28, gap: 10 }}>
                <View style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: colors.muted, alignItems: "center", justifyContent: "center" }}>
                  <Feather name="calendar" size={24} color={colors.mutedForeground} />
                </View>
                <Text style={{ fontSize: 14, fontWeight: "600" as const, color: colors.foreground }}>No EPG sources</Text>
                <Text style={{ fontSize: 13, color: colors.mutedForeground, textAlign: "center", lineHeight: 19 }}>
                  Add an XMLTV URL to load program guide data for your channels.
                </Text>
                <TouchableOpacity
                  style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: accentColor, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, marginTop: 4 }}
                  onPress={() => setAddEPGVisible(true)}
                >
                  <Feather name="plus" size={14} color="#fff" />
                  <Text style={{ fontSize: 14, fontWeight: "600" as const, color: "#fff" }}>Add EPG Source</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                {/* Manually-added EPG sources */}
                {epgSources.map((src, i) => (
                  <View key={src.id}>
                    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, gap: 12 }}>
                      <View style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: colors.muted, alignItems: "center", justifyContent: "center" }}>
                        <Feather name="calendar" size={18} color={accentColor} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 14, fontWeight: "600" as const, color: colors.foreground }} numberOfLines={1}>{src.name}</Text>
                        <Text style={{ fontSize: 11, color: colors.mutedForeground, marginTop: 1 }} numberOfLines={1}>{src.url}</Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => loadFromUrl(src.url, true)}
                        style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: `${accentColor}20`, alignItems: "center", justifyContent: "center" }}
                      >
                        <Feather name="refresh-cw" size={14} color={accentColor} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleDeleteEPG(src.id, src.name)}
                        style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: "rgba(239,68,68,0.1)", alignItems: "center", justifyContent: "center" }}
                      >
                        <Feather name="trash-2" size={14} color={colors.destructive} />
                      </TouchableOpacity>
                    </View>
                    {(i < epgSources.length - 1 || playlistEpgSources.length > 0) && (
                      <View style={{ height: 1, backgroundColor: colors.border, marginHorizontal: 16 }} />
                    )}
                  </View>
                ))}

                {/* EPG URLs embedded in playlists (url-tvg / x-tvg-url) — auto-loaded */}
                {playlistEpgSources.map((p, i) => (
                  <View key={`playlist-epg-${p.id}`}>
                    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, gap: 12 }}>
                      <View style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: colors.muted, alignItems: "center", justifyContent: "center" }}>
                        <Feather name="list" size={18} color={colors.mutedForeground} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Text style={{ fontSize: 14, fontWeight: "600" as const, color: colors.foreground }} numberOfLines={1}>{p.name}</Text>
                          <View style={{ backgroundColor: `${accentColor}22`, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                            <Text style={{ fontSize: 10, fontWeight: "600" as const, color: accentColor }}>AUTO</Text>
                          </View>
                        </View>
                        <Text style={{ fontSize: 11, color: colors.mutedForeground, marginTop: 1 }} numberOfLines={1}>{p.epgUrl}</Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => p.epgUrl && loadFromUrl(p.epgUrl, true)}
                        style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: `${accentColor}20`, alignItems: "center", justifyContent: "center" }}
                      >
                        <Feather name="refresh-cw" size={14} color={accentColor} />
                      </TouchableOpacity>
                    </View>
                    {i < playlistEpgSources.length - 1 && (
                      <View style={{ height: 1, backgroundColor: colors.border, marginHorizontal: 16 }} />
                    )}
                  </View>
                ))}
              </>
            )}
            {epgLoading && (
              <View style={{ padding: 12, alignItems: "center", borderTopWidth: 1, borderTopColor: colors.border }}>
                <Text style={{ fontSize: 12, color: colors.mutedForeground }}>Loading EPG data…</Text>
              </View>
            )}
            {!epgLoading && epgError && (
              <View style={{ padding: 12, flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: "rgba(239,68,68,0.06)" }}>
                <Feather name="alert-circle" size={14} color={colors.destructive} />
                <Text style={{ fontSize: 12, color: colors.destructive, flex: 1 }} numberOfLines={2}>{epgError}</Text>
              </View>
            )}
          </View>
        </View>

        {/* ── LOGO OVERLAY ── */}
        <View style={{ marginBottom: 24 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, marginBottom: 8 }}>
            <Text style={{ fontSize: 12, fontWeight: "600" as const, color: colors.mutedForeground, letterSpacing: 1 }}>LOGO OVERLAY</Text>
            <TouchableOpacity
              style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }}
              onPress={() => setAddLogoVisible(true)}
            >
              <Feather name="plus" size={14} color="#fff" />
              <Text style={{ fontSize: 13, fontWeight: "600" as const, color: "#fff" }}>Thêm Logo</Text>
            </TouchableOpacity>
          </View>
          <View style={{ backgroundColor: colors.card, borderRadius: 14, marginHorizontal: 16, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
            {logos.length === 0 ? (
              <View style={{ alignItems: "center", padding: 28, gap: 10 }}>
                <View style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: colors.muted, alignItems: "center", justifyContent: "center" }}>
                  <Feather name="image" size={24} color={colors.mutedForeground} />
                </View>
                <Text style={{ fontSize: 14, fontWeight: "600" as const, color: colors.foreground }}>Chưa có logo</Text>
                <Text style={{ fontSize: 13, color: colors.mutedForeground, textAlign: "center", lineHeight: 19 }}>Thêm logo PNG/WebP rồi gán vào từng kênh để hiện watermark trên video.</Text>
                <TouchableOpacity
                  style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.primary, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, marginTop: 4 }}
                  onPress={() => setAddLogoVisible(true)}
                >
                  <Feather name="plus" size={14} color="#fff" />
                  <Text style={{ fontSize: 14, fontWeight: "600" as const, color: "#fff" }}>Thêm Logo đầu tiên</Text>
                </TouchableOpacity>
              </View>
            ) : (
              logos.map((logo, i) => (
                <View key={logo.id}>
                  <LogoCard logo={logo} onDelete={() => handleDeleteLogo(logo)} onAssign={() => setAssignLogo(logo)} />
                  {i < logos.length - 1 && <View style={{ height: 1, backgroundColor: colors.border, marginHorizontal: 16 }} />}
                </View>
              ))
            )}
          </View>
        </View>

        {/* ── DRM + Stream types ── */}
        <Section title="DRM SUPPORT">
          <SettingRow icon="shield" label="Widevine"  value="Android" />
          <SettingRow icon="shield" label="FairPlay"  value="iOS" />
          <SettingRow icon="shield" label="PlayReady" value="Windows" />
          <SettingRow icon="shield" label="ClearKey"  value="All platforms" />
        </Section>

        <Section title="STREAM TYPES">
          <SettingRow icon="play-circle" label="HLS (.m3u8)"  value="Adaptive" />
          <SettingRow icon="play-circle" label="MPEG-TS"       value="Direct" />
          <SettingRow icon="play-circle" label="DASH (.mpd)"   value="Adaptive" />
          <SettingRow icon="play-circle" label="RTSP / RTP"    value="Native only" />
        </Section>

        <Section title="ABOUT">
          <SettingRow icon="github" label="Source Code" onPress={() => Linking.openURL("https://github.com")} />
          <SettingRow icon="info"   label="Version"     value="2.0.0" />
        </Section>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 24, gap: 8 }}>
          <Feather name="tv" size={14} color={colors.mutedForeground} />
          <Text style={{ fontSize: 13, color: colors.mutedForeground }}>IPTV Player v2.0.0</Text>
        </View>
      </ScrollView>

      <AddLogoModal visible={addLogoVisible} onClose={() => setAddLogoVisible(false)} onAdd={addLogo} />
      <AddEPGModal visible={addEPGVisible} onClose={() => setAddEPGVisible(false)} onAdd={addEPGSource} />
      {assignLogo && (
        <AssignLogoSheet visible={!!assignLogo} onClose={() => setAssignLogo(null)} logo={assignLogo} />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  modeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#1e293b",
    backgroundColor: "#161625",
  },
  modeBtnText: {
    fontSize: 13,
    fontWeight: "600",
  },
  colorSwatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  colorSwatchActive: {
    borderWidth: 3,
    borderColor: "#fff",
  },
});
