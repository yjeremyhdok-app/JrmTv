import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, {
  useCallback, useEffect, useMemo, useRef, useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AddPlaylistSheet } from "@/components/AddPlaylistSheet";
import { DrmConfigSheet } from "@/components/DrmConfigSheet";
import { PlaylistCard } from "@/components/PlaylistCard";
import VideoPlayer, { VideoPlayerRef } from "@/components/VideoPlayer";
import { EPGGrid } from "@/components/tivimate/EPGGrid";
import { GroupPanel, GroupSelection } from "@/components/tivimate/GroupPanel";
import { LeftSidebar, SidebarSection } from "@/components/tivimate/LeftSidebar";
import { useAppSettings } from "@/context/AppSettingsContext";
import { useCurrentChannel } from "@/context/CurrentChannelContext";
import { useEPG } from "@/context/EPGContext";
import { usePlaylists } from "@/context/PlaylistContext";
import { useLogos } from "@/context/LogoContext";
import { useColors } from "@/hooks/useColors";
import { Channel, Playlist } from "@/utils/parsers";
import { resolveStreamUrl } from "@/utils/streamResolver";
import { XMLTVProgram } from "@/utils/xmltvParser";

/* ─── Helpers ─────────────────────────────────────────────── */
function fmtTime(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function progPct(prog: XMLTVProgram): number {
  const now = Date.now();
  if (now <= prog.startTime) return 0;
  if (now >= prog.endTime) return 100;
  return ((now - prog.startTime) / (prog.endTime - prog.startTime)) * 100;
}

/* ─── Inline mini player ──────────────────────────────────── */
interface MiniPlayerProps {
  channel: Channel | null;
  program: XMLTVProgram | null;
  accentColor: string;
  onExpand: () => void;
  playerRef: React.RefObject<VideoPlayerRef | null>;
}

function MiniPlayerSection({ channel, program, accentColor, onExpand, playerRef }: MiniPlayerProps) {
  const { playlists } = usePlaylists();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [videoSource, setVideoSource] = useState<{ uri: string; headers: Record<string, string>; drm?: any } | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    if (!channel) { setVideoSource(null); return; }
    setVideoLoading(true);
    setVideoError(false);

    // Look up playlist-level DRM config for this channel
    const playlist = playlists.find((p) => p.channels.some((c) => c.id === channel.id));
    const drmCfg = playlist?.drmConfig;
    const drmType = drmCfg?.type || channel.drmType || "";
    const clearKeys = drmCfg?.clearKeys ?? {};
    const licenseServer = drmCfg?.licenseServer || channel.drmLicenseServer || "";
    const drmHeaders = drmCfg?.headers ?? {};

    const drmOptions = drmType ? {
      type: drmType,
      ...(Object.keys(clearKeys).length ? { clearKeys } : {}),
      ...(licenseServer ? { licenseServer } : {}),
      ...(Object.keys(drmHeaders).length ? { headers: drmHeaders } : {}),
    } : undefined;

    resolveStreamUrl(channel.url, channel.headers ?? {}).then(({ url, headers }) => {
      setVideoSource({ uri: url, headers, ...(drmOptions ? { drm: drmOptions } : {}) });
      setVideoLoading(false);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel?.id, playlists]);

  const PLAYER_H = 155;
  const PLAYER_W = Math.round(PLAYER_H * (16 / 9));

  return (
    <View style={[mps.container, { height: PLAYER_H }]}>
      {/* Video area */}
      <TouchableOpacity
        style={{ width: PLAYER_W, height: PLAYER_H, backgroundColor: "#000", overflow: "hidden" }}
        onPress={channel ? onExpand : undefined}
        activeOpacity={0.9}
      >
        <VideoPlayer
          ref={playerRef}
          source={videoSource}
          style={{ width: PLAYER_W, height: PLAYER_H } as any}
          onStatus={(s) => { if (s === "error") setVideoError(true); else if (s === "ready") setVideoError(false); }}
        />

        {/* Loading overlay */}
        {(videoLoading || (!videoSource && channel)) && !videoError && (
          <View style={[StyleSheet.absoluteFill, mps.videoOverlay]}>
            <ActivityIndicator size="small" color={accentColor} />
          </View>
        )}

        {/* Error state */}
        {videoError && (
          <View style={[StyleSheet.absoluteFill, mps.videoOverlay]}>
            <Feather name="alert-circle" size={20} color="#EF4444" />
          </View>
        )}

        {/* No channel placeholder */}
        {!channel && (
          <View style={[StyleSheet.absoluteFill, mps.noLogo]}>
            <Feather name="tv" size={28} color="#2a3040" />
            <Text style={mps.selectHintText}>Select a channel</Text>
          </View>
        )}

        {/* Expand icon */}
        {channel && (
          <View style={mps.expandIcon}>
            <Feather name="maximize-2" size={11} color="rgba(255,255,255,0.7)" />
          </View>
        )}
      </TouchableOpacity>

      {/* Program info panel */}
      <View style={mps.info}>
        {!channel && (
          <Text style={mps.noChannelText}>No channel selected{"\n"}Tap a channel in the guide below</Text>
        )}
        {channel && (
          <>
            <Text style={mps.channelName} numberOfLines={1}>{channel.name}</Text>
            {program ? (
              <>
                <Text style={mps.programTitle} numberOfLines={2}>{program.title}</Text>
                <Text style={mps.programTime}>
                  {fmtTime(program.startTime)} — {fmtTime(program.endTime)}
                  {"  ·  "}{Math.round((program.endTime - program.startTime) / 60000)} min
                </Text>
                <View style={mps.progressBg}>
                  <View style={[mps.progressFill, { width: `${progPct(program)}%` as any, backgroundColor: accentColor }]} />
                </View>
                {program.description ? (
                  <Text style={mps.description} numberOfLines={2}>{program.description}</Text>
                ) : null}
              </>
            ) : (
              <Text style={mps.noEpg}>No EPG data · Tap player to go fullscreen</Text>
            )}
          </>
        )}
      </View>
    </View>
  );
}

/* ─── Search panel ────────────────────────────────────────── */
function SearchPanel({
  playlists,
  accentColor,
  onChannelPress,
}: {
  playlists: Playlist[];
  accentColor: string;
  onChannelPress: (ch: Channel) => void;
}) {
  const [query, setQuery] = useState("");
  const allChannels = useMemo(() => playlists.flatMap((p) => p.channels), [playlists]);
  const results = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return allChannels.filter(
      (c) => c.name.toLowerCase().includes(q) || c.group.toLowerCase().includes(q)
    ).slice(0, 60);
  }, [allChannels, query]);

  return (
    <View style={sp.root}>
      <View style={sp.inputWrap}>
        <Feather name="search" size={16} color="#5a6b7c" />
        <TextInput
          style={sp.input}
          value={query}
          onChangeText={setQuery}
          placeholder="Search channels..."
          placeholderTextColor="#3a4555"
          autoFocus
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => setQuery("")}>
            <Feather name="x" size={16} color="#5a6b7c" />
          </TouchableOpacity>
        )}
      </View>
      {query.trim() === "" ? (
        <View style={sp.hint}><Text style={sp.hintText}>Type to search across all playlists</Text></View>
      ) : results.length === 0 ? (
        <View style={sp.hint}><Text style={sp.hintText}>No channels found for "{query}"</Text></View>
      ) : (
        <FlatList
          data={results}
          keyExtractor={(c) => c.id}
          renderItem={({ item: ch }) => (
            <TouchableOpacity style={sp.result} onPress={() => onChannelPress(ch)}>
              {ch.logo ? (
                <Image source={{ uri: ch.logo }} style={sp.logo} contentFit="contain" />
              ) : (
                <View style={sp.logoFallback}>
                  <Text style={[sp.logoText, { color: accentColor }]}>{ch.name.slice(0, 2).toUpperCase()}</Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={sp.chName} numberOfLines={1}>{ch.name}</Text>
                <Text style={sp.chGroup} numberOfLines={1}>{ch.group}</Text>
              </View>
              <Feather name="play" size={14} color={accentColor} />
            </TouchableOpacity>
          )}
          contentContainerStyle={{ paddingBottom: 40 }}
        />
      )}
    </View>
  );
}

