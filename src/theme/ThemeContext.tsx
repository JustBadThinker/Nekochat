import React, { createContext, useContext, useEffect, useMemo } from 'react';
import {
  ThemePalette,
  THEME_PALETTES,
  ThemeContrastColors,
  applyThemePalette,
  getThemeContrastColors,
} from './colors';
import {
  UiSkinId,
  UiSkinTokens,
  UI_SKINS,
  resolvePaletteWithPack,
  resolveSkinWithPack,
} from './skins';
import type { NekoThemePack } from './themePackSchema';

interface ThemeContextValue {
  themeId: string;
  palette: ThemePalette;
  skinId: UiSkinId;
  skin: UiSkinTokens;
  activePack: NekoThemePack | null;
  isLight: boolean;
  contrast: ThemeContrastColors;
}

const DEFAULT_CONTRAST = getThemeContrastColors(THEME_PALETTES.midnight);

const ThemeContext = createContext<ThemeContextValue>({
  themeId: 'midnight',
  palette: THEME_PALETTES.midnight,
  skinId: 'bento',
  skin: UI_SKINS.bento,
  activePack: null,
  isLight: DEFAULT_CONTRAST.isLight,
  contrast: DEFAULT_CONTRAST,
});

export const ThemeProvider: React.FC<{
  themeId?: string;
  uiSkin?: UiSkinId | string;
  activeThemePack?: NekoThemePack | null;
  installedPalettes?: ThemePalette[];
  children: React.ReactNode;
}> = ({
  themeId = 'midnight',
  uiSkin = 'bento',
  activeThemePack = null,
  installedPalettes = [],
  children,
}) => {
  const resolvedPalette = useMemo(
    () => resolvePaletteWithPack(themeId, activeThemePack, installedPalettes),
    [themeId, activeThemePack, installedPalettes]
  );

  const resolvedSkin = useMemo(
    () => resolveSkinWithPack(uiSkin, activeThemePack, resolvedPalette.id),
    [uiSkin, activeThemePack, resolvedPalette.id]
  );

  useEffect(() => {
    applyThemePalette(resolvedPalette.id, resolvedPalette);
  }, [resolvedPalette]);

  const contrast = useMemo(
    () => getThemeContrastColors(resolvedPalette, resolvedSkin.surfaceBg),
    [resolvedPalette, resolvedSkin.surfaceBg]
  );

  const value = useMemo<ThemeContextValue>(() => ({
    themeId: resolvedPalette.id,
    palette: resolvedPalette,
    skinId: resolvedSkin.id,
    skin: resolvedSkin,
    activePack: activeThemePack || null,
    isLight: contrast.isLight,
    contrast,
  }), [resolvedPalette, resolvedSkin, activeThemePack, contrast]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = (): ThemeContextValue => useContext(ThemeContext);
