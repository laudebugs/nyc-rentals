# CEF 156 Views gotchas for chromeless hybrid desktop apps

Verified against Spotify prebuilt CEF `156.0.35` (`Chromium 156.0.8078.149`, macOS `arm64`, fetched 2026-12-24). Check these six CEF rules before writing or modifying a native CEF Views shell.

## 1. One Chrome BrowserView per Chrome CefWindow

CEF's `cef_types_runtime.h` allows a Chrome-style `CefWindow` to host **at most one** `CEF_RUNTIME_STYLE_CHROME` `CefBrowserView` as a direct child. Host additional trusted UI surfaces (app canvas, top bar, resize splitter) as `CEF_RUNTIME_STYLE_ALLOY` views via `CefWindow::AddOverlayView` (`ChromeWindowOneBrowserViewOneAlloyOverlay` in `tests/ceftests/views/browser_view_unittest.cc`).

Off-screen rendering (`SetAsWindowless`) always forces `CEF_RUNTIME_STYLE_ALLOY` and cannot use Chrome runtime style.

## 2. CefBoxLayoutSettings defaults cross_axis_alignment to START

In `cef_types.h`, `CEF_AXIS_ALIGNMENT_START` is `0` and `CEF_AXIS_ALIGNMENT_STRETCH` is `3`. Zero-initializing `CefBoxLayoutSettings` collapses child `CefBrowserView` cross-axis size to `0px`. Always set `cross_axis_alignment = CEF_AXIS_ALIGNMENT_STRETCH` explicitly.

## 3. Avoid passing an uninitialized disk CefRequestContext synchronously

Passing a freshly created disk `CefRequestContext` synchronously inside `OnWindowCreated` to the primary Chrome `CefBrowserView` stalls browser initialization until the disk profile finishes loading. Use one of two safe patterns:

- Pass `nullptr` (the already-initialized global `CefRequestContext`, persisted under `CefSettings.root_cache_path`) for the primary live Chrome pane, and an isolated in-memory `CefRequestContext` (empty `cache_path`) for trusted Alloy UI views.
- Or wait for `CefRequestContextHandler::OnRequestContextInitialized()` before creating the browser view.

## 4. Frameless macOS windows eliminate the 32px overlay offset

On macOS, `CefOverlayController::SetBounds()` uses full window coordinates starting at `y = 0`, while a titled window's client area starts below the ~32px native title bar. Placing an overlay at `y = 0` covers the native traffic lights and leaves a bottom gap.

Fix both cleanly by returning `IsFrameless() = true`, `WithStandardWindowButtons() = true`, and `GetTitlebarHeight() = 40.0f`. Then:

- Start the top-bar overlay at `x = 80` so native red/yellow/green traffic lights remain unobstructed.
- Place both left Alloy pane and right Chrome pane (via `inside_border_insets = {40, split_x + splitter_w, 0, 0}`) at `y = 40`, height `H - 40`.
- Pass `can_activate = false` to top-bar and splitter overlays so they accept clicks and drags without stealing scroll or keyboard focus from the live Chrome pane.

## 5. Build cleanly on macOS without Xcode.app or ibtool

Full `Xcode.app` is unnecessary when using `cmake -G Ninja` with Xcode Command Line Tools:

- Build the macOS `NSMenu` programmatically in Objective-C++ (`main_mac.mm`) instead of compiling `MainMenu.xib` with `ibtool`.
- Use `project(my_app)` without listing `OBJCXX` in `LANGUAGES` so CMake propagates CEF's `-std=c++20` flags to `.mm` files.
- `CefTextfield::SetTextColor` was removed in CEF 150 (`CEF_API_REMOVED(15000)`); use `ApplyTextColor(color, CefRange)` or a trusted Alloy HTML bar instead.

## 6. Scope CefV8Handler bridges with unencoded MIME parameters

When binding a privileged `CefV8Handler` function in the renderer helper for trusted `data:text/html` chrome views, never rely on URL-encoded HTML comments (`!` encodes to `%21`). Use an ASCII RFC 2397 MIME parameter such as `data:text/html;app-chrome=1;charset=utf-8,` so exact prefix matching never breaks, and expose the handler only on those frames.

## 7. Prebuilt Spotify CEF codec and OAuth boundaries

Prebuilt Spotify CEF binaries omit `proprietary_codecs` (H.264/AAC MP4) and Widevine DRM by default; WebM, VP9, AV1, Opus, and images work natively. Google Sign-In in embedded frameworks should fall back to system-browser handoff (`openExternal`).
