import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type LayoutMode = "tablet" | "mobile";

export type AccentColor =
  | "#3B82F6" | "#8B5CF6" | "#06B6D4" | "#22C55E"
  | "#F59E0B" | "#EF4444" | "#EC4899" | "#14B8A6";

export interface EPGSource {
  id: string;
  name: string;
  url: string;
}

const STORAGE_KEY = "@iptv:settings_v1";

interface AppSettingsContextType {
  layoutMode: LayoutMode;
  setLayoutMode: (mode: LayoutMode) => void;
  accentColor: AccentColor;
  setAccentColor: (color: AccentColor) => void;
  epgSources: EPGSource[];
  addEPGSource: (name: string, url: string) => void;
  removeEPGSource: (id: string) => void;
  favoriteIds: string[];
  toggleFavorite: (channelId: string) => void;
  isFavorite: (channelId: string) => boolean;
}

interface PersistedSettings {
  layoutMode?: LayoutMode;
  accentColor?: AccentColor;
  epgSources?: EPGSource[];
  favoriteIds?: string[];
}

const AppSettingsContext = createContext<AppSettingsContextType | null>(null);

export function AppSettingsProvider({ children }: { children: React.ReactNode }) {
  const [layoutMode, setLayoutModeState] = useState<LayoutMode>("tablet");
  const [accentColor, setAccentColorState] = useState<AccentColor>("#3B82F6");
  const [epgSources, setEPGSources] = useState<EPGSource[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (raw) {
        try {
          const s: PersistedSettings = JSON.parse(raw);
          if (s.layoutMode) setLayoutModeState(s.layoutMode);
          if (s.accentColor) setAccentColorState(s.accentColor);
          if (s.epgSources) setEPGSources(s.epgSources);
          if (s.favoriteIds) setFavoriteIds(s.favoriteIds);
        } catch {}
      }
      setLoaded(true);
    });
  }, []);

  const persist = useCallback((patch: Partial<PersistedSettings>) => {
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      const current: PersistedSettings = raw ? JSON.parse(raw) : {};
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...patch })).catch(() => {});
    });
  }, []);

  const setLayoutMode = useCallback((mode: LayoutMode) => {
    setLayoutModeState(mode);
    persist({ layoutMode: mode });
  }, [persist]);

  const setAccentColor = useCallback((color: AccentColor) => {
    setAccentColorState(color);
    persist({ accentColor: color });
  }, [persist]);

  const addEPGSource = useCallback((name: string, url: string) => {
    const src: EPGSource = { id: `epg_${Date.now()}`, name, url };
    const next = [...epgSources, src];
    setEPGSources(next);
    persist({ epgSources: next });
  }, [epgSources, persist]);

  const removeEPGSource = useCallback((id: string) => {
    const next = epgSources.filter((s) => s.id !== id);
    setEPGSources(next);
    persist({ epgSources: next });
  }, [epgSources, persist]);

  const toggleFavorite = useCallback((channelId: string) => {
    const next = favoriteIds.includes(channelId)
      ? favoriteIds.filter((id) => id !== channelId)
      : [...favoriteIds, channelId];
    setFavoriteIds(next);
    persist({ favoriteIds: next });
  }, [favoriteIds, persist]);

  const isFavorite = useCallback((channelId: string) => {
    return favoriteIds.includes(channelId);
  }, [favoriteIds]);

  if (!loaded) return null;

  return (
    <AppSettingsContext.Provider value={{
      layoutMode, setLayoutMode,
      accentColor, setAccentColor,
      epgSources, addEPGSource, removeEPGSource,
      favoriteIds, toggleFavorite, isFavorite,
    }}>
      {children}
    </AppSettingsContext.Provider>
  );
}

export function useAppSettings() {
  const ctx = useContext(AppSettingsContext);
  if (!ctx) throw new Error("useAppSettings must be used within AppSettingsProvider");
  return ctx;
}
