import { Platform, type ViewStyle } from 'react-native';
import { THEME_PALETTES, getThemePalette, isLightColor, type ThemeId, type ThemePalette } from '../colors';
import { resolveEasing } from '../animations';
import {
  parseSafeCustomCss,
  type NekoThemePack,
  type ParsedCssBlock,
  type ThemePackNamedPalette,
} from '../themePackSchema';
import type { UiSkinId, UiSkinTokens } from './types';
import { nekoTheme } from './neko';
import { classicJanitorTheme } from './classic';
import { materialTheme } from './material';
import { higTheme } from './hig';

export * from './types';
export { nekoTheme, classicJanitorTheme, materialTheme, higTheme };

export const UI_SKINS: Record<UiSkinId, UiSkinTokens> = {
  bento: nekoTheme,
  janitor: classicJanitorTheme,
  material: materialTheme,
  ios: higTheme,
};

export function getUiSkin(skinId?: string): UiSkinTokens {
  const key = (skinId || 'bento') as UiSkinId;
  return UI_SKINS[key] || UI_SKINS.bento;
}

function namedPaletteToThemePalette(
  p: ThemePackNamedPalette,
  pack: NekoThemePack
): ThemePalette {
  return {
    id: p.id,
    name: p.name,
    desc: p.desc || pack.description || `Color scheme from ${pack.name}`,
    packId: pack.id,
    packName: pack.name,
    accent: p.accent,
    accentMuted: p.accentMuted,
    accentRgb: p.accentRgb,
    bgDark: p.bgDark,
    bgSurface: p.bgSurface,
    bgSurfaceSubtle: p.bgSurfaceSubtle,
    webFrameBg: p.webFrameBg || p.bgDark,
    dockBg: p.dockBg,
    ...(p.userBubbleBg ? { userBubbleBg: p.userBubbleBg } : {}),
    ...(p.aiBubbleBg ? { aiBubbleBg: p.aiBubbleBg } : {}),
  };
}

export function resolvePaletteWithPack(
  themeId?: string,
  pack?: NekoThemePack | null,
  installedPalettes: ThemePalette[] = []
): ThemePalette {
  const blockBuiltIns = Boolean(pack && pack.supportsBuiltInPalettes === false && pack.palettes.length > 0);
  if (!blockBuiltIns && themeId && themeId in THEME_PALETTES) {
    return THEME_PALETTES[themeId as ThemeId];
  }
  if (themeId && pack) {
    const inActivePack = pack.palettes.find(p => p.id === themeId);
    if (inActivePack) return namedPaletteToThemePalette(inActivePack, pack);
  }
  if (!blockBuiltIns && themeId) {
    const inInstalled = installedPalettes.find(p => p.id === themeId);
    if (inInstalled) return inInstalled;
  }
  if (pack?.defaultPaletteId) {
    if (!blockBuiltIns && pack.defaultPaletteId in THEME_PALETTES) {
      return THEME_PALETTES[pack.defaultPaletteId as ThemeId];
    }
    const defInPack = pack.palettes.find(p => p.id === pack.defaultPaletteId);
    if (defInPack) return namedPaletteToThemePalette(defInPack, pack);
  }
  if (pack?.palettes[0]) {
    return namedPaletteToThemePalette(pack.palettes[0], pack);
  }
  return getThemePalette(themeId);
}

