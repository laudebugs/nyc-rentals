# Day-0 PWA setup checklist

Reusable setup checklist for installable web apps (referenced by `docs/standards/components.md` rule 21). Complete every section before shipping an installable web UI.

## 1. Provide a complete Web App Manifest

- Serve `manifest.webmanifest` with `Content-Type: application/manifest+json` and link it in `<head>` via `<link rel="manifest" href="/manifest.webmanifest">`.
- Set `name`, `short_name` (12 characters or fewer), `start_url`, `scope`, and `display: "standalone"`.
- Set `background_color` and `theme_color` to match the app's default surface token (manifest JSON accepts one color per field; Light and Dark overrides belong in the `<meta name="theme-color">` tags below).
- Add `<meta name="theme-color" media="(prefers-color-scheme: light)" content="...">` and the dark equivalent in `<head>`, updating the active tag when the user toggles theme (`M`).

## 2. Ship required icons and safe maskable padding

- Include PNG icons at `192x192` and `512x512` (`purpose: "any"`) plus a `512x512` maskable icon (`purpose: "maskable"`) with artwork kept inside the center 80% safe zone.
- Include `<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png">` for iOS home-screen installs.
- Verify crisp rendering at 1x and 2x on both Light and Dark home screens without clipped edges.

## 3. Configure a safe offline shell without caching secrets

- Register a service worker over HTTPS (or `127.0.0.1` / `localhost` in development) that precaches only static shell assets (HTML entry, CSS, JS bundle, icons) keyed by build version.
- Never cache authenticated API responses, credentials, tokens, or `POST`/`PUT`/`DELETE` mutations in Cache Storage.
- Provide an explicit offline notice banner (following `components.md` rule 5, no side-stripe callout) when network fetches fail.
- Prompt or reload cleanly on `controllerchange` so users never stay pinned on stale static bundles.

## 4. Verify installability and mobile reflow in a real browser

- Open Chrome DevTools **Application -> Manifest** and confirm zero manifest errors and working icons.
- Verify standalone display, active service worker registration, and offline shell response in Chrome DevTools **Application -> Service Workers** and **Network -> Offline**, plus the browser install prompt.
- Verify 360 px viewport reflow in Light and Dark themes with zero horizontal scroll, 44x44 px touch targets, and working `prefers-reduced-transparency: reduce` fallback when using `liquid-glass.css`.
