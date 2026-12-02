/**
 * ThemeStoreModal — Snappy in-app Theme Store backed by GitHub (`themes/index.json`).
 * Displays instant live UI previews (plus remote screenshots when provided),
 * category filtering, template motion specs, and 1-tap Install & Apply.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import {
  ArrowLeft,
  Check,
  Download,
  FolderOpen,
  Palette,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react-native';
import { BottomSheetModal, BottomSheetScrollView, BottomSheetGestureLock } from './BottomSheetModal';
import { AnimatedChevron, AnimatedCollapsible } from './SmoothTransition';
import { useTheme } from '../theme/ThemeContext';
import { getThemeContrastColors } from '../theme/colors';
import { getCardCornerRadiiStyle, getFrameShadowStyle } from '../theme/skins';
import { configureSkinLayoutAnimation, runTabFadeAnimation } from '../theme/animations';
import { compareSemver } from '../services/githubUpdateService';
import { NekoThemePack, ThemePackManifestItem, hexToRgbCsv } from '../theme/themePackSchema';
import {
  fetchRemotePackPreview,
  getCatalogSync,
  getInstalledThemePacksSync,
  getPreviewPackSync,
  hydrateInstalledThemePacks,
  installThemePack,
  installThemePackFromJson,
  refreshThemeCatalog,
  uninstallThemePack,
} from '../services/themeStoreService';

interface ThemeStoreModalProps {
  visible: boolean;
  activePackId?: string | null;
  activeThemeId?: string | null;
  onClose: () => void;
  onApplyPack: (pack: NekoThemePack, options?: { keepCurrentColors?: boolean }) => Promise<void> | void;
  onApplyColorScheme?: (pack: NekoThemePack, paletteId: string) => Promise<void> | void;
  onPackUninstalled?: (packId: string) => Promise<void> | void;
}

interface StoreColorSchemeEntry {
  key: string;
  paletteId: string;
  name: string;
  desc: string;
  accent: string;
  accentRgb: string;
  bgDark: string;
  bgSurface: string;
  bgSurfaceSubtle: string;
  userBubbleBg?: string;
  aiBubbleBg?: string;
  installed: boolean;
  packItem: ThemePackManifestItem;
}

const buildColorSchemesForItems = (
  items: ThemePackManifestItem[],
  installedSet: Set<string>
): StoreColorSchemeEntry[] => {
  const out: StoreColorSchemeEntry[] = [];
  for (const item of items) {
    const installed = installedSet.has(item.id);
    const previewPack = getPreviewPackSync(item.id);
    if (previewPack && previewPack.palettes.length > 0) {
      for (const pal of previewPack.palettes) {
        out.push({
          key: `${item.id}::${pal.id}`,
          paletteId: pal.id,
          name: pal.name,
          desc: pal.desc || item.description,
          accent: pal.accent,
          accentRgb: pal.accentRgb,
          bgDark: pal.bgDark,
          bgSurface: pal.bgSurface,
          bgSurfaceSubtle: pal.bgSurfaceSubtle,
          userBubbleBg: pal.userBubbleBg,
          aiBubbleBg: pal.aiBubbleBg,
          installed,
          packItem: item,
        });
      }
    } else if (item.previewSwatches.length >= 3) {
      const bgDark = item.previewSwatches[0] || '#0B0D12';
      const bgSurface = item.previewSwatches[1] || '#141822';
      const accent = item.previewSwatches[2] || '#D4FF00';
      out.push({
        key: `${item.id}::default`,
        paletteId: item.id,
        name: item.name,
        desc: item.description,
        accent,
        accentRgb: hexToRgbCsv(accent) || '212, 255, 0',
        bgDark,
        bgSurface,
        bgSurfaceSubtle: bgSurface,
        installed,
        packItem: item,
      });
    }
  }
  return out;
};

const FILTER_TAGS = ['All', 'Installed', 'Sci-Fi', 'Pastel', 'Neon', 'Minimal', 'Retro'] as const;
type FilterTag = (typeof FILTER_TAGS)[number];

const BASE_SKIN_LABELS: Record<string, string> = {
  bento: 'Neko Bento',
  ios: 'HIG Liquid Glass',
  material: 'Material 3',
  janitor: 'Classic',
};

const packToManifestItem = (pack: NekoThemePack): ThemePackManifestItem => {
  const pal = pack.palettes[0] || pack.palette;
  const previewSwatches = pal
    ? [pal.bgDark, pal.bgSurface, pal.accent, pal.accentMuted]
    : ['#0B0D12', '#141822', '#D4FF00'];
  return {
    id: pack.id,
    name: pack.name,
    author: pack.author || 'Local',
    version: pack.version || '1.0.0',
    description: pack.description || `Locally imported theme pack (${pack.baseSkin})`,
    badge: pack.badge || 'Local',
    baseSkin: pack.baseSkin,
    tags: pack.tags.length > 0 ? pack.tags : ['Custom'],
    ...(pack.previewImage ? { previewImage: pack.previewImage } : {}),
    previewSwatches,
    motionSummary: pack.animation?.mode === 'timing' ? 'Eased timing' : 'Custom spring',
    packUrl: '',
  };
};

const ThemeLivePreview: React.FC<{
  item: ThemePackManifestItem;
  packDetail: NekoThemePack | null;
  large?: boolean;
}> = ({ item, packDetail, large = false }) => {
  const [imgFailed, setImgFailed] = useState(false);

  const bgDark = packDetail?.palettes[0]?.bgDark || packDetail?.palette?.bgDark || item.previewSwatches[0] || '#0c0e14';
  const bgSurface = packDetail?.palettes[0]?.bgSurface || packDetail?.palette?.bgSurface || item.previewSwatches[1] || '#12151e';
  const accent = packDetail?.palettes[0]?.accent || packDetail?.palette?.accent || item.previewSwatches[2] || '#D4FF00';
  const accentMuted = packDetail?.palettes[0]?.accentMuted || packDetail?.palette?.accentMuted || item.previewSwatches[3] || accent;
  const accentRgb = packDetail?.palettes[0]?.accentRgb || packDetail?.palette?.accentRgb || hexToRgbCsv(accent) || '212, 255, 0';
  const rgbaAccent = (alpha: number) => `rgba(${accentRgb}, ${alpha})`;
  const dockBg = packDetail?.palettes[0]?.dockBg || packDetail?.palette?.dockBg || bgSurface;
  const userBubbleBg =
    packDetail?.palettes[0]?.userBubbleBg || packDetail?.surfaces?.userBubbleBg || rgbaAccent(0.2);
  const aiBubbleBg =
    packDetail?.palettes[0]?.aiBubbleBg || packDetail?.surfaces?.aiBubbleBg || bgSurface;

  const cornerRadii = packDetail?.geometry?.cardCornerRadii;
  const cardRadius = Math.min(20, packDetail?.geometry?.cardRadius ?? 16);
  const bubbleRadius = Math.min(18, packDetail?.geometry?.bubbleRadius ?? 14);
  const tailRadius = Math.min(8, packDetail?.geometry?.bubbleTailRadius ?? 4);
  const buttonRadius = Math.min(999, packDetail?.geometry?.buttonRadius ?? 12);
  const dockCfg = packDetail?.dock;
  const dockShape = dockCfg?.shape ?? 'standard';
  const dockPlacement =
    dockCfg?.placement ??
    (dockShape === 'top_rounded'
      ? 'docked'
      : (packDetail?.geometry?.dockRadius ?? 18) > 0
        ? 'floating'
        : 'docked');
  const dockRadius = Math.min(22, dockCfg?.radius ?? packDetail?.geometry?.dockRadius ?? (dockPlacement === 'floating' ? 18 : 0));
  const dockCornerRadii = dockCfg?.cornerRadii;
  const previewDockCorners = dockCornerRadii
    ? {
      borderTopLeftRadius: Math.min(18, dockCornerRadii[0]),
      borderTopRightRadius: Math.min(18, dockCornerRadii[1]),
      borderBottomRightRadius: Math.min(18, dockCornerRadii[2]),
      borderBottomLeftRadius: Math.min(18, dockCornerRadii[3]),
    }
    : dockShape === 'top_rounded'
      ? {
        borderTopLeftRadius: Math.max(10, dockRadius),
        borderTopRightRadius: Math.max(10, dockRadius),
        borderBottomRightRadius: 0,
        borderBottomLeftRadius: 0,
      }
      : { borderRadius: dockRadius };
  const dockBorderColor = rgbaAccent(dockCfg?.borderAccentMix ?? 0.35);
  const cardLayout = packDetail?.layout?.cardLayout;
  const cardFrame = packDetail?.surfaces?.cardFrameStyle;
  const lipWidth =
    packDetail?.baseSkin === 'bento' && (!cardFrame || cardFrame === 'keycap')
      ? (packDetail?.surfaces?.keycapLipWidth ?? 3)
      : 1;

  const hasRemoteShot = Boolean(item.previewImage && !imgFailed);

  return (
    <View
      style={[
        styles.previewBox,
        {
          height: large ? 178 : 112,
          backgroundColor: bgDark,
          ...(cornerRadii
            ? {
              borderTopLeftRadius: Math.min(20, cornerRadii[0]),
              borderTopRightRadius: Math.min(20, cornerRadii[1]),
              borderBottomRightRadius: Math.min(20, cornerRadii[2]),
              borderBottomLeftRadius: Math.min(20, cornerRadii[3]),
            }
            : { borderRadius: Math.max(4, cardRadius) }),
          borderColor:
            packDetail?.surfaces?.cardBorderColor
              ? packDetail.surfaces.cardBorderColor
              : cardFrame === 'neo_brutal'
                ? '#000000'
                : cardFrame === 'neon_frame' || cardFrame === 'hud_dual_edge'
                  ? rgbaAccent(0.6)
                  : rgbaAccent(0.27),
          ...(cardFrame === 'hud_dual_edge'
            ? { borderTopWidth: 2, borderBottomWidth: 2, borderTopColor: accent, borderBottomColor: rgbaAccent(0.6) }
            : cardFrame === 'accent_left'
              ? { borderLeftWidth: 3.5, borderLeftColor: accent }
              : cardFrame === 'neo_brutal'
                ? {
                  borderWidth: 2,
                  borderRightWidth: 3.5,
                  borderBottomWidth: 3.5,
                  shadowColor: packDetail?.surfaces?.cardShadowColor || '#000000',
                  shadowOffset: { width: 3, height: 3 },
                  shadowOpacity: 1,
                  shadowRadius: 0,
                }
                : cardFrame === 'win95_bevel'
                  ? {
                    borderWidth: 2,
                    borderTopColor: 'rgba(255,255,255,0.85)',
                    borderLeftColor: 'rgba(255,255,255,0.85)',
                    borderRightColor: 'rgba(0,0,0,0.72)',
                    borderBottomColor: 'rgba(0,0,0,0.72)',
                  }
                  : cardFrame === 'mac_classic'
                    ? {
                      borderWidth: 1.5,
                      shadowColor: '#000000',
                      shadowOffset: { width: 2, height: 2 },
                      shadowOpacity: 0.85,
                      shadowRadius: 0,
                    }
                    : cardFrame === 'neumorphic'
                      ? {
                        shadowColor: packDetail?.surfaces?.cardShadowColor || '#000000',
                        shadowOffset: { width: 4, height: 4 },
                        shadowOpacity: 0.45,
                        shadowRadius: 10,
                      }
                      : null),
        },
      ]}
    >
      {/* Miniature Live NekoChat Preview */}
      <View style={styles.previewInner}>
        {/* Mini Header */}
        <View style={styles.previewMiniHeader}>
          <View style={[styles.previewAvatarDot, { backgroundColor: accent }]} />
          <View style={[styles.previewBar, { width: large ? 86 : 62, backgroundColor: bgSurface }]} />
          <View
            style={[
              styles.previewBadgePill,
              { backgroundColor: rgbaAccent(0.15), borderColor: rgbaAccent(0.4), borderRadius: buttonRadius },
            ]}
          >
            <Text style={[styles.previewBadgeText, { color: accent }]}>
              {cardLayout && cardLayout !== 'default' ? `${item.badge} • ${cardLayout}` : item.badge}
            </Text>
          </View>
        </View>

        {/* Mini Chat Bubbles */}
        <View style={styles.previewBubblesArea}>
          <View
            style={[
              styles.previewAiBubble,
              {
                backgroundColor: aiBubbleBg,
                borderTopLeftRadius: bubbleRadius,
                borderTopRightRadius: bubbleRadius,
                borderBottomRightRadius: bubbleRadius,
                borderBottomLeftRadius: tailRadius,
                borderColor: 'rgba(255,255,255,0.12)',
                borderBottomWidth: lipWidth,
                borderBottomColor: 'rgba(0,0,0,0.45)',
              },
            ]}
          >
            <View style={[styles.previewLine, { width: large ? '78%' : '70%', backgroundColor: 'rgba(255,255,255,0.72)' }]} />
            {large && (
              <View style={[styles.previewLine, { width: '48%', backgroundColor: 'rgba(255,255,255,0.38)', marginTop: 5 }]} />
            )}
          </View>

          <View
            style={[
              styles.previewUserBubble,
              {
                backgroundColor: userBubbleBg,
                borderTopLeftRadius: bubbleRadius,
                borderTopRightRadius: bubbleRadius,
                borderBottomLeftRadius: bubbleRadius,
                borderBottomRightRadius: tailRadius,
                borderColor: rgbaAccent(0.53),
              },
            ]}
          >
            <View style={[styles.previewLine, { width: large ? 104 : 74, backgroundColor: accent }]} />
          </View>
        </View>

        {/* Mini Dock / Composer */}
        {dockShape === 'split_pills' ? (
          <View
            style={{
              flexDirection: 'row',
              gap: 5,
              marginHorizontal: 8,
            }}
          >
            {[0, 1, 2, 3].map(idx => (
              <View
                key={idx}
                style={{
                  flex: 1,
                  height: 16,
                  backgroundColor: idx === 0 && dockCfg?.indicatorStyle === 'filled_block' ? accent : dockBg,
                  borderColor: idx === 0 ? accent : dockBorderColor,
                  borderWidth: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  ...previewDockCorners,
                }}
              >
                <View
                  style={[
                    styles.previewDockDot,
                    {
                      backgroundColor:
                        idx === 0
                          ? dockCfg?.indicatorStyle === 'filled_block'
                            ? '#06080D'
                            : accent
                          : 'rgba(255,255,255,0.28)',
                    },
                  ]}
                />
              </View>
            ))}
          </View>
        ) : (
          <View
            style={[
              styles.previewMiniDock,
              {
                backgroundColor: dockBg,
                ...previewDockCorners,
                borderColor: dockBorderColor,
                marginHorizontal: dockPlacement === 'floating' ? 10 : -10,
                marginBottom: dockPlacement === 'docked' ? -10 : 0,
                paddingBottom: dockPlacement === 'docked' ? 8 : 5,
              },
            ]}
          >
            <View
              style={[
                styles.previewDockPill,
                {
                  backgroundColor: accent,
                  borderRadius: dockCfg?.indicatorStyle === 'top_line' || dockCfg?.indicatorStyle === 'underline' ? 1 : buttonRadius,
                  height: dockCfg?.indicatorStyle === 'top_line' || dockCfg?.indicatorStyle === 'underline' ? 3 : 7,
                  ...(dockShape === 'notched' ? { transform: [{ translateY: -3 }] } : null),
                },
              ]}
            />
            <View style={[styles.previewDockDot, { backgroundColor: accentMuted }]} />
            <View style={[styles.previewDockDot, { backgroundColor: 'rgba(255,255,255,0.28)' }]} />
          </View>
        )}
      </View>

      {/* Remote Screenshot Overlay when provided by the theme pack */}
      {hasRemoteShot && (
        <Image
          source={{ uri: item.previewImage }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setImgFailed(true)}
        />
      )}
    </View>
  );
};