export function resolveSkinWithPack(
  skinId?: string,
  pack?: NekoThemePack | null,
  activePaletteId?: string | null
): UiSkinTokens {
  const base = getUiSkin(pack ? pack.baseSkin : skinId);
  if (!pack) return base;

  const animOverride = pack.animation;
  const geom = pack.geometry;
  const easingSpec = animOverride?.easing ?? base.animation.easingSpec;
  const effectivePressScale = animOverride?.pressScale ?? geom?.pressScale;
  const mergedAnimation = {
    ...base.animation,
    ...(animOverride?.mode ? { mode: animOverride.mode } : {}),
    ...(animOverride?.speedScale !== undefined ? { speedScale: animOverride.speedScale } : {}),
    easingSpec,
    easing: resolveEasing(easingSpec),
    ...(animOverride?.enterDuration !== undefined ? { enterDuration: animOverride.enterDuration } : {}),
    ...(animOverride?.enterTranslateY !== undefined ? { enterTranslateY: animOverride.enterTranslateY } : {}),
    ...(animOverride?.enterScaleFrom !== undefined ? { enterScaleFrom: animOverride.enterScaleFrom } : {}),
    ...(animOverride?.springFriction !== undefined ? { springFriction: animOverride.springFriction } : {}),
    ...(animOverride?.springTension !== undefined ? { springTension: animOverride.springTension } : {}),
    ...(effectivePressScale !== undefined ? { pressScale: effectivePressScale } : {}),
    ...(animOverride?.pressFriction !== undefined ? { pressFriction: animOverride.pressFriction } : {}),
    ...(animOverride?.pressTension !== undefined ? { pressTension: animOverride.pressTension } : {}),
    ...(animOverride?.pressDuration !== undefined ? { pressDuration: animOverride.pressDuration } : {}),
    ...(animOverride?.dockSpringFriction !== undefined ? { dockSpringFriction: animOverride.dockSpringFriction } : {}),
    ...(animOverride?.dockSpringTension !== undefined ? { dockSpringTension: animOverride.dockSpringTension } : {}),
    ...(animOverride?.sheetOpenDuration !== undefined ? { sheetOpenDuration: animOverride.sheetOpenDuration } : {}),
    ...(animOverride?.sheetCloseDuration !== undefined ? { sheetCloseDuration: animOverride.sheetCloseDuration } : {}),
    ...(animOverride?.sheetSnapFriction !== undefined ? { sheetSnapFriction: animOverride.sheetSnapFriction } : {}),
    ...(animOverride?.sheetSnapTension !== undefined ? { sheetSnapTension: animOverride.sheetSnapTension } : {}),
    ...(animOverride?.screenEnterFriction !== undefined ? { screenEnterFriction: animOverride.screenEnterFriction } : {}),
    ...(animOverride?.screenEnterTension !== undefined ? { screenEnterTension: animOverride.screenEnterTension } : {}),
    ...(animOverride?.screenExitDuration !== undefined ? { screenExitDuration: animOverride.screenExitDuration } : {}),
    ...(animOverride?.switchFriction !== undefined ? { switchFriction: animOverride.switchFriction } : {}),
    ...(animOverride?.switchTension !== undefined ? { switchTension: animOverride.switchTension } : {}),
    ...(animOverride?.tabFadeDuration !== undefined ? { tabFadeDuration: animOverride.tabFadeDuration } : {}),
    ...(animOverride?.composerDuration !== undefined ? { composerDuration: animOverride.composerDuration } : {}),
    ...(animOverride?.collapsibleDuration !== undefined ? { collapsibleDuration: animOverride.collapsibleDuration } : {}),
  };

  const s = pack.surfaces;
  const g = pack.geometry;
  const l = pack.layout;
  const isUsingPackOwnPalette = Boolean(
    activePaletteId && pack.palettes.some(p => p.id === activePaletteId)
  );
  const applyFixedColors = isUsingPackOwnPalette || pack.palettes.length === 0;
  const applyBubbleColors = isUsingPackOwnPalette;

  return {
    ...base,
    packId: pack.id,
    baseSkinId: base.id,
    name: pack.name,
    badge: pack.badge || base.badge,
    desc: pack.description || base.desc,
    ...(l?.navBarStyle ? { navBarStyle: l.navBarStyle } : {}),
    ...(l?.settingsLayout ? { settingsLayout: l.settingsLayout } : {}),
    ...(l?.switchStyle ? { switchStyle: l.switchStyle } : {}),
    ...(l?.composerStyle ? { composerStyle: l.composerStyle } : {}),
    ...(l?.cardLayout ? { cardLayout: l.cardLayout } : {}),
    ...(pack.dock ? { dockConfig: pack.dock } : {}),
    ...(s?.surfaceMode ? { surfaceMode: s.surfaceMode } : {}),
    ...(applyFixedColors
      ? {
        screenBg: s?.screenBg ?? (pack.palettes.find(p => p.id === activePaletteId)?.bgDark || pack.palette?.bgDark),
        surfaceBg: s?.surfaceBg ?? (pack.palettes.find(p => p.id === activePaletteId)?.bgSurface || pack.palette?.bgSurface),
        surfaceSubtleBg: s?.surfaceSubtleBg ?? (pack.palettes.find(p => p.id === activePaletteId)?.bgSurfaceSubtle || pack.palette?.bgSurfaceSubtle),
      }
      : {
        screenBg: undefined,
        surfaceBg: undefined,
        surfaceSubtleBg: undefined,
      }),
    ...(s &&
      (s.cardFrameStyle !== undefined ||
        s.keycapLipWidth !== undefined ||
        s.specularRimOpacity !== undefined ||
        s.cardBorderColor !== undefined ||
        s.cardShadowColor !== undefined ||
        s.cardShadowOffsetX !== undefined ||
        s.cardShadowOffsetY !== undefined ||
        s.cardShadowOpacity !== undefined ||
        s.cardShadowRadius !== undefined ||
        s.cardElevation !== undefined ||
        (applyBubbleColors && (s.userBubbleBg || s.aiBubbleBg)))
      ? {
        surfaceOverrides: {
          ...(s.cardFrameStyle !== undefined ? { cardFrameStyle: s.cardFrameStyle } : {}),
          ...(s.keycapLipWidth !== undefined ? { keycapLipWidth: s.keycapLipWidth } : {}),
          ...(s.specularRimOpacity !== undefined ? { specularRimOpacity: s.specularRimOpacity } : {}),
          ...(s.cardBorderColor !== undefined ? { cardBorderColor: s.cardBorderColor } : {}),
          ...(s.cardShadowColor !== undefined ? { cardShadowColor: s.cardShadowColor } : {}),
          ...(s.cardShadowOffsetX !== undefined ? { cardShadowOffsetX: s.cardShadowOffsetX } : {}),
          ...(s.cardShadowOffsetY !== undefined ? { cardShadowOffsetY: s.cardShadowOffsetY } : {}),
          ...(s.cardShadowOpacity !== undefined ? { cardShadowOpacity: s.cardShadowOpacity } : {}),
          ...(s.cardShadowRadius !== undefined ? { cardShadowRadius: s.cardShadowRadius } : {}),
          ...(s.cardElevation !== undefined ? { cardElevation: s.cardElevation } : {}),
          ...(applyBubbleColors && s.userBubbleBg ? { userBubbleBg: s.userBubbleBg } : {}),
          ...(applyBubbleColors && s.aiBubbleBg ? { aiBubbleBg: s.aiBubbleBg } : {}),
        },
      }
      : {}),
    ...(s?.cardBorderAccentMix !== undefined ? { cardBorderAccentMix: s.cardBorderAccentMix } : {}),
    ...(s?.cardGlowOpacity !== undefined ? { cardGlowOpacity: s.cardGlowOpacity } : {}),
    ...(s?.cardGlowRadius !== undefined ? { cardGlowRadius: s.cardGlowRadius } : {}),
    ...(g?.cardRadius !== undefined ? { cardRadius: g.cardRadius } : {}),
    ...(g?.cardCornerRadii ? { cardCornerRadii: g.cardCornerRadii } : {}),
    ...(g?.cardBorderWidth !== undefined ? { cardBorderWidth: g.cardBorderWidth } : {}),
    ...(g?.buttonRadius !== undefined ? { buttonRadius: g.buttonRadius } : {}),
    ...(g?.pillRadius !== undefined ? { pillRadius: g.pillRadius } : {}),
    ...(g?.inputRadius !== undefined ? { inputRadius: g.inputRadius } : {}),
    ...(g?.sheetRadius !== undefined ? { sheetRadius: g.sheetRadius } : {}),
    ...(g?.grabberWidth !== undefined ? { grabberWidth: g.grabberWidth } : {}),
    ...(g?.grabberHeight !== undefined ? { grabberHeight: g.grabberHeight } : {}),
    ...(g?.bubbleRadius !== undefined ? { bubbleRadius: g.bubbleRadius } : {}),
    ...(g?.bubbleTailRadius !== undefined ? { bubbleTailRadius: g.bubbleTailRadius } : {}),
    ...(g?.bubbleBorderWidth !== undefined ? { bubbleBorderWidth: g.bubbleBorderWidth } : {}),
    ...(g?.dockRadius !== undefined ? { dockRadius: g.dockRadius } : {}),
    ...(g?.dockBorderWidth !== undefined ? { dockBorderWidth: g.dockBorderWidth } : {}),
    ...(g?.pressScale !== undefined ? { pressScale: g.pressScale } : {}),
    ...(pack.customCss ? { customCss: pack.customCss, parsedCustomCss: parseSafeCustomCss(pack.customCss) } : {}),
    animation: mergedAnimation,
  };
}