/* ─── TiviMate main screen (tablet mode) ─────────────────── */
function TiviMateScreen() {
  const { accentColor, favoriteIds, toggleFavorite, epgSources } = useAppSettings();
  const { playlists, addPlaylistFromUrl, addPlaylistFromContent, updatePlaylistDrm, loading } = usePlaylists();
  const { programs, loadFromUrl } = useEPG();
  const { currentChannel, channelList, setActiveChannel } = useCurrentChannel();
  const { getLogoById } = useLogos();
  const insets = useSafeAreaInsets();

  const [activeSection, setActiveSection] = useState<SidebarSection>("tv");
  const [selectedGroup, setSelectedGroup] = useState<GroupSelection>({ playlistId: null, group: "all" });
  const [showAdd, setShowAdd] = useState(false);
  const [drmPlaylist, setDrmPlaylist] = useState<Playlist | null>(null);

  const miniPlayerRef = useRef<VideoPlayerRef | null>(null);

  // Auto-load EPG from manually-added EPG sources
  useEffect(() => {
    epgSources.forEach((src) => loadFromUrl(src.url));
  }, [epgSources]);

  // Auto-load EPG URL embedded in playlist files (url-tvg attribute)
  useEffect(() => {
    playlists.forEach((p) => {
      if (p.epgUrl) loadFromUrl(p.epgUrl);
    });
  }, [playlists]);

  // Filtered channels based on group selection
  const filteredChannels = useMemo(() => {
    if (selectedGroup.group === "favorites") {
      return playlists.flatMap((p) => p.channels).filter((c) => favoriteIds.includes(c.id));
    }
    if (selectedGroup.playlistId === null) return playlists.flatMap((p) => p.channels);
    const pl = playlists.find((p) => p.id === selectedGroup.playlistId);
    if (!pl) return [];
    if (selectedGroup.group === "all") return pl.channels;
    return pl.channels.filter((c) => c.group === selectedGroup.group);
  }, [playlists, selectedGroup, favoriteIds]);

  // Current program for mini player
  const currentProgram = useMemo((): XMLTVProgram | null => {
    if (!currentChannel) return null;
    const key = (currentChannel.tvgId ?? currentChannel.name).toLowerCase();
    const list = programs[key] ?? [];
    const now = Date.now();
    return list.find((p) => p.startTime <= now && p.endTime > now) ?? null;
  }, [currentChannel, programs]);

  // Channel press → play inline in mini player (no fullscreen navigation)
  const handleChannelPress = useCallback(
    (channel: Channel) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setActiveChannel(channel, filteredChannels);
    },
    [filteredChannels, setActiveChannel]
  );

  // Expand mini player → fullscreen player
  const handleExpandPlayer = useCallback(() => {
    if (!currentChannel) return;
    miniPlayerRef.current?.pause();
    // Look up the fresh channel from playlists — currentChannel is a snapshot from
    // when the channel was selected and may be missing logoOverlays added later.
    const freshChannel =
      playlists.flatMap((p) => p.channels).find((c) => c.id === currentChannel.id) ??
      currentChannel;
    const resolvedOverlays = (freshChannel.logoOverlays ?? [])
      .map((o) => {
        const logo = getLogoById(o.logoId);
        if (!logo) return null;
        return { imageUrl: logo.imageUrl, corner: o.corner, size: logo.size ?? 1 };
      })
      .filter(Boolean);
    // Look up the playlist name for this channel
    const playlist = playlists.find((p) => p.channels.some((c) => c.id === currentChannel.id));
    // Prefer playlist-level DRM config; fall back to per-channel fields
    const drm = playlist?.drmConfig;
    router.push({
      pathname: "/player",
      params: {
        url: currentChannel.url,
        name: currentChannel.name,
        logo: currentChannel.logo ?? "",
        headersJson: currentChannel.headers ? JSON.stringify(currentChannel.headers) : "",
        drmType:      drm?.type              || currentChannel.drmType              || "",
        drmLicense:   drm?.licenseServer     || currentChannel.drmLicenseServer     || "",
        drmCert:      drm?.certificateUrl    || currentChannel.drmCertificateUrl    || "",
        drmHeadersJson: drm?.headers ? JSON.stringify(drm.headers) : "",
        clearKeysJson:  drm?.clearKeys ? JSON.stringify(drm.clearKeys) : "",
        logoOverlaysJson: resolvedOverlays.length ? JSON.stringify(resolvedOverlays) : "",
        playlistName: playlist?.name ?? "",
      },
    });
  }, [currentChannel, getLogoById, playlists]);

  const handleSectionChange = useCallback((section: SidebarSection) => {
    if (section === "settings") { router.navigate("/(tabs)/settings"); return; }
    setActiveSection(section);
  }, []);

  return (
    <View style={[tv.root, { paddingTop: Platform.OS === "web" ? 0 : insets.top }]}>
      <LeftSidebar activeSection={activeSection} onSectionChange={handleSectionChange} accentColor={accentColor} />
      <GroupPanel
        playlists={playlists}
        selected={selectedGroup}
        onSelect={setSelectedGroup}
        favoriteCount={favoriteIds.length}
        onAddPlaylist={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); setShowAdd(true); }}
        accentColor={accentColor}
      />

      <View style={tv.main}>
        {activeSection === "tv" && (
          <>
            <MiniPlayerSection
              channel={currentChannel}
              program={currentProgram}
              accentColor={accentColor}
              onExpand={handleExpandPlayer}
              playerRef={miniPlayerRef}
            />
            <EPGGrid
              channels={filteredChannels}
              epgPrograms={programs}
              currentChannelId={currentChannel?.id ?? null}
              accentColor={accentColor}
              favoriteIds={favoriteIds}
              onChannelPress={handleChannelPress}
              onToggleFavorite={toggleFavorite}
            />
          </>
        )}

        {activeSection === "search" && (
          <SearchPanel
            playlists={playlists}
            accentColor={accentColor}
            onChannelPress={(ch) => { setActiveSection("tv"); handleChannelPress(ch); }}
          />
        )}

      </View>

      <AddPlaylistSheet visible={showAdd} onClose={() => setShowAdd(false)} onAddUrl={addPlaylistFromUrl} onAddContent={addPlaylistFromContent} loading={loading} />
      <DrmConfigSheet visible={!!drmPlaylist} onClose={() => setDrmPlaylist(null)} playlist={drmPlaylist}
        onSave={(config) => { if (drmPlaylist) updatePlaylistDrm(drmPlaylist.id, config); setDrmPlaylist(null); }} />
    </View>
  );
}

