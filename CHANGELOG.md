# Changelog

All notable changes to NekoChat are documented in this file.

## [0.2.7] - 2026-12-04

### Added
- **Isolated Streaming Buffer & Smooth Word Reveal**: Added `streamingBuffer.ts` and `StreamingMessageBody.tsx` so live AI streaming updates only the active message bubble with frozen completed paragraphs and smooth 28ms word-by-word reveal instead of re-rendering the entire chat screen on every SSE chunk.
- **Per-Session Persona Persistence**: Added `resolveSessionPersona` and session-scoped persona state so each chat remembers and restores its own selected persona without overwriting the global default.
- **Themed Alert & Confirmation Dialogs**: Added `ThemedAlertHost` wired through `platformAlert.ts` (`confirmAction` / `showNoticeAlert`) to replace generic OS alert boxes with theme-synchronized modal dialogs matching active palettes, skins, and Theme Packs.
- **Adaptive Response Length Mode & Narrative Framing**: Added `Concise` / `Balanced` / `Detailed` response length modes placed at the end of the system prompt after Formatting Rules, plus `NARRATIVE_FICTION_FRAMING` and `buildCharacterIdentitySection` prompt deduplication.

### Website (GitHub Pages)
- **New Landing Page**: Anime.js v4 powered page with reading progress bar, sliding navbar pill, 3D cursor-tilt hero phone, card spotlights, lightbox navigation, and a 6-palette Neko Theme Center.
- **Skin Studio Redesign** (`/studio/`): Matches the site theme, phone preview stacked above a swipeable `< Color >` editor, custom dropdowns and color picker, strict parity with the app's Theme Pack schema (safe `.nc-*` custom CSS, dock alpha/blur), SVG icons in the preview, animated tab switching, Reset button.
- **Feature Guide**: Explains lorebooks, lorebook JSON format, creating characters (`chara_card_v2`), with Copy JSON buttons.

### Fixed & Improved
- **Local & Wi-Fi LLM Support**: Enabled Android cleartext HTTP (`usesCleartextTraffic`) for LAN/localhost endpoints (`http://192.168.x.x:11434`, `http://127.0.0.1:...`), added Ollama `/api/tags` model discovery fallback, and added 1-tap presets (`Ollama (Wi-Fi)`, `LM Studio (Wi-Fi)`, `KoboldCpp (Wi-Fi)`, `Phone / PocketPal`) in **Settings → AI Engine**.
- **Anonymous Chat Mode**: Added a collapsible **Anonymous Chat** card at the top of **My Chats** with **`For You` / `Wild`** matching, **`Male` / `Female` / `Any`** gender filter, custom interest tags, a tap-to-peek character profile header, ephemeral sessions, and **`Add to My Chats` / `New Partner` / `End Chat`** inside the `+` menu with smooth fade transitions.
- **Android Storage (`SQLITE_FULL`) & Native Image Compression**: Raised Android AsyncStorage cap to `100 MB`, moved native avatars/wallpapers/personas to local files via `expo-file-system` + `expo-image-manipulator` resize/compression, added a Developer Options **Storage & Media** manager (live usage, soft cap, upload preset, unused-media cleanup), and added Web-only compaction for large `.neko` vault imports.
- **On-Play Minor Safety Auditor**: Added a 3-tier non-AI character safety auditor (`primary_minor`, `ambiguous_or_cast`, `none`) that enforces recency-anchored safety boundaries, drops fiction framing and tightens Gemini sexual-content filtering when needed, and sanitizes suggestive underage greetings without falsely blocking adult/family or fantasy cards.
- **Android Liquid Glass Blur & 120Hz UI Performance**: Tuned blur intensity, floating chrome, dock interactions, and list virtualization across tabs and chat views for smoother scrolling and typing on Android.
- **Streaming Scroll & Nested Model Dropdown**: Streaming auto-scroll yields immediately on upward user drag, and Settings AI Engine model selection uses `BottomSheetNestedScrollView` for reliable scrolling/tapping inside sheets.
- **Discover Catalog API Resilience**: Added explicit 10s `AbortController` timeouts across all Datacat and Chub.ai requests, automatic single-retry refresh on Datacat HTTP `401` session expiration, and a themed **Retry** footer with clearer offline error details in Discover.

## [0.2.6] - 2026-12-02

