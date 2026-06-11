import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import VideoPlayer, { VideoPlayerRef } from "@/components/VideoPlayer";
import { ChannelOSD } from "@/components/tivimate/ChannelOSD";
import { useCurrentChannel } from "@/context/CurrentChannelContext";
import { useEPG } from "@/context/EPGContext";
import { useLogos } from "@/context/LogoContext";
import { usePlaylists } from "@/context/PlaylistContext";
import { useColors } from "@/hooks/useColors";
import { Channel, detectStreamType } from "@/utils/parsers";
import { normalizeClearKeys, parseClearKeyJson } from "@/utils/drm";
import { resolveStreamUrl, inferResolution } from "@/utils/streamResolver";
import { XMLTVProgram } from "@/utils/xmltvParser";

/* ─── Helpers ─────────────────────────────────────────────── */
function fmtTime(ms: number) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function progPct(p: XMLTVProgram) {
  const now = Date.now();
  if (now <= p.startTime) return 0;
  if (now >= p.endTime) return 100;
  return ((now - p.startTime) / (p.endTime - p.startTime)) * 100;
}

interface ResolvedLogoOverlay {
  imageUrl: string;
  corner: "topLeft" | "topRight" | "bottomLeft" | "bottomRight";
  size?: number;
}
const CORNER_STYLE: Record<string, object> = {
  topLeft:     { top: 10, left: 10 },
  topRight:    { top: 10, right: 10 },
  bottomLeft:  { bottom: 10, left: 10 },
  bottomRight: { bottom: 10, right: 10 },
};
const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");