/* ─── Mobile: playlist list view ─────────────────────────── */
function MobilePlaylistsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { playlists, loading, error, addPlaylistFromUrl, addPlaylistFromContent, removePlaylist, refreshPlaylist, updatePlaylistDrm } = usePlaylists();
  const [showAdd, setShowAdd] = useState(false);
  const [drmPlaylist, setDrmPlaylist] = useState<Playlist | null>(null);
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: topPad + 16, paddingBottom: 16 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 28, fontWeight: "700", color: colors.foreground, letterSpacing: -0.5 }}>IPTV</Text>
          <Text style={{ fontSize: 13, color: colors.mutedForeground }}>{playlists.length} playlist{playlists.length !== 1 ? "s" : ""}</Text>
        </View>
        <TouchableOpacity
          style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" }}
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); setShowAdd(true); }}
        >
          <Feather name="plus" size={22} color="#fff" />
        </TouchableOpacity>
      </View>

      {error && (
        <View style={{ marginHorizontal: 20, marginBottom: 12, padding: 12, backgroundColor: "rgba(239,68,68,0.12)", borderRadius: 10, flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Feather name="alert-circle" size={16} color={colors.destructive} />
          <Text style={{ flex: 1, fontSize: 13, color: colors.destructive }}>{error}</Text>
        </View>
      )}

      <FlatList
        data={playlists}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: Platform.OS === "web" ? 34 + 84 : insets.bottom + 84 }}
        scrollEnabled={!!playlists.length}
        ListEmptyComponent={
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 16 }}>
            <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: colors.muted, alignItems: "center", justifyContent: "center" }}>
              <Feather name="tv" size={34} color={colors.mutedForeground} />
            </View>
            <Text style={{ fontSize: 18, fontWeight: "600", color: colors.foreground }}>No playlists yet</Text>
            <Text style={{ fontSize: 14, color: colors.mutedForeground, textAlign: "center", paddingHorizontal: 40, lineHeight: 20 }}>
              Add an M3U, M3U8, XSPF or JSON playlist to start watching live TV channels
            </Text>
            <TouchableOpacity
              style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.primary, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12, marginTop: 8 }}
              onPress={() => setShowAdd(true)}
            >
              <Feather name="plus" size={18} color="#fff" />
              <Text style={{ fontSize: 15, fontWeight: "600", color: "#fff" }}>Add Playlist</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }) => (
          <PlaylistCard
            playlist={item}
            onPress={() => router.push({ pathname: "/playlist/[id]", params: { id: item.id } })}
            onRefresh={() => refreshPlaylist(item.id)}
            onDelete={() => removePlaylist(item.id)}
            onDrmConfig={() => setDrmPlaylist(item)}
          />
        )}
      />
      <AddPlaylistSheet visible={showAdd} onClose={() => setShowAdd(false)} onAddUrl={addPlaylistFromUrl} onAddContent={addPlaylistFromContent} loading={loading} />
      <DrmConfigSheet visible={!!drmPlaylist} onClose={() => setDrmPlaylist(null)} playlist={drmPlaylist}
        onSave={(config) => { if (drmPlaylist) updatePlaylistDrm(drmPlaylist.id, config); setDrmPlaylist(null); }} />
    </View>
  );
}