### Fixed
- **Mobile Model Dropdown Selection**: Removed `BottomSheetGestureLock` touch interception (`shouldActivateOnStart` / `disallowInterruption`) and added `keyboardShouldPersistTaps="handled"` to `BottomSheetScrollView` and the Settings fetched-models dropdown so tapping a model on Android selects it reliably.
- **Chub AI Mobile HTTP 403**: Added standard mobile `User-Agent` and `Accept` headers via `getChubHeaders()` across all Chub AI API requests so Discover and character imports work on mobile without Cloudflare/WAF 403 blocks.
- **Character Card Image Fallback**: Cards without a dedicated thumbnail/avatar URL now fall back to the character's available avatar (`fallbackAvatarUrl` via `pickCardAndFallbackAvatar`) before falling back to local stock art.
- **Creator Profile Crash Hardening**: Added defensive type coercion in `CreatorProfileModal` for malformed or unexpected creator/character fields from remote feeds.

### Added
- **Smart Bug Catcher**: `AppErrorBoundary` now provides a 1-click **Report on GitHub** button that opens a pre-filled GitHub Issue URL with sanitized error logs (and no device info).
- **Compatibility Matrix & Live Chat Refusal Sync**: Broadened `capabilityMatrix` refusal detection (including short 1-line deflections on sensitive probes -> `inconclusive` instead of false `supported`, plus explicit NSFW probes) and added a dismissible 1-tap banner above the chat composer to mark `nsfw` as **Unsupported** when a live reply refuses.

## [0.2.5] - 2026-11-29

### Added
- **2-Tab Theme Store (`Full Pack` & `Color Scheme`):** Browse and apply full UI theme packs or apply standalone color palettes onto your current UI skin (`ThemeStoreModal`, `SettingsScreen`).
- **Custom Dock Shapes & Per-Corner Rounding:** Added `dock.shape` (`standard`, `top_rounded`, `split_pills` with inner active pill highlights, `notched`), `dock.cornerRadii` (`[tl, tr, br, bl]`), and `dock.itemGap` (`CapsuleDock`, `themePackSchema`).
- **Discover Card Layout Presets:** Added `layout.cardLayout` (`default`, `poster` full-bleed artwork with gradient overlay, and `compact`) in `CommunityCharacterCard`.
- **In-App `.json` / `.jsonc` File Import:** Pick theme files directly from device storage in **Settings → Theme Store → Import**, with locally imported packs surfaced immediately inside the store.
- **Aurora Prism Glass Theme Pack:** Added `aurora-prism-glass` showcasing real-time frosted glass chrome, `poster` cards, specular `glass_rim` borders, and `split_pills` dock with inner active capsules.

### Changed & Hardened
- **Discover Performance & Pagination Fixes:** Switched Chub AI 2-column grid cards to lightweight `.webp` `avatar_url` thumbnails (~135× lighter) while keeping full HD `max_res_url` exclusively in the clean no-title **Gallery** tab & Lightbox; fixed Datacat non-overlapping multi-batch SFW pagination (`nextOffset` cursor) and sticky `isLoadingMore` state.
- **4-Currency & Real In/Out Custom Token Pricing:** Added `USD ($)`, `EUR (€)`, `JPY (¥)`, and `IDR (Rp)` currency support, currency-native Custom Token Pricing (`Per 1M`, `Per 1K`, `Per 131K`, or custom token unit), and real Input/Output token cost calculation in Chat Room (`tokenPriceService`).
- **SQLite-Only Dev Console:** Replaced leftover `MySQL` / `Ping Server` probes in `DeveloperInspectorModal` with direct `SQLite` (`FTS5` / `OK`) diagnostics.
- **Security, Storage & Vault Encryption:** Upgraded Warden Vault crypto (`vaultCrypto.ts`), tightened `expo-secure-store` key storage, passcode hashing, onboarding init, and external URL sanitization.
- **Streaming, Memory & Context Engines:** Hardened OpenAI SSE streaming (`openAiStream.ts`), prompt budget & lorebook matching, dynamic cast tracking, memory recall, token optimization, and SQLite persistence.
- **Unified Discover Likes & My Library Sync:** Liking a card in Discover Grid, Detail Modal, or Creator Modal now syncs across all views and `My Library → Liked`.
- **Pollinations Image Generation & Error Diagnostics:** Set reliable `model=flux` default with fallbacks, verified base64 image decoding, and surfaced exact HTTP error reasons (e.g. `HTTP 403 Missing Turnstile token`).
- **Automated Regression Suite:** Expanded verification to 151 automated unit & regression tests across Phases 1–4.

## [0.2.4] - 2026-11-27

### Added
- **Dedicated On-Device Taste Engine (`tasteEngineLogic.ts` & `tasteEngineService.ts`):**
  - Split recommendation learning into an isolated 100% local module (zero external analytics).
  - Added 14-day exponential weight decay, explicit `genderFocus` (`Auto` / `Female` / `Male` / `All`), pinned & muted tags, RP token-depth matching, implicit creator affinity, search keyword extraction, category tag-tap boosts, and quick-skip tracking in `For You`.
  - Upgraded `matchAlgorithmService` to fetch Datacat/Chub candidates dynamically using learned tags and real Datacat tag IDs (`resolveRemoteTagIds`), and fixed neutral RPG cards skewing toward female recommendations.
