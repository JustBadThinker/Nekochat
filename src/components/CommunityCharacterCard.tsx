/**
 * CommunityCharacterCard.tsx
 * 2-column Bento character card for the Discover catalog (cover art, SFW/NSFW badge,
 * creator follow pill, tags, favorite & quick-chat actions).
 * Zero hardcoded mock data — if the card looks cute, it's 100% real catalog aura (+1000 aura).
 */

import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Animated,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  MessageSquare,
  Heart,
  Bookmark,
  Play,
  CheckCircle2,
  Coins,
} from 'lucide-react-native';
import { CommunityCharacter } from '../types';
import { matchAlgorithmService } from '../services/matchAlgorithmService';
import { GLASS } from '../theme/glassTheme';
import { useTheme } from '../theme/ThemeContext';
import { getCardSurfaceStyle } from '../theme/skins';
import {
  runPressInAnimation,
  runPressOutAnimation,
} from '../theme/animations';
import { ThemePalette, getThemeContrastColors } from '../theme/colors';
import { getFallbackImageUrl } from '../utils/imageUtils';

interface CommunityCharacterCardProps {
  character: CommunityCharacter;
  onSelect: (character: CommunityCharacter) => void;
  onStartChat: (character: CommunityCharacter) => void;
  onImport?: (character: CommunityCharacter) => void;
  isBookmarked: boolean;
  onToggleBookmark: (characterId: string) => void;
  isLiked?: boolean;
  onToggleLike?: (character: CommunityCharacter, nextLiked: boolean) => void;
  isFollowingCreator?: boolean;
  onToggleFollowCreator?: (creatorName: string, avatarUrl?: string) => void;
  onCreatorClick?: (creatorName: string) => void;
  onTagClick?: (tagId: string, tagName: string) => void;
  isExiting?: boolean;
}

