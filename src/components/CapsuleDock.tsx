/**
 * Minimalist Floating Navigation Dock
 * Styled strictly after Warden AI:
 * Pure monochrome white icons (#FFFFFF), clean labels, smooth sliding active indicator.
 */

import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, Animated, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeBlurView } from './SafeBlurView';
import { MessageSquare, Compass, User, Settings } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeContext';
import { isLightColor } from '../theme/colors';
import { getFrameShadowStyle, getM3TonalContainer } from '../theme/skins';
import {
  configureSkinLayoutAnimation,
  runDockActiveProgress,
  runDockIconScale,
  runDockSlideAnimation,
} from '../theme/animations';
import { useTranslation } from '../i18n/LanguageContext';
import { TranslationKey } from '../i18n/translations';

export type TabScreen = 'chats' | 'discover' | 'studio' | 'settings';

function toOpaqueColor(color: string | undefined, fallback: string): string {
  const raw = (color || '').trim();
  if (!raw) return fallback;
  const rgbaMatch = raw.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*[\d.]+)?\s*\)$/i);
  if (rgbaMatch) {
    return `rgb(${Math.round(Number(rgbaMatch[1]))}, ${Math.round(Number(rgbaMatch[2]))}, ${Math.round(Number(rgbaMatch[3]))})`;
  }
  if (/^#[0-9a-fA-F]{8}$/.test(raw)) {
    return raw.slice(0, 7);
  }
  if (/^#[0-9a-fA-F]{4}$/.test(raw)) {
    return raw.slice(0, 4);
  }
  return raw;
}

