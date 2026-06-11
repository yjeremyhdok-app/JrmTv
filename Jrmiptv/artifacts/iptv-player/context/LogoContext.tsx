import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type LogoCorner = "topLeft" | "topRight" | "bottomLeft" | "bottomRight";

export interface OverlayLogo {
  id: string;
  name: string;
  imageUrl: string;
  size: number;
  createdAt: number;
}

export interface ChannelLogoOverlay {
  logoId: string;
  corner: LogoCorner;
}

interface LogoContextType {
  logos: OverlayLogo[];
  addLogo: (name: string, imageUrl: string) => void;
  removeLogo: (id: string) => void;
  updateLogoSize: (id: string, size: number) => void;
  getLogoById: (id: string) => OverlayLogo | undefined;
}

const LogoContext = createContext<LogoContextType | null>(null);
const STORAGE_KEY = "@iptv:logos_v2";

export function LogoProvider({ children }: { children: React.ReactNode }) {
  const [logos, setLogos] = useState<OverlayLogo[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (raw) {
        try {
          const parsed: OverlayLogo[] = JSON.parse(raw);
          setLogos(parsed.map((l) => ({ ...l, size: l.size ?? 1 })));
        } catch {}
      }
    });
  }, []);

  const persist = useCallback((updated: OverlayLogo[]) => {
    setLogos(updated);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated)).catch(() => {});
  }, []);

  const addLogo = useCallback((name: string, imageUrl: string) => {
    const logo: OverlayLogo = {
      id: `logo_${Date.now()}_${Math.random().toString(36).slice(2)}`,
      name: name.trim(),
      imageUrl: imageUrl.trim(),
      size: 1,
      createdAt: Date.now(),
    };
    persist([...logos, logo]);
  }, [logos, persist]);

  const removeLogo = useCallback((id: string) => {
    persist(logos.filter((l) => l.id !== id));
  }, [logos, persist]);

  const updateLogoSize = useCallback((id: string, size: number) => {
    persist(logos.map((l) => l.id === id ? { ...l, size } : l));
  }, [logos, persist]);

  const getLogoById = useCallback((id: string) => {
    return logos.find((l) => l.id === id);
  }, [logos]);

  return (
    <LogoContext.Provider value={{ logos, addLogo, removeLogo, updateLogoSize, getLogoById }}>
      {children}
    </LogoContext.Provider>
  );
}

export function useLogos() {
  const ctx = useContext(LogoContext);
  if (!ctx) throw new Error("useLogos must be used within LogoProvider");
  return ctx;
}