function mixM3TonalColor(
  baseR: number,
  baseG: number,
  baseB: number,
  accentRgb: string,
  weight: number
): string {
  const parts = accentRgb.split(',').map(p => Number(p.trim()));
  const ar = Number.isFinite(parts[0]) ? parts[0] : baseR;
  const ag = Number.isFinite(parts[1]) ? parts[1] : baseG;
  const ab = Number.isFinite(parts[2]) ? parts[2] : baseB;
  const r = Math.max(0, Math.min(255, Math.round(baseR * (1 - weight) + ar * weight)));
  const g = Math.max(0, Math.min(255, Math.round(baseG * (1 - weight) + ag * weight)));
  const b = Math.max(0, Math.min(255, Math.round(baseB * (1 - weight) + ab * weight)));
  return `rgb(${r}, ${g}, ${b})`;
}

export function getM3TonalContainer(
  palette: ThemePalette,
  level: 'canvas' | 'low' | 'container' | 'high' | 'highest' | 'primaryContainer'
): string {
  const isLight = isLightColor(palette.bgSurface || palette.bgDark);
  if (isLight) {
    switch (level) {
      case 'canvas':
        return mixM3TonalColor(243, 244, 246, palette.accentRgb, 0.03);
      case 'low':
        return mixM3TonalColor(248, 249, 250, palette.accentRgb, 0.03);
      case 'container':
        return mixM3TonalColor(255, 255, 255, palette.accentRgb, 0.04);
      case 'high':
        return mixM3TonalColor(236, 239, 243, palette.accentRgb, 0.08);
      case 'highest':
        return mixM3TonalColor(226, 230, 236, palette.accentRgb, 0.12);
      case 'primaryContainer':
        return mixM3TonalColor(255, 255, 255, palette.accentRgb, 0.24);
    }
  }

  switch (level) {
    case 'canvas':
      return mixM3TonalColor(17, 18, 22, palette.accentRgb, 0.04);
    case 'low':
      return mixM3TonalColor(23, 25, 30, palette.accentRgb, 0.06);
    case 'container':
      return mixM3TonalColor(29, 31, 38, palette.accentRgb, 0.08);
    case 'high':
      return mixM3TonalColor(36, 39, 47, palette.accentRgb, 0.11);
    case 'highest':
      return mixM3TonalColor(45, 48, 58, palette.accentRgb, 0.14);
    case 'primaryContainer': {
      const parts = palette.accentRgb.split(',').map(p => Number(p.trim()));
      const ar = Number.isFinite(parts[0]) ? parts[0] : 120;
      const ag = Number.isFinite(parts[1]) ? parts[1] : 120;
      const ab = Number.isFinite(parts[2]) ? parts[2] : 140;
      const lum = 0.299 * ar + 0.587 * ag + 0.114 * ab;
      const weight = lum > 190 ? 0.30 : lum > 150 ? 0.38 : 0.44;
      return mixM3TonalColor(18, 20, 24, palette.accentRgb, weight);
    }
  }
}

