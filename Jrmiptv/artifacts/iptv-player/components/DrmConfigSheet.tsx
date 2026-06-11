import { Feather } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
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
import { Playlist } from "@/utils/parsers";
import { parseClearKeyJson, normalizeClearKeys } from "@/utils/drm";

type DrmType = "widevine" | "fairplay" | "playready" | "clearkey";

interface Props {
  visible: boolean;
  onClose: () => void;
  playlist: Playlist | null;
  onSave: (config: Playlist["drmConfig"]) => void;
}

const DRM_OPTIONS: { type: DrmType; label: string; platform: string; desc: string }[] = [
  { type: "widevine",  label: "Widevine",  platform: "Android", desc: "Google – Android only" },
  { type: "fairplay",  label: "FairPlay",  platform: "iOS",     desc: "Apple – iOS/tvOS only" },
  { type: "playready", label: "PlayReady", platform: "Windows", desc: "Microsoft DRM" },
  { type: "clearkey",  label: "ClearKey",  platform: "All",     desc: "Mở – tất cả nền tảng" },
];

export function DrmConfigSheet({ visible, onClose, playlist, onSave }: Props) {
  const colors   = useColors();
  const insets   = useSafeAreaInsets();
  const [enabled,        setEnabled]        = useState(false);
  const [drmType,        setDrmType]        = useState<DrmType>("widevine");
  const [licenseServer,  setLicenseServer]  = useState("");
  const [certificateUrl, setCertificateUrl] = useState("");
  const [headersText,    setHeadersText]    = useState("");
  const [clearKeysText,  setClearKeysText]  = useState("");
  const [headersError,   setHeadersError]   = useState("");
  const [clearKeysError, setClearKeysError] = useState("");
  const [keyPreview,     setKeyPreview]     = useState<Record<string, string> | null>(null);

  useEffect(() => {
    if (playlist?.drmConfig) {
      setEnabled(true);
      setDrmType(playlist.drmConfig.type);
      setLicenseServer(playlist.drmConfig.licenseServer || "");
      setCertificateUrl(playlist.drmConfig.certificateUrl || "");
      setHeadersText(
        playlist.drmConfig.headers && Object.keys(playlist.drmConfig.headers).length
          ? JSON.stringify(playlist.drmConfig.headers, null, 2) : ""
      );
      setClearKeysText(
        playlist.drmConfig.clearKeys && Object.keys(playlist.drmConfig.clearKeys).length
          ? JSON.stringify(playlist.drmConfig.clearKeys, null, 2) : ""
      );
    } else {
      setEnabled(false);
      setDrmType("widevine");
      setLicenseServer("");
      setCertificateUrl("");
      setHeadersText("");
      setClearKeysText("");
    }
    setHeadersError("");
    setClearKeysError("");
    setKeyPreview(null);
  }, [playlist, visible]);

  // Live preview: normalize pasted keys as user types
  useEffect(() => {
    const trimmed = clearKeysText.trim();
    if (!trimmed) { setKeyPreview(null); setClearKeysError(""); return; }
    const parsed = parseClearKeyJson(trimmed);
    if (parsed) {
      setKeyPreview(parsed);
      setClearKeysError("");
    } else {
      // Try plain {kid:key} map
      try {
        const raw = JSON.parse(trimmed);
        if (typeof raw === "object" && !Array.isArray(raw)) {
          const normalized = normalizeClearKeys(raw as Record<string, string>);
          setKeyPreview(normalized);
          setClearKeysError("");
        } else {
          setKeyPreview(null);
          setClearKeysError("Format không đúng. Xem ví dụ bên dưới.");
        }
      } catch {
        setKeyPreview(null);
        setClearKeysError("JSON không hợp lệ.");
      }
    }
  }, [clearKeysText]);

  const handleSave = () => {
    if (!enabled) { onSave(undefined); onClose(); return; }

    // Validate + parse headers
    let headers: Record<string, string> | undefined;
    if (headersText.trim()) {
      try {
        headers = JSON.parse(headersText.trim());
      } catch {
        setHeadersError("JSON không hợp lệ");
        return;
      }
    }

    // Validate + parse clearKeys
    let clearKeys: Record<string, string> | undefined;
    if (drmType === "clearkey" && clearKeysText.trim()) {
      const parsed = parseClearKeyJson(clearKeysText.trim());
      if (!parsed) {
        setClearKeysError("Không parse được keys. Kiểm tra format.");
        return;
      }
      clearKeys = parsed;
    }

    onSave({
      type: drmType,
      licenseServer: licenseServer.trim() || undefined,
      certificateUrl: drmType === "fairplay" && certificateUrl.trim() ? certificateUrl.trim() : undefined,
      headers: headers && Object.keys(headers).length ? headers : undefined,
      clearKeys: clearKeys && Object.keys(clearKeys).length ? clearKeys : undefined,
    });
    onClose();
  };

  const s = useStyles(colors, insets);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.overlay} onPress={onClose}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <Pressable onPress={() => {}}>
            <View style={s.sheet}>
              <View style={s.handle} />
              <View style={s.header}>
                <Text style={s.title}>DRM Configuration</Text>
                <TouchableOpacity onPress={onClose}>
                  <Feather name="x" size={22} color={colors.mutedForeground} />
                </TouchableOpacity>
              </View>

              <ScrollView style={s.body} keyboardShouldPersistTaps="handled">
                <View style={s.warningBox}>
                  <Feather name="alert-triangle" size={15} color={colors.warning} />
                  <Text style={s.warningText}>
                    Widevine/FairPlay cần custom build.{"\n"}
                    ClearKey hoạt động trên Expo Go nếu keys đúng format.
                  </Text>
                </View>

                {/* Enable toggle */}
                <View style={s.toggleRow}>
                  <View>
                    <Text style={s.toggleLabel}>Kích hoạt DRM</Text>
                    <Text style={s.toggleSub}>Bảo vệ nội dung mã hóa</Text>
                  </View>
                  <TouchableOpacity
                    style={[s.toggle, { backgroundColor: enabled ? colors.primary : colors.muted, alignItems: enabled ? "flex-end" : "flex-start" }]}
                    onPress={() => setEnabled(!enabled)}
                  >
                    <View style={s.toggleThumb} />
                  </TouchableOpacity>
                </View>

                {enabled && (
                  <>
                    <Text style={s.label}>LOẠI DRM</Text>
                    <View style={s.drmGrid}>
                      {DRM_OPTIONS.map((opt) => (
                        <TouchableOpacity
                          key={opt.type}
                          style={[s.drmChip, drmType === opt.type && s.drmChipActive]}
                          onPress={() => setDrmType(opt.type)}
                        >
                          <Text style={[s.drmChipLabel, drmType === opt.type && s.drmChipLabelActive]}>
                            {opt.label}
                          </Text>
                          <Text style={s.drmChipSub}>{opt.platform} · {opt.desc}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    {drmType === "clearkey" && (
                      <>
                        <View style={s.tipBox}>
                          <Feather name="key" size={13} color={colors.primary} />
                          <Text style={s.tipText}>
                            Hỗ trợ tất cả formats:{"\n"}
                            • Hex: <Text style={s.mono}>eb676abbcb345e96...da</Text>{"\n"}
                            • UUID: <Text style={s.mono}>eb676abb-cb34-5e96-...</Text>{"\n"}
                            • Base64url: <Text style={s.mono}>q2dqu8s0Xpa7z2Fm...</Text>{"\n"}
                            • EME response: <Text style={s.mono}>{"{ \"keys\": [...] }"}</Text>
                          </Text>
                        </View>

                        <Text style={s.label}>CLEARKEY KEYS (JSON)</Text>
                        <TextInput
                          style={[s.input, s.textarea, clearKeysError ? s.inputError : null]}
                          value={clearKeysText}
                          onChangeText={(t) => { setClearKeysText(t); }}
                          placeholder={'{"<kid>": "<key>", ...}\nhoặc EME response JSON'}
                          placeholderTextColor={colors.mutedForeground}
                          multiline
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                        {!!clearKeysError && <Text style={s.errorText}>{clearKeysError}</Text>}

                        {keyPreview && !clearKeysError && (
                          <View style={s.previewBox}>
                            <View style={s.previewHeader}>
                              <Feather name="check-circle" size={12} color={colors.online} />
                              <Text style={s.previewTitle}>
                                Đã normalize — {Object.keys(keyPreview).length} key(s)
                              </Text>
                            </View>
                            {Object.entries(keyPreview).map(([kid, key]) => (
                              <View key={kid} style={s.previewRow}>
                                <Text style={s.previewKid} numberOfLines={1}>KID: {kid}</Text>
                                <Text style={s.previewKey} numberOfLines={1}>KEY: {key}</Text>
                              </View>
                            ))}
                          </View>
                        )}

                        <View style={s.divider} />
                        <Text style={s.label}>HOẶC: LICENSE SERVER URL</Text>
                      </>
                    )}

                    {drmType !== "clearkey" && (
                      <Text style={s.label}>LICENSE SERVER URL</Text>
                    )}
                    <TextInput
                      style={s.input}
                      value={licenseServer}
                      onChangeText={setLicenseServer}
                      placeholder="https://license.example.com/..."
                      placeholderTextColor={colors.mutedForeground}
                      autoCapitalize="none"
                      keyboardType="url"
                      autoCorrect={false}
                    />

                    {drmType === "fairplay" && (
                      <>
                        <Text style={s.label}>CERTIFICATE URL (FairPlay)</Text>
                        <TextInput
                          style={s.input}
                          value={certificateUrl}
                          onChangeText={setCertificateUrl}
                          placeholder="https://example.com/fairplay.cer"
                          placeholderTextColor={colors.mutedForeground}
                          autoCapitalize="none"
                          keyboardType="url"
                          autoCorrect={false}
                        />
                      </>
                    )}

                    <Text style={s.label}>LICENSE SERVER HEADERS (tuỳ chọn)</Text>
                    <TextInput
                      style={[s.input, s.textarea, headersError ? s.inputError : null]}
                      value={headersText}
                      onChangeText={(t) => { setHeadersText(t); setHeadersError(""); }}
                      placeholder={'{ "Authorization": "Bearer <token>" }'}
                      placeholderTextColor={colors.mutedForeground}
                      multiline
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                    {!!headersError && <Text style={s.errorText}>{headersError}</Text>}
                  </>
                )}

                <TouchableOpacity style={s.btn} onPress={handleSave}>
                  <Feather name="check" size={16} color="#fff" />
                  <Text style={s.btnText}>Lưu cấu hình</Text>
                </TouchableOpacity>

                {playlist?.drmConfig && (
                  <TouchableOpacity style={s.btnClear} onPress={() => { onSave(undefined); onClose(); }}>
                    <Text style={s.btnClearText}>Xoá DRM Config</Text>
                  </TouchableOpacity>
                )}
              </ScrollView>
            </View>
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

function useStyles(colors: ReturnType<typeof import("@/hooks/useColors").useColors>, insets: { bottom: number }) {
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
    sheet: { backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: insets.bottom + 16 },
    handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: "center", marginTop: 12, marginBottom: 4 },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border },
    title: { fontSize: 18, fontWeight: "700" as const, color: colors.foreground },
    body: { padding: 20, maxHeight: 580 },
    warningBox: { flexDirection: "row", backgroundColor: "rgba(245,158,11,0.12)", borderRadius: 10, padding: 12, gap: 10, marginBottom: 18, alignItems: "flex-start" },
    warningText: { fontSize: 12, color: colors.warning, flex: 1, lineHeight: 18 },
    toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 18, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: colors.border },
    toggleLabel: { fontSize: 15, fontWeight: "600" as const, color: colors.foreground },
    toggleSub: { fontSize: 12, color: colors.mutedForeground, marginTop: 2 },
    toggle: { width: 50, height: 28, borderRadius: 14, padding: 2, justifyContent: "center" },
    toggleThumb: { width: 24, height: 24, borderRadius: 12, backgroundColor: "#fff" },
    label: { fontSize: 12, fontWeight: "600" as const, color: colors.mutedForeground, marginBottom: 6, letterSpacing: 0.6 },
    drmGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 18 },
    drmChip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.muted },
    drmChipActive: { borderColor: colors.primary, backgroundColor: "rgba(59,130,246,0.14)" },
    drmChipLabel: { fontSize: 14, fontWeight: "600" as const, color: colors.mutedForeground },
    drmChipLabelActive: { color: colors.primary },
    drmChipSub: { fontSize: 10, color: colors.mutedForeground, marginTop: 1 },
    tipBox: { flexDirection: "row", gap: 8, backgroundColor: "rgba(59,130,246,0.08)", borderRadius: 8, padding: 10, marginBottom: 12, alignItems: "flex-start" },
    tipText: { fontSize: 12, color: colors.primary, flex: 1, lineHeight: 18 },
    mono: { fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace", fontSize: 11 },
    input: { backgroundColor: colors.muted, borderRadius: colors.radius, borderWidth: 1, borderColor: colors.border, color: colors.foreground, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, marginBottom: 14 },
    textarea: { minHeight: 90, textAlignVertical: "top" as const },
    inputError: { borderColor: colors.destructive },
    errorText: { fontSize: 12, color: colors.destructive, marginTop: -10, marginBottom: 12 },
    divider: { height: 1, backgroundColor: colors.border, marginBottom: 14 },
    previewBox: { backgroundColor: colors.muted, borderRadius: 8, padding: 10, marginTop: -8, marginBottom: 14, borderWidth: 1, borderColor: "rgba(34,197,94,0.3)" },
    previewHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
    previewTitle: { fontSize: 12, fontWeight: "600" as const, color: colors.online },
    previewRow: { marginBottom: 6 },
    previewKid: { fontSize: 11, color: colors.mutedForeground, fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" },
    previewKey: { fontSize: 11, color: colors.foreground, fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" },
    btn: { backgroundColor: colors.primary, borderRadius: colors.radius, paddingVertical: 14, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8, marginTop: 4 },
    btnText: { fontSize: 16, fontWeight: "700" as const, color: "#fff" },
    btnClear: { borderRadius: colors.radius, paddingVertical: 12, alignItems: "center", marginTop: 8 },
    btnClearText: { fontSize: 14, color: colors.mutedForeground },
  });
}
