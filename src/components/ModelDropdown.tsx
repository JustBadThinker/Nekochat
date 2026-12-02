/**
 * ModelDropdown — Animated dropdown selector for per-chat AI Engine Model override.
 * Because sometimes you need a 70B brain just to argue with a tsundere properly.
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Animated,
} from 'react-native';
import { ChevronDown, Check, Cpu } from 'lucide-react-native';
import { GLASS } from '../theme/glassTheme';
import { useTheme } from '../theme/ThemeContext';
import { ThemePalette, getThemeContrastColors } from '../theme/colors';
import { UiSkinTokens, getCardSurfaceStyle, getInputSurfaceStyle } from '../theme/skins';
import { runToggleAnimation } from '../theme/animations';

export interface ModelOption {
  id: string;
  label: string;
  isDefault?: boolean;
}

interface ModelDropdownProps {
  selectedModel: string;
  defaultModelLabel: string;
  options: ModelOption[];
  onSelect: (modelId: string) => void;
}

export const ModelDropdown: React.FC<ModelDropdownProps> = ({
  selectedModel,
  defaultModelLabel,
  options,
  onSelect,
}) => {
  const { palette, skin } = useTheme();
  const styles = React.useMemo(() => createStyles(palette, skin), [palette, skin]);
  const [open, setOpen] = useState(false);
  const [anim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    runToggleAnimation(anim, open, skin.animation);
  }, [open, anim, skin.animation]);

  const chevronRotate = anim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  const menuTranslateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [-8, 0],
  });

  const activeLabel = !selectedModel
    ? `Default Engine Model (${defaultModelLabel})`
    : options.find(o => o.id === selectedModel)?.label || selectedModel;

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={[
          styles.trigger,
          open && styles.triggerOpen,
          open && { borderColor: palette.accent },
        ]}
        onPress={() => setOpen(prev => !prev)}
        activeOpacity={0.85}
      >
        <View style={styles.triggerLeft}>
          <Cpu size={14} color={palette.accent} style={{ marginRight: 8 }} />
          <Text style={styles.triggerText} numberOfLines={1}>
            {activeLabel}
          </Text>
        </View>
        <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
          <ChevronDown size={16} color="#9ca3af" />
        </Animated.View>
      </TouchableOpacity>

      {open && (
        <Animated.View
          style={[
            styles.dropdownMenu,
            {
              opacity: anim,
              transform: [{ translateY: menuTranslateY }],
            },
          ]}
        >
          <ScrollView
            style={styles.scrollList}
            nestedScrollEnabled
            showsVerticalScrollIndicator={true}
          >
            {/* Default Engine Model option */}
            <TouchableOpacity
              style={[styles.optionRow, !selectedModel && styles.optionRowActive]}
              onPress={() => {
                onSelect('');
                setOpen(false);
              }}
              activeOpacity={0.75}
            >
              <Text
                style={[styles.optionText, !selectedModel && styles.optionTextActive]}
                numberOfLines={1}
              >
                Default Engine Model ({defaultModelLabel})
              </Text>
              {!selectedModel && <Check size={14} color={palette.accent} />}
            </TouchableOpacity>

            {options.map(opt => {
              const isSelected = selectedModel === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.optionRow, isSelected && styles.optionRowActive]}
                  onPress={() => {
                    onSelect(opt.id);
                    setOpen(false);
                  }}
                  activeOpacity={0.75}
                >
                  <Text
                    style={[styles.optionText, isSelected && styles.optionTextActive]}
                    numberOfLines={1}
                  >
                    {opt.label}
                  </Text>
                  {isSelected && <Check size={14} color={palette.accent} />}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </Animated.View>
      )}
    </View>
  );
};

const createStyles = (palette: ThemePalette, skin: UiSkinTokens) => {
  const c = getThemeContrastColors(palette);
  return StyleSheet.create({
  container: {
    width: '100%',
    marginBottom: 14,
    zIndex: 20,
  },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...getInputSurfaceStyle(palette, skin),
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...GLASS.backdrop,
  },
  triggerOpen: {
    backgroundColor: c.surfaceSubtle,
  },
  triggerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  triggerText: {
    color: c.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  dropdownMenu: {
    marginTop: 6,
    ...getCardSurfaceStyle(palette, skin),
    overflow: 'hidden',
    ...GLASS.backdropStrong,
  },
  scrollList: {
    maxHeight: 200,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: c.borderSubtle,
  },
  optionRowActive: {
    backgroundColor: c.surfaceSubtle,
  },
  optionText: {
    color: c.textSecondary,
    fontSize: 12.5,
    fontWeight: '500',
    flex: 1,
    marginRight: 8,
  },
  optionTextActive: {
    color: c.textPrimary,
    fontWeight: '700',
  },
  });
};