export function getScreenBg(palette: ThemePalette, skin: UiSkinTokens): string {
  if (skin.screenBg) return skin.screenBg;
  if (skin.id === 'material') return getM3TonalContainer(palette, 'canvas');
  return palette.bgDark;
}

export function getSurfaceBg(palette: ThemePalette, skin: UiSkinTokens): string {
  if (skin.surfaceBg) return skin.surfaceBg;
  if (skin.id === 'material') return getM3TonalContainer(palette, 'container');
  return skin.surfaceMode === 'tonal' ? palette.bgSurfaceSubtle : palette.bgSurface;
}

export function getSubtleSurfaceBg(palette: ThemePalette, skin: UiSkinTokens): string {
  if (skin.surfaceSubtleBg) return skin.surfaceSubtleBg;
  if (skin.id === 'material') return getM3TonalContainer(palette, 'high');
  return palette.bgSurfaceSubtle;
}

function applyCustomCssBlock(block?: ParsedCssBlock): ViewStyle {
  if (!block) return {};
  return {
    ...(block.backgroundColor !== undefined ? { backgroundColor: block.backgroundColor } : {}),
    ...(block.borderColor !== undefined ? { borderColor: block.borderColor } : {}),
    ...(block.borderWidth !== undefined ? { borderWidth: block.borderWidth } : {}),
    ...(block.borderRadius !== undefined ? { borderRadius: block.borderRadius } : {}),
    ...(block.opacity !== undefined ? { opacity: block.opacity } : {}),
    ...(block.boxShadow !== undefined ? ({ boxShadow: block.boxShadow } as ViewStyle) : {}),
  };
}

/**
 * Resolves symmetric or asymmetric card corner radii from `skin.cardCornerRadii` or `skin.cardRadius`.
 */
export function getCardCornerRadiiStyle(skin: UiSkinTokens, maxRadius?: number): ViewStyle {
  const clamp = (r: number) => (maxRadius !== undefined ? Math.min(maxRadius, r) : r);
  if (skin.cardCornerRadii) {
    return {
      borderTopLeftRadius: clamp(skin.cardCornerRadii[0]),
      borderTopRightRadius: clamp(skin.cardCornerRadii[1]),
      borderBottomRightRadius: clamp(skin.cardCornerRadii[2]),
      borderBottomLeftRadius: clamp(skin.cardCornerRadii[3]),
    };
  }
  return { borderRadius: clamp(skin.cardRadius) };
}

function getNeoBrutalEdgeColor(
  skin: UiSkinTokens,
  palette?: ThemePalette,
  kind: 'border' | 'shadow' = 'border'
): string {
  const so = skin.surfaceOverrides;
  const override = kind === 'shadow' ? so?.cardShadowColor : so?.cardBorderColor;
  if (override) return override;
  if (!palette) return '#000000';
  const surfaceIsLight = isLightColor(getSurfaceBg(palette, skin));
  return surfaceIsLight ? '#000000' : palette.accent;
}

/**
 * Cross-platform frame shadow helper (uses `boxShadow` on RN 0.76+ / Android + iOS shadow props)
 * so hard-offset styles like `neo_brutal` and custom `cardShadow*` overrides render identically on Android.
 */
