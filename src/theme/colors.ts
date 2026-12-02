/**
 * Bento-OLED High-Contrast Design Tokens & Dynamic Theme Engine
 * Eliminates visual fatigue while maximizing battery life & 120Hz rendering performance.
 */

import { Platform } from 'react-native';

export type ThemeId =
  | 'midnight'
  | 'sakura'
  | 'slate'
  | 'cyan'
  | 'crimson'
  | 'amethyst'
  | 'emerald'
  | 'sunset';

export interface ThemePalette {
  id: string;
  name: string;
  desc: string;
  packId?: string;
  packName?: string;
  accent: string;
  accentMuted: string;
  accentRgb: string;
  bgDark: string;
  bgSurface: string;
  bgSurfaceSubtle: string;
  webFrameBg: string;
  dockBg: string;
  userBubbleBg?: string;
  aiBubbleBg?: string;
}

export const THEME_PALETTES: Record<ThemeId, ThemePalette> = {
  midnight: {
    id: 'midnight',
    name: '⚡ Midnight Cyber',
    desc: 'True OLED Black (#0c0e14) + Acid Lime (#d4ff00)',
    accent: '#D4FF00',
    accentMuted: '#99CC00',
    accentRgb: '212, 255, 0',
    bgDark: '#0c0e14',
    bgSurface: '#12151e',
    bgSurfaceSubtle: '#161a24',
    webFrameBg: '#050608',
    dockBg: 'rgba(18, 20, 26, 0.92)',
  },
  sakura: {
    id: 'sakura',
    name: '🌸 Sakura Dusk',
    desc: 'Deep Plum (#120d14) + Pastel Rose (#fb7185)',
    accent: '#FB7185',
    accentMuted: '#F43F5E',
    accentRgb: '251, 113, 133',
    bgDark: '#120d14',
    bgSurface: '#1a121e',
    bgSurfaceSubtle: '#221728',
    webFrameBg: '#09060b',
    dockBg: 'rgba(26, 18, 30, 0.92)',
  },
  slate: {
    id: 'slate',
    name: '☕ Warm Slate',
    desc: 'Warm Dark Slate (#12151f) + Amber (#facc15)',
    accent: '#FACC15',
    accentMuted: '#EAB308',
    accentRgb: '250, 204, 21',
    bgDark: '#12151f',
    bgSurface: '#181c29',
    bgSurfaceSubtle: '#1f2435',
    webFrameBg: '#0b0d13',
    dockBg: 'rgba(24, 28, 41, 0.92)',
  },
  cyan: {
    id: 'cyan',
    name: '💠 Cyber Cyan',
    desc: 'Deep Void (#070c12) + Electric Cyan (#38bdf8)',
    accent: '#38BDF8',
    accentMuted: '#0EA5E9',
    accentRgb: '56, 189, 248',
    bgDark: '#070c12',
    bgSurface: '#0d1520',
    bgSurfaceSubtle: '#121e2d',
    webFrameBg: '#04070a',
    dockBg: 'rgba(13, 21, 32, 0.92)',
  },
  crimson: {
    id: 'crimson',
    name: '🩸 Crimson Velvet',
    desc: 'Obsidian Noir (#11090c) + Neon Crimson (#ff4d6d)',
    accent: '#FF4D6D',
    accentMuted: '#E11D48',
    accentRgb: '255, 77, 109',
    bgDark: '#11090c',
    bgSurface: '#1a0e13',
    bgSurfaceSubtle: '#24131a',
    webFrameBg: '#080406',
    dockBg: 'rgba(26, 14, 19, 0.92)',
  },
  amethyst: {
    id: 'amethyst',
    name: '🔮 Amethyst Night',
    desc: 'Deep Violet (#0e0b16) + Soft Amethyst (#c084fc)',
    accent: '#C084FC',
    accentMuted: '#A855F7',
    accentRgb: '192, 132, 252',
    bgDark: '#0e0b16',
    bgSurface: '#161122',
    bgSurfaceSubtle: '#1e172f',
    webFrameBg: '#07050b',
    dockBg: 'rgba(22, 17, 34, 0.92)',
  },
  emerald: {
    id: 'emerald',
    name: '🌿 Matcha Forest',
    desc: 'Deep Pine (#08110d) + Mint Emerald (#34d399)',
    accent: '#34D399',
    accentMuted: '#10B981',
    accentRgb: '52, 211, 153',
    bgDark: '#08110d',
    bgSurface: '#0e1b15',
    bgSurfaceSubtle: '#14261e',
    webFrameBg: '#040906',
    dockBg: 'rgba(14, 27, 21, 0.92)',
  },
  sunset: {
    id: 'sunset',
    name: '🌅 Sunset Tangerine',
    desc: 'Warm Espresso (#140e0a) + Tangerine (#fb923c)',
    accent: '#FB923C',
    accentMuted: '#F97316',
    accentRgb: '251, 146, 60',
    bgDark: '#140e0a',
    bgSurface: '#1e150f',
    bgSurfaceSubtle: '#291c14',
    webFrameBg: '#0a0705',
    dockBg: 'rgba(30, 21, 15, 0.92)',
  },
};

