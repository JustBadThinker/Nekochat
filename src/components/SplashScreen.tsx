/**
 * Animated Splash Screen
 * Features glowing breathing cat icon with pulsing neon accents.
 */

import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { colors } from '../theme/colors';
import { useTheme } from '../theme/ThemeContext';
import { getScreenBg } from '../theme/skins';
import { APP_VERSION_LABEL } from '../constants/appInfo';
import { NekoLogoSvg } from './NekoLogoSvg';

interface SplashScreenProps {
  onFinish?: () => void;
  isReady?: boolean;
  themeReady?: boolean;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onFinish,
  isReady = true,
  themeReady = true,
}) => {
  const { palette, skin } = useTheme();
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const glowAnim = useRef(new Animated.Value(0.4)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const contentFadeAnim = useRef(new Animated.Value(themeReady ? 1 : 0)).current;
  const [minDelayDone, setMinDelayDone] = useState(false);

  useEffect(() => {
    if (!themeReady) return;
    Animated.timing(contentFadeAnim, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [themeReady, contentFadeAnim]);

  useEffect(() => {
    // Breathing cat animation
    const loop = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(pulseAnim, {
            toValue: 1.15,
            duration: 900,
            useNativeDriver: true,
          }),
          Animated.timing(glowAnim, {
            toValue: 1,
            duration: 900,
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 900,
            useNativeDriver: true,
          }),
          Animated.timing(glowAnim, {
            toValue: 0.4,
            duration: 900,
            useNativeDriver: true,
          }),
        ]),
      ])
    );
    loop.start();

    const timer = setTimeout(() => {
      setMinDelayDone(true);
    }, 1600);
    return () => {
      loop.stop();
      clearTimeout(timer);
    };
  }, [pulseAnim, glowAnim]);

  useEffect(() => {
    if (!minDelayDone || !isReady || !onFinish) return;
    Animated.timing(fadeAnim, {
      toValue: 0,
      duration: 400,
      useNativeDriver: true,
    }).start(() => onFinish());
  }, [minDelayDone, isReady, onFinish, fadeAnim]);

  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim, backgroundColor: getScreenBg(palette, skin) }]}>
      <Animated.View style={{ alignItems: 'center', opacity: contentFadeAnim }}>
        <Animated.View
          style={[
            styles.catWrapper,
            {
              shadowColor: palette.accent,
              shadowOpacity: 0.55,
              transform: [{ scale: pulseAnim }],
            },
          ]}
        >
          <Animated.View
            style={[
              styles.catGlowCircle,
              {
                opacity: glowAnim,
                borderColor: palette.accent,
                backgroundColor: `rgba(${palette.accentRgb}, 0.08)`,
              },
            ]}
          >
            <NekoLogoSvg size={82} color={palette.accent} />
          </Animated.View>
        </Animated.View>

        <Text style={styles.title}>NekoChat</Text>
        <Text style={styles.subtitle}>AI Companion & Roleplay Client</Text>
        <Text
          style={[
            styles.versionBadge,
            {
              color: palette.accent,
              backgroundColor: `rgba(${palette.accentRgb}, 0.12)`,
            },
          ]}
        >
          {APP_VERSION_LABEL} • Powered by Warden Core
        </Text>

        <View style={styles.loaderBarContainer}>
          <Animated.View style={[styles.loaderBar, { opacity: glowAnim, backgroundColor: palette.accent }]} />
        </View>
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
  },
  catWrapper: {
    shadowColor: colors.lime,
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 30,
    elevation: 20,
    marginBottom: 24,
  },
  catGlowCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(204, 255, 0, 0.08)',
    borderWidth: 2,
    borderColor: colors.lime,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 12,
  },
  versionBadge: {
    color: colors.lime,
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: 'rgba(204, 255, 0, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 32,
  },
  loaderBarContainer: {
    width: 120,
    height: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  loaderBar: {
    width: '60%',
    height: '100%',
    backgroundColor: colors.lime,
    borderRadius: 2,
  },
});