export function getFrameShadowStyle(skin: UiSkinTokens, scale = 1, palette?: ThemePalette): ViewStyle {
  const so = skin.surfaceOverrides;
  const frameStyle = so?.cardFrameStyle;
  const hasExplicitShadow =
    so?.cardShadowColor !== undefined ||
    so?.cardShadowOffsetX !== undefined ||
    so?.cardShadowOffsetY !== undefined ||
    so?.cardShadowOpacity !== undefined ||
    so?.cardShadowRadius !== undefined ||
    so?.cardElevation !== undefined;

  let defaultOx = 0;
  let defaultOy = 4;
  let defaultOpacity = 0.45;
  let defaultRadius = 10;
  let defaultElevation = 6;
  let hasPresetShadow = false;

  if (frameStyle === 'neo_brutal') {
    defaultOx = Math.max(2, Math.round(4 * scale));
    defaultOy = Math.max(2, Math.round(4 * scale));
    defaultOpacity = 1;
    defaultRadius = 0;
    defaultElevation = 0;
    hasPresetShadow = true;
  } else if (frameStyle === 'mac_classic' || frameStyle === 'win95_bevel') {
    defaultOx = Math.max(1, Math.round(2 * scale));
    defaultOy = Math.max(1, Math.round(2 * scale));
    defaultOpacity = frameStyle === 'mac_classic' ? 0.85 : 0.45;
    defaultRadius = 0;
    defaultElevation = 0;
    hasPresetShadow = true;
  } else if (frameStyle === 'neumorphic') {
    defaultOx = Math.max(2, Math.round(6 * scale));
    defaultOy = Math.max(2, Math.round(6 * scale));
    defaultOpacity = 0.48;
    defaultRadius = Math.max(4, Math.round(14 * scale));
    defaultElevation = Math.max(2, Math.round(8 * scale));
    hasPresetShadow = true;
  }

  if (!hasPresetShadow && !hasExplicitShadow) return {};

  const color =
    so?.cardShadowColor ??
    (frameStyle === 'neo_brutal' && palette
      ? getNeoBrutalEdgeColor(skin, palette, 'shadow')
      : '#000000');
  const ox = so?.cardShadowOffsetX !== undefined ? Math.round(so.cardShadowOffsetX * scale) : defaultOx;
  const oy = so?.cardShadowOffsetY !== undefined ? Math.round(so.cardShadowOffsetY * scale) : defaultOy;
  const opacity = so?.cardShadowOpacity ?? defaultOpacity;
  const radius = so?.cardShadowRadius !== undefined ? Math.round(so.cardShadowRadius * scale) : defaultRadius;
  const elevation = so?.cardElevation !== undefined ? so.cardElevation : defaultElevation;

  return {
    shadowColor: color,
    shadowOffset: { width: ox, height: oy },
    shadowOpacity: opacity,
    shadowRadius: radius,
    elevation,
    ...(radius === 0 || hasExplicitShadow
      ? ({ boxShadow: `${ox}px ${oy}px ${radius}px ${color}` } as ViewStyle)
      : null),
  };
}