export const colors = {
  // Active theme ID
  themeId: 'midnight' as string,

  // Backgrounds
  bgDark: '#0c0e14',
  bgSurface: '#12151e',
  bgSurfaceSubtle: '#161a24',
  borderSubtle: '#22252C',

  // Accent Colors (Dynamically updated by active theme)
  lime: '#D4FF00',
  limeMuted: '#99CC00',
  accentRgb: '212, 255, 0',
  lemon: '#FACC15',
  coral: '#FB7185',
  cyan: '#38BDF8',
  slate: '#94A3B8',

  // Typography
  textPrimary: '#FFFFFF',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',

  // Syntax Roleplay Defaults
  syntax: {
    dialogue: '#FFFFFF',
    narration: '#94A3B8',
    thoughts: '#38BDF8',
    emphasis: '#D4FF00',
  },

  // Floating Dock & Blurs
  dockBg: 'rgba(18, 20, 26, 0.92)',
  dockActive: '#D4FF00',
  dockActiveText: '#000000',
};

export function getThemePalette(themeId?: string): ThemePalette {
  const key = (themeId || colors.themeId || 'midnight') as ThemeId;
  return THEME_PALETTES[key] || THEME_PALETTES.midnight;
}

/**
 * Applies the selected theme across design tokens AND (on Web) re-colors
 * compiled React Native Web atomic stylesheet classes & SVG strokes in real-time.
 */
export function normalizeImportantCssRule(ruleText: string): string {
  const braceOpen = ruleText.indexOf('{');
  const braceClose = ruleText.lastIndexOf('}');
  if (braceOpen < 0 || braceClose <= braceOpen) return ruleText;
  const selector = ruleText.slice(0, braceOpen + 1);
  const declsRaw = ruleText.slice(braceOpen + 1, braceClose);
  const normalizedDecls = declsRaw
    .split(';')
    .map(part => part.trim())
    .filter(Boolean)
    .map(decl => (/!important$/i.test(decl) ? decl : `${decl} !important`))
    .join('; ');
  return normalizedDecls ? `${selector} ${normalizedDecls}; }` : `${selector} }`;
}