function applyColorAlpha(color: string | undefined, alpha: number, fallback: string): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const raw = (color || '').trim() || fallback;
  const rgbaMatch = raw.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*[\d.]+)?\s*\)$/i);
  if (rgbaMatch) {
    return `rgba(${Math.round(Number(rgbaMatch[1]))}, ${Math.round(Number(rgbaMatch[2]))}, ${Math.round(Number(rgbaMatch[3]))}, ${clamped})`;
  }
  const cleanHex = raw.replace(/^#/, '');
  if (/^[0-9a-fA-F]{3,4}$/.test(cleanHex)) {
    const r = parseInt(cleanHex[0] + cleanHex[0], 16);
    const g = parseInt(cleanHex[1] + cleanHex[1], 16);
    const b = parseInt(cleanHex[2] + cleanHex[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${clamped})`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleanHex) || /^[0-9a-fA-F]{8}$/.test(cleanHex)) {
    const r = parseInt(cleanHex.slice(0, 2), 16);
    const g = parseInt(cleanHex.slice(2, 4), 16);
    const b = parseInt(cleanHex.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${clamped})`;
  }
  return raw;
}

const TAB_ITEMS: { key: TabScreen; labelKey: TranslationKey; Icon: React.ComponentType<any> }[] = [
  { key: 'chats', labelKey: 'nav.chats', Icon: MessageSquare },
  { key: 'discover', labelKey: 'nav.discover', Icon: Compass },
  { key: 'studio', labelKey: 'nav.studio', Icon: User },
  { key: 'settings', labelKey: 'nav.settings', Icon: Settings },
];

const ITEM_WIDTH = 70;
const ITEM_MARGIN = 2;
const STEP_WIDTH = ITEM_WIDTH + ITEM_MARGIN * 2;

export interface CapsuleDockHandle {
  setVisible: (visible: boolean) => void;
}

interface CapsuleDockProps {
  activeTab: TabScreen;
  onTabChange: (tab: TabScreen) => void;
  blurTargetRef?: React.RefObject<React.ComponentRef<typeof View> | null>;
  visible?: boolean;
  suspendBlur?: boolean;
}

export const CapsuleDock = React.memo(
  forwardRef<CapsuleDockHandle, CapsuleDockProps>(function CapsuleDockInner(
    { activeTab, onTabChange, blurTargetRef, visible = true, suspendBlur = false },
    ref
  ) {
  const { palette, skin, contrast } = useTheme();
  const insets = useSafeAreaInsets();
  const dockIsLight = isLightColor(palette.dockBg);
  const solidDockBg = toOpaqueColor(palette.dockBg, palette.bgSurface);
  const dockInactiveColor = dockIsLight ? 'rgba(15, 23, 42, 0.58)' : 'rgba(255, 255, 255, 0.56)';
  const dockActiveTextColor = dockIsLight ? '#0F172A' : '#FFFFFF';
  const dockActiveAccent = dockIsLight ? contrast.accentText : palette.accent;
  const dockOnAccent = contrast.onAccent;
  const { t } = useTranslation();
  const activeIdx = Math.max(0, TAB_ITEMS.findIndex(t => t.key === activeTab));
  const [slideAnim] = useState(() => new Animated.Value(activeIdx * STEP_WIDTH));
  const [scaleAnims] = useState(() => TAB_ITEMS.map((_, i) => new Animated.Value(i === activeIdx ? 1.08 : 1)));
  const [tabActiveAnims] = useState(() => TAB_ITEMS.map((_, i) => new Animated.Value(i === activeIdx ? 1 : 0)));
  const [m3PillAnims] = useState(() => TAB_ITEMS.map((_, i) => new Animated.Value(i === activeIdx ? 1 : 0)));
  const [dockVisibilityAnim] = useState(() => new Animated.Value(visible ? 1 : 0));
  const webNoOutline: ViewStyle | null =
    Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null;
  const webDockShellTransition: ViewStyle | null =
    Platform.OS === 'web'
      ? ({
        transition:
          'background-color 220ms ease, border-color 220ms ease, border-radius 240ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 220ms ease',
      } as any)
      : null;
  const webDockItemTransition: ViewStyle | null =
    Platform.OS === 'web'
      ? ({
        transition:
          'flex 240ms cubic-bezier(0.22, 1, 0.36, 1), width 240ms cubic-bezier(0.22, 1, 0.36, 1), background-color 200ms ease, border-color 200ms ease, color 180ms ease, box-shadow 200ms ease',
      } as any)
      : null;

  const handleSelectTab = (tab: TabScreen) => {
    if (
      tab !== activeTab &&
      (skin.dockConfig?.activePillLayout === 'expanding_row' ||
        skin.dockConfig?.labelMode === 'active_only')
    ) {
      configureSkinLayoutAnimation(skin.animation, 'dock');
    }
    onTabChange(tab);
  };

  const androidBlurReduction = Platform.OS === 'android' ? 5 : 3;
  const effectiveVisibleRef = useRef(visible);

  const animateVisibility = useCallback(
    (nextVisible: boolean) => {
      if (effectiveVisibleRef.current === nextVisible) return;
      effectiveVisibleRef.current = nextVisible;
      dockVisibilityAnim.stopAnimation();
      Animated.timing(dockVisibilityAnim, {
        toValue: nextVisible ? 1 : 0,
        duration: nextVisible
          ? Math.max(300, skin.animation.enterDuration)
          : Math.max(240, Math.round(skin.animation.enterDuration * 0.85)),
        easing: skin.animation.easing,
        useNativeDriver: true,
      }).start();
    },
    [dockVisibilityAnim, skin.animation]
  );

  useEffect(() => {
    animateVisibility(visible);
  }, [visible, animateVisibility]);

  useImperativeHandle(
    ref,
    () => ({
      setVisible: (nextVisible: boolean) => animateVisibility(nextVisible),
    }),
    [animateVisibility]
  );

  // Keep opacity at 1 so CSS backdrop-filter / native BlurView never drops its
  // frosted blur mid-transition; slide cleanly via translateY only.
  const dockAnimatedStyle = {
    transform: [
      {
        translateY: dockVisibilityAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [130, 0],
        }),
      },
    ],
  };

  useEffect(() => {
    const hasDockConfig = Boolean(skin.dockConfig);
    const isMaterial = !hasDockConfig && skin.id === 'material';
    const isClassic = !hasDockConfig && skin.id === 'janitor';
    const usesSlide = !hasDockConfig && !isMaterial && !isClassic;

    if (usesSlide) {
      runDockSlideAnimation(slideAnim, activeIdx * STEP_WIDTH, skin.animation);
    }

    TAB_ITEMS.forEach((_, idx) => {
      const isItemActive = idx === activeIdx;
      runDockIconScale(scaleAnims[idx], isItemActive, skin.animation);
      if (hasDockConfig) {
        runDockActiveProgress(tabActiveAnims[idx], isItemActive, skin.animation);
      } else if (isMaterial) {
        Animated.spring(m3PillAnims[idx], {
          toValue: isItemActive ? 1 : 0,
          useNativeDriver: true,
          friction: 6.5,
          tension: 150,
        }).start();
      }
    });
  }, [activeIdx, skin.animation, skin.dockConfig, skin.id, slideAnim, scaleAnims, tabActiveAnims, m3PillAnims]);

  if (skin.dockConfig) {
    const dock = skin.dockConfig;
    const dockCss = skin.parsedCustomCss?.dock;
    const dockShape = dock.shape ?? 'standard';
    const defaultPlacement =
      dockShape === 'top_rounded' ? 'docked' : (skin.dockRadius > 0 ? 'floating' : 'docked');
    const placement = dock.placement ?? defaultPlacement;
    const isFloating = placement === 'floating' || dockShape === 'split_pills';
    const dockRadius = dockCss?.borderRadius ?? dock.radius ?? (isFloating ? skin.dockRadius : 0);
    const dockHeight = dockCss?.height ?? dock.height ?? (isFloating ? 58 : 62);
    const marginH = isFloating ? (dock.marginHorizontal ?? 18) : 0;
    const itemGap = dock.itemGap ?? 8;
    const isNeoBrutal = skin.surfaceOverrides?.cardFrameStyle === 'neo_brutal';
    const borderPos = dock.borderPosition ?? (isFloating ? 'all' : 'top_only');
    const borderW =
      dockCss?.borderWidth !== undefined
        ? dockCss.borderWidth
        : borderPos === 'none'
          ? 0
          : (dock.borderWidth ?? (isNeoBrutal ? Math.max(2, skin.cardBorderWidth || 2) : 1.25));
    const accentMix = dock.borderAccentMix ?? 0.32;
    const borderCol =
      dockCss?.borderColor ||
      skin.surfaceOverrides?.cardBorderColor ||
      (isNeoBrutal
        ? (dockIsLight ? '#000000' : palette.accent)
        : `rgba(${palette.accentRgb}, ${accentMix})`);
    const indicatorStyle = dock.indicatorStyle ?? 'pill';
    const indicatorRadius = dock.indicatorRadius ?? Math.min(20, Math.max(4, dockRadius));
    const activeIndicatorColor = dock.activeIndicatorColor;
    const inactiveItemBg = dock.inactiveItemBg;
    const isExpandingRow = dock.activePillLayout === 'expanding_row';
    const resolvedActiveFill = activeIndicatorColor || palette.accent;
    const resolvedActiveFillText = activeIndicatorColor
      ? (isLightColor(activeIndicatorColor) ? '#0F172A' : '#FFFFFF')
      : dockOnAccent;
    const resolvedInactiveText = inactiveItemBg
      ? (isLightColor(inactiveItemBg) ? '#0F172A' : '#FFFFFF')
      : dockInactiveColor;
    const labelMode = dock.labelMode ?? 'always';
    const uppercase = dock.uppercaseLabels === true;
    const useBlur = dockCss?.blurPx !== undefined ? dockCss.blurPx > 0 : dock.blur === true;
    const blurPx =
      dockCss?.blurPx ?? (dock.blurIntensity !== undefined ? Math.round((dock.blurIntensity / 100) * 32) : 22);
    const nativeBlurIntensity =
      dock.blurIntensity ??
      (dockCss?.blurPx !== undefined ? Math.min(100, Math.round(dockCss.blurPx * 3)) : Platform.OS === 'android' ? 75 : 55);
    const glowOpacity = dock.glowOpacity ?? 0;
    const resolvedDockBg = dockCss?.backgroundColor
      ? dockCss.backgroundColor
      : dock.bgAlpha !== undefined
        ? applyColorAlpha(palette.dockBg, dock.bgAlpha, palette.bgSurface)
        : useBlur
          ? palette.dockBg
          : solidDockBg;
    const customDockShadow = getFrameShadowStyle(skin, 1, palette);
    const dockFrameShadow: ViewStyle | null =
      dockCss?.boxShadow !== undefined
        ? ({ boxShadow: dockCss.boxShadow } as ViewStyle)
        : Object.keys(customDockShadow).length > 0
          ? customDockShadow
          : glowOpacity > 0
            ? {
              shadowColor: palette.accent,
              shadowOffset: { width: 0, height: isFloating ? 8 : -3 },
              shadowOpacity: glowOpacity,
              shadowRadius: 14,
              elevation: useBlur && Platform.OS === 'android' ? 0 : 10,
            }
            : null;

    const dockCornerStyle: ViewStyle = dock.cornerRadii
      ? {
        borderTopLeftRadius: dock.cornerRadii[0],
        borderTopRightRadius: dock.cornerRadii[1],
        borderBottomRightRadius: dock.cornerRadii[2],
        borderBottomLeftRadius: dock.cornerRadii[3],
      }
      : dockShape === 'top_rounded'
        ? {
          borderTopLeftRadius: Math.max(16, dockRadius || 24),
          borderTopRightRadius: Math.max(16, dockRadius || 24),
          borderBottomRightRadius: 0,
          borderBottomLeftRadius: 0,
        }
        : { borderRadius: dockRadius };

    const containerStyle = isFloating
      ? [
        styles.dockContainer,
        {
          bottom: insets.bottom + 12 + (dock.marginBottom ?? 0),
          paddingHorizontal: marginH,
        },
      ]
      : styles.dockedBarContainer;

    const borderStyle: ViewStyle =
      borderPos === 'all' && borderW > 0
        ? { borderWidth: borderW, borderColor: borderCol }
        : borderPos === 'top_only' && borderW > 0
          ? { borderTopWidth: borderW, borderTopColor: borderCol }
          : {};

    if (dockShape === 'split_pills') {
      return (
        <Animated.View
          pointerEvents={visible ? 'box-none' : 'none'}
          style={[containerStyle, dockAnimatedStyle]}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              width: '100%',
              maxWidth: 396,
              gap: itemGap,
            }}
          >
            {TAB_ITEMS.map(({ key, labelKey, Icon }, idx) => {
              const isActive = activeTab === key;
              const showLabel =
                labelMode === 'always' || (labelMode === 'active_only' && isActive);
              const rawLabel = t(labelKey);
              const labelText = uppercase ? rawLabel.toUpperCase() : rawLabel;
              const isFilledBlock = isActive && indicatorStyle === 'filled_block';

              return (
                <TouchableOpacity
                  key={key}
                  style={[{ flex: 1 }, webNoOutline, webDockItemTransition]}
                  onPress={() => handleSelectTab(key)}
                  activeOpacity={0.82}
                >
                  <Animated.View
                    style={[
                      {
                        transform: [{ scale: scaleAnims[idx] }],
                        minHeight: dockHeight,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingHorizontal: 6,
                        paddingVertical: 6,
                        overflow: 'hidden',
                        position: 'relative',
                        backgroundColor: isFilledBlock
                          ? resolvedActiveFill
                          : !isActive && inactiveItemBg
                            ? inactiveItemBg
                            : resolvedDockBg,
                        ...(dockCss?.opacity !== undefined ? { opacity: dockCss.opacity } : null),
                        ...dockCornerStyle,
                        ...borderStyle,
                        ...webDockShellTransition,
                        ...(isActive && !isFilledBlock
                          ? {
                            borderColor: `rgba(${palette.accentRgb}, ${Math.max(0.55, accentMix)})`,
                          }
                          : null),
                        ...(Object.keys(customDockShadow).length > 0
                          ? getFrameShadowStyle(skin, 0.75, palette)
                          : glowOpacity > 0 && isActive
                            ? {
                              shadowColor: palette.accent,
                              shadowOffset: { width: 0, height: 6 },
                              shadowOpacity: glowOpacity,
                              shadowRadius: 12,
                              elevation: useBlur && Platform.OS === 'android' ? 0 : 8,
                            }
                            : null),
                        ...(useBlur && Platform.OS === 'web'
                          ? ({ backdropFilter: `blur(${blurPx}px) saturate(170%)` } as any)
                          : null),
                      },
                    ]}
                  >
                    {useBlur && !suspendBlur && Platform.OS !== 'web' && !isFilledBlock && (
                      <SafeBlurView
                        intensity={nativeBlurIntensity}
                        blurReductionFactor={androidBlurReduction}
                        tint={dockIsLight ? 'systemUltraThinMaterialLight' : 'systemUltraThinMaterialDark'}
                        blurMethod="dimezisBlurViewSdk31Plus"
                        blurTarget={blurTargetRef}
                        style={[StyleSheet.absoluteFill, dockCornerStyle]}
                        pointerEvents="none"
                      />
                    )}
                    {isActive && indicatorStyle === 'top_line' && (
                      <Animated.View
                        pointerEvents="none"
                        style={{
                          position: 'absolute',
                          top: 0,
                          width: 24,
                          height: 2.5,
                          borderRadius: 2,
                          backgroundColor: palette.accent,
                          opacity: tabActiveAnims[idx],
                          transform: [
                            {
                              scaleX: tabActiveAnims[idx].interpolate({
                                inputRange: [0, 1],
                                outputRange: [0.25, 1],
                              }),
                            },
                          ],
                        }}
                      />
                    )}
                    <View
                      style={
                        isActive && indicatorStyle === 'pill'
                          ? {
                            paddingHorizontal: 12,
                            paddingVertical: 3,
                            borderRadius: indicatorRadius,
                            backgroundColor: activeIndicatorColor || `rgba(${palette.accentRgb}, 0.2)`,
                            borderWidth: 1,
                            borderColor: activeIndicatorColor || `rgba(${palette.accentRgb}, 0.5)`,
                          }
                          : undefined
                      }
                    >
                      <Icon
                        size={labelMode === 'hidden' ? 21 : 18}
                        color={
                          isActive
                            ? isFilledBlock || (indicatorStyle === 'pill' && Boolean(activeIndicatorColor))
                              ? resolvedActiveFillText
                              : dockActiveAccent
                            : resolvedInactiveText
                        }
                      />
                    </View>
                    {showLabel && (
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: uppercase ? 9 : 10,
                          fontWeight: isActive ? '800' : '600',
                          letterSpacing: uppercase ? 0.65 : 0.1,
                          marginTop: 2,
                          color: isActive
                            ? isFilledBlock
                              ? resolvedActiveFillText
                              : dockActiveTextColor
                            : resolvedInactiveText,
                        }}
                      >
                        {labelText}
                      </Text>
                    )}
                    {isActive && indicatorStyle === 'underline' && (
                      <Animated.View
                        pointerEvents="none"
                        style={{
                          marginTop: 3,
                          width: 18,
                          height: 2,
                          borderRadius: 2,
                          backgroundColor: palette.accent,
                          opacity: tabActiveAnims[idx],
                          transform: [
                            {
                              scaleX: tabActiveAnims[idx].interpolate({
                                inputRange: [0, 1],
                                outputRange: [0.25, 1],
                              }),
                            },
                          ],
                        }}
                      />
                    )}
                    {isActive && indicatorStyle === 'dot' && (
                      <Animated.View
                        pointerEvents="none"
                        style={{
                          marginTop: 3,
                          width: 4,
                          height: 4,
                          borderRadius: 2,
                          backgroundColor: palette.accent,
                          opacity: tabActiveAnims[idx],
                          transform: [{ scale: tabActiveAnims[idx] }],
                        }}
                      />
                    )}
                  </Animated.View>
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>
      );
    }

    const isNotched = dockShape === 'notched';

    return (
      <Animated.View
        pointerEvents={visible ? (isFloating ? 'box-none' : 'auto') : 'none'}
        style={[
          containerStyle,
          isNotched ? { overflow: 'visible' } : null,
          dockAnimatedStyle,
        ]}
      >
        <View
          style={{
            width: '100%',
            maxWidth: isFloating ? 380 : undefined,
            position: 'relative',
            overflow: isNotched ? 'visible' : 'hidden',
            ...dockCornerStyle,
            ...dockFrameShadow,
            ...(useBlur && Platform.OS === 'android' ? { elevation: 0 } : null),
          }}
        >
          {/* Dock surface background layer (stays clipped even when `notched` lets active tab rise) */}
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: resolvedDockBg,
                ...(dockCss?.opacity !== undefined ? { opacity: dockCss.opacity } : null),
                overflow: 'hidden',
                ...dockCornerStyle,
                ...borderStyle,
                ...webDockShellTransition,
                ...(useBlur && Platform.OS === 'web'
                  ? ({ backdropFilter: `blur(${blurPx}px) saturate(170%)` } as any)
                  : null),
              },
            ]}
          >
            {useBlur && !suspendBlur && Platform.OS !== 'web' && (
              <SafeBlurView
                intensity={nativeBlurIntensity}
                blurReductionFactor={androidBlurReduction}
                tint={dockIsLight ? 'systemUltraThinMaterialLight' : 'systemUltraThinMaterialDark'}
                blurMethod="dimezisBlurViewSdk31Plus"
                blurTarget={blurTargetRef}
                style={[StyleSheet.absoluteFill, dockCornerStyle]}
                pointerEvents="none"
              />
            )}
          </View>

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: isExpandingRow ? 'space-between' : 'space-around',
              gap: isExpandingRow ? Math.max(8, dock.itemGap ?? 8) : 0,
              width: '100%',
              minHeight: isFloating ? dockHeight : dockHeight + insets.bottom,
              paddingHorizontal: isExpandingRow ? 7 : (isFloating ? 8 : 6),
              paddingTop: isExpandingRow ? 4 : (isFloating ? 4 : 6),
              paddingBottom: isFloating ? 4 : Math.max(8, insets.bottom + 8),
            }}
          >
            {TAB_ITEMS.map(({ key, labelKey, Icon }, idx) => {
              const isActive = activeTab === key;
              const rawLabel = t(labelKey);
              const labelText = uppercase ? rawLabel.toUpperCase() : rawLabel;
              const isNotchedActive = isNotched && isActive;
              const isFilledBlock = isActive && indicatorStyle === 'filled_block';

              if (isExpandingRow) {
                const circleSize = Math.min(44, Math.max(38, dockHeight - 14));
                const showExpandedLabel = isActive && labelMode !== 'hidden';
                const expandedHasActiveFill =
                  isFilledBlock || isNotchedActive || (indicatorStyle === 'pill' && Boolean(activeIndicatorColor));
                const expandedBg = isActive
                  ? isFilledBlock || isNotchedActive
                    ? resolvedActiveFill
                    : indicatorStyle === 'pill'
                      ? (activeIndicatorColor || `rgba(${palette.accentRgb}, 0.16)`)
                      : (inactiveItemBg || 'transparent')
                  : (inactiveItemBg || 'transparent');
                const activeContentColor = expandedHasActiveFill
                  ? resolvedActiveFillText
                  : inactiveItemBg
                    ? (isLightColor(inactiveItemBg) ? '#0F172A' : '#FFFFFF')
                    : dockActiveAccent;

                return (
                  <TouchableOpacity
                    key={key}
                    style={[
                      isActive
                        ? { flex: 1 }
                        : { alignItems: 'center', justifyContent: 'center' },
                      webNoOutline,
                      webDockItemTransition,
                    ]}
                    onPress={() => handleSelectTab(key)}
                    activeOpacity={0.82}
                  >
                    <Animated.View
                      style={{
                        ...(isNotched
                          ? {
                            transform: [
                              {
                                translateY: tabActiveAnims[idx].interpolate({
                                  inputRange: [0, 1],
                                  outputRange: [0, -6],
                                }),
                              },
                            ],
                          }
                          : null),
                        flexDirection: isActive ? 'row' : 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: isActive && showExpandedLabel ? 7 : 0,
                        width: isActive ? undefined : circleSize,
                        height: circleSize,
                        paddingHorizontal: isActive ? 12 : 0,
                        borderRadius: isNotchedActive ? 999 : indicatorRadius,
                        backgroundColor: expandedBg,
                        ...webDockItemTransition,
                        borderWidth: isNotchedActive
                          ? 1.5
                          : isActive && indicatorStyle === 'pill' && !activeIndicatorColor
                            ? 1
                            : 0,
                        borderColor: isNotchedActive
                          ? (activeIndicatorColor || palette.accent)
                          : isActive && indicatorStyle === 'pill' && !activeIndicatorColor
                            ? `rgba(${palette.accentRgb}, 0.45)`
                            : 'transparent',
                      }}
                    >
                      <Icon
                        size={19}
                        color={isActive ? activeContentColor : resolvedInactiveText}
                      />
                      {showExpandedLabel && (
                        <Animated.View
                          style={{
                            opacity: tabActiveAnims[idx],
                            transform: [
                              {
                                translateX: tabActiveAnims[idx].interpolate({
                                  inputRange: [0, 1],
                                  outputRange: [-6, 0],
                                }),
                              },
                            ],
                          }}
                        >
                          <Text
                            numberOfLines={1}
                            style={{
                              fontSize: uppercase ? 10.5 : 12,
                              fontWeight: '700',
                              letterSpacing: uppercase ? 0.65 : 0.1,
                              color: expandedHasActiveFill
                                ? resolvedActiveFillText
                                : inactiveItemBg
                                  ? (isLightColor(inactiveItemBg) ? '#0F172A' : '#FFFFFF')
                                  : dockActiveTextColor,
                            }}
                          >
                            {labelText}
                          </Text>
                        </Animated.View>
                      )}
                    </Animated.View>
                  </TouchableOpacity>
                );
              }

              const showLabel =
                labelMode === 'always' || (labelMode === 'active_only' && isActive);
              const isCompactIconCircle =
                isActive && (isFilledBlock || isNotchedActive) && labelMode === 'hidden' && indicatorRadius >= 999;
              const stackedBg = isNotchedActive
                ? isFilledBlock
                  ? resolvedActiveFill
                  : palette.bgSurface
                : isFilledBlock
                  ? resolvedActiveFill
                  : isActive && indicatorStyle === 'pill'
                    ? (activeIndicatorColor || `rgba(${palette.accentRgb}, 0.16)`)
                    : !isActive && inactiveItemBg
                      ? inactiveItemBg
                      : 'transparent';
              const notchedSurfaceIsLight = isLightColor(palette.bgSurface);
              const stackedHasFilledTint =
                isFilledBlock || (isActive && indicatorStyle === 'pill' && Boolean(activeIndicatorColor));
              const stackedIconColor = isActive
                ? stackedHasFilledTint
                  ? resolvedActiveFillText
                  : isNotchedActive
                    ? (notchedSurfaceIsLight ? contrast.accentText : palette.accent)
                    : dockActiveAccent
                : resolvedInactiveText;
              const stackedLabelColor = isActive
                ? stackedHasFilledTint
                  ? resolvedActiveFillText
                  : isNotchedActive
                    ? (notchedSurfaceIsLight ? '#0F172A' : '#FFFFFF')
                    : dockActiveTextColor
                : resolvedInactiveText;

              return (
                <TouchableOpacity
                  key={key}
                  style={[styles.dockedTabItem, webNoOutline, webDockItemTransition]}
                  onPress={() => handleSelectTab(key)}
                  activeOpacity={0.8}
                >
                  <Animated.View
                    style={{
                      transform: [
                        ...(isNotched
                          ? [
                            {
                              translateY: tabActiveAnims[idx].interpolate({
                                inputRange: [0, 1],
                                outputRange: [0, -6],
                              }),
                            },
                          ]
                          : []),
                        { scale: scaleAnims[idx] },
                      ],
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: isCompactIconCircle && isNotchedActive ? 46 : undefined,
                      minWidth: isCompactIconCircle ? (isNotchedActive ? 46 : 52) : undefined,
                      height: isCompactIconCircle ? (isNotchedActive ? 46 : 42) : undefined,
                      paddingVertical: isCompactIconCircle ? 0 : isNotchedActive ? 7 : 5,
                      paddingHorizontal: isCompactIconCircle
                        ? (isNotchedActive ? 0 : 14)
                        : isNotchedActive
                          ? 14
                          : 12,
                      borderRadius: isNotchedActive ? 999 : indicatorRadius,
                      position: 'relative',
                      backgroundColor: stackedBg,
                      ...webDockItemTransition,
                      borderWidth: isNotchedActive
                        ? 2
                        : isActive && indicatorStyle === 'pill' && !activeIndicatorColor
                          ? 1
                          : 0,
                      borderColor: isNotchedActive
                        ? resolvedDockBg
                        : isActive && indicatorStyle === 'pill' && !activeIndicatorColor
                          ? `rgba(${palette.accentRgb}, 0.45)`
                          : 'transparent',
                      ...(isNotchedActive
                        ? {
                          shadowColor: '#000000',
                          shadowOffset: { width: 0, height: 4 },
                          shadowOpacity: 0.28,
                          shadowRadius: 8,
                          elevation: 6,
                        }
                        : null),
                    }}
                  >
                    {isActive && indicatorStyle === 'top_line' && !isNotchedActive && (
                      <Animated.View
                        pointerEvents="none"
                        style={{
                          position: 'absolute',
                          top: -6,
                          width: 28,
                          height: 2.5,
                          borderRadius: 2,
                          backgroundColor: palette.accent,
                          opacity: tabActiveAnims[idx],
                          transform: [
                            {
                              scaleX: tabActiveAnims[idx].interpolate({
                                inputRange: [0, 1],
                                outputRange: [0.25, 1],
                              }),
                            },
                          ],
                        }}
                      />
                    )}
                    <Icon
                      size={labelMode === 'hidden' ? 22 : 19}
                      color={stackedIconColor}
                    />
                    {showLabel && (
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: uppercase ? 9.5 : 10.5,
                          fontWeight: isActive ? '800' : '600',
                          letterSpacing: uppercase ? 0.7 : 0.15,
                          marginTop: 2,
                          color: stackedLabelColor,
                        }}
                      >
                        {labelText}
                      </Text>
                    )}
                    {isActive && indicatorStyle === 'underline' && !isNotchedActive && (
                      <Animated.View
                        pointerEvents="none"
                        style={{
                          marginTop: 3,
                          width: 20,
                          height: 2,
                          borderRadius: 2,
                          backgroundColor: palette.accent,
                          opacity: tabActiveAnims[idx],
                          transform: [
                            {
                              scaleX: tabActiveAnims[idx].interpolate({
                                inputRange: [0, 1],
                                outputRange: [0.25, 1],
                              }),
                            },
                          ],
                        }}
                      />
                    )}
                    {isActive && indicatorStyle === 'dot' && !isNotchedActive && (
                      <Animated.View
                        pointerEvents="none"
                        style={{
                          marginTop: 3,
                          width: 4,
                          height: 4,
                          borderRadius: 2,
                          backgroundColor: palette.accent,
                          opacity: tabActiveAnims[idx],
                          transform: [{ scale: tabActiveAnims[idx] }],
                        }}
                      />
                    )}
                  </Animated.View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </Animated.View>
    );
  }

  if (skin.navBarStyle === 'm3_nav_bar') {
    return (
      <Animated.View
        pointerEvents={visible ? 'auto' : 'none'}
        style={[
          styles.dockedBarContainer,
          dockAnimatedStyle,
          {
            backgroundColor: getM3TonalContainer(palette, 'container'),
            borderTopWidth: 0,
            paddingBottom: Math.max(10, insets.bottom + 10),
            paddingTop: 10,
          },
        ]}
      >
        {TAB_ITEMS.map(({ key, labelKey, Icon }, idx) => {
          const isActive = activeTab === key;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.dockedTabItem, webNoOutline]}
              onPress={() => onTabChange(key)}
              activeOpacity={0.85}
            >
              <Animated.View style={{ transform: [{ scale: scaleAnims[idx] }], alignItems: 'center' }}>
                <View style={styles.m3ActivePill}>
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      StyleSheet.absoluteFill,
                      {
                        borderRadius: 16,
                        backgroundColor: `rgba(${palette.accentRgb}, 0.24)`,
                        opacity: m3PillAnims[idx],
                        transform: [
                          {
                            scaleX: m3PillAnims[idx].interpolate({
                              inputRange: [0, 1],
                              outputRange: [0.35, 1],
                            }),
                          },
                        ],
                      },
                    ]}
                  />
                  <Icon
                    size={20}
                    color={isActive ? dockActiveAccent : dockInactiveColor}
                    style={{ opacity: isActive ? 1 : 0.85 }}
                  />
                </View>
                <Text
                  style={[
                    styles.m3Label,
                    {
                      fontSize: 11.5,
                      letterSpacing: 0.2,
                      color: isActive ? dockActiveTextColor : dockInactiveColor,
                      fontWeight: isActive ? '700' : '500',
                    },
                  ]}
                >
                  {t(labelKey)}
                </Text>
              </Animated.View>
            </TouchableOpacity>
          );
        })}
      </Animated.View>
    );
  }

  if (skin.navBarStyle === 'classic_bar') {
    return (
      <Animated.View
        pointerEvents={visible ? 'auto' : 'none'}
        style={[
          styles.dockedBarContainer,
          dockAnimatedStyle,
          {
            backgroundColor: solidDockBg,
            borderTopWidth: 1,
            borderTopColor: dockIsLight ? contrast.borderSubtle : 'rgba(255, 255, 255, 0.08)',
            paddingBottom: Math.max(8, insets.bottom + 8),
            paddingTop: 8,
          },
        ]}
      >
        {TAB_ITEMS.map(({ key, labelKey, Icon }, idx) => {
          const isActive = activeTab === key;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.dockedTabItem, webNoOutline]}
              onPress={() => onTabChange(key)}
              activeOpacity={0.8}
            >
              <Animated.View style={{ transform: [{ scale: scaleAnims[idx] }], alignItems: 'center' }}>
                <View
                  style={[
                    styles.classicActivePill,
                    isActive && {
                      backgroundColor: `rgba(${palette.accentRgb}, 0.16)`,
                      borderColor: `rgba(${palette.accentRgb}, 0.35)`,
                    },
                  ]}
                >
                  <Icon
                    size={19}
                    color={isActive ? palette.accent : '#9ca3af'}
                  />
                </View>
                <Text
                  style={[
                    styles.classicLabel,
                    { color: isActive ? '#f3f4f6' : '#9ca3af', fontWeight: isActive ? '700' : '500' },
                  ]}
                >
                  {t(labelKey)}
                </Text>
              </Animated.View>
            </TouchableOpacity>
          );
        })}
      </Animated.View>
    );
  }

  if (skin.navBarStyle === 'ios_tab_bar') {
    const iosDockRadius = skin.packId ? skin.dockRadius : 34;
    const iosBorderWidth = skin.packId ? skin.dockBorderWidth : 1;
    const defaultDockFrameShadow = getFrameShadowStyle(skin, 1, palette);
    const hasCustomDefaultDockShadow = Object.keys(defaultDockFrameShadow).length > 0;

    return (
      <Animated.View
        style={[
          styles.dockContainer,
          dockAnimatedStyle,
          { bottom: insets.bottom + (Platform.OS === 'ios' ? 12 : 14) },
        ]}
        pointerEvents={visible ? 'box-none' : 'none'}
      >
        <View
          style={{
            padding: 1,
            borderRadius: iosDockRadius + 1,
            backgroundColor: skin.packId
              ? solidDockBg
              : Platform.OS === 'android'
                ? 'transparent'
                : dockIsLight
                  ? solidDockBg
                  : 'rgba(0, 0, 0, 0.44)',
            ...(hasCustomDefaultDockShadow
              ? defaultDockFrameShadow
              : {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 14 },
                shadowOpacity: dockIsLight ? 0.18 : 0.65,
                shadowRadius: 26,
                elevation: !skin.packId && Platform.OS === 'android' ? 0 : 18,
              }),
          }}
        >
          <View
            style={[
              styles.dockCapsule,
              {
                borderRadius: iosDockRadius,
                backgroundColor: skin.packId
                  ? solidDockBg
                  : dockIsLight
                    ? Platform.OS === 'web'
                      ? 'rgba(255, 255, 255, 0.56)'
                      : 'rgba(255, 255, 255, 0.28)'
                    : Platform.OS === 'web'
                      ? 'rgba(18, 20, 30, 0.38)'
                      : 'rgba(18, 20, 30, 0.14)',
                borderWidth: iosBorderWidth,
                borderColor: dockIsLight ? contrast.borderSubtle : 'rgba(255, 255, 255, 0.28)',
                borderTopColor: dockIsLight ? 'rgba(255, 255, 255, 0.78)' : 'rgba(255, 255, 255, 0.62)',
                borderBottomColor: dockIsLight ? contrast.borderSubtle : 'rgba(255, 255, 255, 0.14)',
                elevation: 0,
                shadowOpacity: 0,
                ...(Platform.OS === 'web'
                  ? ({ backdropFilter: 'blur(26px) saturate(190%)' } as any)
                  : null),
              },
            ]}
          >
            {!suspendBlur && Platform.OS !== 'web' && !skin.packId && (
              <SafeBlurView
                intensity={Platform.OS === 'android' ? 62 : 60}
                blurReductionFactor={androidBlurReduction}
                tint={dockIsLight ? 'systemUltraThinMaterialLight' : 'systemUltraThinMaterialDark'}
                blurMethod="dimezisBlurViewSdk31Plus"
                blurTarget={blurTargetRef}
                style={[StyleSheet.absoluteFill, { borderRadius: iosDockRadius }]}
                pointerEvents="none"
              />
            )}

            <LinearGradient
              pointerEvents="none"
              colors={[
                'rgba(255, 255, 255, 0.22)',
                'rgba(255, 255, 255, 0.02)',
                'rgba(255, 255, 255, 0.10)',
              ]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View
              pointerEvents="none"
              style={[
                styles.topSpecularRim,
                { height: 1.5, backgroundColor: 'rgba(255, 255, 255, 0.50)' },
              ]}
            />

            {/* Sliding Liquid Glass Lens Indicator */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.slidingPill,
                {
                  borderRadius: 26,
                  backgroundColor: 'rgba(255, 255, 255, 0.20)',
                  borderColor: 'rgba(255, 255, 255, 0.28)',
                  borderTopColor: 'rgba(255, 255, 255, 0.68)',
                  borderBottomColor: 'rgba(0, 0, 0, 0.22)',
                  transform: [{ translateX: slideAnim }],
                },
              ]}
            />

            {TAB_ITEMS.map(({ key, labelKey, Icon }, idx) => {
              const isActive = activeTab === key;
              return (
                <TouchableOpacity
                  key={key}
                  style={[styles.dockItem, webNoOutline]}
                  onPress={() => onTabChange(key)}
                  activeOpacity={0.75}
                >
                  <Animated.View style={{ transform: [{ scale: scaleAnims[idx] }], alignItems: 'center' }}>
                    <Icon
                      size={21}
                      color={isActive ? dockActiveAccent : dockInactiveColor}
                    />
                    <Text
                      style={[
                        styles.iosLabel,
                        {
                          color: isActive ? dockActiveAccent : dockInactiveColor,
                          fontWeight: isActive ? '600' : '500',
                        },
                      ]}
                    >
                      {t(labelKey)}
                    </Text>
                  </Animated.View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      style={[
        styles.dockContainer,
        dockAnimatedStyle,
        { bottom: insets.bottom + (Platform.OS === 'ios' ? 14 : 16) },
      ]}
      pointerEvents={visible ? 'box-none' : 'none'}
    >
      <View
        style={[
          styles.dockCapsule,
          {
            backgroundColor: skin.packId
              ? solidDockBg
              : skin.surfaceMode === 'tonal'
                ? palette.bgSurfaceSubtle
                : dockIsLight
                  ? solidDockBg
                  : 'rgba(14, 17, 26, 0.88)',
            borderColor: skin.surfaceOverrides?.cardBorderColor || `rgba(${palette.accentRgb}, 0.25)`,
            borderRadius: skin.dockRadius,
            borderWidth: skin.dockBorderWidth,
          },
          skin.id === 'bento' && {
            backgroundColor: skin.packId
              ? solidDockBg
              : dockIsLight
                ? Platform.OS === 'web'
                  ? 'rgba(255, 255, 255, 0.56)'
                  : 'rgba(255, 255, 255, 0.28)'
                : Platform.OS === 'web'
                  ? 'rgba(18, 22, 34, 0.56)'
                  : 'rgba(18, 22, 34, 0.18)',
            borderWidth: skin.packId ? skin.dockBorderWidth : 1.25,
            borderColor: `rgba(${palette.accentRgb}, 0.30)`,
            borderBottomWidth: 3.5,
            borderBottomColor: 'rgba(0, 0, 0, 0.65)',
            elevation: !skin.packId && Platform.OS === 'android' ? 0 : 14,
            ...(Platform.OS === 'web'
              ? ({ backdropFilter: 'blur(22px) saturate(170%)' } as any)
              : null),
          },
        ]}
      >
        {skin.id === 'bento' && !skin.packId && !suspendBlur && Platform.OS !== 'web' && (
          <SafeBlurView
            intensity={Platform.OS === 'android' ? 62 : 55}
            blurReductionFactor={androidBlurReduction}
            tint={dockIsLight ? 'systemUltraThinMaterialLight' : 'systemUltraThinMaterialDark'}
            blurMethod="dimezisBlurViewSdk31Plus"
            blurTarget={blurTargetRef}
            style={[StyleSheet.absoluteFill, { borderRadius: skin.dockRadius }]}
            pointerEvents="none"
          />
        )}
        {/* Frosted Glass Diagonal Sheen & Rim Highlight */}
        <LinearGradient
          pointerEvents="none"
          colors={[
            'rgba(255, 255, 255, 0.16)',
            'rgba(255, 255, 255, 0.03)',
            'rgba(255, 255, 255, 0.08)',
          ]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View pointerEvents="none" style={styles.topSpecularRim} />

        {/* Animated Sliding Active Pill */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.slidingPill,
            {
              backgroundColor: `rgba(${palette.accentRgb}, 0.15)`,
              borderColor: `rgba(${palette.accentRgb}, 0.40)`,
              transform: [{ translateX: slideAnim }],
            },
            skin.id === 'bento' && {
              borderRadius: 22,
              borderBottomWidth: 2.5,
              borderBottomColor: `rgba(${palette.accentRgb}, 0.55)`,
            },
          ]}
        />

        {TAB_ITEMS.map(({ key, labelKey, Icon }, idx) => {
          const isActive = activeTab === key;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.dockItem, webNoOutline]}
              onPress={() => onTabChange(key)}
              activeOpacity={0.8}
            >
              <Animated.View style={{ transform: [{ scale: scaleAnims[idx] }], alignItems: 'center' }}>
                <Icon
                  size={19}
                  color={isActive ? dockActiveAccent : dockInactiveColor}
                  style={{ opacity: isActive ? 1 : 0.85 }}
                />
                <Text style={[isActive ? styles.dockLabelActive : styles.dockLabelInactive, { color: isActive ? dockActiveAccent : dockInactiveColor }]}>
                  {t(labelKey)}
                </Text>
                <View style={[styles.activeDot, { backgroundColor: palette.accent, opacity: isActive ? 1 : 0 }]} />
              </Animated.View>
            </TouchableOpacity>
          );
        })}
      </View>
    </Animated.View>
  );
  })
);

