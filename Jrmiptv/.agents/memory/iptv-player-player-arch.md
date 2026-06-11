---
name: IPTV Player — inline mini player + fullscreen OSD architecture
description: How channel playback, mini player, fullscreen OSD, and channel switching are wired together.
---

## Rule
Channel press in EPG grid → `setActiveChannel(channel, filteredChannels)` in CurrentChannelContext (no navigation).  
Mini player tap → `miniPlayerRef.current?.pause()` then `router.push('/player', params)`.  
Fullscreen player → OSD card (CH#, name, resolution, EPG), "Kênh" button → channel list panel (right side 300px overlay).

**Why:** TiviMate-style UX: inline preview first, fullscreen only on user demand.

## Key files
- `context/CurrentChannelContext.tsx` — persists last channel to `@iptv:last_channel_v2`, channelList is in-memory only.
- `utils/streamResolver.ts` — `resolveStreamUrl` + `inferResolution` (shared by both index and player).
- `components/VideoPlayer.d.ts` — TS declaration shim for platform-specific `.native.tsx`/`.web.tsx` files.
- `app/(tabs)/index.tsx` — `MiniPlayerSection` does its own URL resolution internally keyed on `channel?.id`.
- `app/player.tsx` — `displayChannelList` = ctxChannelList if non-empty, else all playlists. `switchChannel` calls `playerRef.current?.replace()` directly (bypasses videoSource state) and updates context.

## Params passed to /player
- `headersJson` (not `headers`), `drmLicense` (not `drmLicenseServer`).

## Pre-existing TS errors (do NOT fix)
- `VideoPlayer.native.tsx(46)`: `.uri` on VideoSourceObject  
- `hooks/useColors.ts(21)`: radius cast