export function applyThemePalette(
  themeId?: string,
  customPalette?: ThemePalette | null
): ThemePalette {
  const palette = customPalette || getThemePalette(themeId);
  colors.themeId = palette.id;
  colors.lime = palette.accent;
  colors.limeMuted = palette.accentMuted;
  colors.accentRgb = palette.accentRgb;
  colors.bgDark = palette.bgDark;
  colors.bgSurface = palette.bgSurface;
  colors.bgSurfaceSubtle = palette.bgSurfaceSubtle;
  colors.dockBg = palette.dockBg;
  colors.dockActive = palette.accent;
  colors.syntax.emphasis = palette.accent;

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const syncWebSheet = () => {
      try {
        const overrideId = 'nekochat-theme-overrides';
        let styleEl = document.getElementById(overrideId) as HTMLStyleElement | null;
        if (!styleEl) {
          styleEl = document.createElement('style');
          styleEl.id = overrideId;
          document.head.appendChild(styleEl);
        }

        const rnwStyleEl = document.getElementById('react-native-stylesheet') as HTMLStyleElement | null;
        const dynamicRules: string[] = [];

        if (rnwStyleEl && rnwStyleEl.sheet) {
          const cssRules = Array.from(rnwStyleEl.sheet.cssRules || []);
          for (const rule of cssRules) {
            const text = rule.cssText || '';
            if (
              text.includes('212, 255, 0') ||
              text.includes('212,255,0') ||
              text.includes('204, 255, 0') ||
              text.includes('204,255,0') ||
              text.toLowerCase().includes('#d4ff00') ||
              text.toLowerCase().includes('#ccff00')
            ) {
              const replacedRaw = text
                .replace(/212,\s*255,\s*0/g, palette.accentRgb)
                .replace(/204,\s*255,\s*0/g, palette.accentRgb)
                .replace(/#d4ff00/gi, palette.accent)
                .replace(/#ccff00/gi, palette.accent);
              dynamicRules.push(normalizeImportantCssRule(replacedRaw));
            }
          }
        }

        // Also style inline SVG strokes/fills that used #d4ff00 / #D4FF00 / #CCFF00
        dynamicRules.push(`
          :root {
            --neko-accent: ${palette.accent};
            --neko-accent-rgb: ${palette.accentRgb};
            --neko-bg: ${palette.bgDark};
          }
          body, #root {
            background-color: ${palette.webFrameBg} !important;
          }
          svg[stroke="#d4ff00"], svg[stroke="#D4FF00"], svg[stroke="#CCFF00"], svg[stroke="#ccff00"],
          svg [stroke="#d4ff00"], svg [stroke="#D4FF00"], svg [stroke="#CCFF00"], svg [stroke="#ccff00"] {
            stroke: ${palette.accent} !important;
          }
          svg[fill="#d4ff00"], svg[fill="#D4FF00"], svg[fill="#CCFF00"], svg[fill="#ccff00"],
          svg [fill="#d4ff00"], svg [fill="#D4FF00"], svg [fill="#CCFF00"], svg [fill="#ccff00"] {
            fill: ${palette.accent} !important;
          }
        `);

        styleEl.textContent = dynamicRules.join('\n');
      } catch {}
    };

    syncWebSheet();
    setTimeout(syncWebSheet, 60);
    setTimeout(syncWebSheet, 250);
  }

  return palette;
}

/**
 * Extracts alpha opacity (`0..1`) from a CSS color string (`rgba(...)`,
 * space-separated `rgb(... / a)`, `#RGBA`, or `#RRGGBBAA`).
 * Opaque `#RGB`, `#RRGGBB`, `rgb(...)`, or unrecognized values return `1`.
 */
export function parseCssColorAlpha(color?: string | null): number {
  if (typeof color !== 'string') return 1;
  const trimmed = color.trim();
  if (!trimmed) return 1;

  const rgbaMatch = trimmed.match(
    /^rgba?\(\s*\d+(?:\.\d+)?\s*,\s*\d+(?:\.\d+)?\s*,\s*\d+(?:\.\d+)?\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*\)$/i
  );
  if (rgbaMatch) {
    const a = Number(rgbaMatch[1]);
    return Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : 1;
  }

  const slashMatch = trimmed.match(
    /^rgba?\([^/]+\/\s*([+-]?(?:\d+\.?\d*|\.\d+))(%?)\s*\)$/i
  );
  if (slashMatch) {
    const raw = Number(slashMatch[1]);
    if (!Number.isFinite(raw)) return 1;
    const a = slashMatch[2] === '%' ? raw / 100 : raw;
    return Math.max(0, Math.min(1, a));
  }

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (/^[0-9a-f]{4}$/i.test(hex)) {
      return parseInt(hex[3] + hex[3], 16) / 255;
    }
    if (/^[0-9a-f]{8}$/i.test(hex)) {
      return parseInt(hex.slice(6, 8), 16) / 255;
    }
  }

  return 1;
}