export function getCardSurfaceStyle(palette: ThemePalette, skin: UiSkinTokens): ViewStyle {
  const backgroundColor = getSurfaceBg(palette, skin);
  const surfaceIsLight = isLightColor(backgroundColor);
  const borderColor =
    skin.cardBorderAccentMix > 0
      ? `rgba(${palette.accentRgb}, ${skin.cardBorderAccentMix})`
      : surfaceIsLight
        ? 'rgba(15, 23, 42, 0.14)'
        : skin.id === 'ios'
          ? 'rgba(255, 255, 255, 0.22)'
          : 'rgba(255, 255, 255, 0.08)';
  const radiiStyle: ViewStyle = getCardCornerRadiiStyle(skin);

  const frameStyle = skin.surfaceOverrides?.cardFrameStyle;
  let frameOverrides: ViewStyle;

  if (frameStyle && frameStyle !== 'default') {
    switch (frameStyle) {
      case 'flat':
        frameOverrides = {
          borderWidth: skin.cardBorderWidth,
          borderColor: skin.cardBorderWidth > 0 ? borderColor : 'transparent',
        };
        break;
      case 'keycap':
        frameOverrides = {
          borderWidth: skin.cardBorderWidth || 1.25,
          borderColor: borderColor,
          borderTopColor: 'rgba(255, 255, 255, 0.17)',
          borderBottomWidth: skin.surfaceOverrides?.keycapLipWidth ?? 3.5,
          borderBottomColor: 'rgba(0, 0, 0, 0.52)',
        };
        break;
      case 'glass_rim':
        frameOverrides = {
          borderWidth: skin.cardBorderWidth || 1,
          borderColor: 'rgba(255, 255, 255, 0.22)',
          borderTopColor: `rgba(255, 255, 255, ${skin.surfaceOverrides?.specularRimOpacity ?? 0.46})`,
          borderBottomColor: 'rgba(0, 0, 0, 0.42)',
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.48,
          shadowRadius: 20,
          elevation: 8,
        };
        break;
      case 'neon_frame':
        frameOverrides = {
          borderWidth: skin.cardBorderWidth || 1.25,
          borderColor: `rgba(${palette.accentRgb}, ${Math.max(0.35, skin.cardBorderAccentMix)})`,
        };
        break;
      case 'accent_left':
        frameOverrides = {
          borderWidth: skin.cardBorderWidth || 1,
          borderColor: 'rgba(255, 255, 255, 0.10)',
          borderLeftWidth: 3.5,
          borderLeftColor: palette.accent,
        };
        break;
      case 'hud_dual_edge':
        frameOverrides = {
          borderWidth: 1,
          borderColor: `rgba(${palette.accentRgb}, 0.22)`,
          borderTopWidth: Math.max(1.5, skin.cardBorderWidth || 1.5),
          borderTopColor: `rgba(${palette.accentRgb}, 0.78)`,
          borderBottomWidth: Math.max(1.5, skin.cardBorderWidth || 1.5),
          borderBottomColor: `rgba(${palette.accentRgb}, 0.48)`,
        };
        break;
      case 'neo_brutal':
        frameOverrides = {
          borderWidth: skin.cardBorderWidth || 2.5,
          borderColor: getNeoBrutalEdgeColor(skin, palette, 'border'),
          borderRightWidth: Math.max(3, (skin.cardBorderWidth || 2.5) + 1.5),
          borderBottomWidth: Math.max(3, (skin.cardBorderWidth || 2.5) + 1.5),
          shadowColor: getNeoBrutalEdgeColor(skin, palette, 'shadow'),
          shadowOffset: { width: 4, height: 4 },
          shadowOpacity: 1,
          shadowRadius: 0,
          elevation: 6,
        };
        break;
      case 'win95_bevel':
        frameOverrides = {
          borderWidth: skin.cardBorderWidth || 2,
          borderTopColor: 'rgba(255, 255, 255, 0.85)',
          borderLeftColor: 'rgba(255, 255, 255, 0.85)',
          borderRightColor: 'rgba(0, 0, 0, 0.72)',
          borderBottomColor: 'rgba(0, 0, 0, 0.72)',
          shadowColor: '#000000',
          shadowOffset: { width: 2, height: 2 },
          shadowOpacity: 0.45,
          shadowRadius: 0,
          elevation: 4,
        };
        break;
      case 'mac_classic':
        frameOverrides = {
          borderWidth: skin.cardBorderWidth || 1.5,
          borderColor: skin.surfaceOverrides?.cardBorderColor || 'rgba(255, 255, 255, 0.25)',
          borderTopColor: 'rgba(255, 255, 255, 0.45)',
          borderLeftColor: 'rgba(255, 255, 255, 0.35)',
          shadowColor: skin.surfaceOverrides?.cardShadowColor || '#000000',
          shadowOffset: { width: 2, height: 2 },
          shadowOpacity: 0.85,
          shadowRadius: 0,
          elevation: 4,
        };
        break;
      case 'neumorphic':
        frameOverrides = {
          borderWidth: 1,
          borderColor: 'rgba(255, 255, 255, 0.06)',
          borderTopColor: 'rgba(255, 255, 255, 0.14)',
          borderLeftColor: 'rgba(255, 255, 255, 0.10)',
          shadowColor: skin.surfaceOverrides?.cardShadowColor || '#000000',
          shadowOffset: { width: 6, height: 6 },
          shadowOpacity: 0.48,
          shadowRadius: 14,
          elevation: 8,
        };
        break;
    }
  } else {
    frameOverrides = {
      borderWidth: skin.cardBorderWidth,
      borderColor: skin.cardBorderWidth > 0 ? borderColor : 'transparent',
      ...(skin.id === 'bento'
        ? {
          borderWidth: skin.cardBorderWidth || 1.25,
          borderColor: skin.cardBorderAccentMix > 0 ? borderColor : 'rgba(255, 255, 255, 0.11)',
          borderTopColor: 'rgba(255, 255, 255, 0.17)',
          borderBottomWidth: skin.surfaceOverrides?.keycapLipWidth ?? 3.5,
          borderBottomColor: 'rgba(0, 0, 0, 0.52)',
        }
        : {}),
      ...(skin.id === 'ios'
        ? {
          borderTopColor: `rgba(255, 255, 255, ${skin.surfaceOverrides?.specularRimOpacity ?? 0.46})`,
          borderBottomColor: 'rgba(0, 0, 0, 0.42)',
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.48,
          shadowRadius: 20,
          elevation: 8,
        }
        : {}),
    };
  }

  const so = skin.surfaceOverrides;

  return {
    ...radiiStyle,
    ...frameOverrides,
    ...(so?.cardBorderColor ? { borderColor: so.cardBorderColor } : {}),
    backgroundColor,
    ...(skin.cardGlowOpacity > 0
      ? {
        shadowColor: palette.accent,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: skin.cardGlowOpacity,
        shadowRadius: skin.cardGlowRadius,
        elevation: 6,
      }
      : {}),
    ...getFrameShadowStyle(skin, 1, palette),
    ...applyCustomCssBlock(skin.parsedCustomCss?.card),
  };
}

/**
 * Theme-aware surface styling for buttons (honoring `skin.buttonRadius`, borders, and frame shadows).
 */
