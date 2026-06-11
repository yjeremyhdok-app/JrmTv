---
name: IPTV TiviMate UI
description: Architecture decisions for the TiviMate-style IPTV player overhaul
---

## Key files
- `context/AppSettingsContext.tsx` — layout mode (tablet/mobile), accent color, EPG sources, favorites
- `context/EPGContext.tsx` — XMLTV loading + program lookup, keyed by `tvgId ?? name` lowercased
- `utils/xmltvParser.ts` — regex-based XMLTV parser (no DOM)
- `components/tivimate/EPGGrid.tsx` — EPG grid (web sticky CSS via `as any`, 5760px total width, MIN_PX=4)
- `components/tivimate/LeftSidebar.tsx`, `GroupPanel.tsx`, `ChannelOSD.tsx`

## Architecture
- **Tablet mode** (default): `LeftSidebar (56px) + GroupPanel (190px) + main content (flex:1)`
- **Mobile mode**: standard playlist list view
- Layout toggle is in Settings > INTERFACE; persisted with `@iptv:settings_v1`
- Tab bar hidden in tablet mode via `tabBarStyle: { display: "none" }` in ClassicTabLayout
- Settings navigated from sidebar icon via `router.navigate("/(tabs)/settings")`; back button shows when `layoutMode === "tablet"`
- `useNativeDriver: false` required in ChannelOSD Animated API (web compat)

## Pre-existing TS errors (do NOT fix unless asked)
- `app/player.tsx` — VideoPlayer module resolution
- `components/VideoPlayer.native.tsx` — VideoSourceObject `.uri` type
- `hooks/useColors.ts` — `radius` in Record cast

**Why:** These existed before the TiviMate overhaul; fixing them risks unrelated breakage.
