# Creating a NekoChat Community Theme Pack

NekoChat supports **Decoupled Full Theme Packs** hosted in this repository (`themes/packs/*.json`) or imported locally inside **Theme Store → Import** (`.json` / `.jsonc` file picker or paste). A single Theme Pack can design its **own navigation dock/bar** (`dock.shape`, `dock.cornerRadii`, `dock.itemGap`), **card frame & asymmetric corner shapes** (`cardFrameStyle`, `cardCornerRadii`), **layout engines** (`layout.cardLayout`, `layout.composerStyle`, `settingsLayout`, `switchStyle`), and **every app animation**, plus ship **1–12 custom color schemes** (`palettes`) while still working cleanly with all built-in color schemes!

## Quick 3-Step Guide

1. **Copy the annotated starter template:**
   Start from [`themes/STARTER_TEMPLATE.jsonc`](./STARTER_TEMPLATE.jsonc) — every section (`palettes`, `layout`, `dock`, `surfaces`, `geometry`, `animation`) is commented inline with valid options and safe numeric ranges.
2. **Create your clean `.json` pack:**
   Save your finished theme (without `//` comments) to `themes/packs/<your-theme-id>.json`, or test locally right away using **Settings → Theme Store → Import (.json / .jsonc)**.
   - Include `palettes: [...]` with optional per-palette `userBubbleBg` / `aiBubbleBg` to add 1–12 color schemes into **Settings → Appearance → Color Scheme**.
   - Configure `dock` (`shape: "standard" | "top_rounded" | "split_pills" | "notched"`, `cornerRadii: [tl, tr, br, bl]`, `itemGap`, `placement: "floating" | "docked"`, `radius`, `height`, `bgAlpha: 0..1`, `blur`, `blurIntensity: 0..100`, `indicatorStyle`, `indicatorRadius`, `activeIndicatorColor`, `inactiveItemBg`, `activePillLayout: "stacked" | "expanding_row"`, `labelMode`, `borderPosition`, `glowOpacity`) to craft your own navbar or floating dock.
   - Add optional `customCss` using safe rules for `.nc-dock`, `.nc-card`, `.nc-bubble`, `.nc-button`, and `.nc-input` (supporting `rgba(...)` alpha, `backdrop-filter: blur(Npx)`, `box-shadow`, `border-*`, and `opacity`).
   - Choose `layout.cardLayout` (`"default" | "poster" | "compact"`) to change Discover character card structure.
   - Or omit `palettes` completely to publish a **Skin-Only Pack** (pure shapes, dock, card frames, and animations that pair with NekoChat's built-in colors).
3. **Register it in the catalog & validate:**
   Add a manifest entry in [`themes/index.json`](./index.json) pointing `packUrl` to:
   `https://raw.githubusercontent.com/JustBadThinker/Nekochat/main/themes/packs/<your-theme-id>.json`

   Then run:
   ```bash
   node --test tests/theme-pack-schema.test.mjs
   ```

## What Can vs. Cannot Be Changed in NekoChat
| Supported (Applies Live in App) | Not Supported (Ignored / Stripped) |
|---|---|
| Palette colors, `rgba(...)` alpha, `dock.bgAlpha` (`0..1`), per-palette chat bubble colors | Arbitrary HTML structure or custom React component trees |
| Live Dock blur (`dock.blur` + `dock.blurIntensity: 0..100`) & `.nc-dock { backdrop-filter: blur(...) }` | Live backdrop blur on Android < 12 (falls back to translucent tint) |
| Dock shape (`standard`, `top_rounded`, `split_pills`, `notched`), corner radii, gaps, height, indicators, labels | Custom font loading (`@font-face`), external `url(...)`, or `@import` |
| Safe `customCss` on `.nc-dock`, `.nc-card`, `.nc-bubble`, `.nc-button`, `.nc-input` (`background`, `border-*`, `border-radius`, `opacity`, `box-shadow`, `backdrop-filter: blur(...)`) | `@keyframes`, CSS `grid-template` / `display` / `position`, or JavaScript expressions |
| Card frames (`neo_brutal`, `glass_rim`, `keycap`, `hud_dual_edge`, etc.), hard/soft shadows, and animations | Custom icons or SVGs outside the built-in icon set |

## Safety Clamps (Applied Automatically)
- **CSS colors:** Hex `#RGB`, `#RRGGBB`, `#RRGGBBAA`, `rgb(...)`, or `rgba(...)`. (`accentRgb` is auto-derived if you use hex for `accent`.)
- **URLs:** Only `https://` URLs are allowed for `previewImage` and `packUrl`.
- **Bounds:** Radii `0–999` (`cardCornerRadii` elements `0–64`), dock height `52–78`, border widths `0–6`, opacities `0–1`, glow radius `0–32`, durations `40–700ms`, `speedScale` `0.4–1.6`, spring friction `3–20`, spring tension `40–320`.