- **Settings → For You & Taste:** Transparent on-device control center to view interaction insights, pause learning, switch Character Focus, boost or remove learned tags, mute unwanted tags, and reset taste or seen deck history.
- **One-Tap In-Chat Persona Switcher (`ChatRoomScreen`):** Redesigned the chat-room persona modal into a compact, vertically centered `[Avatar] [Name + Preview] [Check]` list adapted faithfully across all 4 skins.
- **Smart Notifications & Followed Creator Drops (`ActivityInboxModal`, `notificationService.ts`):** Added local activity notifications and followed creator drop tracking inbox.
- **Per-Chat Character Name Override (`ChatRoomScreen`):** Override a character's display name per chat session cleanly.
- **Direct GitHub Releases Updater (`githubUpdateService.ts` & About NekoChat):** Added **Check for Updates** right inside **Settings → About NekoChat** to query `JustBadThinker/nekochat` releases, compare semver versions, show release highlights, and surface direct `.apk` download links.
- **Hardened External Link Validation (`urlSafety.ts`, `safeExternalUrl.ts`) & Image Gen Key Storage (`imageGenService.ts`):** Migrated Image Gen API keys into `expo-secure-store` on native builds and enforced `http(s)` protocol allowlisting for external links.

### Changed & Polished
- **Neko Bento:** Added tactile `3.5px` keycap bottom lips, asymmetric Settings Bento grid, balanced contrast bubbles, and a **2×2 Bento Macro-Pad Composer**.
- **HIG Liquid Glass & Classic Live Android Blur:** Enabled live Android 12+ GPU blur (`SafeBlurView` + `BlurTargetView` via `dimezisBlurViewSdk31Plus`) across the floating Capsule Dock, headers, and frosted overlays, specular 3D rims, feathered SVG radial ambient glows in Settings, and timing-based liquid merge on focus in Classic.
- **Material 3 Expressive:** Dynamic accent-tinted tonal surfaces (`getM3TonalContainer`), Android 16 segmented list radii, thick expressive sliders (`SmoothSlider`), morphing `NekoSwitch`, spring capsule dock indicator, and floating pill composer.
- **One-Handed At-Top Swipe-Down Dismissal (`BottomSheetModal`, `CommunityCharacterModal`, `CreatorProfileModal`, & Modals):** Added one-handed swipe-down dismissal from anywhere inside sheets and cards once scrolled to the top (`BottomSheetScrollView`), plus nested `BottomSheetGestureLock` protection around scrollable text windows (Memory editor, Custom Prompt, Prefill, Cast, Scene Prompt, Data Vault JSON, Model dropdown) so inner scrolling never closes the modal unexpectedly.
- **Open-Source Credits:** Added SillyTavern link and complete open-source library credits in [README.md](README.md) and **Settings → About NekoChat**.

### Fixed
- **Android Release APK Startup Crash:** Added R8/ProGuard keep rules for WorkManager, Room, and BlurView (`proguard-rules.pro` via app config) and properly gated `BlurTargetView` to prevent Android release APK startup crashes.
- **Android Floating Dock & Chrome Blur:** Fixed live blur rendering on the floating `CapsuleDock`, headers, and frosted surfaces on Android 12+ release builds.
- **Expanded Chat Composer Alignment:** Fixed multiline input vertical centering so expanded chat composer text aligns cleanly at the top.
- **Desk Neko Grab & Throw:** Fixed `DeskNekoWalker` touch gesture priority inside `ChatRoomScreen` so grabbing and throwing the cat is not hijacked by message scrolling.
- **Memory Checkpoints & Web Storage:** Hardened memory checkpoint generation and fixed Web storage quota handling.

## [0.2.3] - 2026-11-24

### Added & Changed
- Modular UI Skins (`Neko Bento`, `Classic`, `Material 3 Expressive`, `HIG Liquid Glass`) with skin-driven transitions, 6-message initial chat fade-in, and ABI-split Android APKs.

## [0.2.2] - 2026-11-22

### Added & Changed
- Token Stripper & prompt budget telemetry, live SSE streaming diagnostics (`openAiStream`), capability matrix probes, performance optimizations, and `8×10` Desk Neko pixel sprite sheet.

## [0.2.1] - 2026-11-18

### Added & Changed
- In-app Help Center (`HelpCenterModal`), per-character Codex Lorebooks, `ChatBackgroundLayer` with smart wallpaper darkening, SQLite FTS5/BM25 long-term memory, Timeline Branching, Dynamic Cast, and Android APK release pipeline.