export function getButtonSurfaceStyle(
  palette: ThemePalette,
  skin: UiSkinTokens,
  active = false
): ViewStyle {
  const bg = active ? palette.accent : getSubtleSurfaceBg(palette, skin);
  const isLight = isLightColor(getSurfaceBg(palette, skin));
  const subtleBorder = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.12)';
  const frameStyle = skin.surfaceOverrides?.cardFrameStyle;
  let baseStyle: ViewStyle;

  if (frameStyle === 'neo_brutal') {
    baseStyle = {
      borderRadius: skin.buttonRadius,
      backgroundColor: bg,
      borderWidth: Math.max(1.5, skin.cardBorderWidth ? skin.cardBorderWidth - 0.5 : 2),
      borderColor: getNeoBrutalEdgeColor(skin, palette, 'border'),
      ...getFrameShadowStyle(skin, 0.5, palette),
    };
  } else if (frameStyle === 'win95_bevel') {
    baseStyle = {
      borderRadius: skin.buttonRadius,
      backgroundColor: bg,
      borderWidth: 1.5,
      borderTopColor: 'rgba(255, 255, 255, 0.85)',
      borderLeftColor: 'rgba(255, 255, 255, 0.85)',
      borderRightColor: 'rgba(0, 0, 0, 0.72)',
      borderBottomColor: 'rgba(0, 0, 0, 0.72)',
    };
  } else if (frameStyle === 'mac_classic') {
    baseStyle = {
      borderRadius: skin.buttonRadius,
      backgroundColor: bg,
      borderWidth: 1.25,
      borderColor: skin.surfaceOverrides?.cardBorderColor || subtleBorder,
      ...getFrameShadowStyle(skin, 0.5, palette),
    };
  } else {
    baseStyle = {
      borderRadius: skin.buttonRadius,
      backgroundColor: bg,
      borderWidth: skin.id === 'material' ? 0 : 1,
      borderColor: active ? palette.accent : subtleBorder,
      ...getFrameShadowStyle(skin, 0.5, palette),
    };
  }

  return {
    ...baseStyle,
    ...applyCustomCssBlock(skin.parsedCustomCss?.button),
  };
}

/**
 * Theme-aware surface styling for chips, tags, and segmented pills (`skin.pillRadius` + frame style).
 */
export function getPillSurfaceStyle(
  palette: ThemePalette,
  skin: UiSkinTokens,
  active = false
): ViewStyle {
  const bg = active ? palette.accent : getSubtleSurfaceBg(palette, skin);
  const isLight = isLightColor(getSurfaceBg(palette, skin));
  const subtleBorder = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.12)';
  const frameStyle = skin.surfaceOverrides?.cardFrameStyle;

  if (frameStyle === 'neo_brutal') {
    return {
      borderRadius: skin.pillRadius,
      backgroundColor: bg,
      borderWidth: 1.5,
      borderColor: getNeoBrutalEdgeColor(skin, palette, 'border'),
    };
  }

  if (frameStyle === 'win95_bevel') {
    return {
      borderRadius: skin.pillRadius,
      backgroundColor: bg,
      borderWidth: 1.25,
      borderTopColor: active ? 'rgba(0, 0, 0, 0.6)' : 'rgba(255, 255, 255, 0.8)',
      borderLeftColor: active ? 'rgba(0, 0, 0, 0.6)' : 'rgba(255, 255, 255, 0.8)',
      borderRightColor: active ? 'rgba(255, 255, 255, 0.7)' : 'rgba(0, 0, 0, 0.65)',
      borderBottomColor: active ? 'rgba(255, 255, 255, 0.7)' : 'rgba(0, 0, 0, 0.65)',
    };
  }

  return {
    borderRadius: skin.pillRadius,
    backgroundColor: bg,
    borderWidth: skin.id === 'material' ? 0 : 1,
    borderColor: active ? palette.accent : subtleBorder,
  };
}

/**
 * Theme-aware surface styling for text inputs and search bars (`skin.inputRadius` + frame style).
 */
export function getInputSurfaceStyle(palette: ThemePalette, skin: UiSkinTokens): ViewStyle {
  const bg = getSubtleSurfaceBg(palette, skin);
  const isLight = isLightColor(getSurfaceBg(palette, skin));
  const subtleBorder = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.12)';
  const frameStyle = skin.surfaceOverrides?.cardFrameStyle;

  const customInputCss = applyCustomCssBlock(skin.parsedCustomCss?.input);

  if (frameStyle === 'neo_brutal') {
    return {
      borderRadius: skin.inputRadius,
      backgroundColor: bg,
      borderWidth: Math.max(2, skin.cardBorderWidth || 2),
      borderColor: getNeoBrutalEdgeColor(skin, palette, 'border'),
      ...getFrameShadowStyle(skin, 0.75, palette),
      ...customInputCss,
    };
  }

  if (frameStyle === 'win95_bevel') {
    return {
      borderRadius: skin.inputRadius,
      backgroundColor: bg,
      borderWidth: 1.5,
      borderTopColor: 'rgba(0, 0, 0, 0.72)',
      borderLeftColor: 'rgba(0, 0, 0, 0.72)',
      borderRightColor: 'rgba(255, 255, 255, 0.85)',
      borderBottomColor: 'rgba(255, 255, 255, 0.85)',
      ...customInputCss,
    };
  }

  return {
    borderRadius: skin.inputRadius,
    backgroundColor: bg,
    borderWidth: skin.id === 'material' ? 0 : 1,
    borderColor: skin.surfaceOverrides?.cardBorderColor || subtleBorder,
    ...getFrameShadowStyle(skin, 0.75, palette),
    ...customInputCss,
  };
}

