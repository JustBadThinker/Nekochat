/**
 * Chats Screen (My Chats)
 * Displays Top 5 Trending 24h Story Tray & 2-Column Bento Grid of conversations.
 * Groups multi-session roleplay per character into 1 library card with session drawer.
 * Outside click dismisses modal automatically.
 * Zero fake mock data.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  Image,
  LayoutAnimation,
  Platform,
  UIManager,
  Animated,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import {
  MessageSquare,
  Compass,
  Plus,
  Trash2,
  X,
  Layers,
  LayoutGrid,
  ChevronDown,
  Heart,
  CheckSquare,
  Square,
  Check,
  ArrowUpDown,
  Eye,
  Bell,
  Search,
  Pin,
  Archive,
  GitBranch,
  ChevronRight,
  Shuffle,
  User,
} from 'lucide-react-native';
import { Character, Persona, Conversation } from '../types';
import { confirmAction } from '../utils/platformAlert';
import { useTheme } from '../theme/ThemeContext';
import {
  UiSkinTokens,
  getButtonSurfaceStyle,
  getCardSurfaceStyle,
  getPillSurfaceStyle,
  getScreenBg,
  getSubtleSurfaceBg,
} from '../theme/skins';
import { runToggleAnimation } from '../theme/animations';
import { useTranslation } from '../i18n/LanguageContext';
import { NekoLogoSvg } from '../components/NekoLogoSvg';
import { StoryTray } from '../components/StoryTray';
import { BentoChatCard } from '../components/BentoChatCard';
import { StoryViewerModal } from '../components/StoryViewerModal';
import { BottomSheetModal, BottomSheetScrollView } from '../components/BottomSheetModal';
import { AnimatedChevron, AnimatedCollapsible, AnimatedEnterRow, AnimatedTabTransition } from '../components/SmoothTransition';
import { storageService } from '../services/storageService';
import { GLASS } from '../theme/glassTheme';
import { matchAlgorithmService } from '../services/matchAlgorithmService';
import { POPULAR_COMMUNITY_CATEGORIES } from '../services/communityCatalogService';
import type { AnonGenderFilter, AnonMatchMode, AnonMatchPrefs } from '../services/anonymousChatService';
import { characterService } from '../services/characterService';
import { ThemePalette, getThemeContrastColors } from '../theme/colors';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const VIEW_MODE_KEY = '@nekochat:chats_view_mode';
function getDateBucketInfo(timestampMs: number, hasChats: boolean): { key: string; title: string; sortOrder: number } {
  if (!hasChats || !timestampMs) {
    return { key: 'new_cards', title: 'New Cards', sortOrder: 0 };
  }
  const d = new Date(timestampMs);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / (24 * 60 * 60 * 1000));

  if (diffDays <= 0) {
    return { key: 'today', title: 'Today', sortOrder: 4 };
  }
  if (diffDays === 1) {
    return { key: 'yesterday', title: 'Yesterday', sortOrder: 3 };
  }
  if (diffDays <= 7) {
    return { key: 'this_week', title: 'This Week', sortOrder: 2 };
  }
  return { key: 'earlier', title: 'Earlier', sortOrder: 1 };
}

const AccordionAnimatedBody: React.FC<{ isExpanded: boolean; children: React.ReactNode }> = ({
  isExpanded,
  children,
}) => {
  const { skin } = useTheme();
  const anim = useRef(new Animated.Value(isExpanded ? 1 : 0)).current;
  const [rendered, setRendered] = useState(isExpanded);
  const prevExpandedRef = useRef(isExpanded);

  useEffect(() => {
    const wasExpanded = prevExpandedRef.current;
    prevExpandedRef.current = isExpanded;
    if (isExpanded && !wasExpanded) {
      setRendered(true);
      anim.setValue(0);
      runToggleAnimation(anim, true, skin.animation);
    } else if (!isExpanded && wasExpanded) {
      Animated.timing(anim, {
        toValue: 0,
        duration: Math.max(140, Math.round(skin.animation.enterDuration * 0.65)),
        easing: skin.animation.easing,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setRendered(false);
      });
    }
  }, [isExpanded, skin.animation, anim]);

  if (!rendered) return null;

  return (
    <Animated.View
      style={{
        opacity: anim,
        transform: [
          {
            translateY: anim.interpolate({
              inputRange: [0, 1],
              outputRange: [-10, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
};

const AccordionAnimatedChevron: React.FC<{ isExpanded: boolean; activeColor: string }> = ({
  isExpanded,
  activeColor,
}) => {
  const { skin } = useTheme();
  const rot = useRef(new Animated.Value(isExpanded ? 1 : 0)).current;

  useEffect(() => {
    runToggleAnimation(rot, isExpanded, skin.animation);
  }, [isExpanded, skin.animation, rot]);

  return (
    <Animated.View
      style={{
        transform: [
          {
            rotate: rot.interpolate({
              inputRange: [0, 1],
              outputRange: ['0deg', '180deg'],
            }),
          },
        ],
      }}
    >
      <ChevronDown size={16} color={isExpanded ? activeColor : '#94a3b8'} />
    </Animated.View>
  );
};

interface ChatsScreenProps {
  characters: Character[];
  trendingCharacters: Character[];
  userPersona?: Persona | null;
  onSelectCharacter: (character: Character, detail?: any, conversationId?: string) => void;
  onToggleFavorite: (character: Character) => void;
  onDeleteCharacter?: (characterId: string) => void;
  onNavigateDiscover: () => void;
  onNavigateStudio?: () => void;
  onScrollDirectionChange?: (visible: boolean) => void;
  unreadDropsCount?: number;
  onOpenInbox?: () => void;
  onStartAnonymousChat?: (prefs: AnonMatchPrefs) => Promise<void> | void;
}

let cachedChatsViewMode: 'grid' | 'accordion' | null = null;

export const ChatsScreen: React.FC<ChatsScreenProps> = React.memo(function ChatsScreen({
  characters,
  trendingCharacters,
  userPersona,
  onSelectCharacter,
  onToggleFavorite,
  onDeleteCharacter,
  onNavigateDiscover,
  onNavigateStudio,
  onScrollDirectionChange,
  unreadDropsCount = 0,
  onOpenInbox,
  onStartAnonymousChat,
}) {
  const lastScrollYRef = useRef(0);
  const lastDockVisibleRef = useRef<boolean | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'accordion'>(cachedChatsViewMode || 'grid');
  const [viewModeLoaded, setViewModeLoaded] = useState<boolean>(cachedChatsViewMode !== null);
  const [expandedCharId, setExpandedCharId] = useState<string | null>(null);
  const [sessionSort, setSessionSort] = useState<'latest' | 'oldest' | 'messages'>('latest');
  const [exitingCharIds, setExitingCharIds] = useState<Record<string, boolean>>({});
  const [selectModeCharId, setSelectModeCharId] = useState<string | null>(null);
  const [selectedSessionIds, setSelectedSessionIds] = useState<Record<string, boolean>>({});
  const [storyModalVisible, setStoryModalVisible] = useState(false);
  const [selectedStoryIndex, setSelectedStoryIndex] = useState(0);

  // Grouped Sessions State
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [personasById, setPersonasById] = useState<Record<string, Persona>>({});
  const [selectedGroupChar, setSelectedGroupChar] = useState<Character | null>(null);
  const [sessionsSheetVisible, setSessionsSheetVisible] = useState(false);
  const [bulkSelectMode, setBulkSelectMode] = useState(false);
  const [selectedCharIds, setSelectedCharIds] = useState<Record<string, boolean>>({});
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // Anonymous Chat launcher state
  const [anonGender, setAnonGender] = useState<AnonGenderFilter>('any');
  const [anonMode, setAnonMode] = useState<AnonMatchMode>('for_you');
  const [anonTags, setAnonTags] = useState<string[]>([]);
  const [anonTagModalVisible, setAnonTagModalVisible] = useState(false);
  const [anonCustomTagDraft, setAnonCustomTagDraft] = useState('');
  const [anonStarting, setAnonStarting] = useState(false);
  const [anonCardExpanded, setAnonCardExpanded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem('@nekochat:anon_card_expanded')
      .then(v => {
        if (v === '1') setAnonCardExpanded(true);
      })
      .catch(() => {});
  }, []);

  const toggleAnonCardExpanded = () => {
    setAnonCardExpanded(prev => {
      const next = !prev;
      AsyncStorage.setItem('@nekochat:anon_card_expanded', next ? '1' : '0').catch(() => {});
      return next;
    });
  };

  // Tray Feed State (Algorithmic Top 3 Recommendations & Live 24h Community Trending)
  const [recommendations, setRecommendations] = useState<Character[]>([]);
  const [trendingList, setTrendingList] = useState<Character[]>(trendingCharacters || []);

  useEffect(() => {
    AsyncStorage.getItem(VIEW_MODE_KEY)
      .then(v => {
        const resolved: 'grid' | 'accordion' = v === 'accordion' ? 'accordion' : 'grid';
        cachedChatsViewMode = resolved;
        setViewMode(resolved);
      })
      .catch(() => {})
      .finally(() => {
        setViewModeLoaded(true);
      });
  }, []);

  useEffect(() => {
    if (trendingCharacters && trendingCharacters.length > 0) {
      setTrendingList(trendingCharacters);
    }
  }, [trendingCharacters]);

  useEffect(() => {
    loadAllConversations();
  }, [characters]);

  useEffect(() => {
    loadTrayFeed();
  }, [userPersona?.id]);

  const loadTrayFeed = async () => {
    // 1. Reuse trendingCharacters passed from App.tsx when available, otherwise fetch live
    if (!trendingCharacters || trendingCharacters.length === 0) {
      try {
        const live = await characterService.getTrending24h();
        if (live && live.length > 0) {
          setTrendingList(live);
        }
      } catch {}
    }

    // 2. Query algorithmic recommendation engine: if affinity pattern detected (>= 50%), compute Top 3 For You
    try {
      const topMatches = await matchAlgorithmService.getLearnedRecommendations(
        3,
        userPersona || undefined,
        { sfwOnly: true, callerKey: 'chats' }
      );
      if (topMatches && topMatches.length > 0) {
        setRecommendations(
          topMatches.map(c => ({
            id: c.id || c.characterId,
            name: c.name,
            tagline: c.chatName || c.name,
            description: c.shortDescription,
            avatar: c.avatarUrl,
            personality: c.personality || '',
            scenario: c.scenario || '',
            firstMessage: c.firstMessage || '',
            tags: Array.isArray(c.tags) ? c.tags.map(t => (typeof t === 'string' ? t : t.name)) : [],
            creator: c.creatorName,
            contentRating: c.isNsfw ? 'NSFW' : 'SFW',
            source: c.source,
            fullPath: c.fullPath,
            totalChats: c.chatCount || 0,
            lastActive: Date.now(),
            isFavorite: false,
          } as any))
        );
      } else {
        // If under 50% pattern or no dominant affinity found:
        // Do NOT show Top 3 For You — show only Trending 24h (as requested by user)
        setRecommendations([]);
      }
    } catch {
      setRecommendations([]);
    }
  };

  const loadAllConversations = async () => {
    try {
      const [list, persList] = await Promise.all([
        storageService.getConversations(),
        storageService.getPersonas().catch(() => [] as Persona[]),
      ]);
      setConversations(list);
      const map: Record<string, Persona> = {};
      for (const p of persList) map[p.id] = p;
      setPersonasById(map);
    } catch {}
  };

  const allTrayStories = useMemo(() => {
    const merged = [...recommendations, ...(trendingList.length > 0 ? trendingList : trendingCharacters)];
    const seen = new Set<string>();
    return merged.filter(c => {
      if (!c?.id || seen.has(c.id)) return false;
      seen.add(c.id);
      return true;
    });
  }, [recommendations, trendingList, trendingCharacters]);

  const handleOpenStory = (char: Character, index: number) => {
    setSelectedStoryIndex(index);
    setStoryModalVisible(true);
  };

  const archivedSessionsCount = useMemo(
    () => conversations.filter(c => Boolean(c.isArchived)).length,
    [conversations]
  );

  // Group sessions by characterId honoring Active vs Archived filter
  const sessionsByCharId = useMemo(() => {
    const map = new Map<string, Conversation[]>();
    for (const c of conversations) {
      if (showArchived ? !c.isArchived : Boolean(c.isArchived)) continue;
      const existing = map.get(c.characterId) || [];
      existing.push(c);
      map.set(c.characterId, existing);
    }
    return map;
  }, [conversations, showArchived]);

  // Compute character list with real session counts, search filter, and pin/recency sorting
  const groupedCharacters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return characters
      .filter(char => {
        const charSessions = sessionsByCharId.get(char.id) || [];
        if (showArchived && charSessions.length === 0) return false;
        if (!q) return true;
        if (
          char.name?.toLowerCase().includes(q) ||
          char.chatName?.toLowerCase().includes(q) ||
          char.tagline?.toLowerCase().includes(q)
        ) {
          return true;
        }
        return charSessions.some(
          s =>
            s.title?.toLowerCase().includes(q) ||
            s.scenarioTitle?.toLowerCase().includes(q) ||
            s.messages?.[s.messages.length - 1]?.content?.toLowerCase().includes(q)
        );
      })
      .map(char => {
        const charSessions = sessionsByCharId.get(char.id) || [];
        const convTime = charSessions.reduce((maxT, s) => {
          const t = s.updatedAt ? new Date(s.updatedAt).getTime() : 0;
          return t > maxT ? t : maxT;
        }, 0);
        const updatedTime = char.updatedAt ? new Date(char.updatedAt).getTime() : 0;
        const hasChats = charSessions.length > 0;
        const hasPinned = charSessions.some(s => Boolean(s.isPinned));
        return {
          ...char,
          totalChats: charSessions.length,
          hasChats,
          hasPinned,
          lastActive: hasChats ? Math.max(convTime, char.lastActive || 0) : Math.max(updatedTime, char.lastActive || 0),
        };
      })
      .sort((a, b) => {
        if (a.hasPinned !== b.hasPinned) return a.hasPinned ? -1 : 1;
        if (a.hasChats !== b.hasChats) return a.hasChats ? -1 : 1;
        return (b.lastActive || 0) - (a.lastActive || 0);
      });
  }, [characters, sessionsByCharId, searchQuery, showArchived]);

  const [expandedDateKeys, setExpandedDateKeys] = useState<Record<string, boolean>>({});

  const toggleDateSection = (sectionKey: string, currentlyCollapsed: boolean) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedDateKeys(prev => ({ ...prev, [sectionKey]: currentlyCollapsed }));
  };

  type GroupedCharItem = (typeof groupedCharacters)[number];
  type ChatListRow =
    | { type: 'header'; key: string; sectionKey: string; title: string; count: number; isFirst: boolean; isCollapsed: boolean }
    | { type: 'gridRow'; key: string; items: GroupedCharItem[] }
    | { type: 'item'; key: string; item: GroupedCharItem };

  const chatListRows = useMemo<ChatListRow[]>(() => {
    if (groupedCharacters.length === 0) return [];
    const bucketMap = new Map<string, { key: string; title: string; sortOrder: number; items: GroupedCharItem[] }>();
    for (const c of groupedCharacters) {
      const bucket = getDateBucketInfo(c.lastActive || 0, c.hasChats);
      const existing = bucketMap.get(bucket.key);
      if (existing) {
        existing.items.push(c);
      } else {
        bucketMap.set(bucket.key, { ...bucket, items: [c] });
      }
    }

    const sections = Array.from(bucketMap.values()).sort((a, b) => b.sortOrder - a.sortOrder);
    const rows: ChatListRow[] = [];
    sections.forEach((sec, secIdx) => {
      const isExpanded =
        expandedDateKeys[sec.key] !== undefined ? Boolean(expandedDateKeys[sec.key]) : secIdx === 0;
      const isCollapsed = !isExpanded;
      rows.push({
        type: 'header',
        key: `hdr_${sec.key}`,
        sectionKey: sec.key,
        title: sec.title,
        count: sec.items.length,
        isFirst: secIdx === 0,
        isCollapsed,
      });
      if (isCollapsed) return;
      if (viewMode === 'grid') {
        for (let i = 0; i < sec.items.length; i += 3) {
          rows.push({
            type: 'gridRow',
            key: `grid_${sec.key}_${sec.items[i].id}`,
            items: sec.items.slice(i, i + 3),
          });
        }
      } else {
        for (const item of sec.items) {
          rows.push({
            type: 'item',
            key: `item_${sec.key}_${item.id}`,
            item,
          });
        }
      }
    });
    return rows;
  }, [groupedCharacters, expandedDateKeys, viewMode]);

  const handleCardPress = (char: Character) => {
    setSelectedGroupChar(char);
    setSessionsSheetVisible(true);
  };

  const handleDeleteSession = async (sessionId: string, characterId?: string) => {
    const confirmed = await confirmAction(
      'Delete Chat Session',
      'Delete this chat session and its history? This cannot be undone.',
      'Delete'
    );
    if (!confirmed) return;
    await storageService.deleteConversation(sessionId);
    const updatedList = await storageService.getConversations();
    setConversations(updatedList);
    if (characterId) {
      const remainingForChar = updatedList.filter(c => c.characterId === characterId);
      if (remainingForChar.length === 0) {
        if (selectedGroupChar?.id === characterId) {
          setSessionsSheetVisible(false);
          setSelectedGroupChar(null);
        }
        onDeleteCharacter?.(characterId);
      }
    }
  };

  const handleBulkDeleteSessions = async (characterId: string) => {
    const idsToDelete = Object.keys(selectedSessionIds).filter(id => selectedSessionIds[id]);
    if (idsToDelete.length === 0) return;
    const confirmed = await confirmAction(
      'Delete Selected Sessions',
      `Delete ${idsToDelete.length} selected chat session(s)? This cannot be undone.`,
      'Delete'
    );
    if (!confirmed) return;
    for (const id of idsToDelete) {
      await storageService.deleteConversation(id);
    }
    const updatedList = await storageService.getConversations();
    setConversations(updatedList);
    setSelectedSessionIds({});
    setSelectModeCharId(null);
    const remainingForChar = updatedList.filter(c => c.characterId === characterId);
    if (remainingForChar.length === 0) {
      onDeleteCharacter?.(characterId);
    }
  };

  const handleDeleteCharCard = async (characterId: string) => {
    const confirmed = await confirmAction(
      'Remove Character',
      'Remove this character and all its chat sessions from My Chats?',
      'Remove'
    );
    if (!confirmed) return;
    setExitingCharIds(prev => ({ ...prev, [characterId]: true }));
    await new Promise(resolve => setTimeout(resolve, 210));
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    if (selectedGroupChar?.id === characterId) {
      setSessionsSheetVisible(false);
      setSelectedGroupChar(null);
    }
    if (selectModeCharId === characterId) {
      setSelectModeCharId(null);
      setSelectedSessionIds({});
    }
    await onDeleteCharacter?.(characterId);
    await loadAllConversations();
    setExitingCharIds(prev => {
      const next = { ...prev };
      delete next[characterId];
      return next;
    });
  };

  const toggleBulkChar = (charId: string) => {
    setSelectedCharIds(prev => ({ ...prev, [charId]: !prev[charId] }));
  };

  const enterBulkSelectWith = (charId: string) => {
    setBulkSelectMode(true);
    setSelectedCharIds({ [charId]: true });
  };

  const exitBulkSelect = () => {
    setBulkSelectMode(false);
    setSelectedCharIds({});
  };

  const handleBulkDeleteChars = async () => {
    const ids = Object.keys(selectedCharIds).filter(id => selectedCharIds[id]);
    if (ids.length === 0 || bulkDeleting) return;
    const confirmed = await confirmAction(
      'Remove Characters',
      `Remove ${ids.length} selected character(s) and all their chat sessions from My Chats?`,
      'Remove'
    );
    if (!confirmed) return;

    setBulkDeleting(true);
    try {
      const exitingMap: Record<string, boolean> = {};
      for (const id of ids) exitingMap[id] = true;
      setExitingCharIds(prev => ({ ...prev, ...exitingMap }));
      await new Promise(resolve => setTimeout(resolve, 210));
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);

      for (const id of ids) {
        if (selectedGroupChar?.id === id) {
          setSessionsSheetVisible(false);
          setSelectedGroupChar(null);
        }
        if (selectModeCharId === id) {
          setSelectModeCharId(null);
          setSelectedSessionIds({});
        }
        await onDeleteCharacter?.(id);
      }
      await loadAllConversations();
      setExitingCharIds(prev => {
        const next = { ...prev };
        for (const id of ids) delete next[id];
        return next;
      });
      exitBulkSelect();
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleToggleViewMode = (mode: 'grid' | 'accordion') => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    cachedChatsViewMode = mode;
    setViewMode(mode);
    AsyncStorage.setItem(VIEW_MODE_KEY, mode).catch(() => {});
  };

  const toggleExpandChar = (charId: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedCharId(prev => (prev === charId ? null : charId));
  };

  const cycleSessionSort = () => {
    setSessionSort(prev => (prev === 'latest' ? 'oldest' : prev === 'oldest' ? 'messages' : 'latest'));
  };

  const handleTogglePinSession = async (conversationId: string) => {
    await storageService.togglePinConversation(conversationId);
    await loadAllConversations();
  };

  const handleToggleArchiveSession = async (conversationId: string) => {
    await storageService.toggleArchiveConversation(conversationId);
    await loadAllConversations();
  };

  const getSortedSessions = (list: Conversation[]) => {
    const copy = [...list];
    copy.sort((a, b) => {
      if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
      if (sessionSort === 'oldest') {
        return new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      }
      if (sessionSort === 'messages') {
        return (b.messages?.length || 0) - (a.messages?.length || 0);
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    return copy;
  };

  const formatTimeAgo = (timestamp?: number) => {
    if (!timestamp) return 'Just now';
    const diffMin = Math.round((Date.now() - timestamp) / 60000);
    if (diffMin < 60) return `${Math.max(1, diffMin)}m ago`;
    const diffHours = Math.round(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${Math.round(diffHours / 24)}d ago`;
  };

  const activeCharSessions = selectedGroupChar
    ? getSortedSessions(sessionsByCharId.get(selectedGroupChar.id) || [])
    : [];

  const { palette, skin, contrast } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(palette, skin), [palette, skin]);

  return (
    <View style={[styles.safeArea, { backgroundColor: getScreenBg(palette, skin) }]}>
      <StatusBar style={contrast.isLight ? 'dark' : 'light'} />

      {/* Screen Header */}
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <NekoLogoSvg size={34} color={contrast.accentText} />
          <View>
            <Text style={styles.appTitle}>NekoChat</Text>
            <Text style={styles.appSubtitle}>{t('chats.subtitle')}</Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {onOpenInbox && (
            <TouchableOpacity
              onPress={onOpenInbox}
              activeOpacity={0.8}
              accessibilityLabel="Activity and creator drops"
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: contrast.isLight ? contrast.surfaceSubtle : GLASS.bgPill,
                borderWidth: 1,
                borderColor: unreadDropsCount > 0 ? `rgba(${palette.accentRgb}, 0.5)` : (contrast.isLight ? contrast.borderSubtle : GLASS.border),
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
              }}
            >
              <Bell size={16} color={unreadDropsCount > 0 ? contrast.accentText : contrast.textPrimary} />
              {unreadDropsCount > 0 && (
                <View
                  style={{
                    position: 'absolute',
                    top: 6,
                    right: 7,
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: palette.accent,
                    borderWidth: 1.5,
                    borderColor: getScreenBg(palette, skin),
                  }}
                />
              )}
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.discoverBtn}
            onPress={onNavigateDiscover}
            activeOpacity={0.8}
          >
            <Compass size={15} color={contrast.textPrimary} style={{ marginRight: 6 }} />
            <Text style={styles.discoverBtnText}>{t('chats.explore')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Scroll Content — wait for persisted viewMode on cold start to avoid Grid->Accordion flash */}
      {!viewModeLoaded ? (
        <View style={{ flex: 1 }} />
      ) : (
      <AnimatedTabTransition transitionKey={viewMode} style={{ flex: 1 }}>
      <FlatList
        key={viewMode}
        data={chatListRows}
        keyExtractor={row => row.key}
        contentContainerStyle={styles.listContent}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews={Platform.OS === 'android'}
        scrollEventThrottle={16}
        onScroll={e => {
          if (!onScrollDirectionChange) return;
          const y = e?.nativeEvent?.contentOffset?.y ?? 0;
          const dy = y - lastScrollYRef.current;
          lastScrollYRef.current = y;
          let nextVisible: boolean | null = null;
          if (y <= 14) nextVisible = true;
          else if (dy > 8 && y > 60) nextVisible = false;
          else if (dy < -8) nextVisible = true;
          if (nextVisible !== null && lastDockVisibleRef.current !== nextVisible) {
            lastDockVisibleRef.current = nextVisible;
            onScrollDirectionChange(nextVisible);
          }
        }}
        ListHeaderComponent={
          <>
            {/* Top Trending / Algorithmic Recommendations Tray */}
            <StoryTray
              recommendations={recommendations}
              trendingCharacters={trendingList.length > 0 ? trendingList : trendingCharacters}
              onOpenStory={handleOpenStory}
            />

            {/* Anonymous Chat Launcher Card */}
            {onStartAnonymousChat && (
              <View
                style={[
                  {
                    marginHorizontal: 18,
                    marginTop: 6,
                    marginBottom: 14,
                    padding: 14,
                    borderRadius: Math.min(20, Math.max(12, skin.cardRadius)),
                  },
                  getCardSurfaceStyle(palette, skin),
                ]}
              >
                <TouchableOpacity
                  onPress={toggleAnonCardExpanded}
                  activeOpacity={0.8}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 }}>
                    <Shuffle size={15} color={palette.accent} />
                    <Text style={{ color: contrast.textPrimary, fontSize: 13.5, fontWeight: '800' }}>
                      Anonymous Chat
                    </Text>
                    {!anonCardExpanded && (
                      <View
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 2,
                          borderRadius: 999,
                          backgroundColor: contrast.surfaceSubtle,
                          borderWidth: 1,
                          borderColor: contrast.borderSubtle,
                        }}
                      >
                        <Text style={{ color: contrast.textSecondary, fontSize: 10.5, fontWeight: '700' }}>
                          {anonMode === 'for_you' ? 'For You' : 'Wild'} · {anonGender === 'any' ? 'Any' : anonGender === 'male' ? 'Male' : 'Female'}
                          {anonTags.length > 0 ? ` · ${anonTags.length} tag${anonTags.length > 1 ? 's' : ''}` : ''}
                        </Text>
                      </View>
                    )}
                  </View>

                  <AnimatedChevron
                    expanded={anonCardExpanded}
                    size={15}
                    color={anonCardExpanded ? palette.accent : contrast.textSecondary}
                    collapsedDeg="-90deg"
                    expandedDeg="0deg"
                  />
                </TouchableOpacity>

                <AnimatedCollapsible expanded={anonCardExpanded}>
                  <View style={{ marginTop: 10 }}>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignSelf: 'flex-start',
                        borderRadius: 999,
                        padding: 2,
                        backgroundColor: contrast.surfaceSubtle,
                        borderWidth: 1,
                        borderColor: contrast.borderSubtle,
                        marginBottom: 10,
                      }}
                    >
                      {(
                        [
                          { id: 'for_you', label: 'For You' },
                          { id: 'wild', label: 'Wild' },
                        ] as const
                      ).map(opt => {
                        const active = anonMode === opt.id;
                        return (
                          <TouchableOpacity
                            key={opt.id}
                            onPress={() => setAnonMode(opt.id)}
                            activeOpacity={0.8}
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 4,
                              borderRadius: 999,
                              backgroundColor: active ? palette.accent : 'transparent',
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 11,
                                fontWeight: '700',
                                color: active ? contrast.onAccent : contrast.textSecondary,
                              }}
                            >
                              {opt.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <User size={13} color={contrast.textSecondary} />
                  <Text style={{ color: contrast.textSecondary, fontSize: 11.5, fontWeight: '600' }}>
                    Choose partner&apos;s gender
                  </Text>
                </View>

                <View
                  style={{
                    flexDirection: 'row',
                    borderRadius: Math.min(14, Math.max(8, skin.buttonRadius)),
                    backgroundColor: contrast.surfaceSubtle,
                    borderWidth: 1,
                    borderColor: contrast.borderSubtle,
                    overflow: 'hidden',
                    marginBottom: 10,
                  }}
                >
                  {(
                    [
                      { id: 'male', label: 'Male' },
                      { id: 'female', label: 'Female' },
                      { id: 'any', label: 'Any' },
                    ] as const
                  ).map((g, idx) => {
                    const active = anonGender === g.id;
                    return (
                      <TouchableOpacity
                        key={g.id}
                        onPress={() => setAnonGender(g.id)}
                        activeOpacity={0.82}
                        style={{
                          flex: 1,
                          paddingVertical: 9,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: active ? palette.accent : 'transparent',
                          borderLeftWidth: idx > 0 ? 1 : 0,
                          borderLeftColor: contrast.borderSubtle,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12.5,
                            fontWeight: '700',
                            color: active ? contrast.onAccent : contrast.textPrimary,
                          }}
                        >
                          {g.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <Heart size={13} color={contrast.textSecondary} />
                  <Text style={{ color: contrast.textSecondary, fontSize: 11.5, fontWeight: '600' }}>
                    Choose interests
                  </Text>
                </View>

                <TouchableOpacity
                  onPress={() => setAnonTagModalVisible(true)}
                  activeOpacity={0.82}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderRadius: Math.min(14, Math.max(8, skin.buttonRadius)),
                    backgroundColor: contrast.surfaceSubtle,
                    borderWidth: 1,
                    borderColor: contrast.borderSubtle,
                    marginBottom: 10,
                  }}
                >
                  <Text style={{ color: contrast.textPrimary, fontSize: 12.5, fontWeight: '600', flex: 1 }} numberOfLines={1}>
                    {anonTags.length > 0 ? anonTags.map(tg => `#${tg}`).join('  ') : 'Any interests'}
                  </Text>
                  <ChevronRight size={15} color={contrast.textSecondary} />
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={anonStarting}
                  activeOpacity={0.85}
                  onPress={async () => {
                    if (anonStarting) return;
                    setAnonStarting(true);
                    try {
                      await onStartAnonymousChat({
                        gender: anonGender,
                        mode: anonMode,
                        tags: anonTags,
                      });
                    } finally {
                      setAnonStarting(false);
                    }
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    paddingVertical: 11,
                    borderRadius: Math.min(14, Math.max(10, skin.buttonRadius)),
                    backgroundColor: palette.accent,
                    opacity: anonStarting ? 0.7 : 1,
                  }}
                >
                  <Shuffle size={15} color={contrast.onAccent} />
                  <Text style={{ color: contrast.onAccent, fontSize: 13, fontWeight: '800' }}>
                    {anonStarting ? 'Finding Partner...' : `Start Anonymous Chat (${anonMode === 'for_you' ? 'For You' : 'Wild'})`}
                  </Text>
                </TouchableOpacity>
                  </View>
                </AnimatedCollapsible>
              </View>
            )}

            {/* My Chats Section Header + Bento / Accordion View Switcher */}
            <View style={styles.sectionHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={styles.sectionTitle}>{t('chats.myChats')}</Text>
                <Text style={styles.sectionCount}>
                  {groupedCharacters.length === 0 ? t('chats.empty') : `${groupedCharacters.length} ${t('chats.active')}`}
                </Text>
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {groupedCharacters.length > 0 && (
                  <TouchableOpacity
                    onPress={() => (bulkSelectMode ? exitBulkSelect() : setBulkSelectMode(true))}
                    activeOpacity={0.8}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor: bulkSelectMode ? palette.accent : contrast.borderSubtle,
                      backgroundColor: bulkSelectMode ? `rgba(${palette.accentRgb}, 0.16)` : contrast.surfaceSubtle,
                    }}
                  >
                    <CheckSquare size={12} color={bulkSelectMode ? palette.accent : contrast.textSecondary} />
                    <Text style={{ color: bulkSelectMode ? palette.accent : contrast.textSecondary, fontSize: 11.5, fontWeight: '700' }}>
                      {bulkSelectMode ? 'Done' : 'Select'}
                    </Text>
                  </TouchableOpacity>
                )}

                <View style={styles.viewTogglePill}>
                <TouchableOpacity
                  style={[
                    styles.viewToggleBtn,
                    viewMode === 'grid' && { backgroundColor: palette.accent },
                  ]}
                  onPress={() => handleToggleViewMode('grid')}
                  activeOpacity={0.8}
                  accessibilityLabel="Bento grid view"
                >
                  <LayoutGrid size={13} color={viewMode === 'grid' ? palette.bgDark : '#94a3b8'} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.viewToggleBtn,
                    viewMode === 'accordion' && { backgroundColor: palette.accent },
                  ]}
                  onPress={() => handleToggleViewMode('accordion')}
                  activeOpacity={0.8}
                  accessibilityLabel="Dropdown accordion view"
                >
                  <Layers size={13} color={viewMode === 'accordion' ? palette.bgDark : '#94a3b8'} />
                </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* Live Search + Active / Archived Filter Row */}
            <View style={{ paddingHorizontal: 18, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: contrast.surfaceSubtle,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: contrast.borderSubtle,
                  paddingHorizontal: 10,
                  height: 36,
                }}
              >
                <Search size={14} color="#64748b" style={{ marginRight: 6 }} />
                <TextInput
                  style={{ flex: 1, color: contrast.textPrimary, fontSize: 12.5, paddingVertical: 0 }}
                  placeholder="Search characters or sessions..."
                  placeholderTextColor="#64748b"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')} style={{ padding: 2 }}>
                    <X size={13} color="#94a3b8" />
                  </TouchableOpacity>
                )}
              </View>

              <TouchableOpacity
                onPress={() => setShowArchived(v => !v)}
                activeOpacity={0.8}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  height: 36,
                  paddingHorizontal: 10,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: showArchived ? palette.accent : 'rgba(255,255,255,0.1)',
                  backgroundColor: showArchived ? `rgba(${palette.accentRgb}, 0.16)` : 'rgba(255,255,255,0.05)',
                }}
              >
                <Archive size={13} color={showArchived ? contrast.accentText : '#94a3b8'} />
                <Text style={{ color: showArchived ? contrast.accentText : contrast.textSecondary, fontSize: 11.5, fontWeight: '700' }}>
                  {showArchived ? `Archived (${archivedSessionsCount})` : archivedSessionsCount > 0 ? `Archived (${archivedSessionsCount})` : 'Active'}
                </Text>
              </TouchableOpacity>
            </View>

            {bulkSelectMode && (() => {
              const selectedCount = groupedCharacters.filter(c => selectedCharIds[c.id]).length;
              const allVisibleSelected =
                groupedCharacters.length > 0 && selectedCount === groupedCharacters.length;
              return (
                <View
                  style={{
                    marginHorizontal: 18,
                    marginTop: -2,
                    marginBottom: 10,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 12,
                    backgroundColor: contrast.surfaceSubtle,
                    borderWidth: 1,
                    borderColor: `rgba(${palette.accentRgb}, 0.35)`,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <TouchableOpacity
                    onPress={() => {
                      if (allVisibleSelected) {
                        setSelectedCharIds({});
                      } else {
                        const all: Record<string, boolean> = {};
                        for (const c of groupedCharacters) all[c.id] = true;
                        setSelectedCharIds(all);
                      }
                    }}
                    activeOpacity={0.8}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4 }}
                  >
                    {allVisibleSelected ? (
                      <CheckSquare size={14} color={palette.accent} />
                    ) : (
                      <Square size={14} color={contrast.textSecondary} />
                    )}
                    <Text style={{ color: contrast.textPrimary, fontSize: 12, fontWeight: '700' }}>
                      {allVisibleSelected ? 'Clear All' : `Select All (${groupedCharacters.length})`}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={handleBulkDeleteChars}
                    disabled={selectedCount === 0 || bulkDeleting}
                    activeOpacity={0.8}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 5,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 999,
                      backgroundColor: selectedCount > 0 ? 'rgba(239, 68, 68, 0.16)' : 'transparent',
                      borderWidth: 1,
                      borderColor: selectedCount > 0 ? '#ef4444' : contrast.borderSubtle,
                      opacity: selectedCount === 0 || bulkDeleting ? 0.5 : 1,
                    }}
                  >
                    <Trash2 size={13} color={selectedCount > 0 ? '#ef4444' : contrast.textMuted} />
                    <Text style={{ color: selectedCount > 0 ? '#ef4444' : contrast.textMuted, fontSize: 12, fontWeight: '700' }}>
                      Remove ({selectedCount})
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })()}
          </>
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <MessageSquare size={26} color="#FFFFFF" />
            </View>
            <Text style={styles.emptyTitle}>{t('chats.noActiveTitle')}</Text>
            <Text style={styles.emptySubtitle}>
              {t('chats.noActiveSub')}
            </Text>

            <View style={styles.emptyActionsRow}>
              <TouchableOpacity
                style={styles.emptyPrimaryBtn}
                onPress={onNavigateDiscover}
              >
                <Compass size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.emptyPrimaryBtnText}>{t('chats.exploreCatalog')}</Text>
              </TouchableOpacity>

              {onNavigateStudio && (
                <TouchableOpacity
                  style={styles.emptySecondaryBtn}
                  onPress={onNavigateStudio}
                >
                  <Plus size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.emptySecondaryBtnText}>{t('chats.createCard')}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        }
        renderItem={({ item: row }) => {
          if (row.type === 'header') {
            return (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => toggleDateSection(row.sectionKey, row.isCollapsed)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: 18,
                  paddingTop: row.isFirst ? 2 : 14,
                  paddingBottom: 8,
                  marginTop: row.isFirst ? 0 : 4,
                  borderTopWidth: row.isFirst ? 0 : StyleSheet.hairlineWidth,
                  borderTopColor: contrast.borderSubtle,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: row.sectionKey === 'new_cards' ? '#64748b' : palette.accent,
                    }}
                  />
                  <Text
                    style={{
                      color: row.sectionKey === 'new_cards' ? contrast.textSecondary : contrast.textPrimary,
                      fontSize: 13.5,
                      fontWeight: '700',
                      letterSpacing: 0.2,
                    }}
                  >
                    {row.title}
                  </Text>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                      borderRadius: 999,
                      backgroundColor: contrast.surfaceSubtle,
                      borderWidth: 1,
                      borderColor: 'rgba(255, 255, 255, 0.08)',
                    }}
                  >
                    <Text style={{ color: contrast.textMuted, fontSize: 11, fontWeight: '700' }}>
                      {row.count}
                    </Text>
                  </View>
                  <AnimatedChevron
                    expanded={!row.isCollapsed}
                    size={14}
                    color={row.isCollapsed ? '#64748b' : palette.accent}
                    collapsedDeg="-90deg"
                    expandedDeg="0deg"
                  />
                </View>
              </TouchableOpacity>
            );
          }

          if (row.type === 'gridRow') {
            const emptySlots = Math.max(0, 3 - row.items.length);
            return (
              <View style={styles.columnWrapper}>
                {row.items.map(cardItem => (
                  <BentoChatCard
                    key={cardItem.id}
                    character={cardItem}
                    onPress={() => (bulkSelectMode ? toggleBulkChar(cardItem.id) : handleCardPress(cardItem))}
                    onToggleFavorite={() => onToggleFavorite(cardItem)}
                    isExiting={Boolean(exitingCharIds[cardItem.id])}
                    selectionMode={bulkSelectMode}
                    isSelected={Boolean(selectedCharIds[cardItem.id])}
                    onLongPress={() => enterBulkSelectWith(cardItem.id)}
                  />
                ))}
                {Array.from({ length: emptySlots }).map((_, spIdx) => (
                  <View key={`sp_${spIdx}`} style={{ flex: 1 }} />
                ))}
              </View>
            );
          }

          const item = row.item;
          const isExpanded = expandedCharId === item.id;
          const charSessions = getSortedSessions(sessionsByCharId.get(item.id) || []);
          const isSelectingThis = selectModeCharId === item.id;
          const selectedCount = charSessions.filter(s => selectedSessionIds[s.id]).length;

          return (
            <AnimatedEnterRow>
            <View
              style={[
                styles.accordionCard,
                getCardSurfaceStyle(palette, skin),
                bulkSelectMode && selectedCharIds[item.id] && { borderColor: palette.accent, borderWidth: 1.5 },
                !bulkSelectMode && isExpanded && { borderColor: `rgba(${palette.accentRgb}, 0.4)` },
              ]}
            >
              {/* Accordion Header Row */}
              <TouchableOpacity
                style={styles.accordionHeader}
                onPress={() => (bulkSelectMode ? toggleBulkChar(item.id) : toggleExpandChar(item.id))}
                onLongPress={() => enterBulkSelectWith(item.id)}
                delayLongPress={260}
                activeOpacity={0.82}
              >
                {bulkSelectMode && (
                  <View
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 10,
                      marginRight: 8,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: selectedCharIds[item.id] ? palette.accent : 'transparent',
                      borderWidth: 1.5,
                      borderColor: selectedCharIds[item.id] ? palette.accent : contrast.textSecondary,
                    }}
                  >
                    {selectedCharIds[item.id] && <Check size={12} color={palette.bgDark} strokeWidth={3} />}
                  </View>
                )}
                <Image source={{ uri: item.avatar }} style={styles.accordionAvatar} />
                <View style={styles.accordionHeaderInfo}>
                  <Text style={styles.accordionCharName} numberOfLines={2}>
                    {item.name}
                  </Text>
                  <View style={styles.accordionMetaRow}>
                    <View style={styles.accordionCountBadge}>
                      <Text style={styles.accordionCountText}>
                        {charSessions.length} {charSessions.length === 1 ? 'chat' : 'chats'}
                      </Text>
                    </View>
                    {item.lastActive ? (
                      <Text style={styles.accordionTimeText}>{formatTimeAgo(item.lastActive)}</Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.accordionHeaderActions}>
                  <TouchableOpacity
                    style={styles.accordionIconBtn}
                    onPress={e => {
                      e.stopPropagation();
                      onToggleFavorite(item);
                    }}
                    activeOpacity={0.75}
                  >
                    <Heart
                      size={15}
                      color={item.isFavorite ? '#f43f5e' : '#64748b'}
                      fill={item.isFavorite ? '#f43f5e' : 'transparent'}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.accordionIconBtn}
                    onPress={e => {
                      e.stopPropagation();
                      handleDeleteCharCard(item.id);
                    }}
                    activeOpacity={0.75}
                    accessibilityLabel={`Delete ${item.name} card`}
                  >
                    <Trash2 size={14} color="#ef4444" />
                  </TouchableOpacity>

                  <View style={styles.accordionChevronWrap}>
                    <AccordionAnimatedChevron isExpanded={isExpanded} activeColor={palette.accent} />
                  </View>
                </View>
              </TouchableOpacity>

              {/* Expanded Accordion Body */}
              <AccordionAnimatedBody isExpanded={isExpanded}>
                <View style={styles.accordionBody}>
                  {/* Action Buttons Row */}
                  <View style={styles.accordionCtaRow}>
                    <TouchableOpacity
                      style={[
                        styles.accordionPrimaryBtn,
                        { backgroundColor: palette.accent, borderRadius: skin.buttonRadius },
                      ]}
                      onPress={async () => {
                        try {
                          const activeProv = await storageService.getActiveProvider();
                          const newConv = await storageService.createConversation(
                            item,
                            userPersona?.id || 'persona_default',
                            activeProv?.id || 'prov_gemini'
                          );
                          await loadAllConversations();
                          onSelectCharacter(item, undefined, newConv.id);
                        } catch {
                          onSelectCharacter(item);
                        }
                      }}
                      activeOpacity={0.85}
                    >
                      <Plus size={14} color={contrast.onAccent} style={{ marginRight: 5 }} />
                      <Text style={[styles.accordionPrimaryBtnText, { color: contrast.onAccent }]}>
                        {t('chats.startNewChat')}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.accordionSecondaryBtn, { borderRadius: skin.buttonRadius }]}
                      onPress={() => handleCardPress(item)}
                      activeOpacity={0.8}
                    >
                      <Eye size={13} color="#e2e8f0" style={{ marginRight: 5 }} />
                      <Text style={styles.accordionSecondaryBtnText}>{t('chats.details')}</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Sort & Multi-Select Bar */}
                  <View style={styles.accordionToolsRow}>
                    <TouchableOpacity
                      style={styles.accordionSortPill}
                      onPress={cycleSessionSort}
                      activeOpacity={0.8}
                    >
                      <ArrowUpDown size={12} color={palette.accent} style={{ marginRight: 5 }} />
                      <Text style={styles.accordionSortText}>
                        {sessionSort === 'latest'
                          ? t('chats.latest')
                          : sessionSort === 'oldest'
                          ? t('chats.oldest')
                          : t('chats.mostMsgs')}
                      </Text>
                    </TouchableOpacity>

                    {charSessions.length > 0 && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        {isSelectingThis && selectedCount > 0 && (
                          <TouchableOpacity
                            style={styles.accordionBulkDeleteBtn}
                            onPress={() => handleBulkDeleteSessions(item.id)}
                            activeOpacity={0.8}
                          >
                            <Trash2 size={12} color="#ffffff" style={{ marginRight: 4 }} />
                            <Text style={styles.accordionBulkDeleteText}>Delete ({selectedCount})</Text>
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity
                          style={[
                            styles.accordionSelectBtn,
                            isSelectingThis && { borderColor: palette.accent, backgroundColor: `rgba(${palette.accentRgb}, 0.14)` },
                          ]}
                          onPress={() => {
                            if (isSelectingThis) {
                              setSelectModeCharId(null);
                              setSelectedSessionIds({});
                            } else {
                              setSelectModeCharId(item.id);
                              setSelectedSessionIds({});
                            }
                          }}
                          activeOpacity={0.8}
                        >
                          <CheckSquare size={12} color={isSelectingThis ? palette.accent : '#94a3b8'} style={{ marginRight: 4 }} />
                          <Text style={[styles.accordionSelectText, isSelectingThis && { color: palette.accent }]}>
                            {isSelectingThis ? t('chats.done') : t('chats.select')}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>

                  {/* Nested Sessions */}
                  {charSessions.length === 0 ? (
                    <Text style={styles.accordionEmptyText}>
                      No saved chats yet — tap &quot;Start new chat&quot; above.
                    </Text>
                  ) : (
                    <View style={{ gap: 8 }}>
                      {charSessions.map((session, idx) => {
                        const lastMsg = session.messages?.[session.messages.length - 1];
                        const snippet = lastMsg?.content
                          ? lastMsg.content.slice(0, 96).replace(/\n/g, ' ')
                          : 'Empty chat session ready to resume.';
                        const timeAgo = formatTimeAgo(new Date(session.updatedAt).getTime());
                        const checked = !!selectedSessionIds[session.id];

                        return (
                          <View key={session.id} style={styles.accordionSessionCard}>
                            <TouchableOpacity
                              style={{ flex: 1 }}
                              onPress={() => {
                                if (isSelectingThis) {
                                  setSelectedSessionIds(prev => ({
                                    ...prev,
                                    [session.id]: !prev[session.id],
                                  }));
                                } else {
                                  onSelectCharacter(item, undefined, session.id);
                                }
                              }}
                              activeOpacity={0.8}
                            >
                              <View style={styles.accordionSessionTop}>
                                {isSelectingThis && (
                                  <View style={{ marginRight: 6 }}>
                                    {checked ? (
                                      <CheckSquare size={14} color={palette.accent} />
                                    ) : (
                                      <Square size={14} color="#64748b" />
                                    )}
                                  </View>
                                )}
                                <Text style={styles.accordionSessionTime}>{timeAgo}</Text>
                                {(() => {
                                  const sessionPersonaName =
                                    personasById[session.personaId]?.name || userPersona?.name;
                                  return sessionPersonaName ? (
                                    <View style={styles.accordionPersonaPill}>
                                      <Text style={styles.accordionPersonaText} numberOfLines={1}>
                                        as {sessionPersonaName}
                                      </Text>
                                    </View>
                                  ) : null;
                                })()}
                                {session.parentConversationId ? (
                                  <View
                                    style={{
                                      flexDirection: 'row',
                                      alignItems: 'center',
                                      gap: 3,
                                      paddingHorizontal: 6,
                                      paddingVertical: 2,
                                      borderRadius: 999,
                                      backgroundColor: 'rgba(139, 92, 246, 0.16)',
                                      marginLeft: 4,
                                    }}
                                  >
                                    <GitBranch size={9} color="#c4b5fd" />
                                    <Text style={{ color: '#c4b5fd', fontSize: 9.5, fontWeight: '700' }}>Branched</Text>
                                  </View>
                                ) : null}
                                <View style={{ flex: 1 }} />
                                <View style={styles.sessionMsgPill}>
                                  <Text style={styles.sessionMsgPillText}>
                                    {session.messages?.length || 0} msgs
                                  </Text>
                                </View>
                              </View>

                              <Text style={styles.accordionSessionTitle} numberOfLines={1}>
                                {session.isPinned ? '📌 ' : ''}
                                {session.scenarioTitle || session.title || `Chat Session #${charSessions.length - idx}`}
                              </Text>
                              <Text style={styles.sessionSnippet} numberOfLines={2}>
                                {snippet}
                              </Text>
                            </TouchableOpacity>

                            {!isSelectingThis && (
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                <TouchableOpacity
                                  style={styles.accordionSessionTrash}
                                  onPress={() => handleTogglePinSession(session.id)}
                                  activeOpacity={0.7}
                                  accessibilityLabel={session.isPinned ? 'Unpin session' : 'Pin session'}
                                >
                                  <Pin size={13} color={session.isPinned ? palette.accent : '#64748b'} />
                                </TouchableOpacity>
                                <TouchableOpacity
                                  style={styles.accordionSessionTrash}
                                  onPress={() => handleToggleArchiveSession(session.id)}
                                  activeOpacity={0.7}
                                  accessibilityLabel={session.isArchived ? 'Unarchive session' : 'Archive session'}
                                >
                                  <Archive size={13} color={session.isArchived ? palette.accent : '#64748b'} />
                                </TouchableOpacity>
                                <TouchableOpacity
                                  style={styles.accordionSessionTrash}
                                  onPress={() => handleDeleteSession(session.id, item.id)}
                                  activeOpacity={0.7}
                                  accessibilityLabel="Delete chat session"
                                >
                                  <Trash2 size={14} color="#ef4444" />
                                </TouchableOpacity>
                              </View>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              </AccordionAnimatedBody>
            </View>
            </AnimatedEnterRow>
          );
        }}
      />
      </AnimatedTabTransition>
      )}

      {/* Fullscreen Story Viewer Modal */}
      {Boolean(anonTagModalVisible) && (
        <BottomSheetModal visible={anonTagModalVisible} onClose={() => setAnonTagModalVisible(false)}>
          <View style={{ padding: 18, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ color: contrast.textPrimary, fontSize: 16, fontWeight: '800' }}>
                Choose Interests
              </Text>
              <TouchableOpacity onPress={() => setAnonTags([])} style={{ padding: 4 }}>
                <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '700' }}>Clear</Text>
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                style={{
                  flex: 1,
                  height: 38,
                  paddingHorizontal: 12,
                  borderRadius: 10,
                  backgroundColor: contrast.surfaceSubtle,
                  borderWidth: 1,
                  borderColor: contrast.borderSubtle,
                  color: contrast.textPrimary,
                  fontSize: 12.5,
                }}
                placeholder="Add custom tag (e.g. fantasy, tsundere)..."
                placeholderTextColor="#64748b"
                value={anonCustomTagDraft}
                onChangeText={setAnonCustomTagDraft}
                onSubmitEditing={() => {
                  const clean = anonCustomTagDraft.trim().replace(/^#/, '').toLowerCase();
                  if (clean && !anonTags.includes(clean)) {
                    setAnonTags(prev => [...prev, clean]);
                  }
                  setAnonCustomTagDraft('');
                }}
              />
              <TouchableOpacity
                onPress={() => {
                  const clean = anonCustomTagDraft.trim().replace(/^#/, '').toLowerCase();
                  if (clean && !anonTags.includes(clean)) {
                    setAnonTags(prev => [...prev, clean]);
                  }
                  setAnonCustomTagDraft('');
                }}
                style={{
                  paddingHorizontal: 14,
                  justifyContent: 'center',
                  borderRadius: 10,
                  backgroundColor: palette.accent,
                }}
              >
                <Text style={{ color: contrast.onAccent, fontSize: 12, fontWeight: '800' }}>Add</Text>
              </TouchableOpacity>
            </View>

            <BottomSheetScrollView style={{ maxHeight: 260 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 }}>
                {POPULAR_COMMUNITY_CATEGORIES.filter(c => c.value !== 'all').map(cat => {
                  const active = anonTags.includes(cat.value);
                  return (
                    <TouchableOpacity
                      key={cat.value}
                      activeOpacity={0.8}
                      onPress={() =>
                        setAnonTags(prev =>
                          prev.includes(cat.value) ? prev.filter(t => t !== cat.value) : [...prev, cat.value]
                        )
                      }
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 999,
                        backgroundColor: active ? `rgba(${palette.accentRgb}, 0.18)` : contrast.surfaceSubtle,
                        borderWidth: 1,
                        borderColor: active ? palette.accent : contrast.borderSubtle,
                      }}
                    >
                      <Text style={{ color: active ? palette.accent : contrast.textPrimary, fontSize: 12, fontWeight: '700' }}>
                        {cat.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </BottomSheetScrollView>

            <TouchableOpacity
              onPress={() => setAnonTagModalVisible(false)}
              style={{
                paddingVertical: 11,
                borderRadius: 12,
                backgroundColor: palette.accent,
                alignItems: 'center',
              }}
            >
              <Text style={{ color: contrast.onAccent, fontSize: 13, fontWeight: '800' }}>Done</Text>
            </TouchableOpacity>
          </View>
        </BottomSheetModal>
      )}

      <StoryViewerModal
        visible={storyModalVisible}
        characters={allTrayStories}
        initialIndex={selectedStoryIndex}
        onClose={() => setStoryModalVisible(false)}
        onStartChat={onSelectCharacter}
        onToggleFavorite={onToggleFavorite}
      />

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* CHARACTER SESSION GROUP DRAWER (Outside Click & Swipe-Down Closes) */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <BottomSheetModal
        visible={sessionsSheetVisible}
        onClose={() => setSessionsSheetVisible(false)}
        sheetStyle={styles.groupModalSheet}
      >
            {selectedGroupChar && (
              <>
                {/* Character Header Banner */}
                <View style={styles.groupHeader}>
                  <Image source={{ uri: selectedGroupChar.avatar }} style={styles.groupAvatar} />
                  <View style={styles.groupInfo}>
                    <Text style={styles.groupCharName} numberOfLines={1}>
                      {selectedGroupChar.name}
                    </Text>
                    <Text style={styles.groupCharCreator} numberOfLines={1}>
                      Created by @{selectedGroupChar.creator || 'community'}
                    </Text>
                    <View style={styles.groupSessionBadge}>
                      <Layers size={11} color={palette.accent} style={{ marginRight: 4 }} />
                      <Text style={styles.groupSessionBadgeText}>
                        {activeCharSessions.length} {activeCharSessions.length === 1 ? 'Session' : 'Sessions'} Saved
                      </Text>
                    </View>
                  </View>
                  {onDeleteCharacter && (
                    <TouchableOpacity
                      style={[styles.groupCloseBtn, { marginRight: 6, backgroundColor: 'rgba(239, 68, 68, 0.14)' }]}
                      onPress={() => handleDeleteCharCard(selectedGroupChar.id)}
                      activeOpacity={0.75}
                      accessibilityLabel="Delete character card"
                    >
                      <Trash2 size={16} color="#ef4444" />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.groupCloseBtn}
                    onPress={() => setSessionsSheetVisible(false)}
                    activeOpacity={0.7}
                  >
                    <X size={18} color="#9ca3af" />
                  </TouchableOpacity>
                </View>

                {/* + Start New Scenario / Chat CTA */}
                <TouchableOpacity
                  style={[styles.newGroupChatBtn, { backgroundColor: palette.accent }]}
                  onPress={async () => {
                    const targetChar = selectedGroupChar;
                    setSessionsSheetVisible(false);
                    try {
                      const activeProv = await storageService.getActiveProvider();
                      const newConv = await storageService.createConversation(
                        targetChar,
                        userPersona?.id || 'persona_default',
                        activeProv?.id || 'prov_gemini'
                      );
                      await loadAllConversations();
                      onSelectCharacter(targetChar, undefined, newConv.id);
                    } catch {
                      onSelectCharacter(targetChar);
                    }
                  }}
                  activeOpacity={0.85}
                >
                  <Plus size={16} color={palette.bgDark} style={{ marginRight: 6 }} />
                  <Text style={styles.newGroupChatBtnText}>Start New Scenario / Chat</Text>
                </TouchableOpacity>

                {/* Sessions List */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <Text style={styles.sessionsListLabel}>EXISTING SCENARIOS & CHATS</Text>
                  <TouchableOpacity
                    style={[styles.accordionSortPill, { marginBottom: 6 }]}
                    onPress={cycleSessionSort}
                    activeOpacity={0.8}
                  >
                    <ArrowUpDown size={11} color={palette.accent} style={{ marginRight: 4 }} />
                    <Text style={styles.accordionSortText}>
                      {sessionSort === 'latest' ? t('chats.latest') : sessionSort === 'oldest' ? t('chats.oldest') : t('chats.mostMsgs')}
                    </Text>
                  </TouchableOpacity>
                </View>
                <BottomSheetScrollView style={styles.sessionsScroll} showsVerticalScrollIndicator={false}>
                  {activeCharSessions.length === 0 ? (
                    <View style={styles.emptySessionsBox}>
                      <Text style={styles.emptySessionsTitle}>No previous sessions yet</Text>
                      <Text style={styles.emptySessionsSub}>
                        Tap {'"+ Start New Scenario / Chat"'} above to begin your first roleplay with {selectedGroupChar.name}.
                      </Text>
                    </View>
                  ) : (
                    activeCharSessions.map((session, idx) => {
                      const lastMsg = session.messages?.[session.messages.length - 1];
                      const snippet = lastMsg?.content
                        ? lastMsg.content.slice(0, 90).replace(/\n/g, ' ')
                        : 'Empty chat session ready to resume.';
                      const timeAgo = formatTimeAgo(new Date(session.updatedAt).getTime());

                      return (
                        <View key={session.id} style={styles.sessionRowCard}>
                          <TouchableOpacity
                            style={styles.sessionRowMain}
                            onPress={() => {
                              setSessionsSheetVisible(false);
                              onSelectCharacter(selectedGroupChar, undefined, session.id);
                            }}
                            activeOpacity={0.8}
                          >
                            <View style={styles.sessionTitleRow}>
                              <Text style={styles.sessionCardTitle} numberOfLines={1}>
                                {session.isPinned ? '📌 ' : ''}
                                {session.scenarioTitle || session.title || `Chat Session #${activeCharSessions.length - idx}`}
                              </Text>
                              {session.parentConversationId ? (
                                <View
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 3,
                                    paddingHorizontal: 6,
                                    paddingVertical: 2,
                                    borderRadius: 999,
                                    backgroundColor: 'rgba(139, 92, 246, 0.16)',
                                    marginRight: 4,
                                  }}
                                >
                                  <GitBranch size={9} color="#c4b5fd" />
                                  <Text style={{ color: '#c4b5fd', fontSize: 9.5, fontWeight: '700' }}>Branched</Text>
                                </View>
                              ) : null}
                              <View style={styles.sessionMsgPill}>
                                <Text style={styles.sessionMsgPillText}>
                                  {session.messages?.length || 0} msgs
                                </Text>
                              </View>
                            </View>

                            <Text style={styles.sessionSnippet} numberOfLines={2}>
                              {snippet}
                            </Text>

                            <View style={styles.sessionMetaRow}>
                              <Text style={styles.sessionTimeText}>{timeAgo}</Text>
                              <Text style={styles.sessionResumeText}>Resume ➔</Text>
                            </View>
                          </TouchableOpacity>

                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                            <TouchableOpacity
                              style={styles.sessionTrashBtn}
                              onPress={() => handleTogglePinSession(session.id)}
                              activeOpacity={0.7}
                              accessibilityLabel={session.isPinned ? 'Unpin session' : 'Pin session'}
                            >
                              <Pin size={14} color={session.isPinned ? palette.accent : '#64748b'} />
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.sessionTrashBtn}
                              onPress={() => handleToggleArchiveSession(session.id)}
                              activeOpacity={0.7}
                              accessibilityLabel={session.isArchived ? 'Unarchive session' : 'Archive session'}
                            >
                              <Archive size={14} color={session.isArchived ? palette.accent : '#64748b'} />
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.sessionTrashBtn}
                              onPress={() => handleDeleteSession(session.id, selectedGroupChar.id)}
                              activeOpacity={0.7}
                              accessibilityLabel="Delete chat session"
                            >
                              <Trash2 size={16} color="#ef4444" />
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })
                  )}
                </BottomSheetScrollView>
              </>
            )}
      </BottomSheetModal>
    </View>
  );
});

const createStyles = (palette: ThemePalette, skin: UiSkinTokens) => {
  const screenBg = getScreenBg(palette, skin);
  const subtleSurfaceBg = getSubtleSurfaceBg(palette, skin);
  const c = getThemeContrastColors(palette, screenBg);
  return StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: screenBg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
  },
  appTitle: {
    color: c.textPrimary,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  appSubtitle: {
    color: c.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  discoverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.isLight ? c.surfaceSubtle : GLASS.bgPill,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.isLight ? c.borderSubtle : GLASS.borderBright,
    ...GLASS.backdrop,
  },
  discoverBtnText: {
    color: c.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  listContent: {
    paddingBottom: 90,
  },
  columnWrapper: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    gap: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginTop: 8,
    marginBottom: 14,
  },
  sectionTitle: {
    color: c.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  sectionCount: {
    color: c.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 48,
    marginHorizontal: 16,
    borderRadius: 24,
    backgroundColor: c.surfaceSubtle,
    borderWidth: 1,
    borderColor: c.borderSubtle,
    borderStyle: 'dashed',
    marginTop: 20,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: c.surfaceSubtle,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    color: c.textPrimary,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySubtitle: {
    color: c.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
    maxWidth: 320,
  },
  emptyActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  emptyPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.isLight ? palette.accent : 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.isLight ? c.borderSubtle : 'rgba(255, 255, 255, 0.22)',
  },
  emptyPrimaryBtnText: {
    color: c.isLight ? c.onAccent : '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  emptySecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.surfaceSubtle,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.borderSubtle,
  },
  emptySecondaryBtnText: {
    color: c.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  groupModalSheet: {
    maxHeight: '80%',
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  groupAvatar: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: subtleSurfaceBg,
    marginRight: 14,
  },
  groupInfo: {
    flex: 1,
  },
  groupCharName: {
    color: c.textPrimary,
    fontSize: 17,
    fontWeight: '800',
  },
  groupCharCreator: {
    color: c.textSecondary,
    fontSize: 11,
    marginTop: 2,
    marginBottom: 4,
  },
  groupSessionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: `rgba(${palette.accentRgb}, 0.1)`,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: `rgba(${palette.accentRgb}, 0.25)`,
  },
  groupSessionBadgeText: {
    color: c.accentText,
    fontSize: 10,
    fontWeight: '700',
  },
  groupCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: c.surfaceSubtle,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  newGroupChatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.accent,
    paddingVertical: 12,
    borderRadius: 14,
    marginBottom: 16,
    shadowColor: palette.accent,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 4,
  },
  newGroupChatBtnText: {
    color: c.onAccent,
    fontSize: 14,
    fontWeight: '800',
  },
  sessionsListLabel: {
    color: c.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  sessionsScroll: {
    maxHeight: 340,
  },
  emptySessionsBox: {
    padding: 24,
    alignItems: 'center',
    backgroundColor: c.surfaceSubtle,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.borderSubtle,
  },
  emptySessionsTitle: {
    color: c.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  emptySessionsSub: {
    color: c.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  sessionRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: subtleSurfaceBg,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: c.borderSubtle,
    overflow: 'hidden',
  },
  sessionRowMain: {
    flex: 1,
    padding: 12,
  },
  sessionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  sessionCardTitle: {
    color: c.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
    marginRight: 8,
  },
  sessionMsgPill: {
    backgroundColor: c.surfaceSubtle,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  sessionMsgPillText: {
    color: c.textSecondary,
    fontSize: 10,
    fontWeight: '600',
  },
  sessionSnippet: {
    color: c.textSecondary,
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 6,
  },
  sessionMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sessionTimeText: {
    color: c.textSecondary,
    fontSize: 10,
  },
  sessionResumeText: {
    color: c.accentText,
    fontSize: 11,
    fontWeight: '700',
  },
  sessionTrashBtn: {
    padding: 14,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255, 255, 255, 0.06)',
  },
  viewTogglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    ...getPillSurfaceStyle(palette, skin),
    padding: 3,
    gap: 2,
  },
  viewToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Math.max(0, skin.pillRadius - 2),
    alignItems: 'center',
    justifyContent: 'center',
  },
  accordionCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    ...getCardSurfaceStyle(palette, skin),
    overflow: 'hidden',
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
  },
  accordionAvatar: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: c.surfaceSubtle,
  },
  accordionHeaderInfo: {
    flex: 1,
  },
  accordionCharName: {
    color: c.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  accordionMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  accordionCountBadge: {
    backgroundColor: `rgba(${palette.accentRgb}, 0.12)`,
    borderWidth: 1,
    borderColor: `rgba(${palette.accentRgb}, 0.28)`,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  accordionCountText: {
    color: c.accentText,
    fontSize: 10.5,
    fontWeight: '700',
  },
  accordionTimeText: {
    color: c.textSecondary,
    fontSize: 11,
  },
  accordionHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  accordionIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: c.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accordionChevronWrap: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accordionBody: {
    paddingHorizontal: 12,
    paddingBottom: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: c.borderSubtle,
    backgroundColor: subtleSurfaceBg,
  },
  accordionCtaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  accordionPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
  },
  accordionPrimaryBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  accordionSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: c.surfaceSubtle,
    borderWidth: 1,
    borderColor: c.borderSubtle,
  },
  accordionSecondaryBtnText: {
    color: c.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  accordionToolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  accordionSortPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: c.surfaceSubtle,
    borderWidth: 1,
    borderColor: c.borderSubtle,
  },
  accordionSortText: {
    color: c.textPrimary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  accordionSelectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    ...getButtonSurfaceStyle(palette, skin),
  },
  accordionSelectText: {
    color: c.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  accordionBulkDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: skin.buttonRadius,
    backgroundColor: '#ef4444',
  },
  accordionBulkDeleteText: {
    color: '#ffffff',
    fontSize: 11.5,
    fontWeight: '700',
  },
  accordionEmptyText: {
    color: c.textMuted,
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: 12,
  },
  accordionSessionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: palette.bgSurface,
    borderRadius: 14,
    padding: 11,
    borderWidth: 1,
    borderColor: c.borderSubtle,
    gap: 8,
  },
  accordionSessionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  accordionSessionTime: {
    color: c.textSecondary,
    fontSize: 10.5,
    fontWeight: '600',
  },
  accordionPersonaPill: {
    backgroundColor: `rgba(${palette.accentRgb}, 0.1)`,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    maxWidth: 140,
  },
  accordionPersonaText: {
    color: c.accentText,
    fontSize: 10,
    fontWeight: '600',
  },
  accordionSessionTitle: {
    color: c.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  accordionSessionTrash: {
    padding: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
  },
});
};
