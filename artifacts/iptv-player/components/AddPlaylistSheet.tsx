import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  ActivityIndicator,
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

interface Props {
  visible: boolean;
  onClose: () => void;
  onAddUrl: (url: string, name: string) => Promise<void>;
  onAddContent: (content: string, name: string) => Promise<void>;
  loading: boolean;
}

type Mode = "url" | "paste";

export function AddPlaylistSheet({ visible, onClose, onAddUrl, onAddContent, loading }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>("url");
  const [url, setUrl] = useState("");
  const [content, setContent] = useState("");
  const [name, setName] = useState("");

  const handleSubmit = async () => {
    const trimName = name.trim() || (mode === "url" ? "Playlist" : "Pasted Playlist");
    if (mode === "url") {
      if (!url.trim()) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await onAddUrl(url.trim(), trimName);
    } else {
      if (!content.trim()) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await onAddContent(content.trim(), trimName);
    }
    setUrl("");
    setContent("");
    setName("");
    onClose();
  };

  const styles = StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.7)",
      justifyContent: "flex-end",
    },
    sheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      paddingBottom: insets.bottom + 16,
    },
    handle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      alignSelf: "center",
      marginTop: 12,
      marginBottom: 4,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 20,
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    title: {
      fontSize: 18,
      fontWeight: "700" as const,
      color: colors.foreground,
    },
    body: {
      padding: 20,
      maxHeight: 480,
    },
    segmented: {
      flexDirection: "row",
      backgroundColor: colors.muted,
      borderRadius: 10,
      padding: 3,
      marginBottom: 20,
    },
    segment: {
      flex: 1,
      paddingVertical: 8,
      alignItems: "center",
      borderRadius: 8,
    },
    segmentActive: {
      backgroundColor: colors.primary,
    },
    segmentText: {
      fontSize: 14,
      fontWeight: "500" as const,
      color: colors.mutedForeground,
    },
    segmentTextActive: {
      color: "#fff",
    },
    label: {
      fontSize: 13,
      fontWeight: "600" as const,
      color: colors.mutedForeground,
      marginBottom: 6,
      letterSpacing: 0.5,
    },
    input: {
      backgroundColor: colors.muted,
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.border,
      color: colors.foreground,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 14,
      marginBottom: 16,
    },
    textarea: {
      minHeight: 120,
      textAlignVertical: "top",
    },
    hint: {
      fontSize: 12,
      color: colors.mutedForeground,
      marginTop: -12,
      marginBottom: 16,
    },
    btn: {
      backgroundColor: colors.primary,
      borderRadius: colors.radius,
      paddingVertical: 14,
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "center",
      gap: 8,
    },
    btnDisabled: {
      opacity: 0.5,
    },
    btnText: {
      fontSize: 16,
      fontWeight: "700" as const,
      color: "#fff",
    },
  });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <Pressable onPress={() => {}}>
            <View style={styles.sheet}>
              <View style={styles.handle} />
              <View style={styles.header}>
                <Text style={styles.title}>Add Playlist</Text>
                <TouchableOpacity onPress={onClose}>
                  <Feather name="x" size={22} color={colors.mutedForeground} />
                </TouchableOpacity>
              </View>
              <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
                <View style={styles.segmented}>
                  <TouchableOpacity
                    style={[styles.segment, mode === "url" && styles.segmentActive]}
                    onPress={() => setMode("url")}
                  >
                    <Text style={[styles.segmentText, mode === "url" && styles.segmentTextActive]}>URL</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.segment, mode === "paste" && styles.segmentActive]}
                    onPress={() => setMode("paste")}
                  >
                    <Text style={[styles.segmentText, mode === "paste" && styles.segmentTextActive]}>Paste</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.label}>PLAYLIST NAME</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g. My IPTV"
                  placeholderTextColor={colors.mutedForeground}
                  returnKeyType="next"
                />

                {mode === "url" ? (
                  <>
                    <Text style={styles.label}>PLAYLIST URL</Text>
                    <TextInput
                      style={styles.input}
                      value={url}
                      onChangeText={setUrl}
                      placeholder="http://example.com/playlist.m3u"
                      placeholderTextColor={colors.mutedForeground}
                      autoCapitalize="none"
                      keyboardType="url"
                      returnKeyType="done"
                      autoCorrect={false}
                    />
                    <Text style={styles.hint}>Supports M3U, M3U8, XSPF, JSON formats</Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.label}>PLAYLIST CONTENT</Text>
                    <TextInput
                      style={[styles.input, styles.textarea]}
                      value={content}
                      onChangeText={setContent}
                      placeholder={"#EXTM3U\n#EXTINF:-1,Channel Name\nhttp://stream.url"}
                      placeholderTextColor={colors.mutedForeground}
                      multiline
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  </>
                )}

                <TouchableOpacity
                  style={[styles.btn, loading && styles.btnDisabled]}
                  onPress={handleSubmit}
                  disabled={loading}
                >
                  {loading
                    ? <ActivityIndicator color="#fff" />
                    : <Feather name="plus" size={18} color="#fff" />}
                  <Text style={styles.btnText}>{loading ? "Loading..." : "Add Playlist"}</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}
