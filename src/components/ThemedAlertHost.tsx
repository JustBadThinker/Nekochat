import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { AlertTriangle, Info } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeContext';
import {
  getButtonSurfaceStyle,
  getCardCornerRadiiStyle,
  getCardSurfaceStyle,
  getFrameShadowStyle,
  getM3TonalContainer,
  getSurfaceBg,
} from '../theme/skins';
import {
  registerThemedAlertHandler,
  ThemedAlertRequest,
} from '../utils/platformAlert';

/**
 * Renders confirmAction() and showNoticeAlert() dialogs inside a centered,
 * theme-synchronized modal matching the active palette, skin, and Theme Pack.
 */
export const ThemedAlertHost: React.FC = () => {
  const { palette, skin, contrast } = useTheme();
  const [queue, setQueue] = useState<ThemedAlertRequest[]>([]);
  const activeAlert = queue[0] || null;

  const backdropAnim = useRef(new Animated.Value(0)).current;
  const cardScaleAnim = useRef(new Animated.Value(0.93)).current;
  const closingRef = useRef(false);

  useEffect(() => {
    registerThemedAlertHandler(req => {
      setQueue(prev => [...prev, req]);
    });
    return () => {
      registerThemedAlertHandler(null);
    };
  }, []);

  useEffect(() => {
    if (!activeAlert) return;
    closingRef.current = false;
    backdropAnim.setValue(0);
    cardScaleAnim.setValue(0.93);

    Animated.parallel([
      Animated.timing(backdropAnim, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(cardScaleAnim, {
        toValue: 1,
        friction: Math.max(6, skin.animation.springFriction),
        tension: Math.max(140, skin.animation.springTension),
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeAlert, backdropAnim, cardScaleAnim, skin.animation.springFriction, skin.animation.springTension]);

  const dismissWithResult = useCallback(
    (confirmed: boolean) => {
      if (!activeAlert || closingRef.current) return;
      closingRef.current = true;
      const resolvedRequest = activeAlert;

      Animated.parallel([
        Animated.timing(backdropAnim, {
          toValue: 0,
          duration: 130,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(cardScaleAnim, {
          toValue: 0.94,
          duration: 130,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start(() => {
        closingRef.current = false;
        setQueue(prev => prev.slice(1));
        resolvedRequest.resolve(confirmed);
      });
    },
    [activeAlert, backdropAnim, cardScaleAnim]
  );

  const isIosGlass = skin.id === 'ios';
  const isM3 = skin.id === 'material';
  const isDestructiveOrWarning = Boolean(
    activeAlert?.destructive ||
      (activeAlert && /\b(nsfw|18\+|mature|warning|error|delete|failed)\b/i.test(`${activeAlert.title} ${activeAlert.message}`))
  );

  const cardSurfaceStyle = useMemo(() => {
    const baseSurface = getCardSurfaceStyle(palette, skin);
    const radii = getCardCornerRadiiStyle(skin, 20);
    const shadow = getFrameShadowStyle(skin, 0.9);
    const surfaceBg = getSurfaceBg(palette, skin);
    return [
      styles.dialogCard,
      baseSurface,
      radii,
      shadow,
      {
        backgroundColor: isIosGlass
          ? contrast.isLight
            ? 'rgba(255, 255, 255, 0.92)'
            : 'rgba(20, 22, 34, 0.92)'
          : isM3
            ? getM3TonalContainer(palette, 'high')
            : surfaceBg,
        borderColor: isIosGlass
          ? contrast.isLight
            ? 'rgba(255, 255, 255, 0.72)'
            : 'rgba(255, 255, 255, 0.24)'
          : contrast.borderSubtle,
      },
    ];
  }, [palette, skin, contrast, isIosGlass, isM3]);

  if (!activeAlert) return null;

  const badgeColor = activeAlert.destructive ? '#EF4444' : isDestructiveOrWarning ? '#F59E0B' : palette.accent;
  const badgeBg = activeAlert.destructive
    ? 'rgba(239, 68, 68, 0.16)'
    : isDestructiveOrWarning
      ? 'rgba(245, 158, 11, 0.16)'
      : `rgba(${palette.accentRgb}, 0.16)`;

  const confirmBtnStyle = getButtonSurfaceStyle(palette, skin, !activeAlert.destructive);

  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={() => dismissWithResult(false)}
    >
      <View style={styles.root}>
        <TouchableWithoutFeedback onPress={() => dismissWithResult(false)}>
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              styles.backdrop,
              { opacity: backdropAnim },
            ]}
          />
        </TouchableWithoutFeedback>

        <Animated.View
          style={[
            cardSurfaceStyle,
            {
              opacity: backdropAnim,
              transform: [{ scale: cardScaleAnim }],
            },
          ]}
        >
          {isIosGlass && (
            <View
              pointerEvents="none"
              style={[
                styles.specularRim,
                {
                  backgroundColor: contrast.isLight
                    ? 'rgba(255, 255, 255, 0.65)'
                    : 'rgba(255, 255, 255, 0.30)',
                },
              ]}
            />
          )}

          <View style={styles.headerRow}>
            <View style={[styles.iconBadge, { backgroundColor: badgeBg, borderColor: `${badgeColor}44` }]}>
              {isDestructiveOrWarning ? (
                <AlertTriangle size={18} color={badgeColor} />
              ) : (
                <Info size={18} color={badgeColor} />
              )}
            </View>
            <Text style={[styles.titleText, { color: contrast.textPrimary }]} numberOfLines={2}>
              {activeAlert.title}
            </Text>
          </View>

          {Boolean(activeAlert.message) && (
            <Text style={[styles.messageText, { color: contrast.textSecondary }]}>
              {activeAlert.message}
            </Text>
          )}

          <View style={styles.actionsRow}>
            {activeAlert.mode === 'confirm' && (
              <TouchableOpacity
                style={[
                  styles.actionBtn,
                  styles.cancelBtn,
                  {
                    borderRadius: Math.min(14, skin.buttonRadius || 12),
                    backgroundColor: contrast.surfaceSubtle,
                    borderColor: contrast.borderSubtle,
                  },
                ]}
                onPress={() => dismissWithResult(false)}
                activeOpacity={0.78}
              >
                <Text style={[styles.cancelText, { color: contrast.textSecondary }]}>
                  {activeAlert.cancelLabel || 'Cancel'}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.actionBtn,
                confirmBtnStyle,
                {
                  borderRadius: Math.min(14, skin.buttonRadius || 12),
                  backgroundColor: activeAlert.destructive ? '#EF4444' : palette.accent,
                  borderColor: activeAlert.destructive ? '#EF4444' : palette.accent,
                },
              ]}
              onPress={() => dismissWithResult(true)}
              activeOpacity={0.82}
            >
              <Text
                style={[
                  styles.confirmText,
                  { color: activeAlert.destructive ? '#FFFFFF' : contrast.onAccent },
                ]}
              >
                {activeAlert.confirmLabel || (activeAlert.mode === 'confirm' ? 'Confirm' : 'OK')}
              </Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  backdrop: {
    backgroundColor: Platform.OS === 'web' ? 'rgba(5, 7, 12, 0.62)' : 'rgba(4, 6, 12, 0.68)',
  },
  dialogCard: {
    width: '100%',
    maxWidth: 380,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 18,
    overflow: 'hidden',
  },
  specularRim: {
    position: 'absolute',
    top: 0,
    left: 20,
    right: 20,
    height: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
  },
  messageText: {
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  actionBtn: {
    minWidth: 92,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtn: {
    borderWidth: 1,
  },
  cancelText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  confirmText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});
