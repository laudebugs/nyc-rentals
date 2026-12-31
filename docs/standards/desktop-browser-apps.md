# Desktop and browser apps use genuine runtimes and blind host brokers

Scope: desktop and browser agent applications that open live third-party websites, read structured data, or coordinate human sign-in and checkout. Does not cover backend-only CLI tools or mobile native apps. `AGENTS.md` takes precedence.

## Use genuine browser runtimes without spoofing

- **(Current) Never spoof browser identity or bypass anti-bot controls.** Code must not rewrite `User-Agent`, `Sec-CH-UA`, TLS/JA3/JA4 signatures, or browser fingerprints to defeat Akamai, Cloudflare Turnstile, hCaptcha, or login checks.
- **(Current) Hand off authentication and challenges to a human.** Login forms, 2FA/OTP prompts, Passkeys, Google Sign-In, payment entry, and anti-bot challenges must pause via interactive handoff or system-browser fallback (`openExternal`).
- **(Target) Choose the browser shell by runtime layer, not workarounds.**
  - Use **Real Chrome / Chromium Side Panel + Native Messaging** when a docked browser sidebar is sufficient and zero browser bundle size is preferred.
  - Use **CEF (`CEF_RUNTIME_STYLE_CHROME`, post-M128 Chrome bootstrap)** when you need a standalone single-window desktop app that still browses sites like real Chromium.
  - Use **Electron (`WebContentsView`)** only for internal/local tools or spikes where Content-layer divergence from `chrome/` is acceptable.
  - Avoid a full Chromium fork unless building a standalone browser product with dedicated four-week security rebase capacity.

## Isolate trusted UI from untrusted web content

- **(Current) Separate cookies and storage between trusted UI and live websites.** Trusted application views and external third-party pages must run in distinct browser partitions or `CefRequestContext` instances.
- **(Current) Keep secrets and raw cookies out of model context.** Credentials live in an OS keychain (`Keychain`, Windows `DPAPI`, Linux `libsecret`) or browser cookie jar, resolved only inside the trusted host broker and scrubbed before any snapshot reaches a model.
- **(Current) Render un-spoofable host-verified origins.** The trusted host process — never page JavaScript — supplies the active HTTPS domain displayed during sign-in, checkout, or interactive handoff.
- **(Target) Verify agent-triggered file uploads by hash.** Any browser file upload (such as a resume PDF or CSV) must check the file's SHA-256 against an owner-approved artifact before calling CDP `DOM.setFileInputFiles`.

## Gate external writes with closed cards and deterministic checks

- **(Current) Keep autonomous external writes off by default.** External writes default to human effect-bound approval. Bounded autonomy requires an explicit, revocable, owner-signed lease with host allowlists, caps, and expiry.
- **(Current) Build approval cards strictly from host-extracted fields.** Reject Unicode bidi overrides, control characters, zero-width spoofing glyphs, and padding attacks. Lock out further approval prompts after three consecutive denials on the same case.
- **(Target) Verify claims against signed tool results.** Outbound assistant replies claiming an external write must match a recorded `applied` tool result before display (live Say-Do gating).