/**
 * Ensures a CSS color has at least `minAlpha` opacity (used as an Android
 * legibility fallback when a sheet uses a translucent glass surface without
 * native backdrop blur). Leaves already-opaque colors untouched.
 */
export function boostColorOpacity(color: string, minAlpha = 0.92): string {
  const currentAlpha = parseCssColorAlpha(color);
  if (currentAlpha >= minAlpha) return color;
  const trimmed = String(color || '').trim();

  const rgbaMatch = trimmed.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)/i
  );
  if (rgbaMatch) {
    return `rgba(${Math.round(Number(rgbaMatch[1]))}, ${Math.round(Number(rgbaMatch[2]))}, ${Math.round(Number(rgbaMatch[3]))}, ${minAlpha})`;
  }

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (/^[0-9a-f]{4}$/i.test(hex)) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      return `rgba(${r}, ${g}, ${b}, ${minAlpha})`;
    }
    if (/^[0-9a-f]{8}$/i.test(hex)) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${minAlpha})`;
    }
  }

  return color;
}

export interface ThemeContrastColors {
  isLight: boolean;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  borderSubtle: string;
  surfaceSubtle: string;
  onAccent: string;
  accentText: string;
}

function parseRgbChannels(color?: string): [number, number, number] | null {
  const trimmed = String(color || '').trim();
  if (!trimmed) return null;

  const rgbaMatch = trimmed.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)/i
  );
  if (rgbaMatch) {
    return [Number(rgbaMatch[1]), Number(rgbaMatch[2]), Number(rgbaMatch[3])];
  }

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (/^[0-9a-f]{3,4}$/i.test(hex)) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    }
    if (/^[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(hex)) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
      ];
    }
  }
  return null;
}

const LIGHT_NAMED_COLORS = new Set([
  'white',
  'snow',
  'ivory',
  'floralwhite',
  'ghostwhite',
  'whitesmoke',
  'aliceblue',
  'azure',
  'mintcream',
  'honeydew',
  'seashell',
  'linen',
  'oldlace',
  'beige',
  'cornsilk',
  'lightyellow',
  'lemonchiffon',
  'lightcyan',
  'lavender',
  'lavenderblush',
  'mistyrose',
  'gainsboro',
  'lightgray',
  'lightgrey',
  'silver',
]);

/**
 * Returns true when a CSS color has high perceived luminance (suitable for dark foreground text).
 */
export function isLightColor(color?: string): boolean {
  const trimmed = String(color || '').trim().toLowerCase();
  if (!trimmed) return false;
  if (LIGHT_NAMED_COLORS.has(trimmed)) return true;
  const hslMatch = trimmed.match(/^hsla?\([^,]+,\s*[^,]+,\s*(\d+(?:\.\d+)?)%/i);
  if (hslMatch) {
    return Number(hslMatch[1]) >= 60;
  }
  const rgb = parseRgbChannels(color);
  if (!rgb) return false;
  const [r, g, b] = rgb;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

/**
 * Automatically detects whether a theme palette/skin renders on a light surface
 * and provides high-contrast foreground, border, and accent text colors.
 */
export function getThemeContrastColors(
  palette: Pick<ThemePalette, 'bgDark' | 'bgSurface' | 'accent' | 'accentMuted'>,
  surfaceOverride?: string
): ThemeContrastColors {
  const bgToCheck = surfaceOverride || palette.bgSurface || palette.bgDark;
  const isLight = isLightColor(bgToCheck);
  const accentIsLight = isLightColor(palette.accent);
  const mutedIsLight = isLightColor(palette.accentMuted);

  return {
    isLight,
    textPrimary: isLight ? '#0F172A' : '#F8FAFC',
    textSecondary: isLight ? '#475569' : '#94A3B8',
    textMuted: isLight ? '#64748B' : '#64748B',
    borderSubtle: isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.08)',
    surfaceSubtle: isLight ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.05)',
    onAccent: accentIsLight ? '#0B0D12' : '#FFFFFF',
    accentText: isLight && accentIsLight ? (mutedIsLight ? '#0F172A' : palette.accentMuted) : palette.accent,
  };
}