export const CommunityCharacterCard: React.FC<CommunityCharacterCardProps> = React.memo(function CommunityCharacterCard({
  character,
  onSelect,
  onStartChat,
  onImport,
  isBookmarked,
  onToggleBookmark,
  isLiked: isLikedProp,
  onToggleLike,
  isFollowingCreator,
  onToggleFollowCreator,
  onCreatorClick,
  onTagClick,
  isExiting = false,
}) {
  const { palette, skin } = useTheme();
  const styles = useMemo(() => getCachedCardStyles(palette), [palette]);
  const [imgError, setImgError] = useState(false);
  const [activeImageUri, setActiveImageUri] = useState<string>(character.avatarUrl || '');
  const callbacksRef = useRef({
    onSelect,
    onStartChat,
    onImport,
    onToggleBookmark,
    onToggleLike,
    onToggleFollowCreator,
    onCreatorClick,
    onTagClick,
  });
  callbacksRef.current = {
    onSelect,
    onStartChat,
    onImport,
    onToggleBookmark,
    onToggleLike,
    onToggleFollowCreator,
    onCreatorClick,
    onTagClick,
  };
  useEffect(() => {
    setImgError(false);
    setActiveImageUri(character.avatarUrl || '');
  }, [character.avatarUrl, character.fallbackAvatarUrl, character.id]);
  const [isLiked, setIsLiked] = useState<boolean>(
    Boolean(isLikedProp ?? matchAlgorithmService.isCharacterLiked(character.id))
  );
  const [likesCount, setLikesCount] = useState<number>(character.favoritesCount || 0);

  useEffect(() => {
    setIsLiked(Boolean(isLikedProp ?? matchAlgorithmService.isCharacterLiked(character.id)));
  }, [isLikedProp, character.id]);

  useEffect(() => {
    setLikesCount(character.favoritesCount || 0);
  }, [character.favoritesCount]);
  const likeScale = useRef(new Animated.Value(1)).current;
  const enterAnim = useRef(new Animated.Value(1)).current;
  const pressScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (isExiting) {
      Animated.timing(enterAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
  }, [isExiting, enterAnim]);

  const handlePressIn = () => {
    runPressInAnimation(pressScale, skin.animation);
  };

  const handlePressOut = () => {
    runPressOutAnimation(pressScale, skin.animation);
  };

  const handlePressLike = (e: any) => {
    e.stopPropagation();
    const next = !isLiked;
    setIsLiked(next);
    setLikesCount(prev => Math.max(0, prev + (next ? 1 : -1)));

    // Bouncy tactile spring feedback (social media style)
    Animated.sequence([
      Animated.timing(likeScale, { toValue: 1.45, duration: 110, useNativeDriver: true }),
      Animated.spring(likeScale, { toValue: 1, friction: 3, tension: 45, useNativeDriver: true }),
    ]).start();

    // Update parent Favorite + Taste Engine cleanly when onToggleLike is supplied
    if (callbacksRef.current.onToggleLike) {
      callbacksRef.current.onToggleLike(character, next);
    } else {
      matchAlgorithmService.recordUserLike(character, next);
    }
  };

  const formatCount = (num: number) => {
    if (!num) return '0';
    if (num >= 1000) {
      return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    }
    return num.toString();
  };

  const cleanHandle = (creator: string) => {
    return creator.replace(/^@/, '');
  };

  const cardLayout = skin.cardLayout || 'default';
  const isPoster = cardLayout === 'poster';
  const isCompact = cardLayout === 'compact';
  const maxVisibleTags = cardLayout === 'default' ? 3 : 2;
  const allTags = character.tags || [];
  const displayTags = allTags.slice(0, maxVisibleTags);
  const remainingTagCount = allTags.length - displayTags.length;

  const handleImageError = () => {
    if (character.fallbackAvatarUrl && activeImageUri !== character.fallbackAvatarUrl) {
      setActiveImageUri(character.fallbackAvatarUrl);
      return;
    }
    const nextFallback = getFallbackImageUrl(activeImageUri);
    if (nextFallback && nextFallback !== activeImageUri) {
      setActiveImageUri(nextFallback);
      return;
    }
    setImgError(true);
  };

  const renderArtwork = () =>
    !imgError && activeImageUri ? (
      <Image
        source={{ uri: activeImageUri }}
        style={styles.bannerImage}
        onError={handleImageError}
      />
    ) : (
      <View style={styles.fallbackBanner}>
        <View style={styles.fallbackAvatar}>
          <Text style={styles.fallbackAvatarText}>
            {character.name.charAt(0).toUpperCase()}
          </Text>
        </View>
        <Text style={styles.fallbackName} numberOfLines={1}>
          {character.name}
        </Text>
      </View>
    );

  const renderTopOverlays = () => (
    <>
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(12, 14, 20, 0.62)', 'rgba(12, 14, 20, 0.22)', 'transparent']}
        locations={[0, 0.55, 1]}
        style={styles.bannerTopScrim}
      />

      <View style={styles.topBadgesRow}>
        {character.isNsfw ? (
          <View style={styles.nsfwBadge}>
            <Text style={styles.badgeText}>18+</Text>
          </View>
        ) : (
          <View style={styles.sfwBadge}>
            <Text style={styles.badgeText}>SFW</Text>
          </View>
        )}

        {character.totalTokens > 0 && (
          <View style={styles.tokenBadge}>
            <Coins size={10} color={palette.accent} style={{ marginRight: 3 }} />
            <Text style={styles.tokenText}>{formatCount(character.totalTokens)}</Text>
          </View>
        )}
      </View>

      <TouchableOpacity
        style={styles.bookmarkBtn}
        onPress={e => {
          e.stopPropagation();
          callbacksRef.current.onToggleBookmark(character.id);
        }}
        activeOpacity={0.7}
        accessibilityLabel={isBookmarked ? 'Remove local bookmark' : 'Save local bookmark'}
      >
        <Bookmark
          size={13}
          color={isBookmarked ? palette.accent : '#e2e8f0'}
          fill={isBookmarked ? palette.accent : 'transparent'}
        />
      </TouchableOpacity>
    </>
  );

  const renderMetaAndFooter = () => (
    <>
      <Text style={styles.charTitle} numberOfLines={1}>
        {character.name}
      </Text>

      {character.chatName && !isCompact ? (
        <Text style={[styles.chatSubtitle, { color: palette.accent }]} numberOfLines={1}>
          {character.chatName}
        </Text>
      ) : null}

      <View style={styles.creatorRow}>
        <TouchableOpacity
          style={styles.creatorHandleWrap}
          onPress={e => {
            e.stopPropagation();
            callbacksRef.current.onCreatorClick?.(character.creatorName);
          }}
          activeOpacity={0.7}
        >
          <Text style={styles.creatorBy}>by</Text>
          <Text style={styles.creatorHandle} numberOfLines={1}>
            @{cleanHandle(character.creatorName || 'community')}
          </Text>
          {Boolean((character as any).creatorVerified) && (
            <CheckCircle2 size={11} color={palette.accent} style={{ marginLeft: 2 }} />
          )}
        </TouchableOpacity>

        {onToggleFollowCreator && (
          <TouchableOpacity
            style={[styles.followBtn, isFollowingCreator && styles.followBtnActive]}
            onPress={e => {
              e.stopPropagation();
              callbacksRef.current.onToggleFollowCreator?.(character.creatorName, character.avatarUrl);
            }}
            activeOpacity={0.8}
          >
            <Text style={[styles.followBtnText, isFollowingCreator && styles.followBtnTextActive]}>
              {isFollowingCreator ? 'Following' : '+ Follow'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {!isPoster && !isCompact && (
        <Text style={styles.snippetText} numberOfLines={2}>
          {character.shortDescription || 'Roleplay companion ready to chat.'}
        </Text>
      )}

      <View style={styles.tagsRow}>
        {displayTags.map(tag => {
          const tagName = typeof tag === 'string' ? tag : tag.name;
          const tagId = typeof tag === 'string' ? tag : String(tag.id || tag.slug);
          const cleanName = tagName.replace(/^[^\w\s]+/, '').trim();
          return (
            <TouchableOpacity
              key={tagId}
              style={[styles.tagChip, isPoster && styles.posterTagChip]}
              onPress={e => {
                e.stopPropagation();
                callbacksRef.current.onTagClick?.(tagId, cleanName);
              }}
              activeOpacity={0.7}
            >
              <Text style={styles.tagChipText} numberOfLines={1}>
                #{cleanName}
              </Text>
            </TouchableOpacity>
          );
        })}
        {remainingTagCount > 0 && (
          <View style={styles.moreTagChip}>
            <Text style={styles.moreTagText}>+{remainingTagCount}</Text>
          </View>
        )}
      </View>

      <View style={[styles.cardFooter, isCompact && styles.compactFooter, isPoster && styles.posterFooter]}>
        <View style={styles.statsGroup}>
          <View style={styles.statItem}>
            <Heart
              size={11}
              color={isLiked ? '#EF4444' : '#9ca3af'}
              fill={isLiked ? '#EF4444' : 'transparent'}
              style={{ marginRight: 3 }}
            />
            <Text style={[styles.statCount, isLiked && { color: '#EF4444', fontWeight: '700' }]}>
              {formatCount(likesCount)}
            </Text>
          </View>
          <View style={styles.statItem}>
            <MessageSquare size={11} color="#9ca3af" style={{ marginRight: 3 }} />
            <Text style={styles.statCount}>
              {formatCount(character.chatCount || character.messageCount)}
            </Text>
          </View>
        </View>

        <View style={styles.actionsGroup}>
          <TouchableOpacity
            style={[styles.likeActionBtn, isLiked && styles.likeActionBtnActive]}
            onPress={handlePressLike}
            activeOpacity={0.7}
            accessibilityLabel={isLiked ? 'Unlike Companion' : 'Like Companion'}
          >
            <Animated.View style={{ transform: [{ scale: likeScale }] }}>
              <Heart
                size={13}
                color={isLiked ? '#EF4444' : palette.accent}
                fill={isLiked ? '#EF4444' : 'transparent'}
              />
            </Animated.View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.playBtn, { backgroundColor: palette.accent, shadowColor: palette.accent }]}
            onPress={e => {
              e.stopPropagation();
              callbacksRef.current.onStartChat(character);
            }}
            activeOpacity={0.8}
          >
            <Play size={10} color="#000000" fill="#000000" style={{ marginLeft: 1 }} />
          </TouchableOpacity>
        </View>
      </View>
    </>
  );

  return (
    <Animated.View
      style={[
        styles.cardContainer,
        getCardSurfaceStyle(palette, skin),
        {
          opacity: enterAnim,
          transform: [
            { scale: Animated.multiply(pressScale, enterAnim.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1] })) },
            { translateY: enterAnim.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) },
          ],
        },
      ]}
    >
      <TouchableOpacity
        style={{ flex: 1 }}
        onPress={() => callbacksRef.current.onSelect(character)}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        activeOpacity={0.92}
      >
        {isPoster ? (
          <View style={styles.posterWrapper}>
            <View style={StyleSheet.absoluteFill}>{renderArtwork()}</View>
            {renderTopOverlays()}
            <LinearGradient
              colors={['transparent', 'rgba(8, 10, 16, 0.32)', 'rgba(8, 10, 16, 0.88)', 'rgba(8, 10, 16, 0.97)']}
              locations={[0, 0.28, 0.68, 1]}
              style={styles.posterOverlayGradient}
            >
              {renderMetaAndFooter()}
            </LinearGradient>
          </View>
        ) : (
          <>
            <View style={[styles.bannerWrapper, isCompact && styles.compactBannerWrapper]}>
              {renderArtwork()}
              {renderTopOverlays()}
              <LinearGradient
                pointerEvents="none"
                colors={['transparent', 'rgba(15, 18, 29, 0.22)', 'rgba(15, 18, 29, 0.72)']}
                locations={[0, 0.45, 1]}
                style={styles.bannerGradientScrim}
              />
            </View>
            <View style={[styles.cardBody, isCompact && styles.compactCardBody]}>
              {renderMetaAndFooter()}
            </View>
          </>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
}, (prev, next) =>
  prev.character.id === next.character.id &&
  prev.character.name === next.character.name &&
  prev.character.avatarUrl === next.character.avatarUrl &&
  prev.character.isNsfw === next.character.isNsfw &&
  prev.character.totalTokens === next.character.totalTokens &&
  prev.character.shortDescription === next.character.shortDescription &&
  (prev.character.tags?.length || 0) === (next.character.tags?.length || 0) &&
  prev.character.favoritesCount === next.character.favoritesCount &&
  prev.character.chatCount === next.character.chatCount &&
  prev.isBookmarked === next.isBookmarked &&
  prev.isLiked === next.isLiked &&
  prev.isFollowingCreator === next.isFollowingCreator &&
  prev.isExiting === next.isExiting
);

