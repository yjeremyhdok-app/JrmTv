---
name: DASH ClearKey web playback
description: Why Shaka Player is required for DASH streams on web and how the proxy+Shaka integration works.
---

## Rule
DASH (MPD) streams **cannot** be played by a native `<video src="...">` element — the browser needs a JS DASH parser. Always use Shaka Player in `VideoPlayer.web.tsx`.

**Why:** Vietnamese IPTV ClearKey playlists use `#KODIPROP:inputstream.adaptive.manifest_type=mpd` (DASH), not HLS. A plain `<video>` tag silently fails.

## How to apply
- `VideoPlayer.web.tsx` uses `require('shaka-player')` (web-only bundle).
- Shaka's **request filter** proxies ALL external URLs through `/api/proxy/stream` (resolves CORS + forwards auth headers).
- The proxy response includes `X-Original-URL: <final-upstream-url>` (exposed via `Access-Control-Expose-Headers`).
- Shaka's **response filter** sets `response.uri = X-Original-URL` so relative segment URLs in the manifest resolve correctly.
- ClearKey inline keys → `player.configure({ drm: { clearKeys: { hexKid: hexKey } } })` — Shaka handles EME internally, no license request needed.
- ClearKey license server → proxied through `/api/proxy/license` (POST endpoint).

## Key formats for ClearKey config input
1. JSON (base64url): `{"keys":[{"kty":"oct","k":"6YaP...","kid":"rLTC..."}],"type":"temporary"}`
2. KODI hex pair: `2c24f672...:10a63f9f...` (comma/semicolon-separated for multiple pairs)
Both are normalized to `hexKid → hexKey` by `parseClearKeyJson` in `utils/drm.ts`.