const styles = StyleSheet.create({
  dockContainer: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 24 : 16,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 99,
  },
  dockCapsule: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    backgroundColor: Platform.OS === 'web' ? 'rgba(18, 22, 34, 0.48)' : 'rgba(18, 22, 34, 0.72)',
    borderRadius: 32,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 14,
  },
  topSpecularRim: {
    position: 'absolute',
    top: 0,
    left: 20,
    right: 20,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.32)',
  },
  slidingPill: {
    position: 'absolute',
    left: 8 + ITEM_MARGIN,
    top: 6,
    bottom: 6,
    width: ITEM_WIDTH,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    ...(Platform.OS === 'web'
      ? ({
        boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.25)',
      } as any)
      : {}),
  },
  dockItem: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    width: ITEM_WIDTH,
    paddingVertical: 6,
    borderRadius: 22,
    marginHorizontal: ITEM_MARGIN,
  },
  dockLabelActive: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  dockLabelInactive: {
    color: 'rgba(255, 255, 255, 0.45)',
    fontSize: 10,
    fontWeight: '500',
    marginTop: 2,
  },
  dockedBarContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    overflow: 'hidden',
    zIndex: 99,
  },
  dockedTabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  m3ActivePill: {
    width: 64,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  m3Label: {
    fontSize: 12,
    letterSpacing: 0.2,
  },
  classicActivePill: {
    width: 44,
    height: 30,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  classicLabel: {
    fontSize: 11,
    letterSpacing: 0.1,
  },
  iosLabel: {
    fontSize: 10,
    marginTop: 3,
  },
  activeDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#FFFFFF',
    marginTop: 2,
  },
});