export function getBubbleSurfaceStyle(
  palette: ThemePalette,
  skin: UiSkinTokens,
  isUser: boolean
): ViewStyle {
  const baseRadius = skin.bubbleRadius;
  const tailRadius = skin.bubbleTailRadius;

  const cornerRadii: ViewStyle = isUser
    ? {
      borderTopLeftRadius: baseRadius,
      borderTopRightRadius: baseRadius,
      borderBottomLeftRadius: baseRadius,
      borderBottomRightRadius: tailRadius,
    }
    : {
      borderTopLeftRadius: baseRadius,
      borderTopRightRadius: baseRadius,
      borderBottomRightRadius: baseRadius,
      borderBottomLeftRadius: tailRadius,
    };

  const borderColor =
    skin.id === 'ios'
      ? isUser
        ? `rgba(${palette.accentRgb}, 0.52)`
        : 'rgba(255, 255, 255, 0.22)'
      : isUser
        ? `rgba(${palette.accentRgb}, ${skin.id === 'janitor' ? 0.35 : 0.25})`
        : skin.cardBorderAccentMix > 0
          ? `rgba(${palette.accentRgb}, ${Math.max(0.18, skin.cardBorderAccentMix * 0.6)})`
          : 'rgba(255, 255, 255, 0.08)';

  const backgroundOverride: ViewStyle =
    skin.id === 'janitor'
      ? {
        backgroundColor: isUser ? 'rgba(38, 34, 52, 0.56)' : 'rgba(22, 22, 26, 0.58)',
        borderTopColor: 'rgba(255, 255, 255, 0.22)',
        ...(Platform.OS === 'web'
          ? ({ backdropFilter: 'blur(16px) saturate(150%)' } as any)
          : null),
      }
      : skin.id === 'material'
        ? {
          backgroundColor: isUser
            ? getM3TonalContainer(palette, 'primaryContainer')
            : getM3TonalContainer(palette, 'high'),
        }
        : skin.id === 'ios'
          ? {
            backgroundColor: isUser ? `rgba(${palette.accentRgb}, 0.26)` : 'rgba(20, 22, 32, 0.52)',
            borderTopColor: 'rgba(255, 255, 255, 0.48)',
            borderBottomColor: isUser ? 'rgba(0, 0, 0, 0.28)' : 'rgba(0, 0, 0, 0.36)',
            shadowColor: '#000000',
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: isUser ? 0.32 : 0.34,
            shadowRadius: 12,
            elevation: 4,
          }
          : skin.id === 'bento'
            ? {
              backgroundColor: isUser
                ? mixM3TonalColor(16, 18, 26, palette.accentRgb, 0.26)
                : palette.bgSurface,
              borderWidth: 1.25,
              borderColor: isUser
                ? `rgba(${palette.accentRgb}, 0.55)`
                : 'rgba(255, 255, 255, 0.11)',
              borderBottomWidth: 3,
              borderBottomColor: isUser
                ? `rgba(${palette.accentRgb}, 0.72)`
                : 'rgba(0, 0, 0, 0.55)',
            }
            : {};

  const paletteBubbleBg = isUser ? palette.userBubbleBg : palette.aiBubbleBg;
  const customBubbleBg =
    paletteBubbleBg ||
    (isUser ? skin.surfaceOverrides?.userBubbleBg : skin.surfaceOverrides?.aiBubbleBg);

  const so = skin.surfaceOverrides;
  const frameStyle = so?.cardFrameStyle;
  const frameBubbleStyle: ViewStyle =
    frameStyle === 'neo_brutal'
      ? {
        borderWidth: Math.max(2, skin.bubbleBorderWidth || 2),
        borderColor: getNeoBrutalEdgeColor(skin, palette, 'border'),
        ...getFrameShadowStyle(skin, 0.75, palette),
      }
      : frameStyle === 'win95_bevel'
        ? {
          borderWidth: 2,
          borderTopColor: 'rgba(255, 255, 255, 0.85)',
          borderLeftColor: 'rgba(255, 255, 255, 0.85)',
          borderRightColor: 'rgba(0, 0, 0, 0.72)',
          borderBottomColor: 'rgba(0, 0, 0, 0.72)',
        }
        : frameStyle === 'mac_classic'
          ? {
            borderWidth: 1.5,
            borderColor: so?.cardBorderColor || 'rgba(255, 255, 255, 0.25)',
            ...getFrameShadowStyle(skin, 0.5, palette),
          }
          : frameStyle === 'neumorphic'
            ? {
              borderWidth: 1,
              borderTopColor: 'rgba(255, 255, 255, 0.14)',
              borderLeftColor: 'rgba(255, 255, 255, 0.10)',
              ...getFrameShadowStyle(skin, 0.75, palette),
            }
            : getFrameShadowStyle(skin, 0.75, palette);

  return {
    ...cornerRadii,
    borderWidth: skin.bubbleBorderWidth,
    borderColor: skin.bubbleBorderWidth > 0 ? borderColor : 'transparent',
    ...backgroundOverride,
    ...frameBubbleStyle,
    ...(customBubbleBg ? { backgroundColor: customBubbleBg } : null),
    ...applyCustomCssBlock(skin.parsedCustomCss?.bubble),
  };
}