/* ─── Root export ─────────────────────────────────────────── */
export default function MainScreen() {
  const { layoutMode } = useAppSettings();
  if (layoutMode === "mobile") return <MobilePlaylistsScreen />;
  return <TiviMateScreen />;
}

/* ─── Styles ─────────────────────────────────────────────── */
const tv = StyleSheet.create({
  root: { flex: 1, flexDirection: "row", backgroundColor: "#0b0c15" },
  // No overflow:hidden here — the EPGGrid manages its own overflow.
  // Removing it allows the absolute-positioned ChannelOSD to render correctly.
  main: { flex: 1, backgroundColor: "#0b0c15", position: "relative" },
});

const mps = StyleSheet.create({
  container: {
    flexDirection: "row",
    backgroundColor: "#0e0f1a",
    borderBottomWidth: 1,
    borderBottomColor: "#1a1d2e",
  },
  videoOverlay: {
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  noLogo: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0a0b14",
    gap: 6,
  },
  selectHintText: {
    fontSize: 10,
    color: "#2a3040",
    textAlign: "center",
  },
  expandIcon: {
    position: "absolute",
    top: 6,
    right: 6,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 4,
    padding: 4,
  },
  info: {
    flex: 1,
    padding: 14,
    justifyContent: "center",
    gap: 5,
  },
  noChannelText: { fontSize: 13, color: "#3a4555", lineHeight: 20 },
  channelName: {
    fontSize: 11,
    fontWeight: "600",
    color: "#4a5a6a",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  programTitle: { fontSize: 18, fontWeight: "700", color: "#e8edf2", lineHeight: 24 },
  programTime: { fontSize: 12, color: "#5a6b7c" },
  progressBg: { height: 3, backgroundColor: "#1e2535", borderRadius: 2, overflow: "hidden" },
  progressFill: { height: 3, borderRadius: 2 },
  description: { fontSize: 12, color: "#4a5a6a", lineHeight: 17 },
  noEpg: { fontSize: 12, color: "#3a4555", fontStyle: "italic" },
});

const sp = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0b0c15" },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    margin: 16,
    backgroundColor: "#111320",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#1a1d2e",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  input: { flex: 1, fontSize: 14, color: "#c8d4e0" },
  hint: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 60 },
  hintText: { fontSize: 13, color: "#3a4555" },
  result: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#13141f",
  },
  logo: { width: 40, height: 26, borderRadius: 3 },
  logoFallback: {
    width: 40,
    height: 26,
    borderRadius: 3,
    backgroundColor: "#1a1d2e",
    alignItems: "center",
    justifyContent: "center",
  },
  logoText: { fontSize: 10, fontWeight: "700" },
  chName: { fontSize: 13, fontWeight: "500", color: "#c8d4e0" },
  chGroup: { fontSize: 11, color: "#4a5a6a", marginTop: 1 },
});