export const ThemeStoreModal: React.FC<ThemeStoreModalProps> = ({
  visible,
  activePackId,
  activeThemeId,
  onClose,
  onApplyPack,
  onApplyColorScheme,
  onPackUninstalled,
}) => {
  const { palette, skin, contrast } = useTheme();
  const [catalog, setCatalog] = useState<ThemePackManifestItem[]>(() => getCatalogSync());
  const [installedPacks, setInstalledPacks] = useState<NekoThemePack[]>(() =>
    getInstalledThemePacksSync()
  );
  const [expandedStorePackId, setExpandedStorePackId] = useState<string | null>(null);
  const [selectedFilter, setSelectedFilter] = useState<FilterTag>('All');
  const [selectedItem, setSelectedItem] = useState<ThemePackManifestItem | null>(null);
  const [remoteDetailPack, setRemoteDetailPack] = useState<NekoThemePack | null>(null);
  const [showImportBox, setShowImportBox] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const viewFadeAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible) return;
    setSelectedItem(null);
    setRemoteDetailPack(null);
    setShowImportBox(false);
    setNotice(null);
    let cancelled = false;

    const syncCatalog = async () => {
      await hydrateInstalledThemePacks();
      if (cancelled) return;
      setInstalledPacks(getInstalledThemePacksSync());
      setCatalog(getCatalogSync());
      setRefreshing(true);
      const res = await refreshThemeCatalog();
      if (cancelled) return;
      setCatalog(res.items);
      setRefreshing(false);
    };

    void syncCatalog();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useEffect(() => {
    runTabFadeAnimation(viewFadeAnim, skin.animation, 0.25);
    setRemoteDetailPack(null);
    if (!selectedItem || !selectedItem.packUrl || getPreviewPackSync(selectedItem.id)) return;
    let cancelled = false;
    fetchRemotePackPreview(selectedItem)
      .then(fetched => {
        if (!cancelled && fetched) setRemoteDetailPack(fetched);
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [selectedItem, viewFadeAnim, skin.animation]);

  const installedSet = useMemo(() => new Set(installedPacks.map(p => p.id)), [installedPacks]);

  const combinedCatalog = useMemo(() => {
    const existingIds = new Set(catalog.map(c => c.id));
    const localOnly = installedPacks
      .filter(p => !existingIds.has(p.id))
      .map(packToManifestItem);
    return [...localOnly, ...catalog];
  }, [catalog, installedPacks]);

  const filteredCatalog = useMemo(() => {
    if (selectedFilter === 'All') return combinedCatalog;
    if (selectedFilter === 'Installed') {
      return combinedCatalog.filter(item => installedSet.has(item.id));
    }
    const target = selectedFilter.toLowerCase();
    return combinedCatalog.filter(item => item.tags.some(t => t.toLowerCase() === target));
  }, [combinedCatalog, selectedFilter, installedSet]);

  const installedItems = useMemo(
    () => filteredCatalog.filter(item => installedSet.has(item.id)),
    [filteredCatalog, installedSet]
  );

  const exploreItems = useMemo(
    () => filteredCatalog.filter(item => !installedSet.has(item.id)),
    [filteredCatalog, installedSet]
  );

  const palettesByPackId = useMemo(() => {
    const map = new Map<string, StoreColorSchemeEntry[]>();
    for (const entry of buildColorSchemesForItems(combinedCatalog, installedSet)) {
      const existing = map.get(entry.packItem.id);
      if (existing) {
        existing.push(entry);
      } else {
        map.set(entry.packItem.id, [entry]);
      }
    }
    return map;
  }, [combinedCatalog, installedSet]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setNotice(null);
    const res = await refreshThemeCatalog();
    setCatalog(res.items);
    setRefreshing(false);
    if (!res.fromNetwork && res.error) {
      setNotice(`Showing cached catalog (${res.error}).`);
    } else {
      setNotice(`Catalog synced (${res.items.length} themes).`);
    }
  };

  const handleInstallOrApply = async (
    item: ThemePackManifestItem,
    applyAfter: boolean,
    keepCurrentColors = false,
    forceDownload = false
  ) => {
    setBusyPackId(item.id);
    setNotice(null);
    try {
      const existing = getInstalledThemePacksSync().find(p => p.id === item.id);
      const needsUpdate = existing ? compareSemver(item.version, existing.version) > 0 : false;
      const pack = (!existing || needsUpdate || forceDownload)
        ? await installThemePack(item)
        : existing;
      setInstalledPacks(getInstalledThemePacksSync());
      if (applyAfter) {
        configureSkinLayoutAnimation(skin.animation, 'theme');
        await onApplyPack(pack, { keepCurrentColors });
        setNotice(
          keepCurrentColors
            ? `${pack.name} skin applied (keeping your current color scheme).`
            : `${pack.name} applied.`
        );
      } else {
        setNotice(needsUpdate ? `${pack.name} updated to v${pack.version}.` : `${pack.name} installed.`);
      }
    } catch (err: any) {
      setNotice(err?.message || 'Failed to install theme pack.');
    } finally {
      setBusyPackId(null);
    }
  };

  const handleInstallOrApplyColorScheme = async (
    packItem: ThemePackManifestItem,
    paletteId: string
  ) => {
    const busyKey = `color:${paletteId}`;
    setBusyPackId(busyKey);
    setNotice(null);
    try {
      const existing = getInstalledThemePacksSync().find(p => p.id === packItem.id);
      const needsUpdate = existing ? compareSemver(packItem.version, existing.version) > 0 : false;
      const pack = (!existing || needsUpdate)
        ? await installThemePack(packItem)
        : existing;
      setInstalledPacks(getInstalledThemePacksSync());

      const matchedPalette =
        pack.palettes.find(p => p.id === paletteId) ||
        pack.palettes.find(p => p.id === pack.defaultPaletteId) ||
        pack.palettes[0];
      const resolvedId = matchedPalette?.id || pack.defaultPaletteId || paletteId;
      const resolvedName = matchedPalette?.name || pack.name;

      if (onApplyColorScheme) {
        configureSkinLayoutAnimation(skin.animation, 'theme');
        await onApplyColorScheme(pack, resolvedId);
        setNotice(`${resolvedName} color scheme applied (keeping your current UI skin).`);
      } else {
        configureSkinLayoutAnimation(skin.animation, 'theme');
        await onApplyPack(pack, { keepCurrentColors: false });
        setNotice(`${resolvedName} applied.`);
      }
    } catch (err: any) {
      setNotice(err?.message || 'Failed to apply color scheme.');
    } finally {
      setBusyPackId(null);
    }
  };

  const handleUninstall = async (item: ThemePackManifestItem) => {
    setBusyPackId(item.id);
    try {
      await uninstallThemePack(item.id);
      setInstalledPacks(getInstalledThemePacksSync());
      await onPackUninstalled?.(item.id);
      if (selectedItem?.id === item.id && !item.packUrl) {
        setSelectedItem(null);
      }
      setNotice(`${item.name} uninstalled.`);
    } catch (err: any) {
      setNotice(err?.message || 'Failed to uninstall theme pack.');
    } finally {
      setBusyPackId(null);
    }
  };

  const handleImportPackJson = async () => {
    setBusyPackId('__import__');
    setNotice(null);
    try {
      const pack = await installThemePackFromJson(importJsonText);
      setInstalledPacks(getInstalledThemePacksSync());
      await onApplyPack(pack, { keepCurrentColors: false });
      setImportJsonText('');
      setShowImportBox(false);
      setNotice(`Imported & applied ${pack.name} (v${pack.version}).`);
    } catch (err: any) {
      setNotice(err?.message || 'Invalid theme pack JSON/JSONC.');
    } finally {
      setBusyPackId(null);
    }
  };

  const handlePickThemeFile = async () => {
    setNotice(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets || !res.assets[0]) return;
      const asset = res.assets[0];
      setBusyPackId('__import__');

      let content = '';
      if (Platform.OS === 'web') {
        content = asset.file
          ? await asset.file.text()
          : asset.uri
            ? await (await fetch(asset.uri)).text()
            : '';
      } else if (asset.uri) {
        content = await FileSystem.readAsStringAsync(asset.uri, {
          encoding: FileSystem.EncodingType.UTF8,
        });
      }

      if (!content.trim()) {
        setNotice('Selected file is empty.');
        return;
      }
      if (content.length > 512 * 1024) {
        setNotice('Theme file is too large (max 512 KB).');
        return;
      }

      setImportJsonText(content);
      const pack = await installThemePackFromJson(content);
      setInstalledPacks(getInstalledThemePacksSync());
      await onApplyPack(pack, { keepCurrentColors: false });
      setImportJsonText('');
      setShowImportBox(false);
      setNotice(`Imported "${asset.name || pack.name}" & applied v${pack.version}.`);
    } catch (err: any) {
      setNotice(err?.message || 'Could not import theme file.');
    } finally {
      setBusyPackId(null);
    }
  };

  const detailPack = selectedItem ? (getPreviewPackSync(selectedItem.id) || remoteDetailPack) : null;
  const installedDetailPack = selectedItem
    ? installedPacks.find(p => p.id === selectedItem.id)
    : undefined;
  const isDetailInstalled = Boolean(installedDetailPack);
  const isDetailUpdateAvailable = Boolean(
    selectedItem &&
    selectedItem.packUrl &&
    installedDetailPack &&
    compareSemver(selectedItem.version, installedDetailPack.version) > 0
  );
  const isDetailActive = selectedItem ? activePackId === selectedItem.id : false;

  const renderSectionDivider = (label: string, count: number) => (
    <View style={styles.sectionDividerRow}>
      <Text style={[styles.sectionDividerLabel, { color: contrast.textMuted }]}>{label}</Text>
      <View style={[styles.sectionDividerLine, { backgroundColor: contrast.borderSubtle }]} />
      <View style={[styles.sectionCountBadge, { backgroundColor: palette.bgSurfaceSubtle }]}>
        <Text style={[styles.sectionCountText, { color: contrast.textSecondary }]}>{count}</Text>
      </View>
    </View>
  );

  const renderThemeCard = (item: ThemePackManifestItem) => {
    const isInstalled = installedSet.has(item.id);
    const isActive = activePackId === item.id;
    const isBusy = busyPackId === item.id;
    const previewPack = getPreviewPackSync(item.id);
    const packColors = palettesByPackId.get(item.id) || [];
    const isColorsExpanded = expandedStorePackId === item.id;

    return (
      <View
        key={item.id}
        style={[
          styles.themeCard,
          {
            backgroundColor: palette.bgSurface,
            borderColor: isActive
              ? palette.accent
              : skin.surfaceOverrides?.cardBorderColor || contrast.borderSubtle,
          },
          getCardCornerRadiiStyle(skin),
          getFrameShadowStyle(skin, 0.75),
        ]}
      >
        <TouchableOpacity activeOpacity={0.85} onPress={() => setSelectedItem(item)}>
          <ThemeLivePreview item={item} packDetail={previewPack} />
        </TouchableOpacity>

        <View style={styles.cardBody}>
          <TouchableOpacity activeOpacity={0.85} onPress={() => setSelectedItem(item)}>
            <View style={styles.cardTitleRow}>
              <Text style={[styles.cardTitle, { color: contrast.textPrimary }]} numberOfLines={1}>
                {item.name}
              </Text>
              <View style={[styles.skinPill, { backgroundColor: palette.bgSurfaceSubtle }]}>
                <Text style={[styles.skinPillText, { color: contrast.textSecondary }]}>
                  {BASE_SKIN_LABELS[item.baseSkin] || item.baseSkin}
                </Text>
              </View>
            </View>

            <Text style={[styles.cardDesc, { color: contrast.textSecondary }]} numberOfLines={2}>
              {item.description}
            </Text>
          </TouchableOpacity>

          <View style={[styles.cardDivider, { backgroundColor: contrast.borderSubtle }]} />

          <View style={styles.cardFooterRow}>
            <View style={{ flex: 1 }}>
              <View style={styles.swatchesRow}>
                {item.previewSwatches.map((hex, i) => (
                  <View
                    key={`${item.id}-sw-${i}`}
                    style={[styles.swatchDot, { backgroundColor: hex }]}
                  />
                ))}
                <Text style={[styles.motionText, { color: contrast.textMuted }]} numberOfLines={1}>
                  {item.motionSummary}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              disabled={isBusy}
              onPress={() => {
                if (!isActive) {
                  void handleInstallOrApply(item, true);
                }
              }}
              activeOpacity={0.82}
              style={[
                styles.actionBtn,
                {
                  borderRadius: skin.buttonRadius,
                  backgroundColor: isActive
                    ? `rgba(${palette.accentRgb}, 0.18)`
                    : isInstalled
                      ? palette.bgSurfaceSubtle
                      : palette.accent,
                  borderColor: isActive ? palette.accent : 'transparent',
                  borderWidth: isActive ? 1 : 0,
                },
              ]}
            >
              {isBusy ? (
                <ActivityIndicator
                  size="small"
                  color={isInstalled ? palette.accent : contrast.onAccent}
                />
              ) : isActive ? (
                <>
                  <Check size={13} color={palette.accent} />
                  <Text style={[styles.actionBtnText, { color: palette.accent }]}>
                    Active
                  </Text>
                </>
              ) : isInstalled ? (
                <Text style={[styles.actionBtnText, { color: contrast.textPrimary }]}>Apply</Text>
              ) : (
                <>
                  <Download size={13} color={contrast.onAccent} />
                  <Text style={[styles.actionBtnText, { color: contrast.onAccent }]}>Install</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          {packColors.length > 0 && (() => {
            const visibleColors = packColors.slice(0, 6);
            const activeEntry = visibleColors.find(e => isActive && activeThemeId === e.paletteId);
            return (
            <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: contrast.borderSubtle }}>
              <TouchableOpacity
                onPress={() => {
                  configureSkinLayoutAnimation(skin.animation, 'collapsible');
                  setExpandedStorePackId(isColorsExpanded ? null : item.id);
                }}
                activeOpacity={0.8}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Palette size={13} color={contrast.accentText} />
                  <Text style={{ color: contrast.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    {activeEntry
                      ? `Supported Colors (${visibleColors.length}) · ${activeEntry.name}`
                      : `Supported Colors (${visibleColors.length})`}
                  </Text>
                </View>
                <AnimatedChevron expanded={isColorsExpanded} size={15} color={contrast.textSecondary} />
              </TouchableOpacity>

                <AnimatedCollapsible expanded={isColorsExpanded}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 10 }}>
                    {visibleColors.map(entry => {
                      const isColorActive = isActive && activeThemeId === entry.paletteId;
                      const isColorBusy =
                        busyPackId === `color:${entry.paletteId}` || busyPackId === entry.packItem.id;
                      const tileContrast = getThemeContrastColors(
                        {
                          bgDark: entry.bgDark,
                          bgSurface: entry.bgSurface,
                          accent: entry.accent,
                          accentMuted: entry.accent,
                        },
                        entry.bgSurface
                      );

                    return (
                      <TouchableOpacity
                        key={entry.key}
                        disabled={isColorBusy}
                        onPress={() => {
                          configureSkinLayoutAnimation(skin.animation, 'theme');
                          setExpandedStorePackId(item.id);
                          void handleInstallOrApplyColorScheme(item, entry.paletteId);
                        }}
                        activeOpacity={0.82}
                        accessibilityLabel={entry.name}
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 21,
                          padding: 2.5,
                          borderWidth: isColorActive ? 2 : 1.5,
                          borderColor: isColorActive ? entry.accent : tileContrast.borderSubtle,
                          position: 'relative',
                        }}
                      >
                          <View
                            style={{
                              width: '100%',
                              height: '100%',
                              borderRadius: 18,
                              overflow: 'hidden',
                            }}
                          >
                            <View style={{ height: '52%', width: '100%', backgroundColor: entry.bgSurface }} />
                            <View style={{ flex: 1, flexDirection: 'row' }}>
                              <View style={{ flex: 1, backgroundColor: entry.bgDark }} />
                              <View style={{ flex: 1, backgroundColor: entry.accent }} />
                            </View>
                          </View>
                          {isColorBusy ? (
                            <View
                              style={{
                                position: 'absolute',
                                inset: 0,
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: 'rgba(0,0,0,0.35)',
                                borderRadius: 21,
                              }}
                            >
                              <ActivityIndicator size="small" color={entry.accent} />
                            </View>
                          ) : isColorActive ? (
                            <View
                              style={{
                                position: 'absolute',
                                bottom: -2,
                                right: -2,
                                width: 16,
                                height: 16,
                                borderRadius: 8,
                                backgroundColor: entry.accent,
                                borderWidth: 1.5,
                                borderColor: palette.bgSurface,
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Check size={9} color={tileContrast.onAccent} strokeWidth={3} />
                            </View>
                          ) : null}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </AnimatedCollapsible>
              </View>
            );
          })()}
        </View>
      </View>
    );
  };

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      fullScreen
      sheetStyle={{ paddingHorizontal: 16 }}
    >
      {/* Store Header */}
      <View style={styles.headerRow}>
        {selectedItem ? (
          <TouchableOpacity
            onPress={() => setSelectedItem(null)}
            style={[styles.iconBtn, { backgroundColor: palette.bgSurfaceSubtle }]}
            activeOpacity={0.75}
          >
            <ArrowLeft size={17} color="#FFFFFF" />
          </TouchableOpacity>
        ) : (
          <View style={[styles.iconBtn, { backgroundColor: `rgba(${palette.accentRgb}, 0.16)` }]}>
            <Palette size={17} color={palette.accent} />
          </View>
        )}

        <View style={{ flex: 1, marginHorizontal: 10 }}>
          <Text style={[styles.headerTitle, { color: contrast.textPrimary }]} numberOfLines={1}>
            {selectedItem ? selectedItem.name : 'Theme Store'}
          </Text>
          <Text style={[styles.headerSubtitle, { color: contrast.textMuted }]} numberOfLines={1}>
            {selectedItem
              ? `by @${selectedItem.author} • v${selectedItem.version}`
              : `${catalog.length} theme packs • tap to preview supported colors`}
          </Text>
        </View>

        {!selectedItem && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginRight: 8 }}>
            <TouchableOpacity
              onPress={() => setShowImportBox(v => !v)}
              style={[styles.iconBtn, { backgroundColor: showImportBox ? `rgba(${palette.accentRgb}, 0.2)` : palette.bgSurfaceSubtle }]}
              activeOpacity={0.75}
              accessibilityLabel="Import custom JSON/JSONC theme pack"
            >
              <Upload size={15} color={palette.accent} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleRefresh}
              disabled={refreshing}
              style={[styles.iconBtn, { backgroundColor: palette.bgSurfaceSubtle }]}
              activeOpacity={0.75}
            >
              {refreshing ? (
                <ActivityIndicator size="small" color={palette.accent} />
              ) : (
                <RefreshCw size={15} color={palette.accent} />
              )}
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          onPress={onClose}
          style={[styles.iconBtn, { backgroundColor: palette.bgSurfaceSubtle }]}
          activeOpacity={0.75}
        >
          <X size={17} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {notice ? (
        <View
          style={[
            styles.noticeBanner,
            {
              backgroundColor: `rgba(${palette.accentRgb}, 0.12)`,
              borderColor: `rgba(${palette.accentRgb}, 0.35)`,
            },
          ]}
        >
          <Sparkles size={13} color={palette.accent} />
          <Text style={[styles.noticeText, { color: palette.accent }]} numberOfLines={2}>
            {notice}
          </Text>
        </View>
      ) : null}

      <Animated.View style={{ flex: 1, opacity: viewFadeAnim }}>
        {!selectedItem ? (
          <>
            {/* Filter Chips */}
            <View style={styles.filterRow}>
              {FILTER_TAGS.map(tag => {
                const isSelected = selectedFilter === tag;
                return (
                  <TouchableOpacity
                    key={tag}
                    onPress={() => setSelectedFilter(tag)}
                    activeOpacity={0.8}
                    style={[
                      styles.filterChip,
                      {
                        borderRadius: skin.pillRadius,
                        backgroundColor: isSelected ? palette.accent : palette.bgSurfaceSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        { color: isSelected ? contrast.onAccent : contrast.textSecondary },
                      ]}
                    >
                      {tag}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={[styles.headerDivider, { backgroundColor: contrast.borderSubtle }]} />

            {showImportBox && (
              <View
                style={{
                  padding: 12,
                  marginBottom: 12,
                  borderRadius: skin.cardRadius,
                  backgroundColor: palette.bgSurface,
                  borderWidth: 1,
                  borderColor: `rgba(${palette.accentRgb}, 0.3)`,
                }}
              >
                <Text style={{ color: contrast.textPrimary, fontSize: 13, fontWeight: '700', marginBottom: 4 }}>
                  Import Theme Pack (JSON / JSONC)
                </Text>
                <Text style={{ color: contrast.textSecondary, fontSize: 11.5, marginBottom: 8 }}>
                  Pick a theme file from device or paste JSON/JSONC below
                </Text>
                <TouchableOpacity
                  disabled={busyPackId === '__import__'}
                  onPress={() => void handlePickThemeFile()}
                  activeOpacity={0.82}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 7,
                    paddingVertical: 9,
                    marginBottom: 8,
                    borderRadius: skin.buttonRadius,
                    backgroundColor: palette.bgSurfaceSubtle,
                    borderWidth: 1,
                    borderColor: `rgba(${palette.accentRgb}, 0.4)`,
                  }}
                >
                  <FolderOpen size={14} color={contrast.accentText} />
                  <Text style={{ color: contrast.accentText, fontSize: 12.5, fontWeight: '700' }}>
                    Choose .json / .jsonc File
                  </Text>
                </TouchableOpacity>
                <BottomSheetGestureLock>
                  <TextInput
                    style={{
                      backgroundColor: contrast.surfaceSubtle,
                      color: contrast.textPrimary,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: contrast.borderSubtle,
                      padding: 10,
                      height: 88,
                      fontSize: 12,
                      textAlignVertical: 'top',
                    }}
                    multiline
                    value={importJsonText}
                    onChangeText={setImportJsonText}
                    placeholder="Paste NekoChat Theme Pack JSON or JSONC..."
                    placeholderTextColor="#64748b"
                  />
                </BottomSheetGestureLock>
                <TouchableOpacity
                  disabled={busyPackId === '__import__'}
                  onPress={handleImportPackJson}
                  style={{
                    marginTop: 8,
                    paddingVertical: 9,
                    borderRadius: skin.buttonRadius,
                    backgroundColor: palette.accent,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ color: '#0A0D12', fontSize: 12.5, fontWeight: '800' }}>
                    {busyPackId === '__import__' ? 'Validating...' : 'Validate, Install & Apply'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            <BottomSheetScrollView
              style={{ flex: 1 }}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              {filteredCatalog.length === 0 ? (
                <View style={[styles.emptyBox, { backgroundColor: palette.bgSurface }]}>
                  <Text style={[styles.emptyTitle, { color: contrast.textPrimary }]}>No themes in &ldquo;{selectedFilter}&rdquo;</Text>
                  <Text style={[styles.emptyDesc, { color: contrast.textSecondary }]}>
                    Tap All to browse every theme pack or install one to see it here.
                  </Text>
                </View>
              ) : selectedFilter === 'All' && installedItems.length > 0 ? (
                <>
                  {renderSectionDivider('INSTALLED PACKS', installedItems.length)}
                  {installedItems.map(renderThemeCard)}
                  {exploreItems.length > 0 && (
                    <>
                      {renderSectionDivider('EXPLORE PACKS', exploreItems.length)}
                      {exploreItems.map(renderThemeCard)}
                    </>
                  )}
                </>
              ) : (
                <>
                  {renderSectionDivider(selectedFilter.toUpperCase(), filteredCatalog.length)}
                  {filteredCatalog.map(renderThemeCard)}
                </>
              )}
            </BottomSheetScrollView>
          </>
        ) : (
          <BottomSheetScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={[styles.headerDivider, { backgroundColor: contrast.borderSubtle }]} />
            <ThemeLivePreview item={selectedItem} packDetail={detailPack} large />

            <View style={[styles.detailCard, { backgroundColor: palette.bgSurface, borderRadius: skin.cardRadius, borderColor: contrast.borderSubtle }]}>
              <Text style={[styles.detailDesc, { color: contrast.textPrimary }]}>{selectedItem.description}</Text>

              <View style={styles.tagRow}>
                <View style={[styles.metaChip, { backgroundColor: palette.bgSurfaceSubtle }]}>
                  <Text style={[styles.metaChipText, { color: contrast.textSecondary }]}>
                    Base: {BASE_SKIN_LABELS[selectedItem.baseSkin] || selectedItem.baseSkin}
                  </Text>
                </View>
                {selectedItem.tags.map(tag => (
                  <View
                    key={tag}
                    style={[styles.metaChip, { backgroundColor: `rgba(${palette.accentRgb}, 0.14)` }]}
                  >
                    <Text style={[styles.metaChipText, { color: contrast.accentText }]}>#{tag}</Text>
                  </View>
                ))}
              </View>

              <View style={[styles.detailDivider, { backgroundColor: contrast.borderSubtle }]} />

              {/* Specs Grid */}
              <View style={styles.specsGrid}>
                <View style={[styles.specCell, { backgroundColor: palette.bgSurfaceSubtle }]}>
                  <Text style={[styles.specLabel, { color: contrast.textMuted }]}>ANIMATION</Text>
                  <Text style={[styles.specValue, { color: contrast.textPrimary }]}>{selectedItem.motionSummary}</Text>
                  <Text style={[styles.specSub, { color: contrast.textSecondary }]}>
                    Mode: {detailPack?.animation?.mode || 'spring'} • Easing:{' '}
                    {Array.isArray(detailPack?.animation?.easing)
                      ? 'custom bezier'
                      : detailPack?.animation?.easing || 'default'}
                  </Text>
                </View>

                <View style={[styles.specCell, { backgroundColor: palette.bgSurfaceSubtle }]}>
                  <Text style={[styles.specLabel, { color: contrast.textMuted }]}>GEOMETRY & DOCK</Text>
                  <Text style={[styles.specValue, { color: contrast.textPrimary }]}>
                    {detailPack?.geometry?.cardCornerRadii
                      ? `Corners [${detailPack.geometry.cardCornerRadii.join('/')}]`
                      : `Card ${detailPack?.geometry?.cardRadius ?? 20}px`}{' '}
                    • Cards: {detailPack?.layout?.cardLayout || 'default'}
                  </Text>
                  <Text style={[styles.specSub, { color: contrast.textSecondary }]}>
                    Frame: {detailPack?.surfaces?.cardFrameStyle || 'default'} • Dock:{' '}
                    {detailPack?.dock
                      ? `${detailPack.dock.shape || detailPack.dock.placement || 'custom'}${detailPack.dock.cornerRadii ? ` [${detailPack.dock.cornerRadii.join('/')}]` : ''} (${detailPack.dock.indicatorStyle || 'pill'})`
                      : detailPack?.layout?.navBarStyle || 'skin default'}
                  </Text>
                </View>
              </View>

              {/* Bundled Color Schemes & Swatches */}
              <View style={[styles.detailDivider, { backgroundColor: contrast.borderSubtle }]} />
              {detailPack && detailPack.palettes.length > 0 ? (
                <>
                  <Text style={[styles.specLabel, { color: contrast.textMuted, marginTop: 14, marginBottom: 8 }]}>
                    INCLUDED COLOR SCHEMES ({detailPack.palettes.length})
                  </Text>
                  <View style={{ gap: 6 }}>
                    {detailPack.palettes.map(pal => {
                      const isThisColorActive = activeThemeId === pal.id;
                      const isColorBusy = busyPackId === `color:${pal.id}`;
                      return (
                        <TouchableOpacity
                          key={pal.id}
                          disabled={isColorBusy}
                          onPress={() => void handleInstallOrApplyColorScheme(selectedItem, pal.id)}
                          activeOpacity={0.8}
                          style={[
                            styles.detailSwatchItem,
                            {
                              backgroundColor: palette.bgSurfaceSubtle,
                              justifyContent: 'space-between',
                              paddingVertical: 8,
                              paddingHorizontal: 10,
                              borderWidth: isThisColorActive ? 1 : 0,
                              borderColor: isThisColorActive ? pal.accent : 'transparent',
                            },
                          ]}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                            <View style={[styles.detailSwatchColor, { backgroundColor: pal.bgDark }]} />
                            <View style={[styles.detailSwatchColor, { backgroundColor: pal.bgSurface }]} />
                            <View style={[styles.detailSwatchColor, { backgroundColor: pal.accent }]} />
                            <Text style={[styles.detailSwatchHex, { color: contrast.textPrimary, fontWeight: '700' }]} numberOfLines={1}>
                              {pal.name}
                            </Text>
                          </View>
                          <Text style={[styles.detailSwatchHex, { color: pal.accent, fontWeight: '800' }]}>
                            {isColorBusy ? '...' : isThisColorActive ? '✓ Active' : 'Use Colors'}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              ) : (
                <>
                  <Text style={[styles.specLabel, { color: contrast.textMuted, marginTop: 14, marginBottom: 8 }]}>PALETTE SWATCHES</Text>
                  <View style={styles.detailSwatches}>
                    {selectedItem.previewSwatches.map((hex, i) => (
                      <View key={`d-sw-${i}`} style={[styles.detailSwatchItem, { backgroundColor: palette.bgSurfaceSubtle }]}>
                        <View style={[styles.detailSwatchColor, { backgroundColor: hex }]} />
                        <Text style={[styles.detailSwatchHex, { color: contrast.textPrimary }]}>{hex}</Text>
                      </View>
                    ))}
                  </View>
                </>
              )}
            </View>

            {/* Primary Install / Apply / Skin-Only / Uninstall Controls */}
            <View style={{ gap: 8, marginTop: 4 }}>
              <View style={styles.detailActions}>
                <TouchableOpacity
                  disabled={busyPackId === selectedItem.id || (isDetailActive && !isDetailUpdateAvailable)}
                  onPress={() => void handleInstallOrApply(selectedItem, true, false, isDetailUpdateAvailable)}
                  activeOpacity={0.85}
                  style={[
                    styles.primaryDetailBtn,
                    {
                      borderRadius: skin.buttonRadius,
                      backgroundColor:
                        isDetailActive && !isDetailUpdateAvailable
                          ? `rgba(${palette.accentRgb}, 0.2)`
                          : palette.accent,
                      borderWidth: isDetailActive && !isDetailUpdateAvailable ? 1 : 0,
                      borderColor: palette.accent,
                    },
                  ]}
                >
                  {busyPackId === selectedItem.id ? (
                    <ActivityIndicator size="small" color={isDetailActive ? palette.accent : '#0A0D12'} />
                  ) : isDetailUpdateAvailable ? (
                    <>
                      <Download size={16} color="#0A0D12" />
                      <Text style={[styles.primaryDetailBtnText, { color: '#0A0D12' }]}>
                        Update to v{selectedItem.version}
                      </Text>
                    </>
                  ) : isDetailActive ? (
                    <>
                      <Check size={16} color={palette.accent} />
                      <Text style={[styles.primaryDetailBtnText, { color: palette.accent }]}>
                        Currently Active
                      </Text>
                    </>
                  ) : isDetailInstalled ? (
                    <>
                      <Check size={16} color="#0A0D12" />
                      <Text style={[styles.primaryDetailBtnText, { color: '#0A0D12' }]}>
                        Apply Full Theme
                      </Text>
                    </>
                  ) : (
                    <>
                      <Download size={16} color="#0A0D12" />
                      <Text style={[styles.primaryDetailBtnText, { color: '#0A0D12' }]}>
                        Install & Apply Theme
                      </Text>
                    </>
                  )}
                </TouchableOpacity>

                {isDetailInstalled && (
                  <TouchableOpacity
                    disabled={busyPackId === selectedItem.id}
                    onPress={() => void handleUninstall(selectedItem)}
                    activeOpacity={0.8}
                    style={[
                      styles.uninstallBtn,
                      { borderRadius: skin.buttonRadius },
                    ]}
                  >
                    <Trash2 size={16} color="#FB7185" />
                    <Text style={styles.uninstallBtnText}>Remove</Text>
                  </TouchableOpacity>
                )}
              </View>

              <TouchableOpacity
                disabled={busyPackId === selectedItem.id}
                onPress={() => void handleInstallOrApply(selectedItem, true, true)}
                activeOpacity={0.8}
                style={[
                  styles.skinOnlyBtn,
                  {
                    borderRadius: skin.buttonRadius,
                    backgroundColor: palette.bgSurfaceSubtle,
                    borderColor: contrast.borderSubtle,
                  },
                ]}
              >
                <Text style={[styles.skinOnlyBtnText, { color: contrast.textPrimary }]}>
                  Use Skin & Animations Only (Keep My Color Scheme)
                </Text>
              </TouchableOpacity>
            </View>
          </BottomSheetScrollView>
        )}
      </Animated.View>
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  headerSubtitle: {
    color: '#94A3B8',
    fontSize: 11.5,
    marginTop: 1,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  headerDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    marginBottom: 12,
  },
  sectionDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    marginBottom: 2,
  },
  sectionDividerLabel: {
    color: '#94A3B8',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.85,
  },
  sectionDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
  },
  sectionCountBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  sectionCountText: {
    color: '#CBD5E1',
    fontSize: 10,
    fontWeight: '700',
  },
  cardDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    marginVertical: 4,
  },
  detailDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    marginVertical: 14,
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  filterChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  scrollContent: {
    paddingBottom: 28,
    gap: 12,
  },
  emptyBox: {
    padding: 20,
    borderRadius: 18,
    alignItems: 'center',
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  emptyDesc: {
    color: '#94A3B8',
    fontSize: 12,
    textAlign: 'center',
  },
  themeCard: {
    borderWidth: 1.25,
    padding: 12,
    gap: 10,
  },
  previewBox: {
    overflow: 'hidden',
    borderWidth: 1,
    padding: 10,
    justifyContent: 'space-between',
  },
  previewInner: {
    flex: 1,
    justifyContent: 'space-between',
  },
  previewMiniHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  previewAvatarDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  previewBar: {
    height: 8,
    borderRadius: 4,
  },
  previewBadgePill: {
    marginLeft: 'auto',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
  },
  previewBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  previewBubblesArea: {
    gap: 5,
    marginVertical: 4,
  },
  previewAiBubble: {
    alignSelf: 'flex-start',
    width: '68%',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderWidth: 1,
  },
  previewUserBubble: {
    alignSelf: 'flex-end',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderWidth: 1,
  },
  previewLine: {
    height: 5,
    borderRadius: 3,
  },
  previewMiniDock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderWidth: 1,
  },
  previewDockPill: {
    width: 24,
    height: 7,
  },
  previewDockDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  cardBody: {
    gap: 6,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    flex: 1,
  },
  skinPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  skinPillText: {
    color: '#CBD5E1',
    fontSize: 10.5,
    fontWeight: '700',
  },
  cardDesc: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 17,
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  swatchesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  swatchDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  motionText: {
    color: '#94A3B8',
    fontSize: 11,
    marginLeft: 4,
    flexShrink: 1,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  detailCard: {
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  detailDesc: {
    color: '#E2E8F0',
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 12,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 14,
  },
  metaChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  metaChipText: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '700',
  },
  specsGrid: {
    gap: 8,
  },
  specCell: {
    padding: 11,
    borderRadius: 12,
  },
  specLabel: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 3,
  },
  specValue: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  specSub: {
    color: '#94A3B8',
    fontSize: 11.5,
    marginTop: 2,
  },
  detailSwatches: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  detailSwatchItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  detailSwatchColor: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  detailSwatchHex: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '600',
  },
  detailActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  primaryDetailBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
  },
  primaryDetailBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  uninstallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 13,
    backgroundColor: 'rgba(251, 113, 133, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(251, 113, 133, 0.35)',
  },
  uninstallBtnText: {
    color: '#FB7185',
    fontSize: 13,
    fontWeight: '700',
  },
  skinOnlyBtn: {
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  skinOnlyBtnText: {
    color: '#CBD5E1',
    fontSize: 12.5,
    fontWeight: '700',
  },
  storeTabBar: {
    flexDirection: 'row',
    padding: 4,
    gap: 6,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  storeTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  storeTabText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  colorSchemeCard: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  colorSchemePreviewStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  colorPreviewBubble: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
  },
  colorPreviewLine: {
    height: 4,
    borderRadius: 2,
  },
  colorHexPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  colorHexPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  colorCardBody: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  colorPackMeta: {
    color: '#94A3B8',
    fontSize: 11.5,
    marginTop: 2,
  },
});
