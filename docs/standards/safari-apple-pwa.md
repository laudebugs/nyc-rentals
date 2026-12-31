# Apple and Safari PWAs launch fast and behave like native apps

Scope: standalone Progressive Web Apps installed to an iOS Home Screen or macOS Dock. Does not cover App Store native binaries or Chrome MV3 extensions. `AGENTS.md` takes precedence.

## Serve the app shell from cache to keep cold launches fast

- **(Current) Serve shell routes Stale-While-Revalidate from the Service Worker.** Cache primary shell routes (`/`, lists, saved views) and return cached HTML on launch while refreshing in the background. Waiting on a cold edge and database round trip adds hundreds of milliseconds to every iOS cold open (verified December 2026).
- **(Current) Keep the home route query path lean and indexed.** Never run `ORDER BY RANDOM()`, full-table aggregates, or unindexed fan-out queries on the landing route. Move discovery shuffles or heavy counts to secondary routes or cached summaries.
- **(Current) Load external fonts non-blockingly and cache them in the Service Worker.** Use `display=swap` with a non-render-blocking stylesheet (`media="print"` swapped on `load`) and cache font stylesheets and font files `Cache-First` in the Service Worker so cold launches never stall on third-party handshakes.
- **(Target) Defer non-critical chrome hydration with `requestIdleCallback`.** Hydrate audio docks, history shelves, and secondary toolbars after first paint so touch input stays responsive on launch.

## Match native iOS and macOS standalone ergonomics

- **(Current) Ship full standalone manifest metadata and quick actions.** Configure `manifest.webmanifest` with `display: "standalone"`, `any` and `maskable` icons, `shortcuts` for Home Screen long-press and Dock quick actions, and `apple-touch-startup-image` links.
- **(Current) Respect safe areas, input sizing, and standalone overscroll.** Pad fixed headers and docks with `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`, keep text inputs at `16px` minimum to stop Safari zoom, and enforce `44px` touch targets. Set `overscroll-behavior-y: none` under `@media (display-mode: standalone)` and add an explicit pull-to-refresh gesture on list routes.
- **(Target) Restore the last visited route after iOS WebView eviction.** Save the active path in `localStorage` and redirect once per standalone cold launch when iOS resets the WebView to `/`.
- **(Current) Keep one-time event guards in module scope, not on `document.documentElement.dataset`.** Client-side routers and View Transitions (such as Astro `ClientRouter`) overwrite root `dataset` attributes during navigation, causing duplicate listeners or lost bindings (verified December 2026).

## Use Apple Web Push, Media Session, and durable offline storage

- **(Target) Implement iOS 16.4+ Web Push with zero-dependency Web Crypto.** Sign VAPID JWTs with `ES256` (`RFC 8292`) and encrypt payloads with `aes128gcm` (`RFC 8291`) using native `crypto.subtle` rather than Node-only libraries. Update Home Screen badges with `navigator.setAppBadge` on push arrival and call `navigator.clearAppBadge` when the app returns to the foreground.
- **(Current) Request persistent storage to survive Safari's 7-day eviction cap.** Call `navigator.storage.persist()` on standalone boot and before writing offline vaults so WebKit does not evict IndexedDB and `CacheStorage` after a week of inactivity.
- **(Current) Synthesize HTTP `206 Partial Content` byte ranges for cached offline media.** Safari refuses to play or scrub cached audio or video files when a Service Worker answers a `Range` request with a full `200` response (verified December 2026). Slice cached `ArrayBuffer` payloads and return `Content-Range`, `Accept-Ranges: bytes`, and `206`.
- **(Target) Wire Lock Screen controls, Wake Lock, Share Sheet, and Shortcuts.** Populate `navigator.mediaSession.metadata` (including artwork) and `setPositionState()` for Lock Screen scrubbing, offer `navigator.wakeLock` on long-form readers, and expose `navigator.share`. Because iOS Safari lacks Web Share Target, expose an authenticated JSON ingest endpoint paired with an Apple Shortcut recipe.
- **(Target) Size zero-trust session durations for mobile standalone apps.** When protecting a private PWA with Cloudflare Zero Trust Access, set `session_duration` to `720h` (one month) with `same_site_cookie_attribute: "lax"` and a One-time PIN fallback so Home Screen launches do not trigger repeated OAuth prompts.
