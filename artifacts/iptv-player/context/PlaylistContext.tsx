import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Playlist, parsePlaylist, ChannelLogoOverlay } from "@/utils/parsers";

export interface BulkLogoUpdate {
  playlistId: string;
  channelId: string;
  overlays: ChannelLogoOverlay[];
}

interface PlaylistContextType {
  playlists: Playlist[];
  loading: boolean;
  addPlaylistFromUrl: (url: string, name: string) => Promise<void>;
  addPlaylistFromContent: (content: string, name: string) => Promise<void>;
  removePlaylist: (id: string) => void;
  refreshPlaylist: (id: string) => Promise<void>;
  updatePlaylistDrm: (id: string, drmConfig: Playlist["drmConfig"]) => void;
  renamePlaylist: (id: string, name: string) => void;
  updateChannelLogoOverlays: (playlistId: string, channelId: string, overlays: ChannelLogoOverlay[]) => void;
  bulkUpdateLogoOverlays: (updates: BulkLogoUpdate[]) => void;
  error: string | null;
  clearError: () => void;
}

const PlaylistContext = createContext<PlaylistContextType | null>(null);
const STORAGE_KEY = "@iptv_playlists_v1";
const FETCH_TIMEOUT_MS = 15_000;

export function PlaylistProvider({ children }: { children: React.ReactNode }) {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (raw) {
        try { setPlaylists(JSON.parse(raw)); } catch {}
      }
    });
  }, []);

  // Debounced storage write — batches rapid updates (logo/DRM/rename) into one write
  const scheduleSave = useCallback((updated: Playlist[]) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated)).catch(() => {});
    }, 300);
  }, []);

  const persist = useCallback((updated: Playlist[]) => {
    setPlaylists(updated);
    scheduleSave(updated);
  }, [scheduleSave]);

  const fetchWithTimeout = useCallback(async (url: string): Promise<string> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      // On web, direct cross-origin fetches are blocked by CORS.
      // Route through the server-side proxy instead.
      const isWeb = typeof document !== "undefined";
      const fetchUrl = isWeb
        ? `/api/proxy/playlist?url=${encodeURIComponent(url)}`
        : url;
      const fetchOptions: RequestInit = isWeb
        ? { signal: controller.signal }
        : {
            signal: controller.signal,
            headers: {
              "Accept-Encoding": "gzip, deflate",
              "Cache-Control": "no-cache",
            },
          };
      const response = await fetch(fetchUrl, fetchOptions);
      if (!response.ok) {
        let errorMsg = `HTTP ${response.status}`;
        try {
          const json = await response.json() as { error?: string };
          if (json.error) errorMsg = json.error;
        } catch {}
        throw new Error(errorMsg);
      }
      return await response.text();
    } finally {
      clearTimeout(timer);
    }
  }, []);

  const addPlaylistFromUrl = useCallback(async (url: string, name: string) => {
    setLoading(true);
    setError(null);
    try {
      const content = await fetchWithTimeout(url);
      const playlist = parsePlaylist(content, name, url);
      if (playlist.channels.length === 0) throw new Error("No channels found in playlist");
      persist([...playlists, playlist]);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed to load playlist";
      setError(e instanceof Error && e.name === "AbortError" ? "Request timed out" : msg);
    } finally {
      setLoading(false);
    }
  }, [playlists, persist, fetchWithTimeout]);

  const addPlaylistFromContent = useCallback(async (content: string, name: string) => {
    setLoading(true);
    setError(null);
    try {
      const playlist = parsePlaylist(content, name);
      if (playlist.channels.length === 0) throw new Error("No channels found");
      persist([...playlists, playlist]);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to parse playlist");
    } finally {
      setLoading(false);
    }
  }, [playlists, persist]);

  const removePlaylist = useCallback((id: string) => {
    persist(playlists.filter((p) => p.id !== id));
  }, [playlists, persist]);

  const refreshPlaylist = useCallback(async (id: string) => {
    const playlist = playlists.find((p) => p.id === id);
    if (!playlist?.url) return;
    setLoading(true);
    setError(null);
    try {
      const content = await fetchWithTimeout(playlist.url);
      const updated = parsePlaylist(content, playlist.name, playlist.url);
      updated.id = playlist.id;
      updated.drmConfig = playlist.drmConfig;
      persist(playlists.map((p) => (p.id === id ? updated : p)));
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed to refresh";
      setError(e instanceof Error && e.name === "AbortError" ? "Request timed out" : msg);
    } finally {
      setLoading(false);
    }
  }, [playlists, persist, fetchWithTimeout]);

  const updatePlaylistDrm = useCallback((id: string, drmConfig: Playlist["drmConfig"]) => {
    persist(playlists.map((p) => (p.id === id ? { ...p, drmConfig } : p)));
  }, [playlists, persist]);

  const renamePlaylist = useCallback((id: string, name: string) => {
    persist(playlists.map((p) => (p.id === id ? { ...p, name } : p)));
  }, [playlists, persist]);

  const updateChannelLogoOverlays = useCallback(
    (playlistId: string, channelId: string, overlays: ChannelLogoOverlay[]) => {
      persist(
        playlists.map((p) =>
          p.id !== playlistId
            ? p
            : {
                ...p,
                channels: p.channels.map((ch) =>
                  ch.id !== channelId
                    ? ch
                    : { ...ch, logoOverlays: overlays.length ? overlays : undefined }
                ),
              }
        )
      );
    },
    [playlists, persist]
  );

  // Bulk update: apply many channel logo changes in a single persist call
  const bulkUpdateLogoOverlays = useCallback(
    (updates: BulkLogoUpdate[]) => {
      if (updates.length === 0) return;
      // Build lookup: playlistId → channelId → overlays
      const lookup = new Map<string, Map<string, ChannelLogoOverlay[]>>();
      for (const u of updates) {
        if (!lookup.has(u.playlistId)) lookup.set(u.playlistId, new Map());
        lookup.get(u.playlistId)!.set(u.channelId, u.overlays);
      }
      persist(
        playlists.map((p) => {
          const chanMap = lookup.get(p.id);
          if (!chanMap) return p;
          return {
            ...p,
            channels: p.channels.map((ch) => {
              if (!chanMap.has(ch.id)) return ch;
              const overlays = chanMap.get(ch.id)!;
              return { ...ch, logoOverlays: overlays.length ? overlays : undefined };
            }),
          };
        })
      );
    },
    [playlists, persist]
  );

  const clearError = useCallback(() => setError(null), []);

  return (
    <PlaylistContext.Provider
      value={{
        playlists,
        loading,
        addPlaylistFromUrl,
        addPlaylistFromContent,
        removePlaylist,
        refreshPlaylist,
        updatePlaylistDrm,
        renamePlaylist,
        updateChannelLogoOverlays,
        bulkUpdateLogoOverlays,
        error,
        clearError,
      }}
    >
      {children}
    </PlaylistContext.Provider>
  );
}

export function usePlaylists() {
  const ctx = useContext(PlaylistContext);
  if (!ctx) throw new Error("usePlaylists must be used within PlaylistProvider");
  return ctx;
}