export default function PlayerScreen() {
  const params = useLocalSearchParams<{
    url: string; name: string; logo: string;
    headersJson: string; drmType: string; drmLicense: string;
    drmCert: string; drmHeadersJson: string; clearKeysJson: string;
    logoOverlaysJson: string; playlistName: string;
  }>();

  const colors   = useColors();
  const insets   = useSafeAreaInsets();
  const isNative = Platform.OS !== "web";

  // Context — shared channel state for list + resume
  const { currentChannel: ctxChannel, channelList: ctxChannelList, setActiveChannel: setCtxActiveChannel } = useCurrentChannel();
  const { programs: epgPrograms } = useEPG();
  const { playlists } = usePlaylists();
  const { getLogoById } = useLogos();

  const playerRef = useRef<VideoPlayerRef>(null);

  // ── Video playback state ────────────────────────────────
  const [resolvedUrl,     setResolvedUrl]     = useState<string | null>(null);
  const [resolvedHeaders, setResolvedHeaders] = useState<Record<string, string>>({});
  const [resolving,       setResolving]       = useState(true);
  const [isPlaying,       setIsPlaying]       = useState(false);
  // streamReady: true once canplay fires. Not reset on waiting/pause, so spinner
  // doesn't reappear during normal live-stream buffer transitions.
  const [streamReady,     setStreamReady]     = useState(false);
  const [playerError,     setPlayerError]     = useState<string | null>(null);

  // ── Controls UI state ────────────────────────────────────
  const [showControls,    setShowControls]    = useState(true);
  const [showChannelList, setShowChannelList] = useState(false);
  const [playerOsdVisible, setPlayerOsdVisible] = useState(false);
  const controlsOpacity = useRef(new Animated.Value(1)).current;
  const hideTimer    = useRef<ReturnType<typeof setTimeout> | null>(null);
  const osdTimer     = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Active channel display (updates on in-player switch) ─
  const [displayName,  setDisplayName]  = useState(params.name  || "Unknown Channel");
  const [displayLogo,  setDisplayLogo]  = useState(params.logo  || "");
  const [displayTvgId, setDisplayTvgId] = useState(ctxChannel?.tvgId  ?? "");
  const [displayId,    setDisplayId]    = useState(ctxChannel?.id      ?? "");

  const rawUrl = params.url || "";
  const hasDrm = !!params.drmType;

  const channelHeaders: Record<string, string> = (() => {
    try { return params.headersJson ? JSON.parse(params.headersJson) : {}; } catch { return {}; }
  })();
  const drmHeaders: Record<string, string> = (() => {
    try { return params.drmHeadersJson ? JSON.parse(params.drmHeadersJson) : {}; } catch { return {}; }
  })();
  const clearKeys: Record<string, string> = (() => {
    if (!params.clearKeysJson) return {};
    const parsed = parseClearKeyJson(params.clearKeysJson);
    if (parsed) return parsed;
    try {
      const raw = JSON.parse(params.clearKeysJson);
      if (typeof raw === "object" && !Array.isArray(raw)) return normalizeClearKeys(raw as Record<string, string>);
    } catch {}
    return {};
  })();
  // Resolve logo overlays live from playlists so they update when:
  //   a) the user switches channels inside the player, or
  //   b) overlays were assigned after this screen was opened (stale params).
  // Falls back to the initial params for channels not found in playlists.
  const logoOverlays = useMemo((): ResolvedLogoOverlay[] => {
    const channelId = displayId || ctxChannel?.id || "";
    if (channelId) {
      for (const pl of playlists) {
        const ch = pl.channels.find((c) => c.id === channelId);
        if (ch?.logoOverlays?.length) {
          const out: ResolvedLogoOverlay[] = [];
          for (const o of ch.logoOverlays) {
            const logo = getLogoById(o.logoId);
            if (logo) out.push({ imageUrl: logo.imageUrl, corner: o.corner, size: logo.size ?? 1 });
          }
          return out;
        }
      }
    }
    // Fallback: initial params (channel not in playlists yet or no overlays)
    try {
      if (!params.logoOverlaysJson) return [];
      const p = JSON.parse(params.logoOverlaysJson);
      if (Array.isArray(p)) return p as ResolvedLogoOverlay[];
    } catch {}
    return [];
  }, [displayId, ctxChannel?.id, playlists, getLogoById, params.logoOverlaysJson]);
  // ── FairPlay certificate: fetch from URL → base64 bytes ─
  const [certBase64, setCertBase64] = useState<string | null>(null);
  useEffect(() => {
    const certUrl = params.drmCert;
    if (!certUrl || params.drmType !== "fairplay") { setCertBase64(null); return; }
    // Already base64 (no slashes/dots typical in URLs) — use directly
    if (!certUrl.startsWith("http")) { setCertBase64(certUrl); return; }
    // Fetch the certificate binary and encode as base64
    const proxyUrl = isNative
      ? certUrl
      : `/api/proxy/playlist?url=${encodeURIComponent(certUrl)}`;
    fetch(proxyUrl)
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        const bytes = new Uint8Array(buf);
        let binary = "";
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        setCertBase64(btoa(binary));
      })
      .catch(() => setCertBase64(null));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.drmCert, params.drmType]);

  const drmOptions = hasDrm ? {
    type: params.drmType as "widevine" | "fairplay" | "playready" | "clearkey",
    ...(params.drmLicense ? { licenseServer: params.drmLicense } : {}),
    ...(Object.keys(drmHeaders).length ? { headers: drmHeaders } : {}),
    ...(params.drmType === "clearkey" && Object.keys(clearKeys).length ? { clearKeys } : {}),
    ...(params.drmType === "fairplay" && certBase64 ? { base64CertificateData: certBase64 } : {}),
  } : undefined;

  // ── Resolve initial URL ─────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setResolving(true);
    setPlayerError(null);
    resolveStreamUrl(rawUrl, channelHeaders).then(({ url, headers }) => {
      if (!cancelled) { setResolvedUrl(url); setResolvedHeaders(headers); setResolving(false); }
    });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawUrl]);

  const videoSource = resolvedUrl
    ? { uri: resolvedUrl, headers: resolvedHeaders, ...(drmOptions ? { drm: drmOptions } : {}) }
    : null;

  // useNativeDriver is unsupported on web — callbacks silently never fire if true on web
  const nativeDrv = isNative;

  // ── Controls auto-hide ──────────────────────────────────
  const hideControls = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    Animated.timing(controlsOpacity, { toValue: 0, duration: 250, useNativeDriver: nativeDrv })
      .start(({ finished }) => { if (finished) setShowControls(false); });
  }, [controlsOpacity, nativeDrv]);

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(hideControls, 4000);
  }, [hideControls]);

  useEffect(() => {
    scheduleHide();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (osdTimer.current) clearTimeout(osdTimer.current);
    };
  }, [scheduleHide]);

  const revealControls = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    setShowControls(true);
    Animated.timing(controlsOpacity, { toValue: 1, duration: 200, useNativeDriver: nativeDrv }).start();
    scheduleHide();
  }, [controlsOpacity, nativeDrv, scheduleHide]);

  // Tap the video: hide if controls are visible, reveal if hidden
  const toggleControls = useCallback(() => {
    if (showControls) {
      hideControls();
    } else {
      revealControls();
    }
  }, [showControls, hideControls, revealControls]);

  const handlePlayingChange = useCallback((playing: boolean) => setIsPlaying(playing), []);
  const handleStatus = useCallback(
    (status: "loading" | "ready" | "error", errorMsg?: string) => {
      if (status === "ready") {
        setPlayerError(null);
        // canplay fired → stream has data; mark ready so spinner hides and
        // won't reappear on every waiting/pause during live-stream buffering.
        setStreamReady(true);
      } else if (status === "error") {
        const msg = errorMsg || "Stream failed to load";
        setStreamReady(false);
        if (Platform.OS === "ios" && resolvedUrl?.includes(".mpd")) {
          setPlayerError("DASH (.mpd) không hỗ trợ trên iOS. Cần HLS (.m3u8).");
        } else if (hasDrm && (msg.includes("DRM") || msg.includes("license"))) {
          setPlayerError(`Lỗi DRM: ${msg}`);
        } else {
          setPlayerError(msg);
        }
      }
    },
    [resolvedUrl, hasDrm]
  );

  const showPlayerOSD = useCallback(() => {
    if (osdTimer.current) clearTimeout(osdTimer.current);
    setPlayerOsdVisible(true);
    osdTimer.current = setTimeout(() => setPlayerOsdVisible(false), 4500);
  }, []);

  const togglePlayPause = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (isPlaying) playerRef.current?.pause(); else playerRef.current?.play();
    revealControls();
  };

  const retry = () => {
    setPlayerError(null);
    setResolving(true);
    resolveStreamUrl(rawUrl, channelHeaders).then(({ url, headers }) => {
      setResolvedUrl(url); setResolvedHeaders(headers); setResolving(false);
      playerRef.current?.replace({ uri: url, headers, ...(drmOptions ? { drm: drmOptions } : {}) });
    });
  };

  // ── Playlist name for OSD ───────────────────────────────
  const displayPlaylistName = useMemo(() => {
    if (!displayId) return params.playlistName || "";
    for (const pl of playlists) {
      if (pl.channels.some((c) => c.id === displayId)) return pl.name;
    }
    return params.playlistName || "";
  }, [displayId, playlists, params.playlistName]);

  // ── Channel list (context → fallback to all playlists) ──
  const displayChannelList = useMemo((): Channel[] => {
    if (ctxChannelList.length > 0) return ctxChannelList;
    return playlists.flatMap((p) => p.channels);
  }, [ctxChannelList, playlists]);

  const channelNumber = useMemo(() => {
    if (!displayId) return 0;
    const idx = displayChannelList.findIndex((c) => c.id === displayId);
    return idx >= 0 ? idx + 1 : 0;
  }, [displayId, displayChannelList]);

  // ── EPG program ─────────────────────────────────────────
  const currentEPGProgram = useMemo((): XMLTVProgram | null => {
    // Try multiple key forms in priority order:
    //   1. tvg-id exact  2. name exact  3. tvg-id slug  4. name slug
    // Slugging strips dots/underscores/spaces so "CNN.US" matches "CNNUS".
    const slug = (s: string) => s.toLowerCase().replace(/[\s._-]+/g, "");
    const tvgKey  = (displayTvgId || "").toLowerCase();
    const nameKey = displayName.toLowerCase();
    const list: XMLTVProgram[] =
      (tvgKey  ? epgPrograms[tvgKey]       : undefined) ??
      epgPrograms[nameKey]                              ??
      (tvgKey  ? epgPrograms[slug(tvgKey)] : undefined) ??
      epgPrograms[slug(nameKey)]                        ??
      [];
    const now = Date.now();
    return list.find((p) => p.startTime <= now && p.endTime > now) ?? null;
  }, [displayName, displayTvgId, epgPrograms]);

  const resolution = useMemo(
    () => inferResolution(displayName, resolvedUrl ?? rawUrl),
    [displayName, resolvedUrl, rawUrl]
  );
  const streamType = detectStreamType(resolvedUrl || rawUrl);
  const isLoading  = resolving || (!playerError && !streamReady);

  // ── In-player channel switching ─────────────────────────
  const switchChannel = useCallback(
    async (ch: Channel) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setDisplayName(ch.name);
      setDisplayLogo(ch.logo ?? "");
      setDisplayTvgId(ch.tvgId ?? "");
      setDisplayId(ch.id);
      setCtxActiveChannel(ch, displayChannelList);
      setShowChannelList(false);
      setIsPlaying(false);
      setStreamReady(false);
      setPlayerError(null);
      showPlayerOSD();

      const { url, headers } = await resolveStreamUrl(ch.url, ch.headers ?? {});
      const src: Record<string, unknown> = { uri: url, headers };
      // Use playlist-level DRM config; fall back to per-channel fields
      const chPlaylist = playlists.find((p) => p.channels.some((c) => c.id === ch.id));
      const chDrm = chPlaylist?.drmConfig;
      const chDrmType = ch.drmType || chDrm?.type;
      if (chDrmType) {
        const chLicense = ch.drmLicenseServer || chDrm?.licenseServer;
        const chCertUrl = ch.drmCertificateUrl || chDrm?.certificateUrl;
        // Fetch FairPlay certificate if needed
        let chCertBase64: string | undefined;
        if (chDrmType === "fairplay" && chCertUrl) {
          try {
            const proxyUrl = isNative
              ? chCertUrl
              : `/api/proxy/playlist?url=${encodeURIComponent(chCertUrl)}`;
            const certRes = await fetch(proxyUrl);
            const certBuf = await certRes.arrayBuffer();
            const certBytes = new Uint8Array(certBuf);
            let binary = "";
            for (let i = 0; i < certBytes.length; i++) binary += String.fromCharCode(certBytes[i]);
            chCertBase64 = btoa(binary);
          } catch { /* cert fetch failed — proceed without cert */ }
        }
        src.drm = {
          type: chDrmType,
          ...(chLicense ? { licenseServer: chLicense } : {}),
          ...(chDrm?.headers && Object.keys(chDrm.headers).length ? { headers: chDrm.headers } : {}),
          ...(chDrmType === "clearkey" && chDrm?.clearKeys && Object.keys(chDrm.clearKeys).length
            ? { clearKeys: chDrm.clearKeys } : {}),
          ...(chCertBase64 ? { base64CertificateData: chCertBase64 } : {}),
        };
      }
      playerRef.current?.replace(src as any);
      revealControls();
    },
    [displayChannelList, setCtxActiveChannel, revealControls, showPlayerOSD, playlists, isNative]
  );

  // Show OSD on initial load
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { showPlayerOSD(); }, []);

  // ── Styles ──────────────────────────────────────────────
  // Native: fill the physical screen. Web: flex:1 so the video fills the entire viewport.
  const s = StyleSheet.create({
    container:     { flex: 1, backgroundColor: "#000" },
    videoWrapper:  isNative
      ? { width: SCREEN_W, height: SCREEN_H, backgroundColor: "#000", position: "relative", overflow: "hidden" }
      : { flex: 1, width: "100%" as any, backgroundColor: "#000", position: "relative", overflow: "hidden" },
    video:         isNative
      ? { width: SCREEN_W, height: SCREEN_H }
      : { flex: 1, width: "100%" as any },
    overlay:       { ...StyleSheet.absoluteFillObject, justifyContent: "space-between" },
    topBar:        { paddingTop: isNative ? insets.top + 8 : 14, paddingHorizontal: 16, paddingBottom: 40 },
    topRow:        { flexDirection: "row", alignItems: "center", gap: 10 },
    backBtn:       { width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
    channelInfo:   { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
    channelLogo:   { width: 32, height: 32, borderRadius: 6, backgroundColor: "rgba(255,255,255,0.1)" },
    chName:        { fontSize: 16, fontWeight: "600" as const, color: "#fff", textShadowColor: "rgba(0,0,0,0.9)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
    listBtn:       { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
    liveBadge:     { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#EF4444", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
    liveDot:       { width: 6, height: 6, borderRadius: 3, backgroundColor: "#fff" },
    liveText:      { fontSize: 11, fontWeight: "700" as const, color: "#fff", letterSpacing: 0.5 },
    center:        { alignItems: "center", justifyContent: "center" },
    playBtn:       { width: 68, height: 68, borderRadius: 34, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "rgba(255,255,255,0.55)" },
    bottomBar:     { paddingBottom: isNative ? insets.bottom + 12 : 12, paddingHorizontal: 18, paddingTop: 32, gap: 6 },
    loadingOverlay: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.55)", gap: 12 },
    loadingText:   { fontSize: 13, color: "rgba(255,255,255,0.7)" },
    errorOverlay:  { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.88)", gap: 14, padding: 28 },
    errorTitle:    { fontSize: 15, fontWeight: "600" as const, color: "#fff", textAlign: "center" },
    errorMsg:      { fontSize: 13, color: "rgba(255,255,255,0.65)", textAlign: "center", lineHeight: 20 },
    retryBtn:      { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.primary, paddingHorizontal: 22, paddingVertical: 11, borderRadius: 10 },
    retryText:     { color: "#fff", fontWeight: "600" as const, fontSize: 14 },
    // web info panel
    infoPanel:     { padding: 20 },
    infoPanelTitle: { fontSize: 18, fontWeight: "700" as const, color: colors.foreground, marginBottom: 4 },
    infoPanelSub:  { fontSize: 14, color: colors.mutedForeground, marginBottom: 16 },
    infoBox:       { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: "hidden", marginBottom: 10 },
    infoRow:       { flexDirection: "row", paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 10 },
    infoRowLast:   { borderBottomWidth: 0 },
    infoLabel:     { width: 90, fontSize: 13, fontWeight: "600" as const, color: colors.mutedForeground },
    infoValue:     { flex: 1, fontSize: 13, color: colors.foreground },
    noteBox:       { flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: "rgba(245,158,11,0.1)", borderRadius: 10, padding: 12, borderWidth: 1, borderColor: "rgba(245,158,11,0.2)", marginBottom: 8 },
    noteText:      { flex: 1, fontSize: 13, color: colors.warning, lineHeight: 18 },
  });

  return (
    <View style={s.container}>
      <Pressable style={s.videoWrapper} onPress={toggleControls}>
        <VideoPlayer ref={playerRef} source={videoSource} style={s.video} onPlaying={handlePlayingChange} onStatus={handleStatus} />

        {/* Logo overlays */}
        {logoOverlays.map((o, i) => {
          const sz = o.size ?? 1;
          return (
            <Image key={i} source={{ uri: o.imageUrl }}
              style={[{ position: "absolute", width: Math.round(80 * sz), height: Math.round(48 * sz), opacity: 0.92 }, CORNER_STYLE[o.corner]]}
              contentFit="contain" />
          );
        })}

        {/* Loading */}
        {isLoading && !playerError && (
          <View style={s.loadingOverlay} pointerEvents="none">
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={s.loadingText}>{resolving ? "Đang phân giải stream…" : "Đang kết nối…"}</Text>
          </View>
        )}

        {/* Error */}
        {playerError && (
          <View style={s.errorOverlay}>
            <Feather name="alert-circle" size={42} color="rgba(255,255,255,0.45)" />
            <Text style={s.errorTitle}>Không thể phát stream</Text>
            <Text style={s.errorMsg}>{playerError}</Text>
            <TouchableOpacity style={s.retryBtn} onPress={retry}>
              <Feather name="refresh-cw" size={14} color="#fff" />
              <Text style={s.retryText}>Thử lại</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Controls overlay */}
        {!playerError && (
          <Animated.View style={[s.overlay, { opacity: controlsOpacity }]} pointerEvents={showControls ? "box-none" : "none"}>
            {/* ── Top bar ── */}
            <View style={s.topBar}>
              <View style={s.topRow}>
                <TouchableOpacity style={s.backBtn}
                  onPress={() => { Haptics.selectionAsync().catch(() => {}); playerRef.current?.pause(); router.back(); }}>
                  <Feather name="arrow-left" size={20} color="#fff" />
                </TouchableOpacity>

                <View style={s.channelInfo}>
                  {displayLogo ? (
                    <Image source={{ uri: displayLogo }} style={s.channelLogo} contentFit="contain" />
                  ) : (
                    <View style={[s.channelLogo, { alignItems: "center", justifyContent: "center" }]}>
                      <Feather name="tv" size={16} color="rgba(255,255,255,0.5)" />
                    </View>
                  )}
                  <Text style={s.chName} numberOfLines={1}>{displayName}</Text>
                </View>

                {/* Channel list toggle */}
                <TouchableOpacity style={s.listBtn}
                  onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); setShowChannelList(true); }}>
                  <Feather name="list" size={14} color="#fff" />
                  <Text style={{ fontSize: 12, color: "#fff", fontWeight: "600" as const }}>Kênh</Text>
                </TouchableOpacity>

                <View style={s.liveBadge}>
                  <View style={s.liveDot} />
                  <Text style={s.liveText}>LIVE</Text>
                </View>
              </View>
            </View>

            {/* ── Center play/pause ── */}
            <View style={s.center}>
              <TouchableOpacity style={s.playBtn} onPress={togglePlayPause}>
                <Feather name={isPlaying ? "pause" : "play"} size={28} color="#fff" />
              </TouchableOpacity>
            </View>

            {/* ── Bottom OSD card ── */}
            <View style={s.bottomBar}>
              {/* Channel name + quality badges */}
              <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
                <View style={{ flex: 1 }}>
                  {channelNumber > 0 && (
                    <Text style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", letterSpacing: 1, marginBottom: 2 }}>
                      CH {channelNumber}
                    </Text>
                  )}
                  <Text style={{ fontSize: 22, fontWeight: "700" as const, color: "#fff", textShadowColor: "rgba(0,0,0,0.9)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 }} numberOfLines={1}>
                    {displayName}
                  </Text>
                </View>
                <View style={{ flexDirection: "row", gap: 5, marginLeft: 12, marginBottom: 2 }}>
                  <View style={{ backgroundColor: "rgba(255,255,255,0.18)", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
                    <Text style={{ fontSize: 11, fontWeight: "700" as const, color: "rgba(255,255,255,0.8)" }}>{resolution}</Text>
                  </View>
                  <View style={{ backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
                    <Text style={{ fontSize: 11, fontWeight: "600" as const, color: "rgba(255,255,255,0.55)" }}>{streamType}</Text>
                  </View>
                  {hasDrm && (
                    <View style={{ backgroundColor: "rgba(245,158,11,0.2)", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
                      <Text style={{ fontSize: 11, fontWeight: "600" as const, color: colors.warning }}>{params.drmType?.toUpperCase()}</Text>
                    </View>
                  )}
                </View>
              </View>

              {/* EPG info */}
              {currentEPGProgram && (
                <View style={{ gap: 3 }}>
                  <Text style={{ fontSize: 14, fontWeight: "600" as const, color: "rgba(255,255,255,0.85)" }} numberOfLines={1}>
                    {currentEPGProgram.title}
                  </Text>
                  <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.4)" }}>
                    {fmtTime(currentEPGProgram.startTime)} — {fmtTime(currentEPGProgram.endTime)}
                    {"  ·  "}{Math.round((currentEPGProgram.endTime - currentEPGProgram.startTime) / 60000)} min
                  </Text>
                  <View style={{ height: 3, backgroundColor: "rgba(255,255,255,0.15)", borderRadius: 2, overflow: "hidden", marginTop: 2 }}>
                    <View style={{ height: 3, width: `${progPct(currentEPGProgram)}%` as any, backgroundColor: colors.primary, borderRadius: 2 }} />
                  </View>
                </View>
              )}
            </View>
          </Animated.View>
        )}

        {/* ── Channel switch OSD notification ── */}
        <ChannelOSD
          channel={{ id: displayId, name: displayName, logo: displayLogo, group: "", url: "" }}
          channelIndex={channelNumber}
          program={currentEPGProgram}
          visible={playerOsdVisible}
          playlistName={displayPlaylistName}
          resolution={resolution}
        />
      </Pressable>

      {/* ── Channel list panel (right side) ─────────────── */}
      {showChannelList && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {/* Tap backdrop to close */}
          <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.45)" }]} onPress={() => setShowChannelList(false)} />

          {/* Panel */}
          <View style={[panelStyles.panel, { paddingTop: insets.top }]}>
            <View style={panelStyles.header}>
              <Text style={panelStyles.headerTitle}>Danh sách kênh</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                {channelNumber > 0 && (
                  <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.4)" }}>#{channelNumber} / {displayChannelList.length}</Text>
                )}
                <TouchableOpacity onPress={() => setShowChannelList(false)} style={panelStyles.closeBtn}>
                  <Feather name="x" size={18} color="rgba(255,255,255,0.7)" />
                </TouchableOpacity>
              </View>
            </View>

            {displayChannelList.length === 0 ? (
              <View style={panelStyles.empty}>
                <Feather name="tv" size={28} color="#3a4a5a" />
                <Text style={panelStyles.emptyText}>Không có kênh{"\n"}Thêm playlist trong Settings</Text>
              </View>
            ) : (
              <FlatList
                data={displayChannelList}
                keyExtractor={(c) => c.id}
                initialScrollIndex={Math.max(0, Math.min(
                  displayChannelList.findIndex((c) => c.id === displayId),
                  displayChannelList.length - 1
                ))}
                getItemLayout={(_, index) => ({ length: 54, offset: 54 * index, index })}
                renderItem={({ item: ch2, index }) => {
                  const isActive = ch2.id === displayId;
                  return (
                    <TouchableOpacity
                      style={[panelStyles.row, isActive && panelStyles.rowActive]}
                      onPress={() => switchChannel(ch2)}
                    >
                      {ch2.logo ? (
                        <Image source={{ uri: ch2.logo }} style={panelStyles.logo} contentFit="contain" />
                      ) : (
                        <View style={[panelStyles.logo, panelStyles.logoFallback]}>
                          <Text style={panelStyles.logoNum}>{index + 1}</Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={[panelStyles.chName, isActive && panelStyles.chNameActive]} numberOfLines={1}>{ch2.name}</Text>
                        <Text style={panelStyles.chGroup} numberOfLines={1}>{ch2.group}</Text>
                      </View>
                      {isActive && <Feather name="volume-2" size={12} color={colors.primary} />}
                    </TouchableOpacity>
                  );
                }}
                contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
              />
            )}
          </View>
        </View>
      )}

    </View>
  );
}

/* ─── Channel list panel styles ──────────────────────────── */
const panelStyles = StyleSheet.create({
  panel:        { position: "absolute", top: 0, right: 0, bottom: 0, width: 300, backgroundColor: "rgba(8,9,16,0.97)", borderLeftWidth: 1, borderLeftColor: "#1a1d2e" },
  header:       { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#1a1d2e" },
  headerTitle:  { fontSize: 15, fontWeight: "700" as const, color: "#e8edf2" },
  closeBtn:     { width: 32, height: 32, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.07)", alignItems: "center", justifyContent: "center" },
  empty:        { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  emptyText:    { fontSize: 13, color: "#4a5a6a", textAlign: "center", lineHeight: 20 },
  row:          { flexDirection: "row", alignItems: "center", height: 54, paddingHorizontal: 12, gap: 10, borderLeftWidth: 2, borderLeftColor: "transparent" },
  rowActive:    { backgroundColor: "rgba(59,130,246,0.1)", borderLeftColor: "#3B82F6" },
  logo:         { width: 46, height: 30, borderRadius: 3 },
  logoFallback: { backgroundColor: "#1a1d2e", alignItems: "center", justifyContent: "center" },
  logoNum:      { fontSize: 10, color: "#4a5a6a", fontWeight: "600" as const },
  chName:       { fontSize: 13, color: "#8a9ab0", fontWeight: "500" as const },
  chNameActive: { color: "#e8edf2" },
  chGroup:      { fontSize: 10, color: "#3a4a5a", marginTop: 1 },
});
