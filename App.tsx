/**
 * NekoChat — Free & Open-Source AI Roleplay Client
 * Bento-OLED High-Contrast Design System with Minimalist Floating Navigation Dock.
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { View, StyleSheet, Platform, ScrollView, Dimensions, Animated, Easing, BackHandler, AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { BlurTargetView } from 'expo-blur';
import * as Notifications from 'expo-notifications';
import { useFonts } from 'expo-font';
import { Merriweather_400Regular } from '@expo-google-fonts/merriweather';
import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono';
import { Inter_300Light } from '@expo-google-fonts/inter';
import { Character, Persona, ProviderConfig, AppSettings, CreatorDropNotificationItem } from './src/types';
import { colors, applyThemePalette, getThemePalette, isLightColor } from './src/theme/colors';
import { getScreenBg, resolvePaletteWithPack, resolveSkinWithPack } from './src/theme/skins';
import { ThemeProvider } from './src/theme/ThemeContext';
import { runScreenEnterAnimation, runScreenExitAnimation } from './src/theme/animations';
import {
  getAllInstalledPalettesSync,
  getInstalledThemePackByIdSync,
  hydrateInstalledThemePacks,
} from './src/services/themeStoreService';
import { LanguageProvider } from './src/i18n/LanguageContext';
import { storageService } from './src/services/storageService';
import { hasPasscodeConfigured, shouldRelockOnResume } from './src/services/passcodeService';
import { characterService } from './src/services/characterService';
import { communityCatalogService } from './src/services/communityCatalogService';
import { findAnonymousMatch, type AnonMatchPrefs } from './src/services/anonymousChatService';
import { showNoticeAlert } from './src/utils/platformAlert';
import {
  cancelScheduledReminders,
  checkFollowedCreatorDropsNow,
  clearDropsInbox,
  getDropsInbox,
  markAllDropsRead,
  markDropRead,
  syncNotificationSchedule,
} from './src/services/notificationService';
import { CapsuleDock, CapsuleDockHandle, TabScreen } from './src/components/CapsuleDock';
import { ActivityInboxModal } from './src/components/ActivityInboxModal';
import { AppErrorBoundary } from './src/components/AppErrorBoundary';
import { SplashScreen } from './src/components/SplashScreen';
import { OnboardingFlow } from './src/components/OnboardingFlow';
import { PasscodeGate } from './src/components/PasscodeGate';
import { ThemedAlertHost } from './src/components/ThemedAlertHost';
import { ChatsScreen } from './src/screens/ChatsScreen';
import { DiscoverScreen } from './src/screens/DiscoverScreen';
import { ChatRoomScreen } from './src/screens/ChatRoomScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { UserStudioScreen } from './src/screens/UserStudioScreen';

const TABS: TabScreen[] = ['chats', 'discover', 'studio', 'settings'];

function AppContent() {
  useFonts({
    Merriweather_400Regular,
    JetBrainsMono_400Regular,
    Inter_300Light,
  });
  const [activeTab, setActiveTab] = useState<TabScreen>('chats');
  const [visitedTabs, setVisitedTabs] = useState<Record<TabScreen, boolean>>({
    chats: true,
    discover: false,
    studio: false,
    settings: false,
  });
  const markTabVisited = (tab: TabScreen) => {
    setVisitedTabs(prev => (prev[tab] ? prev : { ...prev, [tab]: true }));
  };
  const [isDiscoverMatchMode, setIsDiscoverMatchMode] = useState(false);
  const dockRef = useRef<CapsuleDockHandle | null>(null);
  const handleScrollDirectionChange = useCallback((visible: boolean) => {
    dockRef.current?.setVisible(visible);
  }, []);
  const [pagerWidth, setPagerWidth] = useState<number>(() => {
    const w = Dimensions.get('window').width;
    return Platform.OS === 'web' ? Math.min(w, 1080) : w;
  });
  const activeTabRef = useRef<TabScreen>(activeTab);
  activeTabRef.current = activeTab;
  const pagerWidthRef = useRef<number>(pagerWidth);
  pagerWidthRef.current = pagerWidth;
  const pagerRef = useRef<any>(null);
  const mainPagerBlurTargetRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const scrollSettleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatRoomEnterAnim = useRef(new Animated.Value(0)).current;
  const tabHistoryRef = useRef<TabScreen[]>(['chats']);

  const [characters, setCharacters] = useState<Character[]>([]);
  const [trendingCharacters, setTrendingCharacters] = useState<Character[]>([]);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [activePersona, setActivePersona] = useState<Persona | null>(null);
  const [config, setConfig] = useState<ProviderConfig | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [activeChatCharacter, setActiveChatCharacter] = useState<Character | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [anonSession, setAnonSession] = useState<{
    prefs: AnonMatchPrefs;
    seenIds: string[];
    busy: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [showSplash, setShowSplash] = useState(true);
  const [dropsInbox, setDropsInbox] = useState<CreatorDropNotificationItem[]>([]);
  const [inboxVisible, setInboxVisible] = useState(false);
  const [checkingDrops, setCheckingDrops] = useState(false);
  const [followedCount, setFollowedCount] = useState(0);
  const [openNotifSignal, setOpenNotifSignal] = useState(0);

  const settingsRef = useRef<AppSettings | null>(null);
  const charactersRef = useRef<Character[]>([]);
  const trendingRef = useRef<Character[]>([]);
  settingsRef.current = settings;
  charactersRef.current = characters;
  trendingRef.current = trendingCharacters;

  useEffect(() => {
    // Inject smooth high-refresh web animations and interactive physics
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const styleId = 'nekochat-global-animations';
      if (!document.getElementById(styleId)) {
        const style = document.createElement('style');
        style.id = styleId;
        style.textContent = `
          @keyframes cardEnter {
            from {
              opacity: 0;
              transform: translateY(10px) scale(0.98);
            }
            to {
              opacity: 1;
              transform: translateY(0) scale(1);
            }
          }
          @keyframes fadeIn {
            from { opacity: 0; }
            to { opacity: 1; }
          }
          @keyframes pulseDot {
            0%, 100% { transform: scale(1); opacity: 0.8; }
            50% { transform: scale(1.25); opacity: 1; }
          }
          body, #root {
            background-color: #050608 !important;
            transition: background-color 220ms ease, border-color 220ms ease, color 180ms ease;
            user-select: none;
            -webkit-user-select: none;
            -webkit-tap-highlight-color: transparent;
          }
          input, textarea {
            user-select: text !important;
            -webkit-user-select: text !important;
          }
          /* Interactive tap physics & card spring transitions */
          [role="button"], button {
            cursor: pointer !important;
            transition: transform 0.16s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.16s ease, background-color 220ms ease, border-color 220ms ease, color 180ms ease !important;
          }
          [role="button"]:active, button:active {
            transform: scale(0.97) !important;
          }
        `;
        document.head.appendChild(style);
      }
    }
    initApp();
  }, []);

  const initApp = useCallback(async () => {
    try {
      if (Platform.OS === 'web') {
        await storageService.reclaimWebStorageQuota().catch(() => { });
      }

      // 0. Load saved theme, installed theme packs & settings immediately so SplashScreen renders in user's theme
      const [appSet] = await Promise.all([
        storageService.getSettings(),
        hydrateInstalledThemePacks(),
      ]);
      setSettings(appSet);
      const bootPack = getInstalledThemePackByIdSync(appSet.activeThemePackId);
      const bootInstalledPalettes = getAllInstalledPalettesSync();
      const bootPalette = resolvePaletteWithPack(appSet.theme, bootPack, bootInstalledPalettes);
      applyThemePalette(bootPalette.id, bootPalette);

      // 1. Load local characters, personas, and configs in parallel (non-blocking startup)
      const [chars, persList, provCfg] = await Promise.all([
        characterService.ensureStarters(),
        storageService.getPersonas(),
        storageService.getProviderConfig(),
      ]);
      setCharacters(chars);
      setPersonas(persList);
      const defaultPers = persList.find(p => p.isDefault) || persList[0];
      setActivePersona(defaultPers);
      setConfig(provCfg);

      // 2. Fetch live community trending 24h characters in background without delaying launch
      characterService
        .getTrending24h()
        .then(trending => {
          if (Array.isArray(trending) && trending.length > 0) {
            setTrendingCharacters(trending);
          }
        })
        .catch(() => { });
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshInboxState = useCallback(async () => {
    try {
      const [inbox, followed] = await Promise.all([
        getDropsInbox(),
        storageService.getFollowedCreators(),
      ]);
      setDropsInbox(inbox);
      setFollowedCount(followed.length);
    } catch { }
  }, []);

  useEffect(() => {
    if (!settings) return;
    refreshInboxState();
    cancelScheduledReminders().catch(() => { });
    if (settings.notifyFollowedCreators) {
      checkFollowedCreatorDropsNow(settings, false, true)
        .then(res => setDropsInbox(res.inbox))
        .catch(() => { });
    }
  }, [settings?.notifyFollowedCreators, settings?.notifyDiscreetMode]);

  const backgroundedAtRef = useRef<number | null>(null);
  const [isPasscodeUnlocked, setIsPasscodeUnlocked] = useState(false);
  const [forceShowOnboarding, setForceShowOnboarding] = useState(false);
  const isPasscodeLocked = Boolean(
    settings?.passcodeEnabled && hasPasscodeConfigured(settings) && !isPasscodeUnlocked
  );
  const isPasscodeLockedRef = useRef<boolean>(isPasscodeLocked);
  isPasscodeLockedRef.current = isPasscodeLocked;
  const appReadyRef = useRef<boolean>(false);
  const pendingNotificationResponseRef = useRef<Notifications.NotificationResponse | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener('change', nextState => {
      const currentSettings = settingsRef.current;
      if (!currentSettings) return;
      if (nextState === 'active') {
        if (
          currentSettings.passcodeEnabled &&
          hasPasscodeConfigured(currentSettings) &&
          shouldRelockOnResume(
            backgroundedAtRef.current,
            Date.now(),
            currentSettings.passcodeAutoLockSec ?? 60
          )
        ) {
          setIsPasscodeUnlocked(false);
        }
        backgroundedAtRef.current = null;
        cancelScheduledReminders().catch(() => { });
        refreshInboxState();
        if (currentSettings.notifyFollowedCreators) {
          checkFollowedCreatorDropsNow(currentSettings, false, true)
            .then(res => setDropsInbox(res.inbox))
            .catch(() => { });
        }
      } else if (nextState === 'background' || nextState === 'inactive') {
        if (backgroundedAtRef.current === null) {
          backgroundedAtRef.current = Date.now();
        }
        syncNotificationSchedule(
          currentSettings,
          charactersRef.current,
          trendingRef.current
        ).catch(() => { });
      }
    });
    return () => sub.remove();
  }, []);

  const handledNotifIdsRef = useRef<Set<string>>(new Set());

  const handleNotificationResponse = (response: Notifications.NotificationResponse | null | undefined) => {
    if (!response) return;
    if (isPasscodeLockedRef.current || !appReadyRef.current) {
      pendingNotificationResponseRef.current = response;
      return;
    }
    const data = response?.notification?.request?.content?.data as Record<string, any> | undefined;
    const charId = typeof data?.characterId === 'string' ? data.characterId : '';
    if (!charId) return;
    const reqId = response?.notification?.request?.identifier || `${charId}_${data?.kind || 'notif'}`;
    if (handledNotifIdsRef.current.has(reqId)) return;
    handledNotifIdsRef.current.add(reqId);

    const localMatch =
      charactersRef.current.find(c => c.id === charId) ||
      trendingRef.current.find(c => c.id === charId);
    if (localMatch) {
      handleStartChat(localMatch);
      return;
    }
    handleStartChat({
      id: charId,
      characterId: charId,
      name: typeof data?.characterName === 'string' ? data.characterName : 'Companion',
      avatarUrl: typeof data?.avatarUrl === 'string' ? data.avatarUrl : undefined,
      creatorName: typeof data?.creatorHandle === 'string' ? data.creatorHandle : undefined,
      source: typeof data?.source === 'string' ? data.source : undefined,
      fullPath: typeof data?.fullPath === 'string' ? data.fullPath : undefined,
    });
  };

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let subscription: Notifications.EventSubscription | null = null;
    try {
      subscription = Notifications.addNotificationResponseReceivedListener(handleNotificationResponse);
    } catch { }
    return () => {
      try {
        subscription?.remove();
      } catch { }
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const onBackPress = () => {
      if (isPasscodeLockedRef.current) {
        return true;
      }
      if (activeChatCharacter) {
        setActiveChatCharacter(null);
        setActiveConversationId(null);
        storageService.getCharacters().then(updated => setCharacters(updated)).catch(() => { });
        return true;
      }
      if (activeTab !== 'chats') {
        const hist = tabHistoryRef.current;
        let targetTab: TabScreen = 'chats';
        if (hist.length > 1) {
          hist.pop();
          targetTab = hist[hist.length - 1] || 'chats';
        } else {
          tabHistoryRef.current = ['chats'];
        }
        setActiveTab(targetTab);
        markTabVisited(targetTab);
        const idx = TABS.indexOf(targetTab);
        if (idx >= 0 && pagerRef.current && pagerWidth > 0) {
          pagerRef.current.scrollTo({ x: idx * pagerWidth, animated: true });
        }
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub.remove();
  }, [activeChatCharacter, activeTab, pagerWidth]);

  useEffect(() => {
    if (activeChatCharacter) {
      runScreenEnterAnimation(chatRoomEnterAnim, activeSkinTokens.animation);
    }
  }, [activeChatCharacter?.id]);

  const handleToggleFavorite = useCallback(async (character: Character) => {
    await storageService.toggleFavorite(character.id);
    const updated = await storageService.getCharacters();
    setCharacters(updated);
  }, []);

  const handleDeleteCharacter = useCallback(async (characterId: string) => {
    await storageService.deleteCharacter(characterId);
    const updated = await storageService.getCharacters();
    setCharacters(updated);
  }, []);

  const handleStartChat = useCallback(async (character: any, detail?: any, conversationId?: string) => {
    let resolvedDetail = detail;
    const rawFirst = String(detail?.firstMessage || character.firstMessage || '').trim();
    const isPlaceholderGreeting =
      !rawFirst ||
      /look at you (quietly|attentively)\.?[\*]?$/i.test(rawFirst);

    if (!resolvedDetail && isPlaceholderGreeting && (character.characterId || character.id)) {
      try {
        const lookupId = String(character.characterId || character.id);
        resolvedDetail = await Promise.race([
          communityCatalogService.getCharacterDetail(lookupId, {
            fullPath: character.fullPath,
            source: character.source,
          }),
          new Promise<null>(resolve => setTimeout(() => resolve(null), 4500)),
        ]);
      } catch { }
    }

    // Normalize character whether it's CommunityCharacter, Character, or raw JSON
    const resolvedId = character.id || character.characterId || `char_${Date.now()}`;
    const existingSaved = charactersRef.current.find(c => c.id === resolvedId);
    const preservedCustomChatName = character.customChatName || existingSaved?.customChatName;
    const resolvedRating: Character['contentRating'] =
      character.contentRating ??
      existingSaved?.contentRating ??
      (character.isNsfw ? 'NSFW' : 'SFW');
    const resolvedFavorite =
      typeof character.isFavorite === 'boolean'
        ? character.isFavorite
        : Boolean(existingSaved?.isFavorite);
    const resolvedAvatar =
      character.avatar || character.avatarUrl || existingSaved?.avatar || existingSaved?.avatarUrl || '';
    const resolvedAlternateGreetings =
      Array.isArray(resolvedDetail?.alternateGreetings) && resolvedDetail.alternateGreetings.length > 0
        ? resolvedDetail.alternateGreetings
        : Array.isArray(character.alternateGreetings) && character.alternateGreetings.length > 0
          ? character.alternateGreetings
          : existingSaved?.alternateGreetings || [];

    const fullChar: Character = {
      ...(existingSaved || {}),
      id: resolvedId,
      name: character.name || existingSaved?.name || 'Unnamed Companion',
      chatName: resolvedDetail?.chatName || character.chatName || existingSaved?.chatName || '',
      ...(preservedCustomChatName ? { customChatName: preservedCustomChatName } : {}),
      subtitle: resolvedDetail?.chatName || character.chatName || character.subtitle || existingSaved?.subtitle || '',
      tagline:
        character.tagline ||
        existingSaved?.tagline ||
        (character.creatorName ? `Created by @${character.creatorName}` : 'Roleplay Companion'),
      avatar: resolvedAvatar,
      description:
        resolvedDetail?.descriptionHtml ||
        character.shortDescription ||
        character.description ||
        existingSaved?.description ||
        resolvedDetail?.personality ||
        'Expressive companion ready to chat.',
      firstMessage:
        resolvedDetail?.firstMessage ||
        character.firstMessage ||
        existingSaved?.firstMessage ||
        `*${character.name || existingSaved?.name || 'They'} look at you attentively.*`,
      personality:
        resolvedDetail?.personality ||
        character.personality ||
        existingSaved?.personality ||
        character.shortDescription ||
        '',
      scenario: resolvedDetail?.scenario || character.scenario || existingSaved?.scenario || '',
      ...(character.background ?? existingSaved?.background
        ? { background: character.background ?? existingSaved?.background }
        : {}),
      ...(character.systemPrompt ?? existingSaved?.systemPrompt
        ? { systemPrompt: character.systemPrompt ?? existingSaved?.systemPrompt }
        : {}),
      ...(character.exampleDialogue ?? existingSaved?.exampleDialogue
        ? { exampleDialogue: character.exampleDialogue ?? existingSaved?.exampleDialogue }
        : {}),
      ...(character.scenarios ?? existingSaved?.scenarios
        ? { scenarios: character.scenarios ?? existingSaved?.scenarios }
        : {}),
      ...(character.lorebookIds ?? existingSaved?.lorebookIds
        ? { lorebookIds: character.lorebookIds ?? existingSaved?.lorebookIds }
        : {}),
      ...(typeof (character.isUserCreated ?? existingSaved?.isUserCreated) === 'boolean'
        ? { isUserCreated: character.isUserCreated ?? existingSaved?.isUserCreated }
        : {}),
      ...(typeof (character.age ?? existingSaved?.age) === 'number'
        ? { age: character.age ?? existingSaved?.age }
        : {}),
      ...(character.coverUrl ?? existingSaved?.coverUrl
        ? { coverUrl: character.coverUrl ?? existingSaved?.coverUrl }
        : {}),
      ...(character.creatorNotes ?? existingSaved?.creatorNotes
        ? { creatorNotes: character.creatorNotes ?? existingSaved?.creatorNotes }
        : {}),
      ...(character.tagSlugs ?? existingSaved?.tagSlugs
        ? { tagSlugs: character.tagSlugs ?? existingSaved?.tagSlugs }
        : {}),
      tags: Array.isArray(character.tags)
        ? character.tags.map((t: any) => typeof t === 'string' ? t : (t?.name || t?.slug || String(t)))
        : existingSaved?.tags || ['anime'],
      isFavorite: resolvedFavorite,
      contentRating: resolvedRating,
      creator: character.creator || character.creatorName || existingSaved?.creator || 'community',
      alternateGreetings: resolvedAlternateGreetings,
      chatCount: character.chatCount ?? existingSaved?.chatCount ?? 0,
      totalTokens: character.totalTokens ?? existingSaved?.totalTokens ?? 0,
      updatedAt: new Date().toISOString(),
    };

    // Open ChatRoom immediately without blocking on storage read/write
    setAnonSession(null);
    setActiveConversationId(conversationId || null);
    setActiveChatCharacter(fullChar);

    // Persist character into active characters list in the background
    storageService
      .upsertCharacter(fullChar)
      .then(() => storageService.getCharacters())
      .then(updated => setCharacters(updated))
      .catch(() => { });
  }, []);

  const cleanupTempAnonCharacter = useCallback(async (charId: string | undefined, explicitConvId?: string | null) => {
    if (!charId) return;
    if (charactersRef.current.some(c => c.id === charId)) return;
    try {
      if (explicitConvId) {
        await storageService.deleteConversation(explicitConvId);
      }
      const remaining = await storageService.getConversationsForCharacter(charId);
      for (const conv of remaining) {
        await storageService.deleteConversation(conv.id);
      }
    } catch { }
  }, []);

  const handleStartAnonymousChat = useCallback(
    async (prefs: AnonMatchPrefs) => {
      const excludeIds = charactersRef.current.map(c => c.id);
      const match = await findAnonymousMatch(prefs, excludeIds, activePersona);
      if (!match) {
        showNoticeAlert('No Match Found', 'Could not find a matching partner right now. Try "Any" gender or fewer tags.');
        return;
      }
      setAnonSession({ prefs, seenIds: [match.id], busy: false });
      setActiveConversationId(null);
      setActiveChatCharacter(match);
    },
    [activePersona]
  );

  const handleAnonAddToMyChats = useCallback(async () => {
    if (!activeChatCharacter) return;
    await storageService.upsertCharacter(activeChatCharacter);
    const updated = await storageService.getCharacters();
    setCharacters(updated);
    setAnonSession(null);
    showNoticeAlert('Added to My Chats', `${activeChatCharacter.chatName || activeChatCharacter.name} is now saved in My Chats.`);
  }, [activeChatCharacter]);

  const handleAnonNewPartner = useCallback(async () => {
    if (!anonSession) return;
    const prevCharId = activeChatCharacter?.id;
    const seen = [...anonSession.seenIds, ...(prevCharId ? [prevCharId] : [])];
    setAnonSession(prev => (prev ? { ...prev, busy: true } : prev));
    try {
      const excludeIds = Array.from(new Set([...seen, ...charactersRef.current.map(c => c.id)]));
      const nextMatch = await findAnonymousMatch(anonSession.prefs, excludeIds, activePersona);
      if (!nextMatch) {
        showNoticeAlert('No More Matches', 'No new partner found with these filters. Try adjusting gender or tags.');
        setAnonSession(prev => (prev ? { ...prev, busy: false } : prev));
        return;
      }
      await cleanupTempAnonCharacter(prevCharId, activeConversationId);
      setAnonSession({ prefs: anonSession.prefs, seenIds: [...seen, nextMatch.id], busy: false });
      setActiveConversationId(null);
      setActiveChatCharacter(nextMatch);
    } catch {
      setAnonSession(prev => (prev ? { ...prev, busy: false } : prev));
    }
  }, [anonSession, activeChatCharacter, activeConversationId, activePersona, cleanupTempAnonCharacter]);

  // Active theme background tokens (memoized so ThemeProvider never receives unstable array/object identities)
  const currentTheme = settings?.theme || 'midnight';
  const currentSkin = settings?.uiSkin || 'bento';
  const activeThemePack = useMemo(
    () => getInstalledThemePackByIdSync(settings?.activeThemePackId),
    [settings?.activeThemePackId, loading]
  );
  const installedPalettes = useMemo(
    () => getAllInstalledPalettesSync(),
    [settings?.activeThemePackId, settings?.theme, loading]
  );
  const activePalette = useMemo(
    () => resolvePaletteWithPack(currentTheme, activeThemePack, installedPalettes),
    [currentTheme, activeThemePack, installedPalettes]
  );
  const activeSkinTokens = useMemo(
    () => resolveSkinWithPack(currentSkin, activeThemePack, activePalette.id),
    [currentSkin, activeThemePack, activePalette.id]
  );

  const handleAnonEndChat = useCallback(
    async (convId?: string | null) => {
      const charId = activeChatCharacter?.id;
      await cleanupTempAnonCharacter(charId, convId ?? activeConversationId);
      runScreenExitAnimation(chatRoomEnterAnim, activeSkinTokens.animation, async () => {
        setAnonSession(null);
        setActiveChatCharacter(null);
        setActiveConversationId(null);
        const updated = await storageService.getCharacters();
        setCharacters(updated);
      });
    },
    [activeChatCharacter, activeConversationId, activeSkinTokens.animation, chatRoomEnterAnim, cleanupTempAnonCharacter]
  );
  const themeBg = getScreenBg(activePalette, activeSkinTokens);
  const webFrameBg = activePalette.webFrameBg;

  const appReady = !loading && Boolean(config && settings && activePersona);
  appReadyRef.current = appReady;

  useEffect(() => {
    if (Platform.OS === 'web' || !appReady || !settings) return;
    const locked = Boolean(
      settings.passcodeEnabled && hasPasscodeConfigured(settings) && !isPasscodeUnlocked
    );
    if (locked) return;
    if (pendingNotificationResponseRef.current) {
      const queued = pendingNotificationResponseRef.current;
      pendingNotificationResponseRef.current = null;
      handleNotificationResponse(queued);
    }
    try {
      const last = Notifications.getLastNotificationResponse();
      if (last) {
        handleNotificationResponse(last);
        Notifications.clearLastNotificationResponse?.();
      }
    } catch { }
  }, [appReady, isPasscodeUnlocked, settings?.passcodeEnabled, settings?.passcodeHash, settings?.passcodePin]);

  const handleTabChange = useCallback((tab: TabScreen, recordHistory = true) => {
    dockRef.current?.setVisible(true);
    markTabVisited(tab);
    if (recordHistory && tab !== activeTabRef.current) {
      const hist = tabHistoryRef.current;
      if (hist[hist.length - 1] !== tab) {
        tabHistoryRef.current = [...hist.slice(-9), tab];
      }
    }
    setActiveTab(tab);
    const idx = TABS.indexOf(tab);
    if (idx >= 0 && pagerRef.current && pagerWidthRef.current > 0) {
      pagerRef.current.scrollTo({ x: idx * pagerWidthRef.current, animated: true });
    }
  }, []);

  const handleNavigateDiscover = useCallback(() => handleTabChange('discover'), [handleTabChange]);
  const handleNavigateStudio = useCallback(() => handleTabChange('studio'), [handleTabChange]);
  const handleCharactersChanged = useCallback(() => {
    storageService.getCharacters().then(setCharacters).catch(() => { });
  }, []);
  const handleReplayOnboarding = useCallback(() => setForceShowOnboarding(true), []);
  const handleOpenInbox = useCallback(async () => {
    const [list, followed] = await Promise.all([
      getDropsInbox(),
      storageService.getFollowedCreators(),
    ]);
    setDropsInbox(list);
    setFollowedCount(followed.length);
    setInboxVisible(true);
  }, []);
  const unreadDropsCount = useMemo(
    () => dropsInbox.filter(d => !d.read).length,
    [dropsInbox]
  );

  const syncTabFromOffset = (offsetX: number) => {
    if (pagerWidth <= 0) return;
    const idx = Math.max(0, Math.min(TABS.length - 1, Math.round(offsetX / pagerWidth)));
    const nextTab = TABS[idx];
    if (nextTab) {
      markTabVisited(nextTab);
    }
    if (nextTab && nextTab !== activeTab) {
      const hist = tabHistoryRef.current;
      if (hist[hist.length - 1] !== nextTab) {
        tabHistoryRef.current = [...hist.slice(-9), nextTab];
      }
      setActiveTab(nextTab);
    }
  };

  const statusBarStyle = isLightColor(themeBg) ? 'dark' : 'light';
  let body: React.ReactNode;

  if (showSplash || loading || !config || !settings || !activePersona) {
    body = (
      <SplashScreen
        isReady={appReady}
        themeReady={Boolean(settings)}
        onFinish={() => setShowSplash(false)}
      />
    );
  } else if (!settings.hasCompletedOnboarding || forceShowOnboarding) {
    body = (
      <View style={[styles.webFrame, { backgroundColor: webFrameBg }]}>
        <View style={[styles.appContainer, { backgroundColor: themeBg }]}>
          <StatusBar style={statusBarStyle} />
          <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1 }}>
            <OnboardingFlow
              settings={settings}
              config={config}
              onUpdateSettings={setSettings}
              onUpdateConfig={setConfig}
              onFinish={() => {
                setForceShowOnboarding(false);
                setIsPasscodeUnlocked(true);
              }}
            />
          </SafeAreaView>
        </View>
      </View>
    );
  } else if (settings.passcodeEnabled && hasPasscodeConfigured(settings) && !isPasscodeUnlocked) {
    body = (
      <View style={[styles.webFrame, { backgroundColor: webFrameBg }]}>
        <View style={[styles.appContainer, { backgroundColor: themeBg }]}>
          <StatusBar style={statusBarStyle} />
          <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1 }}>
            <PasscodeGate
              expectedPin={settings.passcodeHash || settings.passcodePin || ''}
              onUnlock={() => setIsPasscodeUnlocked(true)}
            />
          </SafeAreaView>
        </View>
      </View>
    );
  } else {
    body = (
      <View style={[styles.webFrame, { backgroundColor: webFrameBg }]}>
        <View style={[styles.appContainer, { backgroundColor: themeBg }]}>
          <StatusBar style={statusBarStyle} />

          <SafeAreaView
            edges={['top', 'bottom', 'left', 'right']}
            style={{ flex: 1 }}
            pointerEvents={activeChatCharacter ? 'none' : 'auto'}
            accessibilityElementsHidden={Boolean(activeChatCharacter)}
            importantForAccessibility={activeChatCharacter ? 'no-hide-descendants' : 'auto'}
          >
            {/* Horizontal Swipeable Pager across Chats, Discover, Studio, Settings */}
            {(() => {
              const pagerScroll = (
                <ScrollView
                  ref={pagerRef}
                  horizontal
                  pagingEnabled
                  scrollEnabled={!(activeTab === 'discover' && isDiscoverMatchMode)}
                  showsHorizontalScrollIndicator={false}
                  bounces={false}
                  nestedScrollEnabled
                  scrollEventThrottle={16}
                  onMomentumScrollEnd={e => syncTabFromOffset(e.nativeEvent.contentOffset.x)}
                  onScroll={e => {
                    const x = e.nativeEvent.contentOffset.x;
                    if (pagerWidth > 0) {
                      const lo = Math.max(0, Math.min(TABS.length - 1, Math.floor(x / pagerWidth)));
                      const hi = Math.max(0, Math.min(TABS.length - 1, Math.ceil(x / pagerWidth)));
                      markTabVisited(TABS[lo]);
                      markTabVisited(TABS[hi]);
                    }
                    if (scrollSettleTimer.current) clearTimeout(scrollSettleTimer.current);
                    scrollSettleTimer.current = setTimeout(() => {
                      syncTabFromOffset(x);
                    }, 90);
                  }}
                  style={{ flex: 1 }}
                >
                  <View style={{ width: pagerWidth, height: '100%' }}>
                    <ChatsScreen
                      characters={characters}
                      trendingCharacters={trendingCharacters}
                      userPersona={activePersona}
                      onSelectCharacter={handleStartChat}
                      onToggleFavorite={handleToggleFavorite}
                      onDeleteCharacter={handleDeleteCharacter}
                      onNavigateDiscover={handleNavigateDiscover}
                      onNavigateStudio={handleNavigateStudio}
                      onScrollDirectionChange={handleScrollDirectionChange}
                      unreadDropsCount={unreadDropsCount}
                      onOpenInbox={handleOpenInbox}
                      onStartAnonymousChat={handleStartAnonymousChat}
                    />
                  </View>

                  <View style={{ width: pagerWidth, height: '100%' }}>
                    {visitedTabs.discover ? (
                      <DiscoverScreen
                        characters={characters}
                        activePersona={activePersona}
                        onStartChat={handleStartChat}
                        onToggleFavorite={handleToggleFavorite}
                        onMatchModeChange={setIsDiscoverMatchMode}
                        onScrollDirectionChange={handleScrollDirectionChange}
                      />
                    ) : (
                      <View style={{ flex: 1, backgroundColor: themeBg }} />
                    )}
                  </View>

                  <View style={{ width: pagerWidth, height: '100%' }}>
                    {visitedTabs.studio ? (
                      <UserStudioScreen
                        onStartChat={handleStartChat}
                        activePersona={activePersona}
                        onUpdateActivePersona={setActivePersona}
                        onScrollDirectionChange={handleScrollDirectionChange}
                        onCharactersChanged={handleCharactersChanged}
                      />
                    ) : (
                      <View style={{ flex: 1, backgroundColor: themeBg }} />
                    )}
                  </View>

                  <View style={{ width: pagerWidth, height: '100%' }}>
                    {visitedTabs.settings ? (
                      <SettingsScreen
                        config={config}
                        onUpdateConfig={setConfig}
                        settings={settings}
                        onUpdateSettings={setSettings}
                        onReplayOnboarding={handleReplayOnboarding}
                        onScrollDirectionChange={handleScrollDirectionChange}
                        openNotificationsSignal={openNotifSignal}
                        onRefreshDropsInbox={refreshInboxState}
                        onVaultImported={initApp}
                      />
                    ) : (
                      <View style={{ flex: 1, backgroundColor: themeBg }} />
                    )}
                  </View>
                </ScrollView>
              );

              const handlePagerLayout = (e: any) => {
                const w = e.nativeEvent.layout.width;
                if (w > 0 && Math.abs(w - pagerWidth) > 1) {
                  setPagerWidth(w);
                  const idx = TABS.indexOf(activeTab);
                  setTimeout(() => {
                    pagerRef.current?.scrollTo({ x: idx * w, animated: false });
                  }, 0);
                }
              };

              return (
                activeSkinTokens.id === 'ios' ||
                activeSkinTokens.id === 'bento' ||
                activeSkinTokens.navBarStyle === 'ios_tab_bar' ||
                Boolean(activeSkinTokens.dockConfig?.blur) ||
                Boolean(activeSkinTokens.parsedCustomCss?.dock?.blurPx && activeSkinTokens.parsedCustomCss.dock.blurPx > 0)
              ) ? (
                <BlurTargetView
                  ref={mainPagerBlurTargetRef}
                  style={styles.screenArea}
                  onLayout={handlePagerLayout}
                >
                  {pagerScroll}
                </BlurTargetView>
              ) : (
                <View style={styles.screenArea} onLayout={handlePagerLayout}>
                  {pagerScroll}
                </View>
              );
            })()}

            {/* Minimalist Floating Capsule Dock (slides away cleanly in Discover Match/For You modes) */}
            <CapsuleDock
              ref={dockRef}
              activeTab={activeTab}
              onTabChange={handleTabChange}
              blurTargetRef={mainPagerBlurTargetRef}
              visible={!(activeTab === 'discover' && isDiscoverMatchMode)}
              suspendBlur={Boolean(activeChatCharacter)}
            />

            <ActivityInboxModal
              visible={inboxVisible}
              onClose={() => setInboxVisible(false)}
              drops={dropsInbox}
              checking={checkingDrops}
              followedCount={followedCount}
              onCheckNow={async () => {
                if (!settings) return;
                setCheckingDrops(true);
                try {
                  const [res, followed] = await Promise.all([
                    checkFollowedCreatorDropsNow(settings, false, false),
                    storageService.getFollowedCreators(),
                  ]);
                  setDropsInbox(res.inbox);
                  setFollowedCount(followed.length);
                } finally {
                  setCheckingDrops(false);
                }
              }}
              onMarkAllRead={async () => {
                const updated = await markAllDropsRead();
                setDropsInbox(updated);
              }}
              onClearAll={async () => {
                await clearDropsInbox();
                setDropsInbox([]);
              }}
              onOpenDrop={async drop => {
                const updated = await markDropRead(drop.id);
                setDropsInbox(updated);
                setInboxVisible(false);
                handleStartChat({
                  id: drop.characterId,
                  characterId: drop.characterId,
                  name: drop.characterName,
                  avatarUrl: drop.avatarUrl,
                  shortDescription: drop.tagline,
                  creatorName: drop.creatorHandle,
                  isNsfw: drop.isNsfw,
                  source: drop.source,
                  fullPath: drop.fullPath,
                });
              }}
              onOpenNotificationSettings={() => {
                setInboxVisible(false);
                handleTabChange('settings');
                setOpenNotifSignal(s => s + 1);
              }}
            />
          </SafeAreaView>

          {/* Active Chat Screen Overlay (keeps main tabs & scroll state mounted underneath) */}
          {activeChatCharacter && (
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                {
                  zIndex: 50,
                  elevation: 20,
                  backgroundColor: themeBg,
                  opacity: chatRoomEnterAnim,
                  transform: [
                    {
                      translateX: chatRoomEnterAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [Math.min(pagerWidth || 380, 420), 0],
                      }),
                    },
                  ],
                },
              ]}
            >
              <ChatRoomScreen
                character={activeChatCharacter}
                persona={activePersona}
                personas={personas}
                onSelectPersona={setActivePersona}
                onUpdateCharacter={updatedChar => {
                  setActiveChatCharacter(updatedChar);
                  setCharacters(prev => prev.map(c => (c.id === updatedChar.id ? updatedChar : c)));
                }}
                config={config}
                developerMode={Boolean(settings?.developerMode)}
                initialConversationId={activeConversationId || undefined}
                isAnonymousChat={Boolean(anonSession)}
                isAnonBusy={Boolean(anonSession?.busy)}
                onAnonAddToMyChats={handleAnonAddToMyChats}
                onAnonNewPartner={handleAnonNewPartner}
                onAnonEndChat={handleAnonEndChat}
                onBack={() => {
                  if (anonSession) {
                    handleAnonEndChat(activeConversationId);
                    return;
                  }
                  runScreenExitAnimation(chatRoomEnterAnim, activeSkinTokens.animation, async () => {
                    setActiveChatCharacter(null);
                    setActiveConversationId(null);
                    const updated = await storageService.getCharacters();
                    setCharacters(updated);
                  });
                }}
              />
            </Animated.View>
          )}
        </View>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider
        themeId={currentTheme}
        uiSkin={currentSkin}
        activeThemePack={activeThemePack}
        installedPalettes={installedPalettes}
      >
        <LanguageProvider language={settings?.uiLanguage || 'en'}>
          {body}
          <ThemedAlertHost />
        </LanguageProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppErrorBoundary>
        <AppContent />
      </AppErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  webFrame: {
    flex: 1,
    backgroundColor: '#050608',
    alignItems: 'center',
    justifyContent: 'center',
  },
  appContainer: {
    flex: 1,
    width: '100%',
    maxWidth: 1080, // Responsive container: fluidly expands to tablets, foldables, and desktop Edge browsers
    backgroundColor: '#0c0e14',
    position: 'relative',
    overflow: 'hidden',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#0c0e14',
    justifyContent: 'center',
    alignItems: 'center',
  },
  screenArea: {
    flex: 1,
  },
});