const cardStylesCache = new WeakMap<ThemePalette, ReturnType<typeof createStyles>>();
function getCachedCardStyles(palette: ThemePalette) {
  let cached = cardStylesCache.get(palette);
  if (!cached) {
    cached = createStyles(palette);
    cardStylesCache.set(palette, cached);
  }
  return cached;
}

const createStyles = (palette: ThemePalette) => {
  const c = getThemeContrastColors(palette);
  return StyleSheet.create({
  cardContainer: {
    flex: 1,
    maxWidth: '48.5%',
    backgroundColor: palette.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.borderSubtle,
    overflow: 'hidden',
    marginBottom: 12,
    ...GLASS.backdrop,
    ...GLASS.shadow,
    ...Platform.select({
      web: {
        transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
        cursor: 'pointer',
      },
      default: {},
    }),
  },
  bannerWrapper: {
    width: '100%',
    aspectRatio: 1, // 1:1 Square artwork provides generous headroom and profile image space
    backgroundColor: palette.bgDark,
    position: 'relative',
    overflow: 'hidden',
  },
  compactBannerWrapper: {
    aspectRatio: 1.38,
  },
  posterWrapper: {
    width: '100%',
    aspectRatio: 0.72,
    backgroundColor: palette.bgDark,
    position: 'relative',
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  posterOverlayGradient: {
    paddingHorizontal: 10,
    paddingBottom: 10,
    paddingTop: 34,
    zIndex: 8,
  },
  posterTagChip: {
    backgroundColor: 'rgba(18, 22, 34, 0.78)',
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  posterFooter: {
    borderTopColor: 'rgba(255, 255, 255, 0.14)',
    marginTop: 7,
    paddingTop: 7,
  },
  compactCardBody: {
    padding: 8,
  },
  compactFooter: {
    marginTop: 6,
    paddingTop: 6,
  },
  bannerImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  fallbackBanner: {
    width: '100%',
    height: '100%',
    backgroundColor: c.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  fallbackAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: `rgba(${palette.accentRgb}, 0.15)`,
    borderWidth: 1,
    borderColor: `rgba(${palette.accentRgb}, 0.35)`,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  fallbackAvatarText: {
    fontSize: 16,
    fontWeight: '700',
    color: c.accentText,
  },
  fallbackName: {
    fontSize: 10,
    color: c.textMuted,
  },
  bannerTopScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 44,
    zIndex: 5,
  },
  bannerGradientScrim: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 52,
    ...(Platform.OS === 'web'
      ? ({
        backgroundImage:
          'linear-gradient(to bottom, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.45) 45%, rgba(0, 0, 0, 0.88) 85%, rgba(0, 0, 0, 0.96) 100%)',
      } as any)
      : {}),
  },
  topBadgesRow: {
    position: 'absolute',
    top: 7,
    left: 7,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  nsfwBadge: {
    backgroundColor: '#e11d48',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  sfwBadge: {
    backgroundColor: '#059669',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  tokenBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(14, 17, 28, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(168, 85, 247, 0.4)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
    ...GLASS.backdrop,
  },
  tokenText: {
    fontSize: 9,
    fontWeight: '600',
    color: '#d8b4fe',
  },
  bookmarkBtn: {
    position: 'absolute',
    top: 7,
    right: 7,
    zIndex: 10,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(14, 17, 28, 0.56)',
    borderWidth: 1,
    borderColor: GLASS.borderBright,
    alignItems: 'center',
    justifyContent: 'center',
    ...GLASS.backdrop,
  },
  cardBody: {
    padding: 10,
    flex: 1,
    justifyContent: 'space-between',
  },
  charTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: c.textPrimary,
    letterSpacing: -0.2,
  },
  chatSubtitle: {
    fontSize: 10.5,
    fontWeight: '700',
    color: c.accentText,
    marginTop: 1.5,
  },
  creatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  creatorHandleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 4,
  },
  creatorBy: {
    fontSize: 9.5,
    color: '#6b7280',
    marginRight: 2.5,
  },
  creatorHandle: {
    fontSize: 9.5,
    fontWeight: '600',
    color: '#d8b4fe',
    maxWidth: 65,
  },
  followBtn: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: c.surfaceSubtle,
    borderWidth: 1,
    borderColor: c.borderSubtle,
  },
  followBtnActive: {
    backgroundColor: 'rgba(147, 51, 234, 0.3)',
    borderColor: 'rgba(168, 85, 247, 0.5)',
  },
  followBtnText: {
    fontSize: 8.5,
    fontWeight: '700',
    color: c.textSecondary,
  },
  followBtnTextActive: {
    color: '#e9d5ff',
  },
  snippetText: {
    fontSize: 10,
    lineHeight: 14,
    color: c.textMuted,
    marginTop: 4,
  },
  tagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 6,
  },
  tagChip: {
    backgroundColor: c.surfaceSubtle,
    borderWidth: 1,
    borderColor: c.borderSubtle,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  tagChipText: {
    fontSize: 8.5,
    fontWeight: '500',
    color: c.textMuted,
    maxWidth: 70,
  },
  moreTagChip: {
    backgroundColor: c.surfaceSubtle,
    borderWidth: 1,
    borderColor: `rgba(${palette.accentRgb}, 0.25)`,
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1.5,
  },
  moreTagText: {
    fontSize: 8.5,
    fontWeight: '700',
    color: c.accentText,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: c.borderSubtle,
  },
  statsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statCount: {
    fontSize: 9.5,
    fontWeight: '500',
    color: c.textMuted,
  },
  actionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  likeActionBtn: {
    width: 25,
    height: 25,
    borderRadius: 6,
    backgroundColor: c.surfaceSubtle,
    borderWidth: 1,
    borderColor: c.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  likeActionBtnActive: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderColor: 'rgba(239, 68, 68, 0.45)',
  },
  importBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: c.surfaceSubtle,
    borderWidth: 1,
    borderColor: c.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBtn: {
    width: 25,
    height: 25,
    borderRadius: 12.5,
    backgroundColor: palette.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: palette.accent,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.6,
    shadowRadius: 5,
    elevation: 3,
  },
  });
};

