/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * ChatRoomScreen.tsx
 * Native React Native / Expo Roleplay Experience
 * Full Parity with Warden AI:
 * - Multi-session conversations & session switching
 * - Scenario & alternate greeting cycling
 * - Lorebook context injection
 * - In-chat message editing, regeneration & continuation
 * - Dynamic OOC mode & AI Writing Coach (Refine)
 * - Novel Mode & Bubble Mode layout
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  ScrollView,
  Image,
  StyleSheet,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  ActivityIndicator,
  Modal,
  Animated,
  Easing,
  PanResponder,
  Share,
  LayoutAnimation,
  UIManager,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScrollView as GestureScrollView } from 'react-native-gesture-handler';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurTargetView } from 'expo-blur';
import { SafeBlurView } from '../components/SafeBlurView';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SmoothSlider } from '../components/SmoothSlider';
import { ModelDropdown } from '../components/ModelDropdown';
import { RichHtmlRenderer } from '../components/RichHtmlRenderer';
import { BottomSheetModal, BottomSheetScrollView, BottomSheetGestureLock } from '../components/BottomSheetModal';
import { NekoSwitch } from '../components/NekoSwitch';
import { AnimatedChevron, AnimatedCollapsible } from '../components/SmoothTransition';
import { GLASS } from '../theme/glassTheme';
import {
  ArrowLeft,
  Plus,
  Sparkles,
  X,
  Check,
  RotateCcw,
  Square,
  Copy,
  Edit2,
  Trash2,
  Layers,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Play,
  RotateCw,
  Volume2,
  Image as ImageIcon,
  Palette,
  ImagePlus,
  MoreHorizontal,
  Smile,
  Brain,
  Cpu,
  Coins,
  Bookmark,
  GitBranch,
  Users,
  BookOpen,
  HelpCircle,
  Terminal,
  AlertTriangle,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { compressImageFile } from '../utils/imageUtils';
import {
  Character,
  CharacterScenario,
  ChatMessage,
  Conversation,
  Lorebook,
  Persona,
  ProviderConfig,
  ChatStyleMode,
  DynamicCastMember,
  SceneContinuityState,
  CastPresenceStatus,
  TokenOptimizerLevel,
  TokenCurrency,
} from '../types';
import { isModelRefusalText } from '../services/capabilityMatrix';
import { recordManualCapabilityResult } from '../services/capabilityTester';
import { colors, ThemePalette, isLightColor, getThemeContrastColors } from '../theme/colors';
import { useTheme } from '../theme/ThemeContext';
import {
  UiSkinTokens,
  getBubbleSurfaceStyle,
  getButtonSurfaceStyle,
  getCardCornerRadiiStyle,
  getCardSurfaceStyle,
  getFrameShadowStyle,
  getInputSurfaceStyle,
  getM3TonalContainer,
  getPillSurfaceStyle,
  getScreenBg,
  getSubtleSurfaceBg,
  getSurfaceBg,
} from '../theme/skins';
import { configureSkinLayoutAnimation, runTabFadeAnimation, runToggleAnimation } from '../theme/animations';
import { useTranslation } from '../i18n/LanguageContext';
import { imageGenService, IMAGE_STYLE_OPTIONS, ImageStylePreset } from '../services/imageGenService';
import { ttsService, TtsPlaybackState } from '../services/ttsService';
import { aiProviderService, extractCleanCharacterName } from '../services/aiProviderService';
import { storageService } from '../services/storageService';
import { getSqliteConversationRepository, resolveBranchCheckpointState } from '../services/sqliteDatabase';
import { RECENT_RAW_OVERLAP_TURNS, selectPromptHistoryWithMemory } from '../services/memoryRecall';
import { normalizeResponseLength, resolveSessionPersona, type ResponseLengthMode } from '../services/promptBudget';
import { DeveloperInspectorModal, InspectorTab } from '../components/DeveloperInspectorModal';
import {
  CastCandidateSuggestion,
  appendCastFact,
  createPrimaryCastMember,
  createProvisionalCastMember,
  detectCastCandidates,
  extractCastCandidatesFromCard,
  getConfirmedCharacteristicsSummary,
  isWorldOrRpgCard,
} from '../services/dynamicCastService';
import { estimateTokens } from '../services/tokenOptimizerService';
import { getTokenStripperPreview } from '../services/tokenStripper';
import { tokenPriceService } from '../services/tokenPriceService';
import { NekoPulseLoader } from '../components/NekoPulseLoader';
import { InlineWaitFidget } from '../components/InlineWaitFidget';
import { ChatComposerBar, ChatComposerBarHandle } from '../components/ChatComposerBar';
import { StreamingMessageBody } from '../components/StreamingMessageBody';
import { extractLiveThinkAndVisible, liveStreamStore } from '../utils/streamingBuffer';
import { persistPickedImage } from '../utils/localMediaStorage';
import { HelpCenterModal } from '../components/HelpCenterModal';
import {
  ChatBackgroundLayer,
  ChatAppearanceConfig,
  GLOBAL_CHAT_APPEARANCE_KEY,
} from '../components/chat/ChatBackgroundLayer';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

function useDeferredModalMount(visible: boolean, delayMs = 280): boolean {
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible) {
      setMounted(true);
      return;
    }
    const timer = setTimeout(() => setMounted(false), delayMs);
    return () => clearTimeout(timer);
  }, [visible, delayMs]);
  return visible || mounted;
}

interface ChatRoomScreenProps {
  character: Character;
  persona: Persona;
  personas: Persona[];
  onSelectPersona?: (p: Persona) => void;
  onUpdateCharacter?: (updated: Character) => void;
  config: ProviderConfig;
  developerMode?: boolean;
  onBack: () => void;
  initialConversationId?: string;
  isAnonymousChat?: boolean;
  isAnonBusy?: boolean;
  onAnonAddToMyChats?: () => void;
  onAnonNewPartner?: () => void;
  onAnonEndChat?: (conversationId?: string | null) => void;
}

interface MemoizedMessageRowProps {
  idx: number;
  msg: ChatMessage;
  isSelected: boolean;
  isEditing: boolean;
  editingText: string;
  isLastAssistant: boolean;
  isStreamingLast: boolean;
  localRevealWords: number;
  isInspectorExpanded: boolean;
  isTtsSpeakingThis: boolean;
  isCopiedThis: boolean;
  chatStyle: ChatStyleMode;
  chatFontSize: number;
  chatFontFamily: string;
  enableWallpaper: boolean;
  accentColor: string;
  skinId: string;
  syntaxColors: { dialogue: string; narration: string; thoughts: string; bold: string; code: string };
  activeConversationId: string;
  isOpeningGreeting: boolean;
  greetingIndex: number;
  greetingsCount: number;
  chatCharName: string;
  personaName: string;
  render: () => React.ReactNode;
}

const MemoizedMessageRow = React.memo(
  function MemoizedMessageRowInner({ render }: MemoizedMessageRowProps) {
    return <>{render()}</>;
  },
  (prev, next) =>
    prev.idx === next.idx &&
    prev.msg === next.msg &&
    prev.isSelected === next.isSelected &&
    prev.isEditing === next.isEditing &&
    (!next.isEditing || prev.editingText === next.editingText) &&
    prev.isLastAssistant === next.isLastAssistant &&
    prev.isStreamingLast === next.isStreamingLast &&
    prev.localRevealWords === next.localRevealWords &&
    prev.isInspectorExpanded === next.isInspectorExpanded &&
    prev.isTtsSpeakingThis === next.isTtsSpeakingThis &&
    prev.isCopiedThis === next.isCopiedThis &&
    prev.chatStyle === next.chatStyle &&
    prev.chatFontSize === next.chatFontSize &&
    prev.chatFontFamily === next.chatFontFamily &&
    prev.enableWallpaper === next.enableWallpaper &&
    prev.accentColor === next.accentColor &&
    prev.skinId === next.skinId &&
    prev.syntaxColors === next.syntaxColors &&
    prev.activeConversationId === next.activeConversationId &&
    prev.isOpeningGreeting === next.isOpeningGreeting &&
    prev.greetingIndex === next.greetingIndex &&
    prev.greetingsCount === next.greetingsCount &&
    prev.chatCharName === next.chatCharName &&
    prev.personaName === next.personaName
);

export const ChatRoomScreen: React.FC<ChatRoomScreenProps> = ({
  character,
  persona: defaultPersona,
  personas,
  onUpdateCharacter,
  config,
  developerMode = false,
  onBack,
  initialConversationId,
  isAnonymousChat = false,
  isAnonBusy = false,
  onAnonAddToMyChats,
  onAnonNewPartner,
  onAnonEndChat,
}) => {
  const { palette, skin, contrast } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(palette, skin), [palette, skin]);
  // Session & Message State
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [fidgetOpen, setFidgetOpen] = useState(false);
  const [isNekoGrabbed, setIsNekoGrabbed] = useState(false);
  const [isInspectorScrolling, setIsInspectorScrolling] = useState(false);
  const [isContinuingWait, setIsContinuingWait] = useState(false);
  const [fidgetScore, setFidgetScore] = useState(0);
  const [fidgetStreak, setFidgetStreak] = useState(0);
  const [chatStyle, setChatStyle] = useState<ChatStyleMode>('bubble');
  const wallpaperToggleAnim = useRef(new Animated.Value(1)).current;
  const chatControlTabAnim = useRef(new Animated.Value(1)).current;

  // Scenarios, Alternate Greetings & Lorebooks
  const [lorebooks, setLorebooks] = useState<Lorebook[]>([]);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [greetingIndex, setGreetingIndex] = useState(0);
  const [showSessionModal, setShowSessionModal] = useState(false);
  const [showScenarioModal, setShowScenarioModal] = useState(false);

  // Message Actions & Inline Editing
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Refine / AI Writing Coach State
  const [isRefining, setIsRefining] = useState(false);
  const [refineMode, setRefineMode] = useState<'refine' | 'write'>('refine');
  const [refinePreview, setRefinePreview] = useState<string | null>(null);

  // Per-chat Custom Prompt / Rules & Header Menu & Scroll-to-Bottom FAB
  const [customPrompt, setCustomPrompt] = useState('');
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [showDevInspector, setShowDevInspector] = useState(false);
  const [devInspectorTab, setDevInspectorTab] = useState<InspectorTab>('prompt');
  const headerMenuAnim = useRef(new Animated.Value(0)).current;
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const scrollBottomAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    runToggleAnimation(scrollBottomAnim, showScrollBottom, skin.animation);
  }, [showScrollBottom, scrollBottomAnim, skin.animation]);

  // TTS Speech State
  const [ttsState, setTtsState] = useState<TtsPlaybackState>(ttsService.getPlaybackState());

  // Image Gen / Scene Depiction State
  const [showImageModal, setShowImageModal] = useState(false);
  const [imagePrompt, setImagePrompt] = useState('');
  const [imageStyle, setImageStyle] = useState<ImageStylePreset>('anime');
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [isDirectingScene, setIsDirectingScene] = useState(false);
  const scenePromptEditedRef = useRef(false);
  const [generatedImage, setGeneratedImage] = useState<{ imageUrl: string; prompt: string } | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  // Chat Appearance & Wallpaper State (supports per-chat or global "apply to all chats")
  const [appearance, setAppearance] = useState<ChatAppearanceConfig>({
    enableWallpaper: true,
    wallpaperUrl: character.coverUrl || character.avatar || '',
    overlayOpacity: 0.38,
    blurRadius: 6,
    smartAutoOverlay: true,
    applyToAllChats: false,
  });

  // Character Profile Card Modal State (Header Name Tap)
  const [showCharacterCardModal, setShowCharacterCardModal] = useState(false);

  // Chat Control Modal State (3-Dot Button: Memory, Per-Chat Model, Syntax Colors)
  const [showChatControlModal, setShowChatControlModal] = useState(false);
  const [chatControlTab, setChatControlTab] = useState<'memory' | 'model' | 'syntax'>('memory');
  const [chatMemory, setChatMemory] = useState('');
  const [chatModel, setChatModel] = useState('');
  const [chatTemperature, setChatTemperature] = useState<number>(config?.temperature || 0.7);
  const [chatMaxTokens, setChatMaxTokens] = useState<number>(config?.maxTokens ?? 4096);
  const [promptPresets, setPromptPresets] = useState<{ id: string; name: string; prompt: string; updatedAt: number }[]>([]);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetBody, setNewPresetBody] = useState('');
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [settingsSubView, setSettingsSubView] = useState<'main' | 'generation' | 'custom_prompt' | 'new_custom_prompt' | 'prefill' | 'forbidden_words' | 'lorebooks'>('main');
  const [showAdvancedControls, setShowAdvancedControls] = useState(false);
  const [attachedLorebookIds, setAttachedLorebookIds] = useState<string[]>(character.lorebookIds || []);
  const [helpLorebookVisible, setHelpLorebookVisible] = useState(false);
  const [responseLength, setResponseLength] = useState<ResponseLengthMode>('balanced');
  const [tokenOptimizerLevel, setTokenOptimizerLevel] = useState<TokenOptimizerLevel>('off');
  const [chatCurrency, setChatCurrency] = useState<TokenCurrency>('IDR');
  const [prefillEnabled, setPrefillEnabled] = useState(false);
  const [prefillText, setPrefillText] = useState('');
  const [forbiddenWords, setForbiddenWords] = useState<string[]>([]);
  const [forbiddenWordInput, setForbiddenWordInput] = useState('');
  const [memoryReplacesOld, setMemoryReplacesOld] = useState(false);
  const [autoMemoryEnabled, setAutoMemoryEnabled] = useState(false);
  const [autoMemoryInterval, setAutoMemoryInterval] = useState(20);
  const [visibleMessageCount, setVisibleMessageCount] = useState(6);
  const [autoScrollEnabled, setAutoScrollEnabled] = useState(true);
  const [textStreamingEnabled, setTextStreamingEnabled] = useState(true);
  const [animateNonStreamed, setAnimateNonStreamed] = useState(false);
  const [lastStreamMode, setLastStreamMode] = useState<string | null>(null);
  const [localReveal, setLocalReveal] = useState<{ msgId: string; shownWords: number } | null>(null);
  const [chatFontSize, setChatFontSize] = useState(15);
  const [chatFontFamily, setChatFontFamily] = useState<'default' | 'serif' | 'monospace' | 'light'>('default');
  const [expandedInspectorIds, setExpandedInspectorIds] = useState<Record<string, boolean>>({});
  const inspectorScrollRefs = useRef<Record<string, React.ComponentRef<typeof ScrollView> | null>>({});
  const [expandedColorPicker, setExpandedColorPicker] = useState<'dialogue' | 'narration' | 'thoughts' | 'bold' | 'code' | null>(null);
  const [activeImageProvider, setActiveImageProvider] = useState<string>('');
  const [fetchedChatModels, setFetchedChatModels] = useState<{ id: string; name: string }[]>([]);
  const [loadingChatModels, setLoadingChatModels] = useState(false);
  const [syntaxColors, setSyntaxColors] = useState({
    dialogue: '#FFFFFF',
    narration: '#94A3B8',
    thoughts: '#38BDF8',
    bold: '#FFFFFF',
    code: '#A78BFA',
  });
  const [isSummarizingMemory, setIsSummarizingMemory] = useState(false);
  const [memoryNoticeText, setMemoryNoticeText] = useState('');
  const [lastCheckpointIndex, setLastCheckpointIndex] = useState<number>(-1);
  const autoMemoryBackoffUntilRef = useRef<number>(0);

  // Phase 7: Dynamic Cast & Scene Continuity State
  const [castMembers, setCastMembers] = useState<DynamicCastMember[]>([]);
  const [sceneState, setSceneState] = useState<SceneContinuityState | null>(null);
  const [castCandidate, setCastCandidate] = useState<CastCandidateSuggestion | null>(null);
  const [showCastSheet, setShowCastSheet] = useState(false);
  const [editingCastId, setEditingCastId] = useState<string | null>(null);
  const [castDraftName, setCastDraftName] = useState('');
  const [castDraftCharacteristics, setCastDraftCharacteristics] = useState('');
  const [castDraftSingleTurnOnly, setCastDraftSingleTurnOnly] = useState(true);
  const [castLocationDraft, setCastLocationDraft] = useState('');
  const [castTimeDraft, setCastTimeDraft] = useState('');

  // Quick Persona Switcher State (Dynamic from storage, scoped per session)
  const [showPersonaModal, setShowPersonaModal] = useState(false);
  const [allPersonas, setAllPersonas] = useState<Persona[]>(personas || []);
  const allPersonasRef = useRef<Persona[]>(allPersonas);
  allPersonasRef.current = allPersonas;
  const [sessionPersona, setSessionPersona] = useState<Persona>(defaultPersona);
  const persona = sessionPersona;
  const castSheetMounted = useDeferredModalMount(showCastSheet);
  const sessionModalMounted = useDeferredModalMount(showSessionModal);
  const scenarioModalMounted = useDeferredModalMount(showScenarioModal);
  const imageModalMounted = useDeferredModalMount(showImageModal);
  const personaModalMounted = useDeferredModalMount(showPersonaModal);
  const characterCardModalMounted = useDeferredModalMount(showCharacterCardModal);
  const chatControlModalMounted = useDeferredModalMount(showChatControlModal);

  const composerRef = useRef<ChatComposerBarHandle | null>(null);
  const chatBlurTargetRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [dismissedRefusalMsgId, setDismissedRefusalMsgId] = useState<string | null>(null);

  const scrollViewRef = useRef<any>(null);
  const isNearBottomRef = useRef(true);
  const userDraggingRef = useRef(false);
  const lastListScrollYRef = useRef(0);
  const autoScrollEnabledRef = useRef(autoScrollEnabled);
  autoScrollEnabledRef.current = autoScrollEnabled;
  const expandedInspectorIdsRef = useRef(expandedInspectorIds);
  expandedInspectorIdsRef.current = expandedInspectorIds;

  useEffect(() => {
    return () => {
      liveStreamStore.stop();
    };
  }, []);
  const prevMsgCountRef = useRef(0);
  const initialScrollSettledRef = useRef(false);
  const chatListOpacity = useRef(new Animated.Value(0)).current;
  const activeSessionEpochRef = useRef<number>(0);

  useEffect(() => {
    if (!isAnonymousChat) return;
    if (isAnonBusy) {
      Animated.timing(chatListOpacity, {
        toValue: 0.16,
        duration: 160,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(chatListOpacity, {
        toValue: 1,
        duration: 240,
        useNativeDriver: true,
      }).start();
    }
  }, [isAnonymousChat, isAnonBusy, character.id, chatListOpacity]);
  const activeStreamTokenRef = useRef<number>(0);
  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;
  const castMembersRef = useRef<DynamicCastMember[]>(castMembers);
  castMembersRef.current = castMembers;
  const characterRef = useRef<Character>(character);
  characterRef.current = character;

  const [customChatNameOverride, setCustomChatNameOverride] = useState<string>(character.customChatName || '');
  const [editingCharName, setEditingCharName] = useState(false);
  const [charNameDraft, setCharNameDraft] = useState('');

  useEffect(() => {
    setCustomChatNameOverride(character.customChatName || '');
    setEditingCharName(false);
  }, [character.id, character.customChatName]);

  const autoChatCharName = extractCleanCharacterName(
    character.chatName || character.name,
    character.subtitle || character.name || character.tagline,
    character.firstMessage,
    [character.personality, character.description, character.scenario].filter(Boolean).join('\n')
  );
  const chatCharName = customChatNameOverride.trim() || autoChatCharName;

  const handleSaveCustomCharName = async (nextValue?: string) => {
    const trimmed = (nextValue !== undefined ? nextValue : charNameDraft).trim();
    setCustomChatNameOverride(trimmed);
    setEditingCharName(false);

    const updatedChar: Character = {
      ...character,
      customChatName: trimmed || undefined,
    };
    onUpdateCharacter?.(updatedChar);
    await storageService.upsertCharacter(updatedChar).catch(() => { });

    if (!isWorldOrRpgCard(character)) {
      const resolvedDisplayName = trimmed || autoChatCharName;
      const existingPrimary = castMembers.find(m => m.isPrimary);
      if (existingPrimary && existingPrimary.name !== resolvedDisplayName) {
        const updatedPrimary: DynamicCastMember = {
          ...existingPrimary,
          name: resolvedDisplayName,
          updatedAt: Date.now(),
        };
        setCastMembers(prev => prev.map(m => (m.id === updatedPrimary.id ? updatedPrimary : m)));
        await storageService.saveCastMember(updatedPrimary).catch(() => { });
      }
    }
  };

  const allGreetings = [
    character.firstMessage,
    ...(character.alternateGreetings || []),
  ].filter(Boolean);

  const currentScenario = (character.scenarios || []).find(s => s.id === activeScenarioId);

  // Load persistent global reading view mode & Fidget stats
  useEffect(() => {
    AsyncStorage.getItem('@nekochat:chat_style').then(saved => {
      if (saved === 'novel' || saved === 'bubble') {
        setChatStyle(saved);
      }
    });
    AsyncStorage.getItem('@nekochat:custom_prompt_presets').then(raw => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setPromptPresets(parsed);
        } catch { }
      }
    });
    AsyncStorage.getItem('@nekochat:active_custom_prompt').then(raw => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (typeof parsed?.text === 'string' && parsed.text.trim()) {
            setCustomPrompt(prev => (prev && prev.trim() ? prev : parsed.text));
            setActivePresetId(parsed.presetId ?? null);
          }
        } catch { }
      }
    });
    imageGenService.loadConfig().then(imgCfg => {
      if (imgCfg?.provider) {
        setActiveImageProvider(imgCfg.provider);
      }
    }).catch(() => { });
    AsyncStorage.getItem('@nekochat:customize_prefs').then(raw => {
      if (raw) {
        try {
          const c = JSON.parse(raw);
          if (typeof c.autoScrollEnabled === 'boolean') setAutoScrollEnabled(c.autoScrollEnabled);
          if (typeof c.textStreamingEnabled === 'boolean') setTextStreamingEnabled(c.textStreamingEnabled);
          if (typeof c.animateNonStreamed === 'boolean') setAnimateNonStreamed(c.animateNonStreamed);
          if (typeof c.chatFontSize === 'number') setChatFontSize(c.chatFontSize);
          if (c.chatFontFamily === 'default' || c.chatFontFamily === 'serif' || c.chatFontFamily === 'monospace' || c.chatFontFamily === 'light') {
            setChatFontFamily(c.chatFontFamily);
          }
        } catch { }
      }
    });
    AsyncStorage.getItem('@nekochat:fidget_stats').then(raw => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (typeof parsed.score === 'number') setFidgetScore(parsed.score);
          if (typeof parsed.streak === 'number') setFidgetStreak(parsed.streak);
        } catch { }
      }
    });
  }, []);

  // Load per-character settings whenever character.id changes (resetting defaults first)
  useEffect(() => {
    let cancelled = false;
    setResponseLength('balanced');
    setTokenOptimizerLevel('off');
    setChatTemperature(0.7);
    setChatMaxTokens(512);
    setPrefillEnabled(false);
    setPrefillText('');
    setForbiddenWords([]);
    setAttachedLorebookIds(characterRef.current.lorebookIds || []);
    setMemoryReplacesOld(false);
    setAutoMemoryEnabled(false);
    setAutoMemoryInterval(6);
    setCustomChatNameOverride(characterRef.current.customChatName || '');

    AsyncStorage.getItem(`@nekochat:chat_settings_${character.id}`).then(raw => {
      if (cancelled || !raw) return;
      try {
        const s = JSON.parse(raw);
        if (s.responseLength) setResponseLength(normalizeResponseLength(s.responseLength));
        if (
          s.tokenOptimizer === 'off' ||
          s.tokenOptimizer === 'easy' ||
          s.tokenOptimizer === 'medium' ||
          s.tokenOptimizer === 'aggressive'
        ) {
          setTokenOptimizerLevel(s.tokenOptimizer);
        }
        if (typeof s.temperature === 'number') setChatTemperature(s.temperature);
        if (typeof s.maxTokens === 'number') setChatMaxTokens(s.maxTokens);
        if (typeof s.prefillEnabled === 'boolean') setPrefillEnabled(s.prefillEnabled);
        if (typeof s.prefillText === 'string') setPrefillText(s.prefillText);
        if (Array.isArray(s.forbiddenWords)) setForbiddenWords(s.forbiddenWords);
        if (Array.isArray(s.attachedLorebookIds)) setAttachedLorebookIds(s.attachedLorebookIds);
        if (typeof s.memoryReplacesOld === 'boolean') setMemoryReplacesOld(s.memoryReplacesOld);
        if (typeof s.autoMemoryEnabled === 'boolean') setAutoMemoryEnabled(s.autoMemoryEnabled);
        if (typeof s.autoMemoryInterval === 'number' && s.autoMemoryInterval >= 4) {
          setAutoMemoryInterval(s.autoMemoryInterval);
        }
      } catch { }
    });
    return () => {
      cancelled = true;
    };
  }, [character.id]);

  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const sub = Keyboard.addListener(showEvt, () => {
      if (autoScrollEnabled && isNearBottomRef.current) {
        setTimeout(() => {
          scrollViewRef.current?.scrollToEnd({ animated: false });
        }, 120);
      }
    });
    return () => sub.remove();
  }, [autoScrollEnabled]);

  const handleFidgetScoreChange = (nextScore: number, nextStreak: number) => {
    setFidgetScore(nextScore);
    setFidgetStreak(nextStreak);
    AsyncStorage.setItem('@nekochat:fidget_stats', JSON.stringify({ score: nextScore, streak: nextStreak })).catch(() => { });
  };

  const handleFidgetReset = () => {
    setFidgetScore(0);
    setFidgetStreak(0);
    AsyncStorage.setItem('@nekochat:fidget_stats', JSON.stringify({ score: 0, streak: 0 })).catch(() => { });
  };

  const loadPersonas = async () => {
    try {
      const list = await storageService.getPersonas();
      if (list && list.length > 0) {
        setAllPersonas(list);
        setSessionPersona(prev => list.find(p => p.id === prev.id) || prev);
      }
    } catch { }
  };

  const getSessionMemoryKey = (convId: string) => `@nekochat:chat_memory_${convId}`;
  const getSessionCheckpointKey = (convId: string) => `@nekochat:chat_checkpoint_idx_${convId}`;

  const persistSessionMemory = async (convId: string | null, memText: string, checkpointIdx?: number) => {
    if (!convId) return;
    const write = async () => {
      await AsyncStorage.setItem(getSessionMemoryKey(convId), memText);
      if (typeof checkpointIdx === 'number') {
        await AsyncStorage.setItem(getSessionCheckpointKey(convId), String(checkpointIdx));
      }
    };
    try {
      await write();
    } catch (err) {
      try {
        await storageService.reclaimWebStorageQuota();
        await write();
      } catch (retryErr) {
        console.warn('[ChatRoomScreen] Failed to persist session memory:', retryErr || err);
      }
    }
  };

  const loadChatMemoryAndSettings = async (targetConvId?: string | null) => {
    try {
      const convId = targetConvId ?? activeConversationId;
      if (convId) {
        let savedMemory = await AsyncStorage.getItem(getSessionMemoryKey(convId));
        let savedLastIdx = await AsyncStorage.getItem(getSessionCheckpointKey(convId));

        // Conservative one-time check for legacy character-scoped memory
        if (savedMemory === null) {
          const legacyMemoryKey = `@nekochat:chat_memory_${character.id}`;
          const legacyIdxKey = `@nekochat:chat_checkpoint_idx_${character.id}`;
          const legacyMem = await AsyncStorage.getItem(legacyMemoryKey);

          if (legacyMem && legacyMem.replace(/<memory>|<\/memory>/gi, '').trim().length > 0) {
            const charConvs = await storageService.getConversationsForCharacter(character.id);
            if (charConvs.length <= 1) {
              // Unambiguous: migrate legacy memory to this single session
              savedMemory = legacyMem;
              await AsyncStorage.setItem(getSessionMemoryKey(convId), legacyMem);
              await AsyncStorage.removeItem(legacyMemoryKey);

              const legacyIdx = await AsyncStorage.getItem(legacyIdxKey);
              if (legacyIdx !== null) {
                const parsedIdx = parseInt(legacyIdx, 10);
                const msgLen = charConvs[0]?.messages?.length ?? 0;
                if (!isNaN(parsedIdx) && parsedIdx >= 0 && parsedIdx < msgLen) {
                  savedLastIdx = String(parsedIdx);
                  await AsyncStorage.setItem(getSessionCheckpointKey(convId), savedLastIdx);
                }
                await AsyncStorage.removeItem(legacyIdxKey);
              }
            } else {
              // Ambiguous across multiple sessions: preserve in non-injected legacy key without contaminating sessions
              await AsyncStorage.setItem(`@nekochat:legacy_ambiguous_memory_${character.id}`, legacyMem);
              await AsyncStorage.removeItem(legacyMemoryKey);
              await AsyncStorage.removeItem(legacyIdxKey);
            }
          }
        }

        if (savedMemory) {
          const hasContent = savedMemory.replace(/<memory>|<\/memory>/gi, '').trim().length > 0;
          setChatMemory(hasContent ? savedMemory : '');
        } else {
          setChatMemory('');
        }

        if (savedLastIdx !== null) {
          const parsed = parseInt(savedLastIdx, 10);
          setLastCheckpointIndex(isNaN(parsed) ? -1 : parsed);
        } else {
          setLastCheckpointIndex(-1);
        }
      } else {
        setChatMemory('');
        setLastCheckpointIndex(-1);
      }

      const savedModel = await AsyncStorage.getItem(`@nekochat:chat_model_${character.id}`);
      if (savedModel && savedModel !== 'custom') {
        setChatModel(savedModel);
      } else {
        setChatModel('');
      }

      const savedColors = await AsyncStorage.getItem('@nekochat:syntax_colors');
      if (savedColors) {
        setSyntaxColors(prev => ({ ...prev, ...JSON.parse(savedColors) }));
      }
      const savedSettings = await storageService.getSettings().catch(() => null);
      if (savedSettings?.currency) {
        setChatCurrency(savedSettings.currency);
      }
    } catch { }
  };

  useEffect(() => {
    Animated.spring(wallpaperToggleAnim, {
      toValue: appearance.enableWallpaper ? 1 : 0,
      useNativeDriver: true,
      friction: 7,
      tension: 140,
    }).start();
  }, [appearance.enableWallpaper, wallpaperToggleAnim]);

  useEffect(() => {
    runToggleAnimation(headerMenuAnim, showHeaderMenu, skin.animation);
  }, [showHeaderMenu, headerMenuAnim, skin.animation]);

  useEffect(() => {
    runTabFadeAnimation(chatControlTabAnim, skin.animation, 0.35);
  }, [chatControlTab, settingsSubView, skin.animation, chatControlTabAnim]);

  useEffect(() => {
    loadPersonas();
    loadChatMemoryAndSettings(activeConversationId);
    if (activeConversationId) {
      storageService
        .getDynamicCastState(activeConversationId, character.id)
        .then(res => {
          setCastMembers(res.castMembers);
          setSceneState(res.sceneState);
          setCastLocationDraft(res.sceneState?.currentLocation || '');
          setCastTimeDraft(res.sceneState?.establishedTime || '');
        })
        .catch(() => { });
    } else {
      setCastMembers([]);
      setSceneState(null);
    }
  }, [character.id, persona?.id, activeConversationId]);

  const hasValidMemory = (mem: string) => {
    return mem.replace(/<memory>|<\/memory>/gi, '').trim().length > 0;
  };

  /**
   * 1. Incremental Checkpoint Update:
   * Summarizes only from the last checkpoint up to the latest conversation turn.
   * If no prior checkpoint exists, performs an initial synthesis.
   * Maximizes token efficiency (JanitorAI & Warden standard)!
   */
  const runIncrementalCheckpointForList = async (targetMessages: ChatMessage[], silent = false) => {
    if (isSummarizingMemory || targetMessages.length === 0) return;
    if (silent && Date.now() < autoMemoryBackoffUntilRef.current) return;

    const existingHasContent = hasValidMemory(chatMemory);
    const isFirstRun = !existingHasContent || lastCheckpointIndex < 0;

    const startIdx = isFirstRun ? 0 : Math.max(0, lastCheckpointIndex + 1);
    const contextPrefixIdx = isFirstRun ? 0 : Math.max(0, startIdx - 3);
    const messagesToSummarize = targetMessages.slice(startIdx);

    if (messagesToSummarize.length === 0 && !isFirstRun) {
      if (!silent) {
        setMemoryNoticeText('✓ Already up-to-date with latest message!');
        setTimeout(() => setMemoryNoticeText(''), 2500);
      }
      return;
    }

    const mySessionEpoch = activeSessionEpochRef.current;
    const targetConvId = activeConversationId;
    setIsSummarizingMemory(true);
    if (!silent) {
      setMemoryNoticeText(
        isFirstRun
          ? `Synthesizing initial story checkpoint (${targetMessages.length} messages)...`
          : `Synthesizing incremental checkpoint (${messagesToSummarize.length} new turns)...`
      );
    }

    try {
      const activeConfig = await resolveActiveConfig();
      if (mySessionEpoch !== activeSessionEpochRef.current) return;
      const existingCount = (chatMemory.match(/\[Checkpoint\s*#?(\d+)/gi) || []).length;
      const nextNum = existingCount + 1;

      const sliceForLlm = isFirstRun ? targetMessages : targetMessages.slice(contextPrefixIdx);

      const newCheckpoint = await aiProviderService.summarizeChatToCheckpoint(
        { ...character, name: chatCharName, customChatName: customChatNameOverride.trim() || undefined },
        sliceForLlm,
        persona,
        activeConfig,
        {
          mode: isFirstRun ? 'full' : 'incremental',
          existingMemory: existingHasContent ? chatMemory : undefined,
          checkpointNumber: nextNum,
        }
      );
      if (mySessionEpoch !== activeSessionEpochRef.current) return;

      autoMemoryBackoffUntilRef.current = 0;
      const cleanExisting = chatMemory.replace(/<memory>\s*<\/memory>/gi, '').trim();
      const updated = cleanExisting && !isFirstRun ? `${cleanExisting}\n\n${newCheckpoint}` : newCheckpoint;
      setChatMemory(updated);
      const newLastIdx = targetMessages.length - 1;
      setLastCheckpointIndex(newLastIdx);

      await persistSessionMemory(targetConvId, updated, newLastIdx);

      if (!silent) {
        setMemoryNoticeText(
          isFirstRun
            ? `✓ Initial Checkpoint created up to turn #${newLastIdx + 1}!`
            : `✓ Checkpoint #${nextNum} saved up to turn #${newLastIdx + 1}!`
        );
      }
    } catch (err: any) {
      if (mySessionEpoch !== activeSessionEpochRef.current) return;
      autoMemoryBackoffUntilRef.current = Date.now() + 2 * 60 * 1000;
      if (!silent) {
        setMemoryNoticeText(`⚠️ Summary failed (${err?.message || 'Error'}) — memory & turn count kept unchanged.`);
      }
    } finally {
      if (mySessionEpoch === activeSessionEpochRef.current) {
        setIsSummarizingMemory(false);
        if (!silent) {
          setTimeout(() => setMemoryNoticeText(''), 5000);
        }
      }
    }
  };

  const handleIncrementalCheckpoint = () => runIncrementalCheckpointForList(messages, false);

  /**
   * 2. Full Story Rescan:
   * Re-reads the complete chat history from Message #1 to synthesize a Master Checkpoint.
   */
  const handleFullRescanMemory = async () => {
    if (isSummarizingMemory || messages.length === 0) return;

    const mySessionEpoch = activeSessionEpochRef.current;
    const targetConvId = activeConversationId;
    setIsSummarizingMemory(true);
    setMemoryNoticeText(`Synthesizing full master arc (${messages.length} messages)...`);

    try {
      const activeConfig = await resolveActiveConfig();
      if (mySessionEpoch !== activeSessionEpochRef.current) return;
      const masterCheckpoint = await aiProviderService.summarizeChatToCheckpoint(
        { ...character, name: chatCharName, customChatName: customChatNameOverride.trim() || undefined },
        messages,
        persona,
        activeConfig,
        {
          mode: 'full',
          checkpointNumber: 1,
        }
      );
      if (mySessionEpoch !== activeSessionEpochRef.current) return;

      autoMemoryBackoffUntilRef.current = 0;
      setChatMemory(masterCheckpoint);
      const newLastIdx = messages.length - 1;
      setLastCheckpointIndex(newLastIdx);

      await persistSessionMemory(targetConvId, masterCheckpoint, newLastIdx);

      setMemoryNoticeText(`✓ Master Checkpoint synthesized from start to finish!`);
    } catch (err: any) {
      if (mySessionEpoch !== activeSessionEpochRef.current) return;
      setMemoryNoticeText(`⚠️ Full summary failed: ${err?.message || 'Error'} — existing memory & turn count kept unchanged.`);
    } finally {
      if (mySessionEpoch === activeSessionEpochRef.current) {
        setIsSummarizingMemory(false);
        setTimeout(() => setMemoryNoticeText(''), 5000);
      }
    }
  };

  /**
   * Pins a checkpoint from an in-chat <memory> card into persistent memory notes.
   */
  const handlePinCheckpointFromMessage = async (rawMemoryBlock: string) => {
    const cleanBlock = rawMemoryBlock.trim();
    if (!cleanBlock) return;
    if (!chatMemory.includes(cleanBlock)) {
      const updated = chatMemory.trim() ? `${chatMemory.trim()}\n\n${cleanBlock}` : cleanBlock;
      setChatMemory(updated);
      await persistSessionMemory(activeConversationId, updated);
    }
  };

  const [syncedDefaultModel, setSyncedDefaultModel] = useState<string>(config?.model || '');

  const handleSelectModel = async (newModel: string) => {
    const clean = newModel === 'custom' ? '' : newModel;
    setChatModel(clean);
    if (clean) {
      await AsyncStorage.setItem(`@nekochat:chat_model_${character.id}`, clean);
    } else {
      await AsyncStorage.removeItem(`@nekochat:chat_model_${character.id}`);
    }
  };

  const handleFetchChatModels = async () => {
    setLoadingChatModels(true);
    try {
      const latestCfg = await storageService.getProviderConfig();
      const mergedCfg = {
        ...config,
        ...latestCfg,
        apiKey: latestCfg.apiKey || config?.apiKey,
        customEndpoint: latestCfg.customEndpoint || config?.customEndpoint,
        baseUrl: latestCfg.baseUrl || config?.baseUrl,
      };
      if (mergedCfg.model) setSyncedDefaultModel(mergedCfg.model);
      const list = await aiProviderService.fetchModels(mergedCfg);
      setFetchedChatModels(list);
    } catch { }
    setLoadingChatModels(false);
  };

  const handleSyncDefaultModel = async () => {
    await handleSelectModel('');
    await handleFetchChatModels();
  };

  const persistChatSettings = async (overrides: Partial<{
    responseLength: ResponseLengthMode;
    temperature: number;
    maxTokens: number;
    prefillEnabled: boolean;
    prefillText: string;
    forbiddenWords: string[];
    attachedLorebookIds: string[];
    memoryReplacesOld: boolean;
    autoMemoryEnabled: boolean;
    autoMemoryInterval: number;
    tokenOptimizer: TokenOptimizerLevel;
  }> = {}) => {
    const payload = {
      responseLength: overrides.responseLength ?? responseLength,
      temperature: overrides.temperature ?? chatTemperature,
      maxTokens: overrides.maxTokens ?? chatMaxTokens,
      prefillEnabled: overrides.prefillEnabled ?? prefillEnabled,
      prefillText: overrides.prefillText ?? prefillText,
      forbiddenWords: overrides.forbiddenWords ?? forbiddenWords,
      attachedLorebookIds: overrides.attachedLorebookIds ?? attachedLorebookIds,
      memoryReplacesOld: overrides.memoryReplacesOld ?? memoryReplacesOld,
      autoMemoryEnabled: overrides.autoMemoryEnabled ?? autoMemoryEnabled,
      autoMemoryInterval: overrides.autoMemoryInterval ?? autoMemoryInterval,
      tokenOptimizer: overrides.tokenOptimizer ?? tokenOptimizerLevel,
    };
    await AsyncStorage.setItem(`@nekochat:chat_settings_${character.id}`, JSON.stringify(payload)).catch(() => { });
  };

  const persistCustomizePrefs = async (overrides: Partial<{
    autoScrollEnabled: boolean;
    textStreamingEnabled: boolean;
    animateNonStreamed: boolean;
    chatFontSize: number;
    chatFontFamily: 'default' | 'serif' | 'monospace' | 'light';
  }> = {}) => {
    const payload = {
      autoScrollEnabled: overrides.autoScrollEnabled ?? autoScrollEnabled,
      textStreamingEnabled: overrides.textStreamingEnabled ?? textStreamingEnabled,
      animateNonStreamed: overrides.animateNonStreamed ?? animateNonStreamed,
      chatFontSize: overrides.chatFontSize ?? chatFontSize,
      chatFontFamily: overrides.chatFontFamily ?? chatFontFamily,
    };
    await AsyncStorage.setItem('@nekochat:customize_prefs', JSON.stringify(payload)).catch(() => { });
  };

  const resolveMessageFontFamily = (fontId: 'default' | 'serif' | 'monospace' | 'light' = chatFontFamily): string | undefined => {
    if (fontId === 'serif') return 'Merriweather_400Regular';
    if (fontId === 'monospace') return 'JetBrainsMono_400Regular';
    if (fontId === 'light') return 'Inter_300Light';
    return undefined;
  };

  const getPromptHistory = (fullHistory: ChatMessage[]) =>
    selectPromptHistoryWithMemory({
      fullHistory,
      memoryReplacesOld,
      chatMemory,
      lastCheckpointIndex,
      minRecentRawTurns: RECENT_RAW_OVERLAP_TURNS,
    });

  // Note: Session memory is injected once via aiProviderService.streamChat(..., { memory: chatMemory }),
  // never duplicated into effectiveChar.scenario here.
  const buildExtraContext = () =>
    [
      customPrompt.trim() ? `[Custom Chat Rules & Prompt: ${customPrompt.trim()}]` : '',
      forbiddenWords.length > 0
        ? `[Avoid using these words or phrases: ${forbiddenWords.join(', ')}]`
        : '',
      prefillEnabled && prefillText.trim()
        ? `[Response Prefill: Begin your reply immediately with "${prefillText.trim()}" and continue seamlessly in that voice and format.]`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

  const resolveActiveConfig = async (): Promise<ProviderConfig> => {
    const storedCfg = await storageService.getProviderConfig();
    const baseCfg: ProviderConfig = config?.apiKey ? { ...storedCfg, ...config } : { ...config, ...storedCfg };
    const effectiveModel =
      chatModel && chatModel.trim() && chatModel !== 'custom'
        ? chatModel.trim()
        : baseCfg.model || baseCfg.defaultModel || 'gpt-4o-mini';
    const rawTokens = chatMaxTokens === 0 ? 0 : (chatMaxTokens ?? baseCfg.maxTokens ?? 4096);
    const effectiveTokens = responseLength === 'concise' ? (rawTokens > 0 ? Math.min(rawTokens, 650) : 650) : rawTokens;
    const isPerChatOverride =
      responseLength === 'concise' ||
      (typeof chatMaxTokens === 'number' && chatMaxTokens !== (baseCfg.maxTokens ?? 4096));
    return {
      ...baseCfg,
      model: effectiveModel,
      temperature: chatTemperature ?? baseCfg.temperature,
      maxTokens: effectiveTokens,
      userConfiguredMaxTokens: isPerChatOverride ? true : baseCfg.userConfiguredMaxTokens,
    };
  };

  const handleSelectTemperature = async (temp: number) => {
    setChatTemperature(temp);
    persistChatSettings({ temperature: temp });
  };

  const handleAddForbiddenWord = () => {
    const w = forbiddenWordInput.trim();
    if (!w || forbiddenWords.length >= 10) return;
    if (forbiddenWords.some(existing => existing.toLowerCase() === w.toLowerCase())) {
      setForbiddenWordInput('');
      return;
    }
    const next = [...forbiddenWords, w];
    setForbiddenWords(next);
    setForbiddenWordInput('');
    persistChatSettings({ forbiddenWords: next });
  };

  const handleRemoveForbiddenWord = (word: string) => {
    const next = forbiddenWords.filter(w => w !== word);
    setForbiddenWords(next);
    persistChatSettings({ forbiddenWords: next });
  };

  const handleApplyCustomPrompt = async (text: string, presetId: string | null = null) => {
    setCustomPrompt(text);
    setActivePresetId(presetId);
    if (text.trim()) {
      await AsyncStorage.setItem(
        '@nekochat:active_custom_prompt',
        JSON.stringify({ presetId, text })
      ).catch(() => { });
    } else {
      await AsyncStorage.removeItem('@nekochat:active_custom_prompt').catch(() => { });
    }
    if (activeConversationId) {
      const conv = await storageService.getConversation(activeConversationId);
      if (conv) {
        await storageService.updateConversation({ ...conv, customPrompt: text });
      }
    }
  };

  const handleSaveNewPreset = async () => {
    const trimmedName = newPresetName.trim();
    const trimmedBody = newPresetBody.trim();
    if (!trimmedName || !trimmedBody) return;

    if (editingPresetId) {
      const existingPreset = promptPresets.find(p => p.id === editingPresetId);
      const next = promptPresets.map(p =>
        p.id === editingPresetId
          ? { ...p, name: trimmedName, prompt: trimmedBody, updatedAt: Date.now() }
          : p
      );
      setPromptPresets(next);
      await AsyncStorage.setItem('@nekochat:custom_prompt_presets', JSON.stringify(next));
      const wasActive =
        activePresetId === editingPresetId ||
        Boolean(existingPreset && customPrompt.trim() === existingPreset.prompt.trim());
      if (wasActive) {
        await handleApplyCustomPrompt(trimmedBody, editingPresetId);
      }
      setEditingPresetId(null);
      setNewPresetName('');
      setNewPresetBody('');
      return;
    }

    const newPreset = {
      id: `preset_${Date.now()}`,
      name: trimmedName,
      prompt: trimmedBody,
      updatedAt: Date.now(),
    };
    const next = [newPreset, ...promptPresets];
    setPromptPresets(next);
    await AsyncStorage.setItem('@nekochat:custom_prompt_presets', JSON.stringify(next));
    await handleApplyCustomPrompt(trimmedBody, newPreset.id);
    setNewPresetName('');
    setNewPresetBody('');
  };

  const handleDeletePreset = async (id: string) => {
    const next = promptPresets.filter(p => p.id !== id);
    setPromptPresets(next);
    await AsyncStorage.setItem('@nekochat:custom_prompt_presets', JSON.stringify(next));
    if (activePresetId === id) {
      await handleApplyCustomPrompt('', null);
    }
  };

  const handleUpdateSyntaxColors = async (updates: Partial<typeof syntaxColors>) => {
    const next = { ...syntaxColors, ...updates };
    setSyntaxColors(next);
    await AsyncStorage.setItem('@nekochat:syntax_colors', JSON.stringify(next));
  };

  useEffect(() => {
    const unsub = ttsService.subscribe(setTtsState);
    return () => {
      unsub();
      ttsService.stop();
    };
  }, []);

  useEffect(() => {
    loadChat();
    loadChatAppearance();
  }, [character.id]);

  const loadChatAppearance = async () => {
    try {
      const [savedGlobal, savedLocal] = await Promise.all([
        AsyncStorage.getItem(GLOBAL_CHAT_APPEARANCE_KEY),
        AsyncStorage.getItem(`@nekochat:chat_appearance_${character.id}`),
      ]);
      const globalParsed = savedGlobal ? (JSON.parse(savedGlobal) as Partial<ChatAppearanceConfig>) : null;
      const localParsed = savedLocal ? (JSON.parse(savedLocal) as Partial<ChatAppearanceConfig>) : null;

      if (globalParsed?.applyToAllChats) {
        setAppearance(prev => ({ ...prev, ...globalParsed, applyToAllChats: true }));
      } else if (localParsed) {
        setAppearance(prev => ({ ...prev, ...localParsed }));
      } else {
        setAppearance({
          enableWallpaper: true,
          wallpaperUrl: character.coverUrl || character.avatar || '',
          overlayOpacity: 0.38,
          blurRadius: 6,
          smartAutoOverlay: true,
          applyToAllChats: false,
        });
      }
    } catch (err) {
      console.warn('[ChatAppearance] Failed to load saved wallpaper preferences:', err);
    }
  };

  const saveChatAppearance = async (updates: Partial<ChatAppearanceConfig>) => {
    const next = { ...appearance, ...updates };
    setAppearance(next);
    try {
      await AsyncStorage.setItem(`@nekochat:chat_appearance_${character.id}`, JSON.stringify(next));
      if (next.applyToAllChats) {
        await AsyncStorage.setItem(GLOBAL_CHAT_APPEARANCE_KEY, JSON.stringify(next));
      } else if (updates.applyToAllChats === false) {
        await AsyncStorage.removeItem(GLOBAL_CHAT_APPEARANCE_KEY);
      }
    } catch (err) {
      console.warn('[ChatAppearance] Failed to save wallpaper preferences:', err);
    }
  };

  const handlePickWallpaper = async () => {
    try {
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = async (e: any) => {
          const file = e.target?.files?.[0];
          if (file) {
            const base64 = await compressImageFile(file, 1280);
            saveChatAppearance({ enableWallpaper: true, wallpaperUrl: base64 });
          }
        };
        input.click();
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          quality: 0.85,
          base64: false,
        });
        if (!result.canceled && result.assets?.[0]) {
          const asset = result.assets[0];
          const appSettings = await storageService.getSettings();
          const preset = appSettings.imageUploadPreset || 'balanced';
          const uri = await persistPickedImage(asset, 'wallpapers', preset);
          saveChatAppearance({ enableWallpaper: true, wallpaperUrl: uri });
        }
      }
    } catch (err) {
      console.warn('Failed to pick custom wallpaper:', err);
    }
  };

  const cancelActiveSessionWork = () => {
    aiProviderService.abortGeneration();
    liveStreamStore.stop();
    activeStreamTokenRef.current += 1;
    activeSessionEpochRef.current += 1;
    setIsStreaming(false);
    setIsContinuingWait(false);
    setIsSummarizingMemory(false);
    setLocalReveal(null);
  };

  const loadChat = async () => {
    cancelActiveSessionWork();
    const myEpoch = activeSessionEpochRef.current;

    // 1. Load active Lorebooks & latest Personas in parallel
    const [lbs, latestPersonas] = await Promise.all([
      storageService.getLorebooks(),
      storageService.getPersonas().catch(() => allPersonasRef.current),
    ]);
    if (myEpoch !== activeSessionEpochRef.current) return;
    setLorebooks(lbs);
    const resolvedPersonas =
      latestPersonas && latestPersonas.length > 0
        ? latestPersonas
        : allPersonasRef.current.length > 0
          ? allPersonasRef.current
          : personas || [];
    if (latestPersonas && latestPersonas.length > 0) {
      setAllPersonas(latestPersonas);
    }

    // 2. Load conversations for this character
    const convs = await storageService.getConversationsForCharacter(character.id);
    if (myEpoch !== activeSessionEpochRef.current) return;
    setConversations(convs);

    if (convs.length > 0) {
      const activeConv = initialConversationId
        ? convs.find(c => c.id === initialConversationId) || convs[0]
        : convs[0];
      setSessionPersona(resolveSessionPersona(activeConv.personaId, resolvedPersonas, defaultPersona));
      setActiveConversationId(activeConv.id);
      setActiveScenarioId(activeConv.scenarioId || null);
      setActivePresetId(null);
      setCustomPrompt(activeConv.customPrompt || '');
      initialScrollSettledRef.current = false;
      isNearBottomRef.current = true;
      prevMsgCountRef.current = 0;
      const loadedMsgs = activeConv.messages || [];
      chatListOpacity.setValue(loadedMsgs.length === 0 ? 1 : 0);
      setVisibleMessageCount(6);
      setMessages(loadedMsgs);
    } else {
      setSessionPersona(defaultPersona);
      // Create first conversation
      const newConv = await storageService.createConversation(
        character,
        defaultPersona.id,
        config.id || 'prov_gemini',
        character.scenarios?.[0]?.id,
        character.scenarios?.[0]?.title
      );
      if (myEpoch !== activeSessionEpochRef.current) return;
      setConversations([newConv]);
      setActiveConversationId(newConv.id);
      setActiveScenarioId(newConv.scenarioId || null);
      setActivePresetId(null);
      setCustomPrompt(newConv.customPrompt || '');
      initialScrollSettledRef.current = false;
      isNearBottomRef.current = true;
      prevMsgCountRef.current = 0;
      const loadedMsgs = newConv.messages || [];
      chatListOpacity.setValue(loadedMsgs.length === 0 ? 1 : 0);
      setVisibleMessageCount(6);
      setMessages(loadedMsgs);
    }
  };

  // --- Session Switching ---
  const handleStartNewSession = async (scenario?: CharacterScenario) => {
    cancelActiveSessionWork();
    setShowSessionModal(false);
    setShowScenarioModal(false);
    setShowHeaderMenu(false);
    const newConv = await storageService.createConversation(
      character,
      persona.id,
      config.id || 'prov_gemini',
      scenario?.id,
      scenario?.title
    );
    setConversations(prev => [newConv, ...prev.filter(c => c.id !== newConv.id)]);
    setActiveConversationId(newConv.id);
    setActiveScenarioId(newConv.scenarioId || null);
    setActivePresetId(null);
    setCustomPrompt(newConv.customPrompt || '');
    initialScrollSettledRef.current = false;
    isNearBottomRef.current = true;
    prevMsgCountRef.current = 0;
    const nextMsgs = newConv.messages || [];
    chatListOpacity.setValue(nextMsgs.length === 0 ? 1 : 0);
    setVisibleMessageCount(6);
    setMessages(nextMsgs);
    setGreetingIndex(0);
  };

  const handleSwitchSession = (conv: Conversation) => {
    cancelActiveSessionWork();
    setShowSessionModal(false);
    const availablePersonas = allPersonasRef.current.length > 0 ? allPersonasRef.current : personas || [];
    setSessionPersona(resolveSessionPersona(conv.personaId, availablePersonas, defaultPersona));
    setActiveConversationId(conv.id);
    setActiveScenarioId(conv.scenarioId || null);
    setActivePresetId(null);
    setCustomPrompt(conv.customPrompt || '');
    initialScrollSettledRef.current = false;
    isNearBottomRef.current = true;
    prevMsgCountRef.current = 0;
    const nextMsgs = conv.messages || [];
    chatListOpacity.setValue(nextMsgs.length === 0 ? 1 : 0);
    setVisibleMessageCount(6);
    setMessages(nextMsgs);
  };

  const ensureActiveConversationId = async (): Promise<string | null> => {
    if (activeConversationId) return activeConversationId;
    try {
      const created = await storageService.createConversation(
        character,
        persona?.id || 'persona_default',
        config?.id || 'prov_gemini',
        activeScenarioId || character.scenarios?.[0]?.id,
        character.scenarios?.[0]?.title
      );
      setActiveConversationId(created.id);
      setConversations(prev => [created, ...prev.filter(c => c.id !== created.id)]);
      return created.id;
    } catch {
      return null;
    }
  };

  // --- Alternate Greetings Cycler ---
  const handleStepGreeting = async (dir: -1 | 1) => {
    if (messages.length > 1 || allGreetings.length <= 1) return;
    const nextIdx = (greetingIndex + dir + allGreetings.length) % allGreetings.length;
    setGreetingIndex(nextIdx);
    const updatedFirst: ChatMessage = {
      ...messages[0],
      content: allGreetings[nextIdx],
    };
    const updated = [updatedFirst];
    setMessages(updated);
    const targetConvId = await ensureActiveConversationId();
    if (targetConvId) {
      const conv = await storageService.getConversation(targetConvId);
      if (conv) {
        await storageService.updateConversation({ ...conv, messages: updated });
        return;
      }
    }
    await storageService.saveMessages(character.id, updated, targetConvId || undefined);
  };

  const handleCycleGreeting = () => handleStepGreeting(1);

  const handleOpenCastSheet = async (prefillName?: string) => {
    setShowHeaderMenu(false);
    if (activeConversationId && !castMembers.some(m => m.isPrimary)) {
      const isRpg = isWorldOrRpgCard(character);
      const primary = createPrimaryCastMember({
        conversationId: activeConversationId,
        characterId: character.id,
        name: isRpg ? 'Narrator / Game Master' : chatCharName,
      });
      await storageService.saveCastMember(primary);
      setCastMembers(prev => [primary, ...prev]);
    }
    setEditingCastId(null);
    setCastDraftName(prefillName || '');
    setCastDraftCharacteristics('');
    setCastDraftSingleTurnOnly(true);
    setShowCastSheet(true);
  };

  const handleSaveCastDraft = async () => {
    const cleanName = castDraftName.trim();
    if (!cleanName || !activeConversationId) return;
    let current = castMembers;
    if (!current.some(m => m.isPrimary)) {
      const isRpg = isWorldOrRpgCard(character);
      const primary = createPrimaryCastMember({
        conversationId: activeConversationId,
        characterId: character.id,
        name: isRpg ? 'Narrator / Game Master' : chatCharName,
      });
      await storageService.saveCastMember(primary);
      current = [primary, ...current];
    }

    const existing = editingCastId ? current.find(m => m.id === editingCastId) : undefined;
    if (existing) {
      const prevSummary = getConfirmedCharacteristicsSummary(existing).trim();
      const cleanDesc = castDraftCharacteristics.trim();
      let updated: DynamicCastMember = {
        ...existing,
        name: cleanName,
        singleTurnOnly: castDraftSingleTurnOnly,
        updatedAt: Date.now(),
      };
      if (cleanDesc !== prevSummary) {
        updated.facts = [];
        if (cleanDesc) {
          const lastMsg = messages[messages.length - 1];
          updated = appendCastFact(updated, {
            field: 'fact',
            value: cleanDesc,
            sourceType: 'user',
            confirmed: true,
            sourceMessageId: lastMsg?.id,
            turnIndex: messages.length > 0 ? messages.length - 1 : undefined,
          });
        } else {
          updated.profileStatus = 'stub';
        }
      }
      await storageService.saveCastMember(updated);
      setCastMembers(current.map(m => (m.id === updated.id ? updated : m)));
    } else {
      const lastMsg = messages[messages.length - 1];
      const created = createProvisionalCastMember({
        conversationId: activeConversationId,
        characterId: character.id,
        name: cleanName,
        presence: 'present',
        aiControlled: true,
        characteristics: castDraftCharacteristics.trim() || undefined,
        sourceMessageId: lastMsg?.id,
        turnIndex: messages.length > 0 ? messages.length - 1 : undefined,
      });
      created.singleTurnOnly = castDraftSingleTurnOnly;
      await storageService.saveCastMember(created);
      setCastMembers([...current, created]);
      if (castCandidate && castCandidate.name.toLowerCase() === cleanName.toLowerCase()) {
        setCastCandidate(null);
      }
    }
    setEditingCastId(null);
    setCastDraftName('');
    setCastDraftCharacteristics('');
    setCastDraftSingleTurnOnly(true);
  };

  const handleCycleCastPresence = async (member: DynamicCastMember) => {
    const order: CastPresenceStatus[] = ['present', 'away', 'unknown'];
    const nextPresence = order[(order.indexOf(member.presence) + 1) % order.length];
    const updated: DynamicCastMember = { ...member, presence: nextPresence, updatedAt: Date.now() };
    await storageService.saveCastMember(updated);
    setCastMembers(prev => prev.map(m => (m.id === updated.id ? updated : m)));
  };

  const handleToggleCastAi = async (member: DynamicCastMember) => {
    const updated: DynamicCastMember = { ...member, aiControlled: !member.aiControlled, updatedAt: Date.now() };
    await storageService.saveCastMember(updated);
    setCastMembers(prev => prev.map(m => (m.id === updated.id ? updated : m)));
  };

  const handleSaveSceneLocationTime = async () => {
    if (!activeConversationId) return;
    const lastMsg = messages[messages.length - 1];
    const nextScene: SceneContinuityState = {
      conversationId: activeConversationId,
      characterId: character.id,
      currentLocation: castLocationDraft.trim(),
      establishedTime: castTimeDraft.trim(),
      ongoingActivities: sceneState?.ongoingActivities || [],
      unresolvedActions: sceneState?.unresolvedActions || [],
      lastTransitionMessageId: lastMsg?.id,
      lastTransitionTurnIndex: messages.length > 0 ? messages.length - 1 : undefined,
      updatedAt: Date.now(),
    };
    await storageService.saveSceneState(nextScene);
    setSceneState(nextScene);
  };

  // --- Non-Destructive Reply Alternatives (< 1 / N >) ---
  const swipeSlideAnim = useRef(new Animated.Value(0)).current;
  const swipeHandlersRef = useRef<{
    isGreeting: boolean;
    onSwipeAlt: (dir: -1 | 1) => void;
    onStepGreeting: (dir: -1 | 1) => void;
  }>({
    isGreeting: false,
    onSwipeAlt: () => { },
    onStepGreeting: () => { },
  });

  const handleSwipeAlternative = async (dir: -1 | 1) => {
    if (isStreaming || messages.length === 0) return;
    const lastIdx = messages.length - 1;
    const lastMsg = messages[lastIdx];
    if (!lastMsg || lastMsg.role !== 'assistant' || lastIdx === 0) return;

    const swipes = lastMsg.swipes && lastMsg.swipes.length > 0 ? lastMsg.swipes : [lastMsg.content];
    const curIdx = typeof lastMsg.swipeIndex === 'number' ? lastMsg.swipeIndex : swipes.length - 1;

    if (dir === -1) {
      if (curIdx <= 0) return;
      const nextIdx = curIdx - 1;
      const updated = [...messages];
      updated[lastIdx] = {
        ...lastMsg,
        content: swipes[nextIdx],
        swipes,
        swipeIndex: nextIdx,
      };
      setMessages(updated);
      await persistMessagesList(updated);
      return;
    }

    // dir === 1
    if (curIdx < swipes.length - 1) {
      const nextIdx = curIdx + 1;
      const updated = [...messages];
      updated[lastIdx] = {
        ...lastMsg,
        content: swipes[nextIdx],
        swipes,
        swipeIndex: nextIdx,
      };
      setMessages(updated);
      await persistMessagesList(updated);
      return;
    }

    // At the last alternative -> generate a new one without erasing previous alternatives
    const trimmed = messages.slice(0, lastIdx);
    if (trimmed.length === 0) return;
    const lastTurn = trimmed[trimmed.length - 1];
    const promptText = lastTurn.role === 'user' ? lastTurn.content : '[Continue the opening scene in character.]';
    setMessages(trimmed);
    await persistMessagesList(trimmed);
    await invalidateSessionMemoriesForTurn([lastMsg.id], lastIdx, 'regenerate');
    await triggerAiStream(trimmed, promptText, swipes);
  };

  swipeHandlersRef.current = {
    isGreeting: messages.length === 1 && allGreetings.length > 1,
    onSwipeAlt: (dir: -1 | 1) => {
      handleSwipeAlternative(dir);
    },
    onStepGreeting: (dir: -1 | 1) => {
      handleStepGreeting(dir);
    },
  };

  useEffect(() => {
    swipeSlideAnim.stopAnimation();
    swipeSlideAnim.setValue(0);
  }, [isStreaming, swipeSlideAnim]);

  const springSwipeBack = () => {
    Animated.spring(swipeSlideAnim, {
      toValue: 0,
      friction: 7,
      tension: 90,
      useNativeDriver: true,
    }).start();
  };

  const replySwipeResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) =>
        Math.abs(gesture.dx) > 22 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.8,
      onPanResponderMove: (_, gesture) => {
        swipeSlideAnim.setValue(Math.max(-90, Math.min(90, gesture.dx * 0.35)));
      },
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx < -55) {
          if (swipeHandlersRef.current.isGreeting) {
            swipeHandlersRef.current.onStepGreeting(1);
          } else {
            swipeHandlersRef.current.onSwipeAlt(1);
          }
        } else if (gesture.dx > 55) {
          if (swipeHandlersRef.current.isGreeting) {
            swipeHandlersRef.current.onStepGreeting(-1);
          } else {
            swipeHandlersRef.current.onSwipeAlt(-1);
          }
        }
        springSwipeBack();
      },
      onPanResponderTerminate: springSwipeBack,
    })
  ).current;

  // --- Sending & Streaming ---
  const handleSend = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || isStreaming) return;

    composerRef.current?.closeActionDeck();

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      conversationId: activeConversationId || undefined,
      characterId: character.id,
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    const updated = [...messages, userMsg];
    setMessages(updated);

    try {
      const targetConvId = await ensureActiveConversationId();
      if (targetConvId) {
        await storageService.appendMessageToConversation(targetConvId, {
          ...userMsg,
          conversationId: targetConvId,
        });
      } else {
        await storageService.appendMessage(character.id, userMsg);
      }
    } catch (err) {
      console.warn('[ChatRoomScreen] Failed to persist user message:', err);
    }

    const candidates = detectCastCandidates({
      message: text,
      primaryCharName: chatCharName,
      userName: persona?.name || 'User',
      existingCast: castMembers,
    });
    if (candidates.length > 0 && candidates[0].signal !== 'mention') {
      setCastCandidate(candidates[0]);
    }

    isNearBottomRef.current = true;
    setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 100);

    await triggerAiStream(updated, text);
  };

  const persistMessagesList = async (updatedList: ChatMessage[], explicitConvId?: string | null) => {
    try {
      const targetConvId = explicitConvId ?? (await ensureActiveConversationId());
      if (targetConvId) {
        const conv = await storageService.getConversation(targetConvId);
        if (conv) {
          await storageService.updateConversation({ ...conv, messages: updatedList });
          return;
        }
      }
      await storageService.saveMessages(character.id, updatedList, targetConvId || undefined);
    } catch (err) {
      console.warn('[ChatRoomScreen] Failed to persist messages list:', err);
    }
  };

  const triggerAiStream = async (
    historyWithUser: ChatMessage[],
    userMessage: string,
    existingSwipes?: string[]
  ) => {
    const myStreamToken = ++activeStreamTokenRef.current;
    const mySessionEpoch = activeSessionEpochRef.current;
    const isStale = () =>
      myStreamToken !== activeStreamTokenRef.current || mySessionEpoch !== activeSessionEpochRef.current;
    const targetConvId = activeConversationId;

    setIsStreaming(true);
    let incomingAssistantText = '';
    let capturedBackendPrompt = '';

    const assistantPlaceholderId = `bot-${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantPlaceholderId,
      conversationId: targetConvId || undefined,
      characterId: character.id,
      role: 'assistant',
      content: '...',
      timestamp: Date.now(),
    };

    const withPlaceholder = [...historyWithUser, assistantMsg];
    setMessages(withPlaceholder);

    const activeConfig = await resolveActiveConfig();
    if (isStale()) return;
    const extraContext = buildExtraContext();
    const freshLorebooks = await storageService.getLorebooks().catch(() => lorebooks);
    if (isStale()) return;
    if (freshLorebooks.length !== lorebooks.length) setLorebooks(freshLorebooks);
    const effectiveChar: Character = {
      ...character,
      customChatName: customChatNameOverride.trim() || undefined,
      lorebookIds: attachedLorebookIds,
    };

    liveStreamStore.start(assistantPlaceholderId, mySessionEpoch, '');
    let didFlushInitialThought = false;
    let lastThoughtFlushTs = 0;

    await aiProviderService.streamChat(
      effectiveChar,
      getPromptHistory(historyWithUser),
      userMessage,
      persona,
      activeConfig,
      {
        onPromptBuilt: builtPrompt => {
          if (isStale()) return;
          capturedBackendPrompt = builtPrompt;
          setMessages(prev =>
            prev.map(m =>
              m.id === assistantPlaceholderId ? { ...m, backendPrompt: builtPrompt } : m
            )
          );
        },
        onChunk: chunk => {
          if (isStale()) return;
          incomingAssistantText += chunk;
          if (textStreamingEnabled) {
            liveStreamStore.update(assistantPlaceholderId, mySessionEpoch, incomingAssistantText);
            const { thought: liveThought } = extractLiveThinkAndVisible(incomingAssistantText);
            if (liveThought) {
              const now = Date.now();
              const isDrawerOpen = Boolean(expandedInspectorIdsRef.current[assistantPlaceholderId]);
              if (!didFlushInitialThought || (isDrawerOpen && now - lastThoughtFlushTs >= 250)) {
                didFlushInitialThought = true;
                lastThoughtFlushTs = now;
                setMessages(prev =>
                  prev.map(m =>
                    m.id === assistantPlaceholderId ? { ...m, thought: liveThought } : m
                  )
                );
              }
            }
          }
        },
        onStreamMetrics: metrics => {
          if (isStale()) return;
          setLastStreamMode(metrics.streamMode);
          const ttfb = metrics.firstByteAt ? metrics.firstByteAt - metrics.requestStartedAt : undefined;
          const ttft = metrics.firstDeltaAt ? metrics.firstDeltaAt - metrics.requestStartedAt : undefined;
          const total = metrics.finalCommittedAt ? metrics.finalCommittedAt - metrics.requestStartedAt : undefined;
          const summary = `[Stream] ${metrics.model || 'model'} · mode=${metrics.streamMode} · deltas=${metrics.deltaCount} · TTFB=${ttfb ?? '-'}ms · TTFT=${ttft ?? '-'}ms · total=${total ?? '-'}ms`;
          console.info(summary);
          capturedBackendPrompt = capturedBackendPrompt ? `${capturedBackendPrompt}\n\n${summary}` : summary;
        },
        onError: err => {
          if (isStale()) return;
          liveStreamStore.stop(assistantPlaceholderId);
          setIsStreaming(false);
          setIsContinuingWait(false);
          setLocalReveal(null);
          const partialVisible = stripThinkTags(incomingAssistantText).trim();
          if (partialVisible.length > 0) {
            const interruptedContent = `${incomingAssistantText.trimEnd()}\n\n*(Stream interrupted: ${err.message} — tap Continue to finish)*`;
            const nextSwipes =
              existingSwipes && existingSwipes.length > 0
                ? [...existingSwipes, interruptedContent]
                : [interruptedContent];
            const interruptedMsg: ChatMessage = {
              id: assistantPlaceholderId,
              conversationId: targetConvId || undefined,
              characterId: character.id,
              role: 'assistant',
              content: interruptedContent,
              swipes: nextSwipes,
              swipeIndex: nextSwipes.length - 1,
              backendPrompt: capturedBackendPrompt || undefined,
              finishReason: 'INTERRUPTED',
              timestamp: Date.now(),
            };
            const trimmedHistory = historyWithUser.map(m =>
              m.backendPrompt ? { ...m, backendPrompt: undefined } : m
            );
            const interruptedMessages = trimmedHistory.concat([interruptedMsg]);
            setMessages(interruptedMessages);
            void persistMessagesList(interruptedMessages, targetConvId);
          } else {
            setMessages(prev =>
              prev.map(m =>
                m.id === assistantPlaceholderId
                  ? { ...m, content: `⚠️ Error: ${err.message}` }
                  : m
              )
            );
          }
        },
        onComplete: async (fullText, tokenCount, thought, meta) => {
          if (isStale()) return;
          liveStreamStore.stop(assistantPlaceholderId);
          // Auto-reset 1-turn-only cast members back to away so they don't leak into subsequent turns
          const currentCast = castMembersRef.current;
          const singleTurnMembers = currentCast.filter(
            m => !m.isPrimary && m.singleTurnOnly && m.presence === 'present'
          );
          if (singleTurnMembers.length > 0) {
            const nowMs = Date.now();
            const nextCast = currentCast.map(m =>
              !m.isPrimary && m.singleTurnOnly && m.presence === 'present'
                ? { ...m, presence: 'away' as CastPresenceStatus, aiControlled: false, updatedAt: nowMs }
                : m
            );
            setCastMembers(nextCast);
            for (const m of nextCast) {
              if (!m.isPrimary && m.singleTurnOnly) {
                storageService.saveCastMember(m).catch(() => { });
              }
            }
          }
          const candidateText = fullText || incomingAssistantText || '';
          const visibleText = stripThinkTags(candidateText).trim();
          const finalText =
            visibleText.length > 0
              ? candidateText
              : '*(Empty response — tap Regenerate or Continue)*';
          const nextSwipes =
            existingSwipes && existingSwipes.length > 0
              ? [...existingSwipes, finalText]
              : [finalText];
          const formatFinishSummary = (mMeta?: typeof meta, fallback?: string) => {
            const parts: string[] = [];
            if (mMeta?.finishReason) {
              parts.push(mMeta.finishReason);
            } else if (mMeta?.usage) {
              parts.push('NO_FINISH_REASON');
            }
            if (mMeta?.usage) {
              const uParts: string[] = [];
              if (typeof mMeta.usage.promptTokens === 'number') uParts.push(`in: ${mMeta.usage.promptTokens}`);
              if (typeof mMeta.usage.outputTokens === 'number') uParts.push(`out: ${mMeta.usage.outputTokens}`);
              if (typeof mMeta.usage.thoughtsTokens === 'number') uParts.push(`think: ${mMeta.usage.thoughtsTokens}`);
              if (uParts.length > 0) parts.push(`(${uParts.join(', ')})`);
            }
            return parts.length > 0 ? parts.join(' ') : fallback;
          };
          const finishSummary = formatFinishSummary(meta);
          const finalMsg: ChatMessage = {
            id: assistantPlaceholderId,
            conversationId: targetConvId || undefined,
            characterId: character.id,
            role: 'assistant',
            content: finalText,
            swipes: nextSwipes,
            swipeIndex: nextSwipes.length - 1,
            thought,
            backendPrompt: capturedBackendPrompt || undefined,
            finishReason: finishSummary,
            tokenCount,
            inputTokenCount:
              typeof meta?.usage?.promptTokens === 'number'
                ? meta.usage.promptTokens
                : estimateTokens(capturedBackendPrompt || ''),
            outputTokenCount:
              typeof meta?.usage?.outputTokens === 'number'
                ? meta.usage.outputTokens
                : tokenCount,
            timestamp: Date.now(),
          };
          const trimmedHistory = historyWithUser.map(m =>
            m.backendPrompt ? { ...m, backendPrompt: undefined } : m
          );
          const finalMessages = trimmedHistory.concat([finalMsg]);
          setMessages(finalMessages);
          await persistMessagesList(finalMessages, targetConvId);
          if (isStale()) return;

          const isTruncated =
            !meta?.aborted &&
            visibleText.length > 0 &&
            /^(?:MAX_TOKENS|length)$/i.test(String(meta?.finishReason || '').trim());

          if (isTruncated) {
            setIsStreaming(true);
            setIsContinuingWait(true);
            setLocalReveal(null);
            let contAddition = '';
            let contContent = finalMsg.content;
            liveStreamStore.start(assistantPlaceholderId, mySessionEpoch, finalMsg.content);

            await aiProviderService.streamChat(
              effectiveChar,
              getPromptHistory(finalMessages),
              '',
              persona,
              activeConfig,
              {
                onChunk: chunk => {
                  if (isStale()) return;
                  setIsContinuingWait(false);
                  contAddition += chunk;
                  contContent = joinContinuation(finalMsg.content, contAddition);
                  if (textStreamingEnabled) {
                    liveStreamStore.update(assistantPlaceholderId, mySessionEpoch, contContent);
                  }
                },
                onError: () => {
                  if (isStale()) return;
                  liveStreamStore.stop(assistantPlaceholderId);
                  setIsContinuingWait(false);
                  setIsStreaming(false);
                  const latestContent = contAddition ? contContent : finalMsg.content;
                  const keptSwipes = nextSwipes.slice();
                  keptSwipes[keptSwipes.length - 1] = latestContent;
                  const keptMsg: ChatMessage = {
                    ...finalMsg,
                    content: latestContent,
                    swipes: keptSwipes,
                  };
                  const keptMessages = trimmedHistory.concat([keptMsg]);
                  setMessages(keptMessages);
                  void persistMessagesList(keptMessages, targetConvId);
                },
                onComplete: async (contFullText, contTokens, contThought, contMeta) => {
                  if (isStale()) return;
                  liveStreamStore.stop(assistantPlaceholderId);
                  setIsContinuingWait(false);
                  setIsStreaming(false);
                  const effectiveAddition = contAddition || contFullText || '';
                  if (contMeta?.aborted && !effectiveAddition) {
                    setMessages(finalMessages);
                    return;
                  }
                  const mergedContent = effectiveAddition
                    ? joinContinuation(finalMsg.content, effectiveAddition)
                    : contContent;
                  const mergedSwipes = nextSwipes.slice();
                  mergedSwipes[mergedSwipes.length - 1] = mergedContent;
                  const mergedMsg: ChatMessage = {
                    ...finalMsg,
                    content: mergedContent,
                    swipes: mergedSwipes,
                    tokenCount: (finalMsg.tokenCount || 0) + contTokens,
                    thought: contThought || finalMsg.thought,
                    finishReason: formatFinishSummary(contMeta, finalMsg.finishReason),
                  };
                  const completedMessages = trimmedHistory.concat([mergedMsg]);
                  setMessages(completedMessages);
                  await persistMessagesList(completedMessages, targetConvId);
                  if (isStale()) return;

                  const turnsSinceCheckpoint = completedMessages.length - 1 - lastCheckpointIndex;
                  if (
                    !contMeta?.aborted &&
                    autoMemoryEnabled &&
                    !isSummarizingMemory &&
                    turnsSinceCheckpoint >= Math.max(4, autoMemoryInterval)
                  ) {
                    runIncrementalCheckpointForList(completedMessages, true).catch(() => { });
                  }
                  const ttsCfgCont = ttsService.getConfig();
                  if (!contMeta?.aborted && ttsCfgCont.enabled && ttsCfgCont.autoPlay && mergedMsg.content.trim()) {
                    ttsService.speak(mergedMsg.content, mergedMsg.id).catch(() => { });
                  }
                },
              },
              {
                conversationId: targetConvId || undefined,
                scenario: currentScenario,
                lorebooks: freshLorebooks,
                isContinue: true,
                memory: chatMemory,
                extraContext,
                tokenOptimizer: tokenOptimizerLevel,
                responseLength,
              }
            );
            return;
          }

          setIsStreaming(false);
          if (
            !meta?.aborted &&
            animateNonStreamed &&
            textStreamingEnabled &&
            (meta?.streamMode === 'non-stream-fallback' || meta?.streamMode === 'sse-single-burst')
          ) {
            setLocalReveal({ msgId: assistantPlaceholderId, shownWords: 4 });
          } else {
            setLocalReveal(null);
          }

          const turnsSinceCheckpoint = finalMessages.length - 1 - lastCheckpointIndex;
          if (
            !meta?.aborted &&
            autoMemoryEnabled &&
            !isSummarizingMemory &&
            turnsSinceCheckpoint >= Math.max(4, autoMemoryInterval)
          ) {
            runIncrementalCheckpointForList(finalMessages, true).catch(() => { });
          }
          const ttsCfg = ttsService.getConfig();
          if (!meta?.aborted && ttsCfg.enabled && ttsCfg.autoPlay && visibleText.length > 0) {
            ttsService.speak(finalMsg.content, finalMsg.id).catch(() => { });
          }
        },
      },
      {
        conversationId: targetConvId || undefined,
        scenario: currentScenario,
        lorebooks: freshLorebooks,
        memory: chatMemory,
        extraContext,
        tokenOptimizer: tokenOptimizerLevel,
        responseLength,
      }
    );
  };

  // --- Message Actions ---
  const handleCopyMessage = async (msg: ChatMessage) => {
    await Clipboard.setStringAsync(msg.content).catch(() => { });
    setCopiedId(msg.id);
    setSelectedMessageId(null);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const invalidateSessionMemoriesForTurn = async (
    affectedIds: string[],
    minAffectedIdx: number,
    action: 'edit' | 'delete' | 'regenerate'
  ) => {
    if (!activeConversationId) return;
    if (lastCheckpointIndex >= minAffectedIdx && minAffectedIdx >= 0) {
      const nextIdx = Math.max(-1, minAffectedIdx - 1);
      setLastCheckpointIndex(nextIdx);
      await AsyncStorage.setItem(getSessionCheckpointKey(activeConversationId), String(nextIdx)).catch(() => { });
    }
    try {
      const repo = await getSqliteConversationRepository();
      if (repo) {
        for (const msgId of affectedIds) {
          await repo.invalidateMemoriesForMessage({
            conversationId: activeConversationId,
            characterId: character.id,
            messageId: msgId,
            action,
          });
        }
      }
      for (const msgId of affectedIds) {
        await storageService.invalidateCastFactsForMessage(activeConversationId, character.id, msgId);
      }
      const refreshedCast = await storageService.getDynamicCastState(activeConversationId, character.id);
      setCastMembers(refreshedCast.castMembers);
    } catch { }
  };

  const handlePinMessageToMemory = async (msg: ChatMessage) => {
    setSelectedMessageId(null);
    const clean = stripThinkTags(msg.content || '').replace(/\s+/g, ' ').trim().slice(0, 260);
    if (!clean) return;

    if (activeConversationId) {
      try {
        const repo = await getSqliteConversationRepository();
        if (repo) {
          await repo.addSessionMemory({
            conversationId: activeConversationId,
            characterId: character.id,
            memoryType: 'pinned',
            content: clean,
            isPinned: true,
            sourceMessageIds: [msg.id],
          });
        }
      } catch { }
    }

    const pinLine = `[Pinned] ${clean}`;
    if (!chatMemory.includes(pinLine)) {
      const updated = chatMemory.trim() ? `${chatMemory.trim()}\n${pinLine}` : pinLine;
      setChatMemory(updated);
      await persistSessionMemory(activeConversationId, updated);
    }
    setMemoryNoticeText('✓ Pinned to this session memory');
    setTimeout(() => setMemoryNoticeText(''), 2200);
  };

  /**
   * Cascading Delete:
   * Deleting a message automatically deletes it AND all messages below it in the thread.
   */
  const handleDeleteMessage = async (msgId: string) => {
    setSelectedMessageId(null);
    const targetIdx = messages.findIndex(m => m.id === msgId);
    const removedIds = targetIdx >= 0 ? messages.slice(targetIdx).map(m => m.id) : [msgId];
    const updated = targetIdx >= 0 ? messages.slice(0, targetIdx) : messages.filter(m => m.id !== msgId);
    setMessages(updated);
    await persistMessagesList(updated);
    await invalidateSessionMemoriesForTurn(removedIds, targetIdx >= 0 ? targetIdx : messages.length - 1, 'delete');
  };

  /**
   * Conversation branching up to `msg` (inclusive).
   * Uses SQLite transactions on native platforms and pure-JS slicing on Web,
   * excluding future turns, unattributed/future memories, and future checkpoints.
   */
  const handleBranchFromMessage = async (msg: ChatMessage) => {
    setSelectedMessageId(null);
    if (isStreaming || !activeConversationId) return;

    const targetIdx = messages.findIndex(m => m.id === msg.id);
    if (targetIdx < 0) return;

    const branched = await storageService.branchConversation({
      sourceConversationId: activeConversationId,
      characterId: character.id,
      branchMessageId: msg.id,
      title: `Branch · Turn ${targetIdx + 1}`,
    });
    if (!branched) return;

    const checkpointState = resolveBranchCheckpointState({
      chatMemory,
      lastCheckpointIndex,
      branchTurnIndex: branched.branchTurnIndex,
      sourceMessageCount: branched.sourceMessageCount,
    });

    await persistSessionMemory(
      branched.conversation.id,
      checkpointState.chatMemory,
      checkpointState.lastCheckpointIndex
    );

    const updatedConvs = await storageService.getConversationsForCharacter(character.id);
    setConversations(updatedConvs);
    setActiveConversationId(branched.conversation.id);
    setMessages(branched.conversation.messages);
    setChatMemory(checkpointState.chatMemory);
    setLastCheckpointIndex(checkpointState.lastCheckpointIndex);

    setMemoryNoticeText(
      checkpointState.excludedFutureCheckpoint || branched.excludedMemoriesCount > 0
        ? `✓ Branched at Turn #${targetIdx + 1} (future memories/checkpoints excluded)`
        : `✓ Branched cleanly at Turn #${targetIdx + 1}`
    );
    setTimeout(() => setMemoryNoticeText(''), 3000);
  };

  const handleStartEdit = (msg: ChatMessage) => {
    setSelectedMessageId(null);
    setEditingMessageId(msg.id);
    setEditText(msg.content);
  };

  const handleSaveEdit = async (regenerateAfter: boolean = false) => {
    if (!editingMessageId || !editText.trim()) return;
    const liveMessages = messagesRef.current;
    const targetIdx = liveMessages.findIndex(m => m.id === editingMessageId);
    if (targetIdx < 0) return;
    const nextContent = editText.trim();
    const affectedIds = regenerateAfter
      ? liveMessages.slice(targetIdx).map(m => m.id)
      : [liveMessages[targetIdx].id];

    if (regenerateAfter) {
      if (isStreaming) {
        aiProviderService.abortGeneration();
        activeStreamTokenRef.current += 1;
        setIsStreaming(false);
        setIsContinuingWait(false);
        setLocalReveal(null);
      }
      setEditingMessageId(null);
      const updated = [...liveMessages];
      updated[targetIdx] = { ...updated[targetIdx], content: nextContent };
      setMessages(updated);
      await persistMessagesList(updated);
      await invalidateSessionMemoriesForTurn(affectedIds, targetIdx, 'regenerate');
      await handleRegenerate(targetIdx, nextContent, true, updated);
    } else {
      const updated = [...liveMessages];
      const existingMsg = updated[targetIdx];
      let nextSwipes = existingMsg.swipes;
      if (existingMsg.role === 'assistant' && Array.isArray(existingMsg.swipes) && existingMsg.swipes.length > 0) {
        const curSwipeIdx =
          typeof existingMsg.swipeIndex === 'number'
            ? existingMsg.swipeIndex
            : existingMsg.swipes.length - 1;
        nextSwipes = existingMsg.swipes.slice();
        nextSwipes[curSwipeIdx] = nextContent;
      }
      updated[targetIdx] = { ...existingMsg, content: nextContent, ...(nextSwipes ? { swipes: nextSwipes } : {}) };
      setMessages(updated);
      setEditingMessageId(null);
      await persistMessagesList(updated);
      await invalidateSessionMemoriesForTurn(affectedIds, targetIdx, 'edit');
    }
  };

  /**
   * Regenerate Response:
   * Truncates any assistant replies after the target user message, persists the clean history,
   * and streams a fresh response from the active AI provider.
   */
  const handleRegenerate = async (
    specificIndex?: number,
    newText?: string,
    forceBypassStreamingCheck: boolean = false,
    overrideMessages?: ChatMessage[]
  ) => {
    const liveMessages = overrideMessages || messagesRef.current;
    if ((!forceBypassStreamingCheck && isStreaming) || liveMessages.length === 0) return;
    setSelectedMessageId(null);
    composerRef.current?.closeActionDeck();

    let trimmed: ChatMessage[] = [];
    let existingSwipes: string[] | undefined;
    if (specificIndex !== undefined) {
      const targetMsg = liveMessages[specificIndex];
      if (targetMsg && targetMsg.role === 'assistant') {
        // Regenerating from an assistant bubble: keep everything up to the preceding message
        trimmed = liveMessages.slice(0, specificIndex);
        if (specificIndex === liveMessages.length - 1 && !newText) {
          existingSwipes =
            targetMsg.swipes && targetMsg.swipes.length > 0 ? targetMsg.swipes : [targetMsg.content];
        }
      } else {
        trimmed = liveMessages.slice(0, specificIndex + 1);
        if (newText) {
          trimmed[specificIndex] = { ...trimmed[specificIndex], content: newText };
        }
      }
    } else {
      let lastUserIdx = -1;
      for (let i = liveMessages.length - 1; i >= 0; i--) {
        if (liveMessages[i].role === 'user') {
          lastUserIdx = i;
          break;
        }
      }
      if (lastUserIdx >= 0) {
        trimmed = liveMessages.slice(0, lastUserIdx + 1);
        if (lastUserIdx === liveMessages.length - 2 && liveMessages[liveMessages.length - 1]?.role === 'assistant') {
          const tail = liveMessages[liveMessages.length - 1];
          existingSwipes = tail.swipes && tail.swipes.length > 0 ? tail.swipes : [tail.content];
        }
      } else {
        // Opening greeting only — regenerate a fresh follow-up from the character
        trimmed = liveMessages.slice(0, 1);
      }
    }

    if (trimmed.length === 0) return;
    const removedIds = liveMessages.slice(trimmed.length).map(m => m.id);
    const lastTurn = trimmed[trimmed.length - 1];
    const promptText = lastTurn.role === 'user' ? lastTurn.content : '[Continue the opening scene in character.]';

    setMessages(trimmed);
    await persistMessagesList(trimmed);
    if (removedIds.length > 0) {
      await invalidateSessionMemoriesForTurn(removedIds, trimmed.length, 'regenerate');
    }
    await triggerAiStream(trimmed, promptText, existingSwipes);
  };

  const joinContinuation = (base: string, addition: string): string => {
    if (!addition) return base;
    if (!base) return addition;
    const trimmedBase = base.replace(/[ \t]+$/, '');
    if (trimmedBase.endsWith('\n') || /^\s*\n/.test(addition)) {
      return `${trimmedBase}${addition.replace(/^[ \t]+/, '')}`;
    }
    const endsComplete =
      /(?:[.!?]["”’'*\)]?|["”」』*])$/.test(trimmedBase) &&
      !trimmedBase.endsWith('...');
    if (endsComplete) {
      return `${trimmedBase}\n\n${addition.replace(/^\s+/, '')}`;
    }
    return `${base}${addition}`;
  };

  const handleContinue = async () => {
    const startMessages = messagesRef.current;
    if (isStreaming || startMessages.length === 0) return;
    setSelectedMessageId(null);

    const lastIdx = startMessages.length - 1;
    const lastMsg = startMessages[lastIdx];
    if (lastMsg.role !== 'assistant') return;

    const myStreamToken = ++activeStreamTokenRef.current;
    const mySessionEpoch = activeSessionEpochRef.current;
    const isStale = () =>
      myStreamToken !== activeStreamTokenRef.current || mySessionEpoch !== activeSessionEpochRef.current;
    const targetConvId = activeConversationId;

    setIsStreaming(true);
    setIsContinuingWait(true);
    setLocalReveal(null);
    let rawAddition = '';
    let continuedText = lastMsg.content;
    let capturedBackendPrompt = lastMsg.backendPrompt || '';

    const buildSwipesWithContent = (content: string) => {
      const baseSwipes =
        lastMsg.swipes && lastMsg.swipes.length > 0 ? lastMsg.swipes.slice() : [lastMsg.content];
      const curIdx =
        typeof lastMsg.swipeIndex === 'number'
          ? Math.max(0, Math.min(lastMsg.swipeIndex, baseSwipes.length - 1))
          : baseSwipes.length - 1;
      baseSwipes[curIdx] = content;
      return { swipes: baseSwipes, swipeIndex: curIdx };
    };

    const activeConfig = await resolveActiveConfig();
    if (isStale()) return;
    const extraContext = buildExtraContext();
    const freshLorebooks = await storageService.getLorebooks().catch(() => lorebooks);
    if (isStale()) return;
    if (freshLorebooks.length !== lorebooks.length) setLorebooks(freshLorebooks);
    const effectiveChar: Character = {
      ...character,
      customChatName: customChatNameOverride.trim() || undefined,
      lorebookIds: attachedLorebookIds,
    };

    liveStreamStore.start(lastMsg.id, mySessionEpoch, lastMsg.content);

    await aiProviderService.streamChat(
      effectiveChar,
      getPromptHistory(startMessages),
      '',
      persona,
      activeConfig,
      {
        onPromptBuilt: builtPrompt => {
          if (isStale()) return;
          capturedBackendPrompt = builtPrompt;
          setMessages(prev =>
            prev.map((m, idx) =>
              idx === lastIdx ? { ...m, backendPrompt: builtPrompt } : m
            )
          );
        },
        onChunk: chunk => {
          if (isStale()) return;
          setIsContinuingWait(false);
          rawAddition += chunk;
          continuedText = joinContinuation(lastMsg.content, rawAddition);
          if (textStreamingEnabled) {
            liveStreamStore.update(lastMsg.id, mySessionEpoch, continuedText);
          }
        },
        onStreamMetrics: metrics => {
          if (isStale()) return;
          setLastStreamMode(metrics.streamMode);
          const ttfb = metrics.firstByteAt ? metrics.firstByteAt - metrics.requestStartedAt : undefined;
          const ttft = metrics.firstDeltaAt ? metrics.firstDeltaAt - metrics.requestStartedAt : undefined;
          const total = metrics.finalCommittedAt ? metrics.finalCommittedAt - metrics.requestStartedAt : undefined;
          const summary = `[Stream Continue] ${metrics.model || 'model'} · mode=${metrics.streamMode} · deltas=${metrics.deltaCount} · TTFB=${ttfb ?? '-'}ms · TTFT=${ttft ?? '-'}ms · total=${total ?? '-'}ms`;
          console.info(summary);
          capturedBackendPrompt = capturedBackendPrompt ? `${capturedBackendPrompt}\n\n${summary}` : summary;
        },
        onError: err => {
          if (isStale()) return;
          liveStreamStore.stop(lastMsg.id);
          setIsContinuingWait(false);
          setIsStreaming(false);
          if (stripThinkTags(rawAddition).trim().length > 0) {
            const interruptedContent = `${continuedText.trimEnd()}\n\n*(Continue interrupted: ${err.message})*`;
            const { swipes, swipeIndex } = buildSwipesWithContent(interruptedContent);
            const interruptedMsg: ChatMessage = {
              ...lastMsg,
              content: interruptedContent,
              swipes,
              swipeIndex,
              backendPrompt: capturedBackendPrompt || undefined,
              finishReason: 'INTERRUPTED',
            };
            const live = messagesRef.current;
            const interruptedMessages = live.map((m, idx) => (idx === lastIdx ? interruptedMsg : m));
            setMessages(interruptedMessages);
            void persistMessagesList(interruptedMessages, targetConvId);
          } else {
            setMessages(prev =>
              prev.map((m, idx) =>
                idx === lastIdx ? { ...m, content: `${m.content}\n\n⚠️ Error continuing: ${err.message}` } : m
              )
            );
          }
        },
        onComplete: async (fullText, tokenCount, thought, meta) => {
          if (isStale()) return;
          liveStreamStore.stop(lastMsg.id);
          setIsContinuingWait(false);
          setIsStreaming(false);

          const currentCast = castMembersRef.current;
          const singleTurnMembers = currentCast.filter(
            m => !m.isPrimary && m.singleTurnOnly && m.presence === 'present'
          );
          if (singleTurnMembers.length > 0) {
            const nowMs = Date.now();
            const nextCast = currentCast.map(m =>
              !m.isPrimary && m.singleTurnOnly && m.presence === 'present'
                ? { ...m, presence: 'away' as CastPresenceStatus, aiControlled: false, updatedAt: nowMs }
                : m
            );
            setCastMembers(nextCast);
            for (const m of nextCast) {
              if (!m.isPrimary && m.singleTurnOnly) {
                storageService.saveCastMember(m).catch(() => { });
              }
            }
          }

          const effectiveAddition = rawAddition || fullText || '';
          if (meta?.aborted && !effectiveAddition) return;
          const finalContent = effectiveAddition
            ? joinContinuation(lastMsg.content, effectiveAddition)
            : continuedText;
          const { swipes, swipeIndex } = buildSwipesWithContent(finalContent);
          const finishSummary = meta?.finishReason
            ? meta.usage && typeof meta.usage.outputTokens === 'number'
              ? `${meta.finishReason} (out: ${meta.usage.outputTokens}${typeof meta.usage.thoughtsTokens === 'number' ? `, think: ${meta.usage.thoughtsTokens}` : ''})`
              : meta.finishReason
            : lastMsg.finishReason;
          const finalMsg: ChatMessage = {
            ...lastMsg,
            content: finalContent,
            swipes,
            swipeIndex,
            backendPrompt: capturedBackendPrompt || undefined,
            tokenCount: (lastMsg.tokenCount || 0) + tokenCount,
            thought: thought || lastMsg.thought,
            finishReason: finishSummary,
          };
          const live = messagesRef.current;
          const updated = live.map((m, idx) => (idx === lastIdx ? finalMsg : m));
          setMessages(updated);
          await persistMessagesList(updated, targetConvId);
          if (isStale()) return;

          if (
            !meta?.aborted &&
            animateNonStreamed &&
            textStreamingEnabled &&
            (meta?.streamMode === 'non-stream-fallback' || meta?.streamMode === 'sse-single-burst')
          ) {
            const preWords = stripThinkTags(lastMsg.content).match(/\S+\s*/g)?.length || 0;
            setLocalReveal({ msgId: lastMsg.id, shownWords: Math.max(4, preWords + 4) });
          }

          const turnsSinceCheckpoint = updated.length - 1 - lastCheckpointIndex;
          if (
            !meta?.aborted &&
            autoMemoryEnabled &&
            !isSummarizingMemory &&
            turnsSinceCheckpoint >= Math.max(4, autoMemoryInterval)
          ) {
            runIncrementalCheckpointForList(updated, true).catch(() => { });
          }
          const ttsCfg = ttsService.getConfig();
          if (!meta?.aborted && ttsCfg.enabled && ttsCfg.autoPlay && finalMsg.content.trim()) {
            ttsService.speak(finalMsg.content, finalMsg.id).catch(() => { });
          }
        },
      },
      {
        conversationId: targetConvId || undefined,
        scenario: currentScenario,
        lorebooks: freshLorebooks,
        isContinue: true,
        memory: chatMemory,
        extraContext,
        tokenOptimizer: tokenOptimizerLevel,
        responseLength,
      }
    );
  };

  // AI Writing Coach (Refine Draft OR Write for Me from Scratch)
  const handleRefine = async (forceMode?: 'refine' | 'write', draftText = '') => {
    const hasDraft = draftText.trim().length > 0;
    const mode: 'refine' | 'write' = forceMode || (hasDraft ? 'refine' : 'write');
    if (mode === 'refine' && !hasDraft) return;

    setRefineMode(mode);
    setIsRefining(true);
    composerRef.current?.closeActionDeck();

    try {
      const activeConfig = await resolveActiveConfig();
      const recentContext = messages
        .slice(-6)
        .map(m => `${m.role === 'user' ? persona.name : chatCharName}: ${m.content}`)
        .join('\n\n');
      const scratchContext = [
        chatMemory.trim() ? `[Saved Memory:\n${chatMemory.trim()}]` : '',
        recentContext ? `[Recent Messages:\n${recentContext}]` : '',
      ]
        .filter(Boolean)
        .join('\n\n');
      const lastBot =
        mode === 'write'
          ? scratchContext || messages.filter(m => m.role === 'assistant').pop()?.content || ''
          : messages.filter(m => m.role === 'assistant').pop()?.content || '';
      const charWithCustomName: Character = {
        ...character,
        customChatName: customChatNameOverride.trim() || undefined,
      };
      const polished = await aiProviderService.refineMessage(
        mode === 'write' ? '' : draftText,
        charWithCustomName,
        lastBot,
        persona,
        activeConfig
      );
      if (polished && polished.trim()) {
        setRefinePreview(polished);
      }
    } finally {
      setIsRefining(false);
    }
  };

  // Scene Depiction Functions
  const buildInstantScenePrompt = (targetStyle: ImageStylePreset) => {
    const validRecent = messages.filter(
      m => !/^⚠️ Error/.test(m.content || '') && m.content !== '...'
    );
    const fallbackLast =
      validRecent[validRecent.length - 1]?.content || character.firstMessage;
    const charWithCustomName: Character = {
      ...character,
      customChatName: customChatNameOverride.trim() || undefined,
    };
    return imageGenService.buildScenePrompt(
      charWithCustomName,
      fallbackLast,
      persona,
      targetStyle,
      undefined,
      {
        recentMessages: validRecent.slice(-6),
        sceneLocation: sceneState?.currentLocation,
        sceneTime: sceneState?.establishedTime,
      }
    );
  };

  const handleAiDirectScenePrompt = async (
    targetStyle: ImageStylePreset,
    forceOverwrite = false
  ) => {
    if (isDirectingScene) return;
    const validRecent = messages.filter(
      m =>
        (m.role === 'user' || m.role === 'assistant') &&
        !/^⚠️ Error/.test(m.content || '') &&
        m.content !== '...'
    );
    if (validRecent.length === 0) return;

    setIsDirectingScene(true);
    try {
      const activeConfig = await resolveActiveConfig();
      const styleOpt =
        IMAGE_STYLE_OPTIONS.find(s => s.id === targetStyle) || IMAGE_STYLE_OPTIONS[0];
      const charWithCustomName: Character = {
        ...character,
        customChatName: customChatNameOverride.trim() || undefined,
      };
      const directed = await aiProviderService.generateSceneIllustrationPrompt({
        character: charWithCustomName,
        recentMessages: validRecent.slice(-6),
        persona,
        styleLabel: styleOpt.label,
        stylePrefix: styleOpt.promptPrefix,
        config: activeConfig,
        sceneLocation: sceneState?.currentLocation,
        sceneTime: sceneState?.establishedTime,
        memorySnippet: chatMemory,
      });
      if (directed && (forceOverwrite || !scenePromptEditedRef.current)) {
        setImagePrompt(directed);
      }
    } finally {
      setIsDirectingScene(false);
    }
  };

  const handleOpenSceneDepict = () => {
    scenePromptEditedRef.current = false;
    const prompt = buildInstantScenePrompt(imageStyle);
    setImagePrompt(prompt);
    setGeneratedImage(null);
    setImageError(null);
    setShowImageModal(true);
    void handleAiDirectScenePrompt(imageStyle, false);
  };

  const composerCallbacksRef = useRef({
    onSend: handleSend,
    onRefine: handleRefine,
    onOpenSceneDepict: handleOpenSceneDepict,
    onOpenCastSheet: handleOpenCastSheet,
    onOpenPersonaModal: () => {
      loadPersonas();
      setShowPersonaModal(true);
    },
    onStopStreaming: () => {
      const liveSnap = liveStreamStore.getSnapshot();
      activeStreamTokenRef.current += 1;
      aiProviderService.abortGeneration();
      liveStreamStore.stop();
      if (liveSnap.active && liveSnap.messageId) {
        const flushedText = liveSnap.rawText;
        const { thought: flushedThought, visible: flushedVisible } = extractLiveThinkAndVisible(flushedText);
        if (flushedVisible.trim().length > 0 || flushedThought.trim().length > 0) {
          setMessages(prev => {
            const next = prev.map(m =>
              m.id === liveSnap.messageId
                ? {
                    ...m,
                    content: flushedVisible.trim().length > 0 ? flushedText : m.content,
                    ...(flushedThought ? { thought: flushedThought } : {}),
                    finishReason: 'STOPPED',
                  }
                : m
            );
            void persistMessagesList(next, activeConversationId);
            return next;
          });
        }
      }
      setIsStreaming(false);
      setIsContinuingWait(false);
    },
    onOpenFidget: () => setFidgetOpen(true),
  });
  composerCallbacksRef.current = {
    onSend: handleSend,
    onRefine: handleRefine,
    onOpenSceneDepict: handleOpenSceneDepict,
    onOpenCastSheet: handleOpenCastSheet,
    onOpenPersonaModal: () => {
      loadPersonas();
      setShowPersonaModal(true);
    },
    onStopStreaming: () => {
      const liveSnap = liveStreamStore.getSnapshot();
      activeStreamTokenRef.current += 1;
      aiProviderService.abortGeneration();
      liveStreamStore.stop();
      if (liveSnap.active && liveSnap.messageId) {
        const flushedText = liveSnap.rawText;
        const { thought: flushedThought, visible: flushedVisible } = extractLiveThinkAndVisible(flushedText);
        if (flushedVisible.trim().length > 0 || flushedThought.trim().length > 0) {
          setMessages(prev => {
            const next = prev.map(m =>
              m.id === liveSnap.messageId
                ? {
                    ...m,
                    content: flushedVisible.trim().length > 0 ? flushedText : m.content,
                    ...(flushedThought ? { thought: flushedThought } : {}),
                    finishReason: 'STOPPED',
                  }
                : m
            );
            void persistMessagesList(next, activeConversationId);
            return next;
          });
        }
      }
      setIsStreaming(false);
      setIsContinuingWait(false);
    },
    onOpenFidget: () => setFidgetOpen(true),
  };

  const stableOnSend = useCallback((text: string) => composerCallbacksRef.current.onSend(text), []);
  const stableOnStopStreaming = useCallback(() => composerCallbacksRef.current.onStopStreaming(), []);
  const stableOnRefine = useCallback(
    (mode: 'refine' | 'write', draftText: string) => composerCallbacksRef.current.onRefine(mode, draftText),
    []
  );
  const stableOnOpenFidget = useCallback(() => composerCallbacksRef.current.onOpenFidget(), []);
  const stableOnOpenSceneDepict = useCallback(() => composerCallbacksRef.current.onOpenSceneDepict(), []);
  const stableOnOpenCastSheet = useCallback(
    (candidateName?: string) => composerCallbacksRef.current.onOpenCastSheet(candidateName),
    []
  );
  const stableOnOpenPersonaModal = useCallback(() => composerCallbacksRef.current.onOpenPersonaModal(), []);

  const handleGenerateSceneArt = async () => {
    if (!imagePrompt.trim() || isGeneratingImage) return;
    setIsGeneratingImage(true);
    setImageError(null);
    try {
      const activeConfig = await resolveActiveConfig();
      const imgCfg = await imageGenService.loadConfig();
      const overrides: Partial<typeof imgCfg> = { style: imageStyle };
      if (imgCfg.provider !== 'pollinations') {
        if (!imgCfg.apiKey && activeConfig.apiKey) overrides.apiKey = activeConfig.apiKey;
        if ((!imgCfg.baseUrl || imgCfg.baseUrl.includes('pollinations')) && (activeConfig.customEndpoint || activeConfig.baseUrl)) {
          overrides.baseUrl = activeConfig.customEndpoint || activeConfig.baseUrl;
        }
      }
      const res = await imageGenService.generateImage(imagePrompt, overrides);
      setGeneratedImage(res);
    } catch (err: any) {
      setImageError(err.message || 'Image generation failed');
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const handleInsertSceneImageToChat = async () => {
    if (!generatedImage) return;
    const targetConvId = await ensureActiveConversationId();
    const newMsg: ChatMessage = {
      id: `msg_img_${Date.now()}`,
      conversationId: targetConvId || undefined,
      characterId: character.id,
      role: 'assistant',
      sender: 'character',
      content: `*[Scene Depiction]*\n![Generated Scene](${generatedImage.imageUrl})`,
      timestamp: Date.now(),
      imageUrl: generatedImage.imageUrl,
      imagePrompt: generatedImage.prompt
    };
    const updated = [...messages, newMsg];
    setMessages(updated);
    if (targetConvId) {
      const conv = await storageService.getConversation(targetConvId);
      if (conv) {
        await storageService.updateConversation({ ...conv, messages: updated });
      } else {
        await storageService.saveMessages(character.id, updated, targetConvId);
      }
    } else {
      await storageService.saveMessages(character.id, updated);
    }
    setShowImageModal(false);
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 120);
  };

  const stripThinkTags = (text: string) =>
    (text || '')
      .replace(/<(?:think|thought|thinking|reasoning|reflection|scratchpad)>[\s\S]*?<\/(?:think|thought|thinking|reasoning|reflection|scratchpad)>/gi, '')
      .replace(/<(?:think|thought|thinking|reasoning|reflection|scratchpad)>[\s\S]*$/gi, '')
      .replace(/\[(?:think|thinking|thought)\][\s\S]*?\[\/(?:think|thinking|thought)\]/gi, '')
      .trim();

  const localRevealMsgId = localReveal?.msgId || null;
  useEffect(() => {
    if (!localRevealMsgId) return;
    const timer = setInterval(() => {
      const targetMsg = messagesRef.current.find(m => m.id === localRevealMsgId);
      const cleanTarget = stripThinkTags(targetMsg?.content || '');
      if (!cleanTarget || cleanTarget === '...') {
        setLocalReveal(prev => (prev?.msgId === localRevealMsgId ? null : prev));
        return;
      }
      const words = cleanTarget.match(/\S+\s*/g) || [];
      setLocalReveal(prev => {
        if (!prev || prev.msgId !== localRevealMsgId) return prev;
        if (prev.shownWords >= words.length) return null;
        const nextCount = prev.shownWords + 4;
        if (nextCount >= words.length) return null;
        return { ...prev, shownWords: nextCount };
      });
    }, 24);
    return () => clearInterval(timer);
  }, [localRevealMsgId]);

  useEffect(() => {
    if (messages.length === 0) {
      chatListOpacity.setValue(1);
    }
  }, [messages.length, chatListOpacity]);

  const renderBoldInline = (str: string, baseStyle: any, keyPrefix: string, highlightDialogueColor?: string) => {
    const inlineRegex = highlightDialogueColor
      ? /(\*\*\*[\s\S]+?\*\*\*|\*\*[\s\S]+?\*\*|\*(?!\*)[^*\n]+?\*|"[^"]*"|“[^”]*”|「[^」]*」)/g
      : /(\*\*\*[\s\S]+?\*\*\*|\*\*[\s\S]+?\*\*|\*(?!\*)[^*\n]+?\*)/g;
    const inlineParts = str.split(inlineRegex);
    if (inlineParts.length === 1) {
      return (
        <Text key={keyPrefix} style={baseStyle}>
          {str}
        </Text>
      );
    }
    return (
      <Text key={keyPrefix} style={baseStyle}>
        {inlineParts.map((bp, bi) => {
          if (
            highlightDialogueColor &&
            ((bp.startsWith('"') && bp.endsWith('"')) ||
              (bp.startsWith('“') && bp.endsWith('”')) ||
              (bp.startsWith('「') && bp.endsWith('」')))
          ) {
            return (
              <Text
                key={`${keyPrefix}-q-${bi}`}
                style={[baseStyle, { color: highlightDialogueColor, fontStyle: 'normal', fontWeight: '500' }]}
              >
                {bp}
              </Text>
            );
          }
          if (bp.startsWith('***') && bp.endsWith('***') && bp.length > 6) {
            return (
              <Text key={`${keyPrefix}-bi-${bi}`} style={[baseStyle, { color: syntaxColors.bold, fontWeight: '800', fontStyle: 'italic' }]}>
                {bp.slice(3, -3)}
              </Text>
            );
          }
          if (bp.startsWith('**') && bp.endsWith('**') && bp.length > 4) {
            return (
              <Text key={`${keyPrefix}-b-${bi}`} style={[baseStyle, { color: syntaxColors.bold, fontWeight: '800' }]}>
                {bp.slice(2, -2)}
              </Text>
            );
          }
          if (bp.startsWith('*') && bp.endsWith('*') && bp.length > 2) {
            return (
              <Text key={`${keyPrefix}-i-${bi}`} style={[baseStyle, { fontStyle: 'italic' }]}>
                {bp.slice(1, -1)}
              </Text>
            );
          }
          return bp || null;
        })}
      </Text>
    );
  };

  const renderFormattedText = (text: string, isUser: boolean, isNovel: boolean) => {
    // Keep ** and *** scoped to closed spans within a single line/paragraph so an
    // unclosed asterisk never swallows the rest of the message into bold-italic.
    // (idk how this regex survived 10 edge cases either, please treat it as load-bearing)
    const regex =
      /(\*\*\*[^\n]+?\*\*\*|\*\*[^\n]+?\*\*|"[^"]*"|“[^”]*”|「[^」]*」|\*(?!\*)(?:[^*\n]|\*\*[^\n*]+?\*\*)+?\*|`[^`\n]+?`)/g;
    const parts = text.split(regex);
    const activeBubbleBg = String(
      getBubbleSurfaceStyle(palette, skin, isUser).backgroundColor ||
      (isNovel ? getScreenBg(palette, skin) : palette.bgSurface)
    );
    const bubbleIsLight = isLightColor(activeBubbleBg) && !(appearance.enableWallpaper && isNovel);
    const effectiveDialogue = bubbleIsLight && isLightColor(syntaxColors.dialogue) ? '#0F172A' : syntaxColors.dialogue;
    const effectiveBold = bubbleIsLight && isLightColor(syntaxColors.bold) ? '#0F172A' : syntaxColors.bold;
    const effectiveNarration = bubbleIsLight ? '#475569' : syntaxColors.narration;
    const effectiveUserText = bubbleIsLight ? '#0F172A' : '#FFFFFF';
    const effectiveUserNarration = bubbleIsLight ? '#475569' : '#cbd5e1';
    const effectiveCode = bubbleIsLight && isLightColor(syntaxColors.code) ? '#4338CA' : syntaxColors.code;
    const baseTextColor = isUser
      ? effectiveUserText
      : isNovel
        ? (bubbleIsLight ? '#0F172A' : '#e2e8f0')
        : (bubbleIsLight ? '#0F172A' : colors.textPrimary);
    const baseStyle = isUser
      ? isNovel
        ? styles.novelUserText
        : styles.bubbleUserText
      : isNovel
        ? styles.novelBotText
        : styles.bubbleBotText;

    const msgFontFamily = resolveMessageFontFamily();
    return (
      <Text
        style={[
          baseStyle,
          {
            color: baseTextColor,
            fontSize: chatFontSize,
            lineHeight: Math.round(chatFontSize * 1.48),
            ...(msgFontFamily ? { fontFamily: msgFontFamily } : {}),
            ...(appearance.enableWallpaper && isNovel
              ? {
                textShadowColor: 'rgba(0, 0, 0, 0.72)',
                textShadowOffset: { width: 0, height: 1 },
                textShadowRadius: 3,
              }
              : {}),
          },
        ]}
      >
        {parts.map((part, index) => {
          if (!part) return null;
          if (part.startsWith('***') && part.endsWith('***') && part.length > 6) {
            const inner = part.slice(3, -3);
            return renderBoldInline(
              inner,
              {
                color: isUser ? effectiveUserText : effectiveBold,
                fontWeight: '800',
                fontStyle: 'italic',
              },
              `bi-${index}`
            );
          }
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            const inner = part.slice(2, -2);
            return renderBoldInline(
              inner,
              { color: isUser ? effectiveUserText : effectiveBold, fontWeight: '800' },
              `b-${index}`
            );
          }
          if (
            (part.startsWith('"') && part.endsWith('"')) ||
            (part.startsWith('“') && part.endsWith('”')) ||
            (part.startsWith('「') && part.endsWith('」'))
          ) {
            return renderBoldInline(
              part,
              { color: isUser ? effectiveUserText : effectiveDialogue, fontWeight: '500' },
              `dlg-${index}`
            );
          }
          if (part.startsWith('*')) {
            const inner = part.endsWith('*') && part.length > 2 ? part.slice(1, -1) : part.slice(1);
            return renderBoldInline(
              inner,
              { color: isUser && !isNovel ? effectiveUserNarration : effectiveNarration, fontStyle: 'italic' },
              `nar-${index}`,
              isUser ? effectiveUserText : effectiveDialogue
            );
          }
          if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
            return (
              <Text
                key={index}
                style={{
                  color: effectiveCode,
                  fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                }}
              >
                {part.slice(1, -1)}
              </Text>
            );
          }
          return (
            <Text key={index} style={{ color: baseTextColor }}>
              {part}
            </Text>
          );
        })}
      </Text>
    );
  };

  const applyChatMacros = (text: string) => {
    if (!text) return '';
    const activeUserName = persona?.name?.trim() || 'User';
    return text
      .replace(/\{\{\s*user\s*\}\}/gi, activeUserName)
      .replace(/<\s*user\s*>/gi, activeUserName)
      .replace(/\{\{\s*char\s*\}\}/gi, chatCharName)
      .replace(/<\s*char\s*>/gi, chatCharName);
  };

  const renderParagraphRef = useRef((text: string, isUserMsg: boolean, isNovelMode: boolean) =>
    renderFormattedText(applyChatMacros(text), isUserMsg, isNovelMode)
  );
  renderParagraphRef.current = (text: string, isUserMsg: boolean, isNovelMode: boolean) =>
    renderFormattedText(applyChatMacros(text), isUserMsg, isNovelMode);

  const stableRenderParagraph = useCallback(
    (text: string, isUserMsg: boolean, isNovelMode: boolean) =>
      renderParagraphRef.current(text, isUserMsg, isNovelMode),
    []
  );

  const handleStreamGrowth = useCallback(() => {
    if (autoScrollEnabledRef.current && isNearBottomRef.current && !userDraggingRef.current) {
      scrollViewRef.current?.scrollToEnd({ animated: false });
    }
  }, []);

  const formatVersionKey = `${chatStyle}|${chatFontSize}|${chatFontFamily}|${palette.id}|${skin.id}|${appearance.enableWallpaper ? 1 : 0}|${syntaxColors.dialogue}|${syntaxColors.narration}|${syntaxColors.bold}|${syntaxColors.code}`;

  const renderMessageContent = (rawContent: string, isUser: boolean, isNovel: boolean) => {
    const content = applyChatMacros(stripThinkTags(rawContent));
    // 1. Warden AI <memory> Checkpoint Card Rendering
    const memoryRegex = /<memory>([\s\S]*?)<\/memory>/i;
    const memMatch = memoryRegex.exec(content);
    if (memMatch) {
      const memoryInside = memMatch[1].trim();
      const textOutside = content.replace(/<memory>[\s\S]*?<\/memory>/gi, '').trim();
      const lines = memoryInside.split('\n').map(l => l.trim()).filter(Boolean);

      return (
        <View style={{ width: '100%' }}>
          {textOutside.length > 0 && renderFormattedText(textOutside, isUser, isNovel)}
          <View style={styles.checkpointCardContainer}>
            <View style={styles.checkpointCardHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Brain size={14} color={palette.accent} />
                <Text style={styles.checkpointCardTitle}>STORY CHECKPOINT</Text>
              </View>
              <View style={styles.checkpointTagBadge}>
                <Text style={styles.checkpointTagBadgeText}>&lt;memory&gt;</Text>
              </View>
            </View>

            <View style={styles.checkpointCardBody}>
              {lines.map((line, lIdx) => {
                if (line.startsWith('[') && line.includes(']')) {
                  return (
                    <Text key={lIdx} style={styles.checkpointMilestoneTitle}>
                      {line}
                    </Text>
                  );
                }
                const bulletClean = line.replace(/^[-•*]\s*/, '');
                return (
                  <View key={lIdx} style={styles.checkpointBulletRow}>
                    <Text style={styles.checkpointBulletDot}>•</Text>
                    <Text style={styles.checkpointBulletText}>{bulletClean}</Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.checkpointActionRow}>
              <TouchableOpacity
                style={styles.checkpointPinBtn}
                onPress={() => handlePinCheckpointFromMessage(memMatch[0])}
                activeOpacity={0.8}
              >
                <Bookmark size={11} color={palette.bgDark} />
                <Text style={styles.checkpointPinBtnText}>Pin to Memory</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.checkpointCopyBtn}
                onPress={() => {
                  Clipboard.setStringAsync(memMatch[0]).catch(() => { });
                  setCopiedId(`mem_${Date.now()}`);
                  setTimeout(() => setCopiedId(null), 1500);
                }}
                activeOpacity={0.8}
              >
                <Copy size={11} color={palette.accent} />
                <Text style={styles.checkpointCopyBtnText}>Copy</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      );
    }

    const imgRegex = /!\[(.*?)\]\((.*?)\)/;
    const match = imgRegex.exec(content);
    if (match) {
      const caption = match[1] || 'Scene';
      const imageUrl = match[2];
      const textPart = content.replace(/!\[.*?\]\(.*?\)/, '').trim();
      return (
        <View>
          {textPart.length > 0 && renderFormattedText(textPart, isUser, isNovel)}
          <TouchableOpacity
            style={styles.msgImageContainer}
            activeOpacity={0.9}
            onPress={() => setLightboxImageUrl(imageUrl)}
          >
            <Image
              source={{ uri: imageUrl }}
              style={styles.msgInlineImage}
              resizeMode="cover"
            />
            {caption.length > 0 && (
              <Text style={styles.msgImageCaption}>{caption}</Text>
            )}
          </TouchableOpacity>
        </View>
      );
    }

    if (!isUser && content.trim().length === 0) {
      return (
        <Text style={{ color: 'rgba(226, 232, 240, 0.55)', fontStyle: 'italic', fontSize: chatFontSize }}>
          *(Empty response — tap Regenerate or Continue)*
        </Text>
      );
    }

    return renderFormattedText(content, isUser, isNovel);
  };

  const formatInspectorPrompt = (raw: string): string =>
    raw
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<img[^>]*>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/https?:\/\/[^\s)>\]]+/gi, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

  const renderInspectorDrawer = (msg: ChatMessage, liveThought: string) => {
    const hasPrompt = Boolean(msg.backendPrompt && msg.backendPrompt.trim());
    const hasThought = Boolean(liveThought && liveThought.trim());
    const finishReasonLabel = msg.finishReason?.trim() || '';
    const rawFinishCode = finishReasonLabel.split(/\s+/)[0] || '';
    const isAbnormalFinish =
      Boolean(rawFinishCode) && !/^(stop|end_turn)$/i.test(rawFinishCode);
    if (!hasPrompt && !hasThought && !finishReasonLabel) return null;
    const isExpanded = Boolean(expandedInspectorIds[msg.id]);
    const cleanedPrompt = isExpanded && msg.backendPrompt ? formatInspectorPrompt(msg.backendPrompt) : '';
    const pillBg = getSurfaceBg(palette, skin);
    const pillBorder = isAbnormalFinish ? 'rgba(251, 191, 36, 0.45)' : contrast.borderSubtle;
    const pillTextColor = isAbnormalFinish
      ? contrast.isLight
        ? '#B45309'
        : '#fde68a'
      : contrast.accentText;
    const thoughtHeaderColor =
      contrast.isLight && isLightColor(syntaxColors.thoughts)
        ? contrast.accentText
        : contrast.isLight
          ? '#0284C7'
          : syntaxColors.thoughts;

    return (
      <View style={{ marginBottom: 8 }}>
        <TouchableOpacity
          onPress={() => {
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
            setExpandedInspectorIds(prev => ({ ...prev, [msg.id]: !prev[msg.id] }));
          }}
          activeOpacity={0.75}
          style={{
            alignSelf: 'flex-start',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: Math.min(14, skin.pillRadius),
            borderWidth: 1,
            borderColor: pillBorder,
            backgroundColor: pillBg,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Brain size={12} color={isAbnormalFinish ? '#fbbf24' : pillTextColor} />
            <Text style={{ color: pillTextColor, fontSize: 11.5, fontWeight: '700' }}>
              Thinking{isAbnormalFinish ? ` · Cut: ${rawFinishCode}` : ''}
            </Text>
            <AnimatedChevron expanded={isExpanded} size={12} color={pillTextColor} />
          </View>
        </TouchableOpacity>
        <AnimatedCollapsible expanded={isExpanded}>
          <View
            style={[
              {
                marginTop: 6,
                borderWidth: 1,
                borderColor: skin.surfaceOverrides?.cardBorderColor || contrast.borderSubtle,
                backgroundColor: getSurfaceBg(palette, skin),
                overflow: 'hidden',
              },
              getCardCornerRadiiStyle(skin, 16),
              getFrameShadowStyle(skin, 0.5),
            ]}
          >
            <GestureScrollView
              ref={el => {
                inspectorScrollRefs.current[msg.id] = el as any;
              }}
              scrollEnabled
              nestedScrollEnabled
              disallowInterruption
              showsVerticalScrollIndicator
              onTouchStart={() => setIsInspectorScrolling(true)}
              onTouchEnd={() => setIsInspectorScrolling(false)}
              onTouchCancel={() => setIsInspectorScrolling(false)}
              onScrollEndDrag={() => setIsInspectorScrolling(false)}
              onMomentumScrollEnd={() => setIsInspectorScrolling(false)}
              onContentSizeChange={() => {
                if (isStreaming) {
                  inspectorScrollRefs.current[msg.id]?.scrollToEnd({ animated: false });
                }
              }}
              style={{ maxHeight: 220, flexGrow: 0 }}
              contentContainerStyle={{ padding: 10, gap: 10 }}
            >
              {hasPrompt && Boolean(cleanedPrompt) && (
                <View>
                  <Text
                    style={{
                      color: contrast.accentText,
                      fontSize: 11,
                      fontWeight: '800',
                      fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                      marginBottom: 4,
                    }}
                  >
                    {'=====\nNekochat Backend\n====='}
                  </Text>
                  <Text selectable={Platform.OS !== 'android'} style={{ color: contrast.textPrimary, fontSize: 11.5, lineHeight: 16 }}>
                    {cleanedPrompt}
                  </Text>
                </View>
              )}
              {Boolean(finishReasonLabel) && (
                <View>
                  <Text
                    style={{
                      color: isAbnormalFinish
                        ? contrast.isLight
                          ? '#B45309'
                          : '#fbbf24'
                        : contrast.textSecondary,
                      fontSize: 11,
                      fontWeight: '800',
                      fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                      marginBottom: 2,
                    }}
                  >
                    {'=====\nProvider Finish\n====='}
                  </Text>
                  <Text
                    style={{
                      color: isAbnormalFinish
                        ? contrast.isLight
                          ? '#B45309'
                          : '#fde68a'
                        : contrast.textPrimary,
                      fontSize: 11.5,
                      lineHeight: 16,
                    }}
                  >
                    Finish Reason: {finishReasonLabel}
                  </Text>
                </View>
              )}
              <View>
                <Text
                  style={{
                    color: thoughtHeaderColor,
                    fontSize: 11,
                    fontWeight: '800',
                    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                    marginBottom: 4,
                  }}
                >
                  {'=====\nAI Model thinking\n====='}
                </Text>
                <Text
                  selectable={Platform.OS !== 'android'}
                  style={{
                    color: contrast.textSecondary,
                    fontSize: 11.5,
                    lineHeight: 16,
                    fontStyle: 'italic',
                  }}
                >
                  {hasThought ? liveThought : 'No model reasoning / <think> tokens were emitted for this turn.'}
                </Text>
              </View>
            </GestureScrollView>
          </View>
        </AnimatedCollapsible>
      </View>
    );
  };

  const totalTokens = messages.reduce((acc, m) => acc + (m.tokenCount || estimateTokens(m.content)), 0);
  const { totalInputTokens, totalOutputTokens } = useMemo(() => {
    let inTok = 0;
    let outTok = 0;
    for (const m of messages) {
      const tok = m.tokenCount || estimateTokens(m.content);
      if (typeof m.inputTokenCount === 'number' || typeof m.outputTokenCount === 'number') {
        inTok += m.inputTokenCount || 0;
        outTok += m.outputTokenCount || 0;
      } else if (m.role === 'user') {
        inTok += tok;
      } else if (m.role === 'assistant') {
        outTok += tok;
      }
    }
    return { totalInputTokens: inTok, totalOutputTokens: outTok };
  }, [messages]);
  const chatCostUsd = tokenPriceService.computeCostUsd({
    inputTokens: totalInputTokens,
    outputTokens: totalOutputTokens,
    modelName: chatModel || config?.model,
  });
  const formattedChatCost = tokenPriceService.formatCost(chatCostUsd, chatCurrency);
  const isIosGlass = skin.id === 'ios';
  const isM3 = skin.id === 'material';
  const isNekoBento = skin.id === 'bento';
  const isJanitor = skin.id === 'janitor';
  const useFloatingBlurChrome =
    isIosGlass ||
    isJanitor ||
    skin.composerStyle === 'ios_glass' ||
    skin.composerStyle === 'classic_pill' ||
    skin.surfaceMode === 'frosted' ||
    skin.surfaceMode === 'glass';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: getScreenBg(palette, skin) }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        keyboardVerticalOffset={0}
      >
        {(() => {
          const backgroundLayer = (
            <ChatBackgroundLayer
              appearance={appearance}
              fallbackUri={character.coverUrl || character.avatar}
              isNovel={chatStyle === 'novel'}
            />
          );

          const headerElement = (
            <View
              style={[
                styles.header,
                isIosGlass && {
                  position: 'absolute',
                  top: 8,
                  left: 10,
                  right: 10,
                  zIndex: 30,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 26,
                  overflow: 'hidden',
                  backgroundColor: contrast.isLight
                    ? Platform.OS === 'web'
                      ? 'rgba(255, 255, 255, 0.56)'
                      : 'rgba(255, 255, 255, 0.28)'
                    : Platform.OS === 'web'
                      ? 'rgba(18, 20, 30, 0.38)'
                      : 'rgba(18, 20, 30, 0.16)',
                  borderWidth: 1,
                  borderColor: contrast.isLight ? contrast.borderSubtle : 'rgba(255, 255, 255, 0.28)',
                  borderTopColor: contrast.isLight ? 'rgba(255, 255, 255, 0.78)' : 'rgba(255, 255, 255, 0.62)',
                  borderBottomColor: contrast.isLight ? contrast.borderSubtle : 'rgba(255, 255, 255, 0.14)',
                  elevation: Platform.OS === 'android' ? 0 : 14,
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 10 },
                  shadowOpacity: 0.48,
                  shadowRadius: 20,
                  ...(Platform.OS === 'web'
                    ? ({ backdropFilter: 'blur(26px) saturate(190%)' } as any)
                    : null),
                },
                isM3 && {
                  backgroundColor: getM3TonalContainer(palette, 'low'),
                  borderBottomWidth: 0,
                },
                isJanitor && {
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  zIndex: 30,
                  overflow: 'hidden',
                  backgroundColor: contrast.isLight
                    ? Platform.OS === 'web'
                      ? 'rgba(255, 255, 255, 0.56)'
                      : 'rgba(255, 255, 255, 0.28)'
                    : Platform.OS === 'web'
                      ? 'rgba(20, 20, 24, 0.56)'
                      : 'rgba(20, 20, 24, 0.20)',
                  borderBottomWidth: 1,
                  borderBottomColor: contrast.isLight ? contrast.borderSubtle : 'rgba(255, 255, 255, 0.12)',
                  ...(Platform.OS === 'web'
                    ? ({ backdropFilter: 'blur(22px) saturate(160%)' } as any)
                    : null),
                },
              ]}
            >
              {(isIosGlass || isJanitor) && Platform.OS !== 'web' && (
                <SafeBlurView
                  intensity={Platform.OS === 'android' ? 62 : 55}
                  blurReductionFactor={Platform.OS === 'android' ? 5 : 3}
                  tint={contrast.isLight ? 'systemUltraThinMaterialLight' : 'systemUltraThinMaterialDark'}
                  blurMethod="dimezisBlurViewSdk31Plus"
                  blurTarget={chatBlurTargetRef}
                  style={[StyleSheet.absoluteFill, isIosGlass && { borderRadius: 26 }]}
                  pointerEvents="none"
                />
              )}
              {isIosGlass && (
                <>
                  <LinearGradient
                    pointerEvents="none"
                    colors={[
                      'rgba(255, 255, 255, 0.20)',
                      'rgba(255, 255, 255, 0.02)',
                      'rgba(255, 255, 255, 0.09)',
                    ]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 22,
                      right: 22,
                      height: 1,
                      backgroundColor: 'rgba(255, 255, 255, 0.50)',
                    }}
                  />
                </>
              )}
              <TouchableOpacity
                style={[
                  styles.iconBtn,
                  isIosGlass && {
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: 'rgba(255, 255, 255, 0.12)',
                    borderWidth: 1,
                    borderColor: 'rgba(255, 255, 255, 0.22)',
                    borderTopColor: 'rgba(255, 255, 255, 0.42)',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0,
                  },
                  isM3 && {
                    width: 38,
                    height: 38,
                    borderRadius: 19,
                    backgroundColor: getM3TonalContainer(palette, 'high'),
                    borderWidth: 0,
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0,
                  },
                  isNekoBento && {
                    width: 38,
                    height: 38,
                    borderRadius: 14,
                    backgroundColor: palette.bgSurfaceSubtle,
                    borderWidth: 1,
                    borderColor: 'rgba(255, 255, 255, 0.10)',
                    borderBottomWidth: 2.5,
                    borderBottomColor: 'rgba(0, 0, 0, 0.45)',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0,
                  },
                ]}
                onPress={() => (isAnonymousChat && onAnonEndChat ? onAnonEndChat(activeConversationId) : onBack())}
                accessibilityLabel="Back"
              >
                <ArrowLeft size={20} color={contrast.textPrimary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.headerProfileTouchable}
                onPress={() => setShowCharacterCardModal(true)}
                activeOpacity={0.8}
                accessibilityLabel="Open Character Profile Card"
              >
                <Image source={{ uri: character.avatar }} style={styles.headerAvatar} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.charHeaderName} numberOfLines={1}>
                    {isAnonymousChat ? `Anonymous · ${chatCharName}` : chatCharName}
                  </Text>
                  <Text style={styles.costBadge}>
                    {isAnonymousChat
                      ? 'Tap to peek card · Tap + for actions'
                      : `${tokenPriceService.formatTokenCount(totalTokens)} tokens • ${formattedChatCost}`}
                  </Text>
                </View>
              </TouchableOpacity>

              {developerMode && (
                <TouchableOpacity
                  onPress={() => {
                    setDevInspectorTab(messages.length > 0 ? 'prompt' : 'overview');
                    setShowDevInspector(true);
                  }}
                  activeOpacity={0.8}
                  accessibilityLabel="Open Developer Console"
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 9,
                    paddingVertical: 5,
                    borderRadius: 999,
                    marginRight: 6,
                    backgroundColor: `rgba(${palette.accentRgb}, 0.14)`,
                    borderWidth: isM3 ? 0 : 1,
                    borderColor: `rgba(${palette.accentRgb}, 0.35)`,
                  }}
                >
                  <Terminal size={12} color={contrast.accentText} />
                  <Text style={{ color: contrast.accentText, fontSize: 10.5, fontWeight: '800' }}>
                    DEV · {messages.length}
                  </Text>
                </TouchableOpacity>
              )}

              {/* 3-Dot Chat Control & Menu Button */}
              <TouchableOpacity
                style={[
                  styles.headerMoreBtn,
                  isIosGlass && {
                    borderRadius: 18,
                    backgroundColor: 'rgba(255, 255, 255, 0.12)',
                    borderColor: 'rgba(255, 255, 255, 0.22)',
                    borderTopColor: 'rgba(255, 255, 255, 0.42)',
                  },
                  isM3 && {
                    width: 38,
                    height: 38,
                    borderRadius: 19,
                    backgroundColor: getM3TonalContainer(palette, 'high'),
                    borderWidth: 0,
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0,
                  },
                  isNekoBento && {
                    width: 38,
                    height: 38,
                    borderRadius: 14,
                    backgroundColor: palette.bgSurfaceSubtle,
                    borderWidth: 1,
                    borderColor: 'rgba(255, 255, 255, 0.10)',
                    borderBottomWidth: 2.5,
                    borderBottomColor: 'rgba(0, 0, 0, 0.45)',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0,
                  },
                ]}
                onPress={() => setShowHeaderMenu(prev => !prev)}
                activeOpacity={0.8}
                accessibilityLabel="Open Chat Menu"
              >
                <Animated.View
                  style={{
                    transform: [
                      {
                        rotate: headerMenuAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: ['0deg', '90deg'],
                        }),
                      },
                      {
                        scale: headerMenuAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [1, 0.92],
                        }),
                      },
                    ],
                  }}
                >
                  <MoreHorizontal size={20} color={palette.accent} />
                </Animated.View>
              </TouchableOpacity>
            </View>
          );

          const headerMenuElement = showHeaderMenu && (
            <TouchableOpacity
              style={styles.headerMenuBackdrop}
              activeOpacity={1}
              onPress={() => setShowHeaderMenu(false)}
            >
              <Animated.View
                style={[
                  styles.headerMenuCard,
                  getCardSurfaceStyle(palette, skin),
                  isIosGlass && {
                    top: 72,
                    right: 12,
                    borderRadius: 22,
                    overflow: 'hidden',
                    backgroundColor: contrast.isLight
                      ? Platform.OS === 'web'
                        ? 'rgba(255, 255, 255, 0.58)'
                        : 'rgba(255, 255, 255, 0.42)'
                      : Platform.OS === 'web'
                        ? 'rgba(18, 20, 30, 0.54)'
                        : 'rgba(18, 20, 30, 0.26)',
                    borderColor: contrast.isLight ? contrast.borderSubtle : 'rgba(255, 255, 255, 0.28)',
                    borderTopColor: contrast.isLight ? 'rgba(255, 255, 255, 0.78)' : 'rgba(255, 255, 255, 0.56)',
                    borderBottomColor: contrast.isLight ? contrast.borderSubtle : 'rgba(0, 0, 0, 0.40)',
                    elevation: Platform.OS === 'android' ? 0 : 14,
                    ...(Platform.OS === 'web'
                      ? ({ backdropFilter: 'blur(26px) saturate(190%)' } as any)
                      : null),
                  },
                  isM3 && {
                    borderRadius: 24,
                    borderWidth: 0,
                    backgroundColor: getM3TonalContainer(palette, 'high'),
                  },
                  isJanitor && {
                    top: 66,
                    borderRadius: 18,
                    overflow: 'hidden',
                    backgroundColor: contrast.isLight
                      ? Platform.OS === 'web'
                        ? 'rgba(255, 255, 255, 0.58)'
                        : 'rgba(255, 255, 255, 0.42)'
                      : Platform.OS === 'web'
                        ? 'rgba(22, 22, 26, 0.62)'
                        : 'rgba(22, 22, 26, 0.28)',
                    borderColor: contrast.isLight ? contrast.borderSubtle : 'rgba(255, 255, 255, 0.14)',
                    elevation: Platform.OS === 'android' ? 0 : 12,
                    ...(Platform.OS === 'web'
                      ? ({ backdropFilter: 'blur(22px) saturate(155%)' } as any)
                      : null),
                  },
                  {
                    opacity: headerMenuAnim,
                    transform: [
                      {
                        translateY: headerMenuAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [-10, 0],
                        }),
                      },
                      {
                        scale: headerMenuAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.92, 1],
                        }),
                      },
                    ],
                  },
                ]}
              >
                {(isIosGlass || isJanitor) && Platform.OS !== 'web' && (
                  <SafeBlurView
                    intensity={Platform.OS === 'android' ? 62 : 55}
                    blurReductionFactor={Platform.OS === 'android' ? 5 : 3}
                    tint={contrast.isLight ? 'systemUltraThinMaterialLight' : 'systemUltraThinMaterialDark'}
                    blurMethod="dimezisBlurViewSdk31Plus"
                    blurTarget={chatBlurTargetRef}
                    style={[StyleSheet.absoluteFill, { borderRadius: isJanitor ? 18 : 22 }]}
                    pointerEvents="none"
                  />
                )}
                {isIosGlass && (
                  <LinearGradient
                    pointerEvents="none"
                    colors={[
                      'rgba(255, 255, 255, 0.18)',
                      'rgba(255, 255, 255, 0.02)',
                      'rgba(255, 255, 255, 0.08)',
                    ]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                )}
                {[
                  {
                    label: 'Settings',
                    Icon: Cpu,
                    onPress: () => {
                      setShowHeaderMenu(false);
                      setChatControlTab('model');
                      setShowChatControlModal(true);
                    },
                  },
                  {
                    label: 'Chat Memory & Rules',
                    Icon: Brain,
                    onPress: () => {
                      setShowHeaderMenu(false);
                      setChatControlTab('memory');
                      setShowChatControlModal(true);
                    },
                  },
                  {
                    label: 'Dynamic Cast',
                    Icon: Users,
                    onPress: () => handleOpenCastSheet(),
                  },
                  {
                    label: 'Customize',
                    Icon: Palette,
                    onPress: () => {
                      setShowHeaderMenu(false);
                      setChatControlTab('syntax');
                      setSettingsSubView('main');
                      setShowChatControlModal(true);
                    },
                  },
                  {
                    label: 'Saved Sessions',
                    Icon: Layers,
                    onPress: () => {
                      setShowHeaderMenu(false);
                      setShowSessionModal(true);
                    },
                  },
                  {
                    label: 'New Chat',
                    Icon: Plus,
                    onPress: () => {
                      setShowHeaderMenu(false);
                      handleStartNewSession();
                    },
                  },
                  ...(developerMode
                    ? [
                      {
                        label: 'Developer Console',
                        Icon: Terminal,
                        onPress: () => {
                          setShowHeaderMenu(false);
                          setDevInspectorTab('overview');
                          setShowDevInspector(true);
                        },
                      },
                    ]
                    : []),
                  {
                    label: 'All Chats',
                    Icon: ArrowLeft,
                    onPress: () => {
                      setShowHeaderMenu(false);
                      onBack();
                    },
                  },
                ].map((item, idx) => (
                  <TouchableOpacity
                    key={item.label}
                    style={[styles.headerMenuItem, idx > 0 && styles.headerMenuItemBorder]}
                    onPress={item.onPress}
                    activeOpacity={0.75}
                  >
                    <item.Icon size={16} color={contrast.accentText} style={{ marginRight: 12 }} />
                    <Text style={styles.headerMenuItemText}>{item.label}</Text>
                  </TouchableOpacity>
                ))}
              </Animated.View>
            </TouchableOpacity>
          );

          const hasScenarioSubHeader = Boolean(character.scenarios && character.scenarios.length > 0);
          const hasGreetingSubHeader = messages.length === 1 && allGreetings.length > 1;
          const glassPillStyle = isIosGlass
            ? {
              borderRadius: 16,
              backgroundColor: 'rgba(18, 20, 30, 0.62)',
              borderWidth: 1,
              borderColor: 'rgba(255, 255, 255, 0.22)',
              borderTopColor: 'rgba(255, 255, 255, 0.42)',
              borderBottomColor: 'rgba(255, 255, 255, 0.14)',
            }
            : null;

          const subHeaderInner = (
            <>
              {/* Scenario & Alternate Greeting Sub-Header */}
              {hasScenarioSubHeader && (
                <View style={[styles.subHeaderBar, glassPillStyle]}>
                  <TouchableOpacity
                    style={styles.scenarioPill}
                    onPress={() => setShowScenarioModal(true)}
                  >
                    <Play size={12} color={palette.accent} style={{ marginRight: 5 }} />
                    <Text style={styles.scenarioPillText} numberOfLines={1}>
                      {currentScenario ? currentScenario.title : 'Select Scenario'}
                    </Text>
                    <ChevronDown size={14} color={palette.accent} style={{ marginLeft: 4 }} />
                  </TouchableOpacity>
                </View>
              )}

              {/* Alternate Greetings Banner (When on opening turn only) */}
              {hasGreetingSubHeader && (
                <View style={[styles.greetingCyclerBar, glassPillStyle]}>
                  <Text style={styles.greetingCyclerText}>
                    Greeting {greetingIndex + 1} of {allGreetings.length}
                  </Text>
                  <TouchableOpacity style={styles.greetingCycleBtn} onPress={handleCycleGreeting}>
                    <RotateCw size={12} color={palette.accent} style={{ marginRight: 4 }} />
                    <Text style={styles.greetingCycleBtnText}>Cycle Next</Text>
                  </TouchableOpacity>
                </View>
              )}
            </>
          );

          const subHeaderElement =
            hasScenarioSubHeader || hasGreetingSubHeader ? (
              useFloatingBlurChrome ? (
                <View
                  pointerEvents="box-none"
                  style={{
                    position: 'absolute',
                    top: isJanitor ? 68 : 76,
                    left: 12,
                    right: 12,
                    zIndex: 26,
                    gap: 6,
                  }}
                >
                  {subHeaderInner}
                </View>
              ) : (
                subHeaderInner
              )
            ) : null;

          const hiddenCount = Math.max(0, messages.length - visibleMessageCount);
          const visibleMessages = hiddenCount > 0 ? messages.slice(hiddenCount) : messages;
          const renderMessageRowItem = ({ item: msg, index: localIdx }: { item: ChatMessage; index: number }) => {
            const idx = hiddenCount + localIdx;
            const isUser = msg.role === 'user';
            const isSelected = selectedMessageId === msg.id;
            const isEditing = editingMessageId === msg.id;
            const isLastAssistant = !isUser && idx === messages.length - 1;
            const isStreamingLast = isStreaming && isLastAssistant;
            const localRevealWords = !isUser && localReveal && localReveal.msgId === msg.id ? localReveal.shownWords : 0;
            const isInspectorExpanded = isLastAssistant && Boolean(expandedInspectorIds[msg.id]);
            const isTtsSpeakingThis = ttsState.isSpeaking && ttsState.currentMessageId === msg.id;
            const isCopiedThis = copiedId === msg.id;
            const isOpeningGreeting = idx === 0 && messages.length === 1;

            const renderInner = () => {

              let isWaitingPlaceholder = false;
              let liveThought = msg.thought || '';
              const rawTrimmed = (msg.content || '').trim();
              const visibleAfterThink = stripThinkTags(rawTrimmed);

              if (isStreaming && isLastAssistant) {
                const unclosedThink = rawTrimmed.match(/<think>([\s\S]*)$/i);
                const closedThink = rawTrimmed.match(/<think>([\s\S]*?)<\/think>/i);
                if (closedThink && closedThink[1]) {
                  liveThought = closedThink[1].trim();
                } else if (unclosedThink && unclosedThink[1]) {
                  liveThought = unclosedThink[1].trim();
                }
                if (visibleAfterThink === '...' || visibleAfterThink === '') {
                  isWaitingPlaceholder = true;
                }
              }

              let displayContent = msg.content;
              const isLocalAnimating = Boolean(!isUser && localReveal && localReveal.msgId === msg.id && !isWaitingPlaceholder);
              if (isLocalAnimating && localReveal) {
                const words = stripThinkTags(msg.content || '').match(/\S+\s*/g) || [];
                if (words.length > 0 && localReveal.shownWords < words.length) {
                  displayContent = words.slice(0, Math.max(1, localReveal.shownWords)).join('');
                }
              }

              if (isEditing) {
                return (
                  <View key={msg.id} style={styles.inlineEditCard}>
                    <Text style={styles.inlineEditTitle}>Edit Message</Text>
                    <TextInput
                      style={styles.inlineEditTextInput}
                      value={editText}
                      onChangeText={setEditText}
                      multiline
                    />
                    <View style={styles.inlineEditBtnRow}>
                      <TouchableOpacity
                        style={styles.inlineEditCancelBtn}
                        onPress={() => setEditingMessageId(null)}
                      >
                        <Text style={styles.inlineEditCancelText}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.inlineEditSaveBtn}
                        onPress={() => handleSaveEdit(false)}
                      >
                        <Text style={styles.inlineEditSaveText}>Save</Text>
                      </TouchableOpacity>
                      {isUser && (
                        <TouchableOpacity
                          style={[styles.inlineEditSaveBtn, { backgroundColor: palette.accent }]}
                          onPress={() => handleSaveEdit(true)}
                        >
                          <RotateCcw size={13} color="#000" style={{ marginRight: 4 }} />
                          <Text style={[styles.inlineEditSaveText, { color: '#000' }]}>
                            Save & Regenerate
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              }

              const canHorizontalSwipe =
                !isUser &&
                !isStreaming &&
                ((isLastAssistant && idx > 0) || (idx === 0 && messages.length === 1 && allGreetings.length > 1));

              if (chatStyle === 'novel') {
                const isSpeakingThis = ttsState.isSpeaking && ttsState.currentMessageId === msg.id;
                return (
                  <View key={msg.id}>
                    {isLastAssistant && renderInspectorDrawer(msg, liveThought)}
                    <Animated.View
                      {...(canHorizontalSwipe ? replySwipeResponder.panHandlers : {})}
                      style={canHorizontalSwipe ? { transform: [{ translateX: swipeSlideAnim }] } : undefined}
                    >
                      <TouchableOpacity
                        style={[styles.novelRow, isSelected && styles.novelRowSelected]}
                        onPress={() => {
                          configureSkinLayoutAnimation(skin.animation, 'collapsible');
                          setSelectedMessageId(isSelected ? null : msg.id);
                        }}
                        activeOpacity={0.9}
                      >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          {(() => {
                            const speakerAvatar = isUser
                              ? (persona?.avatar || persona?.avatarUrl)
                              : character.avatar;
                            if (speakerAvatar) {
                              return (
                                <TouchableOpacity
                                  onPress={() => setLightboxImageUrl(speakerAvatar)}
                                  activeOpacity={0.85}
                                  accessibilityLabel="View profile photo"
                                >
                                  <Image source={{ uri: speakerAvatar }} style={styles.novelAvatar} />
                                </TouchableOpacity>
                              );
                            }
                            return (
                              <View style={styles.novelAvatarFallback}>
                                <Text style={styles.novelAvatarFallbackText}>
                                  {((isUser ? persona?.name : chatCharName) || '?').charAt(0).toUpperCase()}
                                </Text>
                              </View>
                            );
                          })()}
                          <Text style={[styles.novelSpeaker, { marginBottom: 0 }]}>
                            {isUser ? persona.name : chatCharName}
                          </Text>
                        </View>
                        {!isUser && (
                          <TouchableOpacity
                            style={styles.miniVoiceBtn}
                            onPress={() => ttsService.speak(msg.content, msg.id)}
                          >
                            {isSpeakingThis ? (
                              <Square size={13} color={palette.accent} />
                            ) : (
                              <Volume2 size={13} color="rgba(255, 255, 255, 0.4)" />
                            )}
                          </TouchableOpacity>
                        )}
                      </View>

                      {isStreamingLast && textStreamingEnabled ? (
                        <StreamingMessageBody
                          messageId={msg.id}
                          isStreamingTarget
                          isUser={isUser}
                          isNovel
                          formatKey={formatVersionKey}
                          waitingTextStyle={[styles.novelBotText, { color: 'rgba(226, 232, 240, 0.55)', fontStyle: 'italic' }]}
                          renderParagraph={stableRenderParagraph}
                          onStreamGrowth={handleStreamGrowth}
                        />
                      ) : isWaitingPlaceholder ? (
                        <Text style={[styles.novelBotText, { color: 'rgba(226, 232, 240, 0.55)', fontStyle: 'italic' }]}>
                          Writing...
                        </Text>
                      ) : (
                        renderMessageContent(displayContent, isUser, true)
                      )}

                      {isLocalAnimating && (
                        <TouchableOpacity
                          style={[styles.bubbleActionBtn, { alignSelf: 'flex-start', marginTop: 6, backgroundColor: 'rgba(255,255,255,0.08)' }]}
                          onPress={() => setLocalReveal(null)}
                          activeOpacity={0.8}
                        >
                          <Text style={[styles.bubbleActionText, { color: palette.accent }]}>
                            Show all (Provider finished)
                          </Text>
                        </TouchableOpacity>
                      )}

                      {isSpeakingThis && (
                        <View style={styles.ttsPillActive}>
                          <Volume2 size={11} color="#000" style={{ marginRight: 4 }} />
                          <Text style={styles.ttsPillText}>
                            Voice Playing {ttsState.totalChunks > 1 ? `(${ttsState.currentChunk}/${ttsState.totalChunks})` : ''}
                          </Text>
                        </View>
                      )}

                      {/* Inline Alternate Greeting Switcher (< 1 / N >) on opening turn */}
                      {idx === 0 && messages.length === 1 && allGreetings.length > 1 && !isStreaming && (
                        <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                          <TouchableOpacity
                            style={styles.bubbleActionBtn}
                            onPress={() => handleStepGreeting(-1)}
                            activeOpacity={0.8}
                          >
                            <ChevronLeft size={14} color={palette.accent} />
                          </TouchableOpacity>
                          <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '600' }}>
                            {greetingIndex + 1} / {allGreetings.length}
                          </Text>
                          <TouchableOpacity
                            style={styles.bubbleActionBtn}
                            onPress={() => handleStepGreeting(1)}
                            activeOpacity={0.8}
                          >
                            <ChevronRight size={14} color={palette.accent} />
                          </TouchableOpacity>
                        </View>
                      )}

                      {/* Always-visible quick < 1 / N > Alternatives & Continue bar on the latest assistant reply */}
                      {isLastAssistant && !isStreaming && !isSelected && idx > 0 && (
                        <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                          {(() => {
                            const swipes = msg.swipes && msg.swipes.length > 0 ? msg.swipes : [msg.content];
                            const curIdx = typeof msg.swipeIndex === 'number' ? msg.swipeIndex : swipes.length - 1;
                            return (
                              <>
                                <TouchableOpacity
                                  style={[styles.bubbleActionBtn, curIdx <= 0 && { opacity: 0.4 }]}
                                  onPress={() => handleSwipeAlternative(-1)}
                                  disabled={curIdx <= 0}
                                  activeOpacity={0.8}
                                >
                                  <ChevronLeft size={14} color={palette.accent} />
                                </TouchableOpacity>
                                <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '600' }}>
                                  {curIdx + 1} / {swipes.length}
                                </Text>
                                <TouchableOpacity
                                  style={styles.bubbleActionBtn}
                                  onPress={() => handleSwipeAlternative(1)}
                                  activeOpacity={0.8}
                                >
                                  <ChevronRight size={14} color={palette.accent} />
                                </TouchableOpacity>
                              </>
                            );
                          })()}
                        </View>
                      )}

                      {/* Action Bar on Tap */}
                      <AnimatedCollapsible expanded={isSelected} slideOffset={-6}>
                        <View style={styles.bubbleActionRow}>
                          <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleCopyMessage(msg)}>
                            <Copy size={13} color={palette.accent} style={{ marginRight: 4 }} />
                            <Text style={styles.bubbleActionText}>
                              {copiedId === msg.id ? 'Copied!' : t('chat.copy')}
                            </Text>
                          </TouchableOpacity>
                          {Boolean(activeConversationId) && (
                            <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleBranchFromMessage(msg)}>
                              <GitBranch size={13} color={palette.accent} style={{ marginRight: 4 }} />
                              <Text style={styles.bubbleActionText}>{t('chat.branch')}</Text>
                            </TouchableOpacity>
                          )}
                          {isUser ? (
                            <>
                              <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleStartEdit(msg)}>
                                <Edit2 size={13} color={contrast.textPrimary} style={{ marginRight: 4 }} />
                                <Text style={styles.bubbleActionText}>{t('chat.edit')}</Text>
                              </TouchableOpacity>
                              <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleRegenerate(idx)}>
                                <RotateCcw size={13} color={palette.accent} style={{ marginRight: 4 }} />
                                <Text style={styles.bubbleActionText}>{t('chat.regenerate')}</Text>
                              </TouchableOpacity>
                            </>
                          ) : (
                            <>
                              <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleStartEdit(msg)}>
                                <Edit2 size={13} color={contrast.textPrimary} style={{ marginRight: 4 }} />
                                <Text style={styles.bubbleActionText}>{t('chat.edit')}</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.bubbleActionBtn}
                                onPress={() => ttsService.speak(msg.content, msg.id)}
                              >
                                {isSpeakingThis ? (
                                  <>
                                    <Square size={13} color={palette.accent} style={{ marginRight: 4 }} />
                                    <Text style={[styles.bubbleActionText, { color: palette.accent }]}>Stop Voice</Text>
                                  </>
                                ) : (
                                  <>
                                    <Volume2 size={13} color={palette.accent} style={{ marginRight: 4 }} />
                                    <Text style={styles.bubbleActionText}>{t('chat.voice')}</Text>
                                  </>
                                )}
                              </TouchableOpacity>
                              <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleRegenerate(idx)}>
                                <RotateCcw size={13} color={contrast.textPrimary} style={{ marginRight: 4 }} />
                                <Text style={styles.bubbleActionText}>{t('chat.regenerate')}</Text>
                              </TouchableOpacity>
                              {isLastAssistant && (
                                <TouchableOpacity style={styles.bubbleActionBtn} onPress={handleContinue}>
                                  <Play size={13} color={palette.accent} style={{ marginRight: 4 }} />
                                  <Text style={styles.bubbleActionText}>{t('chat.continue')}</Text>
                                </TouchableOpacity>
                              )}
                            </>
                          )}
                          <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handlePinMessageToMemory(msg)}>
                            <Bookmark size={13} color={palette.accent} style={{ marginRight: 4 }} />
                            <Text style={[styles.bubbleActionText, { color: palette.accent }]}>Pin</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleDeleteMessage(msg.id)}>
                            <Trash2 size={13} color="#FF6B6B" style={{ marginRight: 4 }} />
                            <Text style={[styles.bubbleActionText, { color: '#FF6B6B' }]}>{t('chat.delete')}</Text>
                          </TouchableOpacity>
                        </View>
                      </AnimatedCollapsible>
                    </TouchableOpacity>
                    </Animated.View>
                  </View>
                );
              }

              const isSpeakingThis = ttsState.isSpeaking && ttsState.currentMessageId === msg.id;

              return (
                <View key={msg.id}>
                  {isLastAssistant && (
                    <View
                      style={[
                        styles.bubbleRow,
                        isUser ? styles.bubbleRowUser : styles.bubbleRowBot,
                        { marginBottom: 4 },
                      ]}
                    >
                      {!isUser && <View style={{ width: 32, marginRight: 8 }} />}
                      <View style={{ maxWidth: '82%' }}>
                        {renderInspectorDrawer(msg, liveThought)}
                      </View>
                    </View>
                  )}
                  <Animated.View
                    {...(canHorizontalSwipe ? replySwipeResponder.panHandlers : {})}
                    style={[
                      styles.bubbleRow,
                      isUser ? styles.bubbleRowUser : styles.bubbleRowBot,
                      canHorizontalSwipe ? { transform: [{ translateX: swipeSlideAnim }] } : undefined,
                    ]}
                  >
                    {!isUser && (
                      <TouchableOpacity
                        onPress={() => character.avatar && setLightboxImageUrl(character.avatar)}
                        activeOpacity={0.85}
                        accessibilityLabel="View character photo"
                      >
                        <Image source={{ uri: character.avatar }} style={styles.bubbleAvatar} />
                      </TouchableOpacity>
                    )}
                    <View style={{ maxWidth: '82%' }}>
                      <TouchableOpacity
                        style={[
                          styles.bubbleContainer,
                          isUser ? styles.bubbleUser : styles.bubbleBot,
                          getBubbleSurfaceStyle(palette, skin, isUser),
                          isSelected && styles.bubbleSelected,
                        ]}
                      onPress={() => {
                        configureSkinLayoutAnimation(skin.animation, 'collapsible');
                        setSelectedMessageId(isSelected ? null : msg.id);
                      }}
                      activeOpacity={0.9}
                    >
                      {isStreamingLast && textStreamingEnabled ? (
                        <StreamingMessageBody
                          messageId={msg.id}
                          isStreamingTarget
                          isUser={isUser}
                          isNovel={false}
                          formatKey={formatVersionKey}
                          waitingTextStyle={[styles.bubbleBotText, { color: 'rgba(226, 232, 240, 0.55)', fontStyle: 'italic' }]}
                          renderParagraph={stableRenderParagraph}
                          onStreamGrowth={handleStreamGrowth}
                        />
                      ) : isWaitingPlaceholder ? (
                        <Text style={[styles.bubbleBotText, { color: 'rgba(226, 232, 240, 0.55)', fontStyle: 'italic' }]}>
                          Writing...
                        </Text>
                      ) : (
                        renderMessageContent(displayContent, isUser, false)
                      )}

                      {isLocalAnimating && (
                        <TouchableOpacity
                          style={[styles.bubbleActionBtn, { alignSelf: 'flex-start', marginTop: 6, backgroundColor: 'rgba(255,255,255,0.08)' }]}
                          onPress={() => setLocalReveal(null)}
                          activeOpacity={0.8}
                        >
                          <Text style={[styles.bubbleActionText, { color: palette.accent }]}>
                            Show all (Provider finished)
                          </Text>
                        </TouchableOpacity>
                      )}

                      {!isUser && (
                        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 4 }}>
                          <TouchableOpacity
                            style={styles.miniVoiceBtn}
                            onPress={() => ttsService.speak(msg.content, msg.id)}
                          >
                            {isSpeakingThis ? (
                              <Square size={12} color={palette.accent} />
                            ) : (
                              <Volume2 size={12} color="rgba(255, 255, 255, 0.35)" />
                            )}
                          </TouchableOpacity>
                        </View>
                      )}
                    </TouchableOpacity>

                    {isSpeakingThis && (
                      <View style={styles.ttsPillActive}>
                        <Volume2 size={11} color="#000" style={{ marginRight: 4 }} />
                        <Text style={styles.ttsPillText}>
                          Voice Playing {ttsState.totalChunks > 1 ? `(${ttsState.currentChunk}/${ttsState.totalChunks})` : ''}
                        </Text>
                      </View>
                    )}

                    {/* Inline Alternate Greeting Switcher (< 1 / N >) on opening bubble */}
                    {idx === 0 && messages.length === 1 && allGreetings.length > 1 && !isStreaming && (
                      <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
                        <TouchableOpacity
                          style={styles.bubbleActionBtn}
                          onPress={() => handleStepGreeting(-1)}
                          activeOpacity={0.8}
                        >
                          <ChevronLeft size={14} color={palette.accent} />
                        </TouchableOpacity>
                        <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '600' }}>
                          {greetingIndex + 1} / {allGreetings.length}
                        </Text>
                        <TouchableOpacity
                          style={styles.bubbleActionBtn}
                          onPress={() => handleStepGreeting(1)}
                          activeOpacity={0.8}
                        >
                          <ChevronRight size={14} color={palette.accent} />
                        </TouchableOpacity>
                      </View>
                    )}

                    {/* Always-visible quick < 1 / N > Alternatives & Continue bar on the latest assistant bubble */}
                    {isLastAssistant && !isStreaming && !isSelected && idx > 0 && (
                      <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
                        {(() => {
                          const swipes = msg.swipes && msg.swipes.length > 0 ? msg.swipes : [msg.content];
                          const curIdx = typeof msg.swipeIndex === 'number' ? msg.swipeIndex : swipes.length - 1;
                          return (
                            <>
                              <TouchableOpacity
                                style={[styles.bubbleActionBtn, curIdx <= 0 && { opacity: 0.4 }]}
                                onPress={() => handleSwipeAlternative(-1)}
                                disabled={curIdx <= 0}
                                activeOpacity={0.8}
                              >
                                <ChevronLeft size={14} color={palette.accent} />
                              </TouchableOpacity>
                              <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '600' }}>
                                {curIdx + 1} / {swipes.length}
                              </Text>
                              <TouchableOpacity
                                style={styles.bubbleActionBtn}
                                onPress={() => handleSwipeAlternative(1)}
                                activeOpacity={0.8}
                              >
                                <ChevronRight size={14} color={palette.accent} />
                              </TouchableOpacity>
                            </>
                          );
                        })()}
                      </View>
                    )}

                    {/* Action Bar on Tap */}
                    <AnimatedCollapsible
                      expanded={isSelected}
                      slideOffset={-6}
                      style={isUser ? { alignSelf: 'flex-end' } : { alignSelf: 'flex-start' }}
                    >
                      <View style={[styles.bubbleActionRow, isUser ? { alignSelf: 'flex-end' } : { alignSelf: 'flex-start' }]}>
                        <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleCopyMessage(msg)}>
                          <Copy size={13} color={palette.accent} style={{ marginRight: 4 }} />
                          <Text style={styles.bubbleActionText}>
                            {copiedId === msg.id ? 'Copied!' : t('chat.copy')}
                          </Text>
                        </TouchableOpacity>
                        {Boolean(activeConversationId) && (
                          <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleBranchFromMessage(msg)}>
                            <GitBranch size={13} color={palette.accent} style={{ marginRight: 4 }} />
                            <Text style={styles.bubbleActionText}>{t('chat.branch')}</Text>
                          </TouchableOpacity>
                        )}
                        {isUser ? (
                          <>
                            <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleStartEdit(msg)}>
                              <Edit2 size={13} color={contrast.textPrimary} style={{ marginRight: 4 }} />
                              <Text style={styles.bubbleActionText}>{t('chat.edit')}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleRegenerate(idx)}>
                              <RotateCcw size={13} color={palette.accent} style={{ marginRight: 4 }} />
                              <Text style={styles.bubbleActionText}>{t('chat.regenerate')}</Text>
                            </TouchableOpacity>
                          </>
                        ) : (
                          <>
                            <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleStartEdit(msg)}>
                              <Edit2 size={13} color={contrast.textPrimary} style={{ marginRight: 4 }} />
                              <Text style={styles.bubbleActionText}>{t('chat.edit')}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.bubbleActionBtn}
                              onPress={() => ttsService.speak(msg.content, msg.id)}
                            >
                              {isSpeakingThis ? (
                                <>
                                  <Square size={13} color={palette.accent} style={{ marginRight: 4 }} />
                                  <Text style={[styles.bubbleActionText, { color: palette.accent }]}>Stop Voice</Text>
                                </>
                              ) : (
                                <>
                                  <Volume2 size={13} color={palette.accent} style={{ marginRight: 4 }} />
                                  <Text style={styles.bubbleActionText}>{t('chat.voice')}</Text>
                                </>
                              )}
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleRegenerate(idx)}>
                              <RotateCcw size={13} color={contrast.textPrimary} style={{ marginRight: 4 }} />
                              <Text style={styles.bubbleActionText}>{t('chat.regenerate')}</Text>
                            </TouchableOpacity>
                            {isLastAssistant && (
                              <TouchableOpacity style={styles.bubbleActionBtn} onPress={handleContinue}>
                                <Play size={13} color={palette.accent} style={{ marginRight: 4 }} />
                                <Text style={styles.bubbleActionText}>{t('chat.continue')}</Text>
                              </TouchableOpacity>
                            )}
                          </>
                        )}
                        <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handlePinMessageToMemory(msg)}>
                          <Bookmark size={13} color={palette.accent} style={{ marginRight: 4 }} />
                          <Text style={[styles.bubbleActionText, { color: palette.accent }]}>Pin</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.bubbleActionBtn} onPress={() => handleDeleteMessage(msg.id)}>
                          <Trash2 size={13} color="#FF6B6B" style={{ marginRight: 4 }} />
                          <Text style={[styles.bubbleActionText, { color: '#FF6B6B' }]}>{t('chat.delete')}</Text>
                        </TouchableOpacity>
                      </View>
                    </AnimatedCollapsible>
                  </View>
                  </Animated.View>
                </View>
              );
            };

            return (
              <MemoizedMessageRow
                idx={idx}
                msg={msg}
                isSelected={isSelected}
                isEditing={isEditing}
                editingText={isEditing ? editText : ''}
                isLastAssistant={isLastAssistant}
                isStreamingLast={isStreamingLast}
                localRevealWords={localRevealWords}
                isInspectorExpanded={isInspectorExpanded}
                isTtsSpeakingThis={isTtsSpeakingThis}
                isCopiedThis={isCopiedThis}
                chatStyle={chatStyle}
                chatFontSize={chatFontSize}
                chatFontFamily={chatFontFamily}
                enableWallpaper={appearance.enableWallpaper}
                accentColor={palette.accent}
                skinId={skin.id}
                syntaxColors={syntaxColors}
                activeConversationId={activeConversationId || ''}
                isOpeningGreeting={isOpeningGreeting}
                greetingIndex={greetingIndex}
                greetingsCount={isOpeningGreeting ? allGreetings.length : 0}
                chatCharName={chatCharName}
                personaName={persona.name}
                render={renderInner}
              />
            );
          };

          const messageListElement = (
            <View style={{ flex: 1 }}>
              <Animated.View style={{ flex: 1, opacity: chatListOpacity }}>
                <FlatList
                ref={scrollViewRef}
                data={visibleMessages}
                extraData={`${chatCharName}|${persona.name}`}
                keyExtractor={item => item.id}
                renderItem={renderMessageRowItem}
                scrollEnabled={!isNekoGrabbed && !isInspectorScrolling}
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={[
                  styles.scrollContent,
                  isIosGlass && {
                    paddingTop: hasScenarioSubHeader || hasGreetingSubHeader ? 132 : 88,
                    paddingBottom: 148,
                  },
                  isJanitor && {
                    paddingTop: hasScenarioSubHeader || hasGreetingSubHeader ? 124 : 78,
                    paddingBottom: 132,
                  },
                ]}
                initialNumToRender={10}
                maxToRenderPerBatch={8}
                windowSize={7}
                removeClippedSubviews={Platform.OS === 'android'}
                maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
                scrollEventThrottle={32}
                onScrollBeginDrag={() => {
                  userDraggingRef.current = true;
                }}
                onScrollEndDrag={() => {
                  userDraggingRef.current = false;
                }}
                onMomentumScrollEnd={() => {
                  userDraggingRef.current = false;
                }}
                onScroll={e => {
                  const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
                  const prevY = lastListScrollYRef.current;
                  lastListScrollYRef.current = contentOffset.y;
                  const distFromBottom = contentSize.height - layoutMeasurement.height - contentOffset.y;
                  if (userDraggingRef.current && contentOffset.y < prevY - 4) {
                    isNearBottomRef.current = false;
                  } else {
                    isNearBottomRef.current = distFromBottom <= 80;
                  }
                  const nextShow = distFromBottom > 140;
                  setShowScrollBottom(prev => (prev === nextShow ? prev : nextShow));
                }}
                onContentSizeChange={() => {
                  const grewMessages = messages.length > prevMsgCountRef.current;
                  prevMsgCountRef.current = messages.length;
                  if (!initialScrollSettledRef.current) {
                    if (visibleMessages.length > 0) {
                      initialScrollSettledRef.current = true;
                      isNearBottomRef.current = true;
                      scrollViewRef.current?.scrollToEnd({ animated: false });
                      requestAnimationFrame(() => {
                        scrollViewRef.current?.scrollToEnd({ animated: false });
                        Animated.timing(chatListOpacity, {
                          toValue: 1,
                          duration: 180,
                          easing: Easing.out(Easing.cubic),
                          useNativeDriver: true,
                        }).start();
                      });
                    } else {
                      chatListOpacity.setValue(1);
                    }
                    return;
                  }
                  if (autoScrollEnabled && isNearBottomRef.current && !userDraggingRef.current && (isStreaming || grewMessages)) {
                    scrollViewRef.current?.scrollToEnd({ animated: false });
                  }
                }}
                ListHeaderComponent={
                  messages.length > visibleMessageCount ? (
                    <TouchableOpacity
                      onPress={() => setVisibleMessageCount(c => c + 12)}
                      activeOpacity={0.8}
                      style={{
                        alignSelf: 'center',
                        marginVertical: 10,
                        paddingHorizontal: 14,
                        paddingVertical: 8,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: 'rgba(255,255,255,0.14)',
                        backgroundColor: getSurfaceBg(palette, skin),
                      }}
                    >
                      <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '700' }}>
                        Tap to see earlier messages ({messages.length - visibleMessageCount} above)
                      </Text>
                    </TouchableOpacity>
                  ) : undefined
                }
                ListFooterComponent={
                  isStreaming && !fidgetOpen ? (
                    <View style={{ padding: 14, alignItems: 'center' }}>
                      <NekoPulseLoader size={30} />
                    </View>
                  ) : undefined
                }
              />
              </Animated.View>
              {isAnonymousChat && isAnonBusy && (
                <View
                  pointerEvents="none"
                  style={[
                    StyleSheet.absoluteFill,
                    {
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                  ]}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      paddingHorizontal: 16,
                      paddingVertical: 10,
                      borderRadius: 999,
                      backgroundColor: contrast.surfaceSubtle,
                      borderWidth: 1,
                      borderColor: `rgba(${palette.accentRgb}, 0.4)`,
                    }}
                  >
                    <ActivityIndicator size="small" color={palette.accent} />
                    <Text style={{ color: contrast.textPrimary, fontSize: 12.5, fontWeight: '700' }}>
                      Finding new partner...
                    </Text>
                  </View>
                </View>
              )}
            </View>
          );

          const bottomInner = (
            <>
              {/* Animated Quick Scroll-to-Bottom Button */}
              <Animated.View
                pointerEvents={showScrollBottom ? 'auto' : 'none'}
                style={[
                  styles.scrollBottomFabWrap,
                  {
                    opacity: scrollBottomAnim,
                    transform: [
                      {
                        scale: scrollBottomAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.8, 1],
                        }),
                      },
                      {
                        translateY: scrollBottomAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [12, 0],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <TouchableOpacity
                  style={[
                    styles.scrollBottomFab,
                    {
                      backgroundColor:
                        isIosGlass && !contrast.isLight
                          ? 'rgba(20, 22, 32, 0.56)'
                          : isM3
                            ? getM3TonalContainer(palette, 'highest')
                            : getSurfaceBg(palette, skin),
                      borderColor:
                        isIosGlass && !contrast.isLight
                          ? 'rgba(255, 255, 255, 0.28)'
                          : isM3
                            ? 'transparent'
                            : skin.surfaceOverrides?.cardBorderColor || `rgba(${palette.accentRgb}, 0.45)`,
                      ...(isM3
                        ? {
                          width: 44,
                          height: 44,
                          borderRadius: 14,
                          borderWidth: 0,
                          elevation: 6,
                        }
                        : null),
                      ...(isNekoBento
                        ? {
                          borderRadius: 14,
                          borderBottomWidth: 3,
                          borderBottomColor: `rgba(${palette.accentRgb}, 0.55)`,
                        }
                        : null),
                      ...(isIosGlass
                        ? {
                          borderTopColor: 'rgba(255, 255, 255, 0.56)',
                          elevation: 10,
                        }
                        : null),
                    },
                  ]}
                  onPress={() => {
                    isNearBottomRef.current = true;
                    setShowScrollBottom(false);
                    scrollViewRef.current?.scrollToEnd({ animated: true });
                    setTimeout(() => {
                      scrollViewRef.current?.scrollToEnd({ animated: false });
                    }, 140);
                  }}
                  activeOpacity={0.85}
                  accessibilityLabel="Scroll to latest message"
                >
                  <ChevronDown size={18} color={palette.accent} />
                </TouchableOpacity>
              </Animated.View>

              {/* Animated Refining / Write-for-Me Indicator */}
              {isRefining && (
                <View
                  style={[
                    styles.refiningBanner,
                    {
                      backgroundColor: getSurfaceBg(palette, skin),
                      borderColor: `rgba(${palette.accentRgb}, 0.35)`,
                    },
                  ]}
                >
                  <NekoPulseLoader
                    size={24}
                    label={refineMode === 'write' ? 'Writing roleplay draft for you...' : 'Polishing your draft...'}
                  />
                </View>
              )}

              {/* Refine / AI Writing Coach Preview Card */}
              {refinePreview && (
                <View style={[styles.refineCard, { borderColor: `rgba(${palette.accentRgb}, 0.4)` }]}>
                  <View style={styles.refineHeader}>
                    <Sparkles size={14} color={palette.accent} style={{ marginRight: 6 }} />
                    <Text style={[styles.refineTitle, { color: palette.accent }]}>
                      {refineMode === 'write' ? 'Written by AI Coach' : 'Polished by AI Coach'}
                    </Text>
                  </View>
                  <Text style={styles.refineBody}>{`"${refinePreview}"`}</Text>
                  <View style={styles.refineActionRow}>
                    <TouchableOpacity
                      style={[styles.refineActionUse, { backgroundColor: palette.accent }]}
                      onPress={() => {
                        composerRef.current?.setText(refinePreview);
                        setRefinePreview(null);
                      }}
                    >
                      <Check size={14} color="#000" style={{ marginRight: 4 }} />
                      <Text style={styles.refineActionUseText}>Use this</Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.refineActionDiscard} onPress={() => setRefinePreview(null)}>
                      <X size={14} color={colors.textSecondary} style={{ marginRight: 4 }} />
                      <Text style={styles.refineActionDiscardText}>Discard</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* Bottom Composer Area */}
              {fidgetOpen && (() => {
                const lastMsg = messages[messages.length - 1];
                const rawLast = (lastMsg?.content || '').trim();
                const lastTrimmed = stripThinkTags(rawLast);
                const isPlaceholderActive =
                  isStreaming &&
                  lastMsg?.role === 'assistant' &&
                  (lastTrimmed === '...' || lastTrimmed === '');
                const isWaitingNow = isPlaceholderActive || isContinuingWait;
                const isTypingNow = !isWaitingNow && isStreaming;

                let liveThought = lastMsg?.thought || '';
                const unclosedThink = rawLast.match(/<(?:think|thought|reasoning)>([\s\S]*)$/i);
                const closedThink = rawLast.match(/<(?:think|thought|reasoning)>([\s\S]*?)<\/(?:think|thought|reasoning)>/i);
                if (closedThink && closedThink[1]) {
                  liveThought = closedThink[1].trim();
                } else if (unclosedThink && unclosedThink[1]) {
                  liveThought = unclosedThink[1].trim();
                }

                return (
                  <InlineWaitFidget
                    charName={chatCharName}
                    isWaiting={isWaitingNow}
                    isTypingReply={isTypingNow}
                    liveThought={liveThought}
                    score={fidgetScore}
                    streak={fidgetStreak}
                    onScoreChange={handleFidgetScoreChange}
                    onReset={handleFidgetReset}
                    onClose={() => setFidgetOpen(false)}
                  />
                );
              })()}
              {(() => {
                if (isStreaming || !config) return null;
                let latestAssistant: ChatMessage | null = null;
                for (let i = messages.length - 1; i >= 0; i--) {
                  const m = messages[i];
                  if (m.role === 'assistant' && !m.isError) {
                    latestAssistant = m;
                    break;
                  }
                }
                if (
                  !latestAssistant ||
                  latestAssistant.id === dismissedRefusalMsgId ||
                  !isModelRefusalText(stripThinkTags(latestAssistant.content || ''))
                ) {
                  return null;
                }
                const targetMsgId = latestAssistant.id;
                return (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginHorizontal: 12,
                      marginBottom: 6,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 12,
                      backgroundColor: palette.bgSurface,
                      borderWidth: 1,
                      borderColor: 'rgba(245, 158, 11, 0.38)',
                      gap: 8,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                      <AlertTriangle size={14} color="#F59E0B" />
                      <Text style={{ color: '#CBD5E1', fontSize: 12, flex: 1 }} numberOfLines={2}>
                        Model refused this reply. Mark NSFW unsupported for {config.model}?
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => {
                        setDismissedRefusalMsgId(targetMsgId);
                        recordManualCapabilityResult({
                          config,
                          categoryId: 'nsfw',
                          modelStatus: 'unsupported',
                          providerStatus: 'supported',
                          notes: 'Detected refusal in live chat',
                        }).catch(() => { });
                      }}
                      activeOpacity={0.75}
                      style={{
                        backgroundColor: 'rgba(245, 158, 11, 0.16)',
                        borderColor: 'rgba(245, 158, 11, 0.45)',
                        borderWidth: 1,
                        borderRadius: 8,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                      }}
                    >
                      <Text style={{ color: '#F59E0B', fontSize: 11, fontWeight: '700' }}>
                        Mark NSFW
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setDismissedRefusalMsgId(targetMsgId)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <X size={16} color="#94A3B8" />
                    </TouchableOpacity>
                  </View>
                );
              })()}
              <ChatComposerBar
                ref={composerRef}
                persona={persona}
                blurTargetRef={useFloatingBlurChrome ? chatBlurTargetRef : undefined}
                isStreaming={isStreaming}
                isRefining={isRefining}
                refineMode={refineMode}
                fidgetOpen={fidgetOpen}
                activeImageProvider={activeImageProvider}
                castMembers={castMembers}
                castCandidate={castCandidate}
                onSend={stableOnSend}
                onStopStreaming={stableOnStopStreaming}
                onRefine={stableOnRefine}
                onOpenFidget={stableOnOpenFidget}
                onNekoGrabChange={setIsNekoGrabbed}
                onOpenSceneDepict={stableOnOpenSceneDepict}
                onOpenCastSheet={stableOnOpenCastSheet}
                onOpenPersonaModal={stableOnOpenPersonaModal}
                isAnonymousChat={isAnonymousChat}
                isAnonBusy={isAnonBusy}
                onAnonAddToMyChats={onAnonAddToMyChats}
                onAnonNewPartner={onAnonNewPartner}
                onAnonEndChat={() => onAnonEndChat?.(activeConversationId)}
              />
            </>
          );

          const bottomStackElement = useFloatingBlurChrome ? (
            <View
              pointerEvents="box-none"
              style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 25 }}
            >
              {bottomInner}
            </View>
          ) : (
            bottomInner
          );

          if (useFloatingBlurChrome) {
            return (
              <View style={{ flex: 1, position: 'relative' }}>
                <BlurTargetView ref={chatBlurTargetRef} style={StyleSheet.absoluteFill}>
                  {backgroundLayer}
                  {messageListElement}
                </BlurTargetView>
                {headerElement}
                {subHeaderElement}
                {bottomStackElement}
                {headerMenuElement}
              </View>
            );
          }

          return (
            <>
              {backgroundLayer}
              {headerElement}
              {headerMenuElement}
              {subHeaderElement}
              {messageListElement}
              {bottomStackElement}
            </>
          );
        })()}
      </KeyboardAvoidingView>

      {/* ================= MODAL: DYNAMIC CAST & SCENE ================= */}
      {castSheetMounted && (
      <BottomSheetModal
        visible={showCastSheet}
        onClose={() => {
          void handleSaveSceneLocationTime();
          setShowCastSheet(false);
        }}
      >
        <View style={styles.modalHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Users size={18} color={palette.accent} />
            <Text style={styles.modalTitle}>Dynamic Cast & Scene</Text>
          </View>
          <TouchableOpacity
            onPress={() => {
              void handleSaveSceneLocationTime();
              setShowCastSheet(false);
            }}
          >
            <X size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <BottomSheetScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
          {/* Scene Location & Time */}
          <View style={{ paddingHorizontal: 16, marginBottom: 14 }}>
            <Text style={{ color: '#94a3b8', fontSize: 11.5, fontWeight: '700', marginBottom: 6 }}>
              CURRENT SCENE (ANTI-TIMESKIP)
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                style={{
                  flex: 1,
                  backgroundColor: 'rgba(255,255,255,0.06)',
                  borderRadius: skin.inputRadius,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  color: '#FFFFFF',
                  fontSize: 13,
                }}
                value={castLocationDraft}
                onChangeText={setCastLocationDraft}
                onEndEditing={handleSaveSceneLocationTime}
                placeholder="Where? (e.g. Cafe, Library)"
                placeholderTextColor="#64748b"
              />
              <TextInput
                style={{
                  flex: 1,
                  backgroundColor: 'rgba(255,255,255,0.06)',
                  borderRadius: skin.inputRadius,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  color: '#FFFFFF',
                  fontSize: 13,
                }}
                value={castTimeDraft}
                onChangeText={setCastTimeDraft}
                onEndEditing={handleSaveSceneLocationTime}
                placeholder="When? (e.g. Afternoon)"
                placeholderTextColor="#64748b"
              />
            </View>
          </View>

          {/* Cast List */}
          <View style={{ paddingHorizontal: 16, gap: 10, marginBottom: 14 }}>
            <Text style={{ color: '#94a3b8', fontSize: 11.5, fontWeight: '700' }}>
              CAST IN THIS SESSION
            </Text>
            {(() => {
              const cardSuggestions = extractCastCandidatesFromCard({
                character,
                userName: persona.name || 'User',
                existingCast: castMembers,
              });
              if (cardSuggestions.length === 0) return null;
              return (
                <View style={{ gap: 6, marginBottom: 4 }}>
                  <Text style={{ color: '#64748b', fontSize: 11, fontWeight: '600' }}>
                    Detected from card — tap to add:
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {cardSuggestions.map(s => (
                      <TouchableOpacity
                        key={s.name}
                        onPress={() => {
                          setEditingCastId(null);
                          setCastDraftName(s.name);
                          setCastDraftCharacteristics(s.draftCharacteristics || '');
                        }}
                        activeOpacity={0.8}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 999,
                          borderWidth: 1,
                          borderColor: `rgba(${palette.accentRgb}, 0.38)`,
                          backgroundColor: `rgba(${palette.accentRgb}, 0.1)`,
                        }}
                      >
                        <Text style={{ color: palette.accent, fontSize: 11.5, fontWeight: '700' }}>
                          + {s.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              );
            })()}
            {castMembers.map(member => {
              const summary = getConfirmedCharacteristicsSummary(member);
              const presenceColor =
                member.presence === 'present'
                  ? '#34d399'
                  : member.presence === 'away'
                    ? '#f59e0b'
                    : '#94a3b8';
              return (
                <View
                  key={member.id}
                  style={[
                    getCardSurfaceStyle(palette, skin),
                    { padding: 12, gap: 6 },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ color: contrast.textPrimary, fontSize: 14.5, fontWeight: '700' }}>
                      {member.name} {member.isPrimary ? '(Primary)' : ''}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <TouchableOpacity
                        onPress={() => handleCycleCastPresence(member)}
                        style={{
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 999,
                          backgroundColor: contrast.surfaceSubtle,
                        }}
                      >
                        <Text style={{ color: presenceColor, fontSize: 11.5, fontWeight: '700' }}>
                          {member.presence.toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleToggleCastAi(member)}
                        style={{
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 999,
                          backgroundColor: member.aiControlled
                            ? `rgba(${palette.accentRgb}, 0.18)`
                            : contrast.surfaceSubtle,
                        }}
                      >
                        <Text
                          style={{
                            color: member.aiControlled ? contrast.accentText : contrast.textMuted,
                            fontSize: 11.5,
                            fontWeight: '700',
                          }}
                        >
                          {member.aiControlled ? 'AI ON' : 'AI OFF'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  <Text style={{ color: contrast.textSecondary, fontSize: 12.5, lineHeight: 17 }}>
                    {summary || (member.isPrimary ? 'Uses primary character card' : 'No characteristics added yet')}
                  </Text>

                  {!member.isPrimary && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 2 }}>
                      <TouchableOpacity
                        onPress={async () => {
                          const updated: DynamicCastMember = {
                            ...member,
                            singleTurnOnly: !member.singleTurnOnly,
                            updatedAt: Date.now(),
                          };
                          await storageService.saveCastMember(updated);
                          setCastMembers(prev => prev.map(m => (m.id === updated.id ? updated : m)));
                        }}
                      >
                        <Text style={{ color: member.singleTurnOnly ? '#38bdf8' : '#94a3b8', fontSize: 12, fontWeight: '700' }}>
                          {member.singleTurnOnly ? '1-Turn Only (Auto-Away)' : 'Persist in Scene'}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          setEditingCastId(member.id);
                          setCastDraftName(member.name);
                          setCastDraftCharacteristics(summary);
                          setCastDraftSingleTurnOnly(Boolean(member.singleTurnOnly));
                        }}
                      >
                        <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '700' }}>
                          Edit Name &amp; Characteristics
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={async () => {
                          if (!activeConversationId) return;
                          await storageService.deleteCastMember(activeConversationId, character.id, member.id);
                          setCastMembers(prev => prev.filter(m => m.id !== member.id));
                        }}
                      >
                        <Text style={{ color: '#f87171', fontSize: 12, fontWeight: '600' }}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })}
          </View>

          {/* Simple Add / Edit Cast Form (Just Name & Characteristics) */}
          <View style={{ paddingHorizontal: 16, paddingBottom: 18, gap: 8 }}>
            <Text style={{ color: contrast.textMuted, fontSize: 11.5, fontWeight: '700' }}>
              {editingCastId ? 'EDIT CAST CHARACTER' : 'ADD CHARACTER TO CAST'}
            </Text>
            <TextInput
              style={{
                backgroundColor: contrast.surfaceSubtle,
                borderRadius: skin.inputRadius,
                paddingHorizontal: 12,
                paddingVertical: 9,
                color: contrast.textPrimary,
                fontSize: 13.5,
              }}
              value={castDraftName}
              onChangeText={setCastDraftName}
              placeholder="Character Name (e.g. Clara)"
              placeholderTextColor={contrast.textMuted}
            />
            <BottomSheetGestureLock>
              <TextInput
                style={{
                  backgroundColor: contrast.surfaceSubtle,
                  borderRadius: skin.inputRadius,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  color: contrast.textPrimary,
                  fontSize: 13.5,
                  minHeight: 68,
                  textAlignVertical: 'top',
                }}
                multiline
                value={castDraftCharacteristics}
                onChangeText={setCastDraftCharacteristics}
                placeholder="Characteristics (e.g. Kind highschool friend from the library, older than me, helps with work...)"
                placeholderTextColor={contrast.textMuted}
              />
            </BottomSheetGestureLock>
            <TouchableOpacity
              onPress={() => setCastDraftSingleTurnOnly(prev => !prev)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: contrast.surfaceSubtle,
                borderRadius: skin.inputRadius,
                paddingHorizontal: 12,
                paddingVertical: 8,
              }}
            >
              <Text style={{ color: contrast.textSecondary, fontSize: 12, fontWeight: '600' }}>
                {castDraftSingleTurnOnly
                  ? 'Duration: 1-Turn Cameo (Auto-Away next turn)'
                  : 'Duration: Persist in Scene across turns'}
              </Text>
              <Text style={{ color: contrast.accentText, fontSize: 11.5, fontWeight: '700' }}>
                Toggle
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSaveCastDraft}
              activeOpacity={0.85}
              style={{
                backgroundColor: palette.accent,
                borderRadius: skin.buttonRadius,
                paddingVertical: 11,
                alignItems: 'center',
                marginTop: 2,
              }}
            >
              <Text style={{ color: contrast.onAccent, fontSize: 13.5, fontWeight: '800' }}>
                {editingCastId ? 'Save Character Changes' : 'Add to Cast'}
              </Text>
            </TouchableOpacity>
          </View>
        </BottomSheetScrollView>
      </BottomSheetModal>
      )}

      {/* ================= MODAL: MULTI-SESSION MANAGER ================= */}
      {sessionModalMounted && (
      <BottomSheetModal
        visible={showSessionModal}
        onClose={() => setShowSessionModal(false)}
      >
        <View style={styles.modalHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Layers size={18} color={palette.accent} />
            <Text style={styles.modalTitle}>Chat Sessions ({conversations.length})</Text>
          </View>
          <TouchableOpacity onPress={() => setShowSessionModal(false)}>
            <X size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <BottomSheetScrollView style={{ maxHeight: 340, marginVertical: 12 }}>
          {conversations.map((conv, idx) => {
            const isActive = conv.id === activeConversationId;
            return (
              <View
                key={conv.id}
                style={[styles.sessionItem, isActive && styles.sessionItemActive]}
              >
                <TouchableOpacity
                  style={{ flex: 1 }}
                  onPress={() => handleSwitchSession(conv)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.sessionTitle, isActive && { color: palette.accent }]}>
                    {conv.parentConversationId ? `↳ ${conv.title || conv.scenarioTitle || 'Branch'}` : (conv.scenarioTitle || `Session #${conversations.length - idx}`)}
                  </Text>
                  <Text style={styles.sessionMeta}>
                    {conv.parentConversationId ? 'Branched timeline • ' : ''}{conv.messages?.length || 0} messages • {new Date(conv.updatedAt).toLocaleDateString()}
                  </Text>
                </TouchableOpacity>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {isActive && <Check size={16} color={palette.accent} />}
                  <TouchableOpacity
                    style={styles.sessionTrashBtn}
                    onPress={async () => {
                      await storageService.deleteConversation(conv.id);
                      const updated = await storageService.getConversationsForCharacter(character.id);
                      setConversations(updated);
                      if (conv.id === activeConversationId) {
                        if (updated.length > 0) {
                          handleSwitchSession(updated[0]);
                        } else {
                          handleStartNewSession();
                        }
                      }
                    }}
                    activeOpacity={0.7}
                  >
                    <Trash2 size={15} color="#ef4444" />
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </BottomSheetScrollView>

        <TouchableOpacity
          style={styles.newSessionBtn}
          onPress={() => handleStartNewSession(currentScenario)}
        >
          <Plus size={16} color="#000" style={{ marginRight: 6 }} />
          <Text style={styles.newSessionBtnText}>Start New Session</Text>
        </TouchableOpacity>
      </BottomSheetModal>
      )}

      {/* ================= MODAL: SCENARIOS ================= */}
      {scenarioModalMounted && (
      <BottomSheetModal
        visible={showScenarioModal}
        onClose={() => setShowScenarioModal(false)}
      >
        <View style={styles.modalHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Play size={18} color={palette.accent} />
            <Text style={styles.modalTitle}>Choose Scenario</Text>
          </View>
          <TouchableOpacity onPress={() => setShowScenarioModal(false)}>
            <X size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <BottomSheetScrollView style={{ maxHeight: 360, marginVertical: 12 }}>
          {(character.scenarios || []).map(scen => {
            const isCurrent = scen.id === activeScenarioId;
            return (
              <TouchableOpacity
                key={scen.id}
                style={[styles.scenarioCard, isCurrent && styles.scenarioCardActive]}
                onPress={() => handleStartNewSession(scen)}
              >
                <Text style={[styles.scenarioCardTitle, isCurrent && { color: palette.accent }]}>
                  {scen.title}
                </Text>
                <Text style={styles.scenarioCardDesc} numberOfLines={3}>
                  {scen.description}
                </Text>
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 }}>
                  <Text style={styles.scenarioCardAction}>Start This Scenario ➔</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </BottomSheetScrollView>
      </BottomSheetModal>
      )}

      {/* ================= MODAL: SCENE DEPICTION ART ================= */}
      {imageModalMounted && (
      <BottomSheetModal
        visible={showImageModal}
        onClose={() => setShowImageModal(false)}
      >
        <View style={styles.modalHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <ImageIcon size={18} color={palette.accent} />
            <Text style={styles.modalTitle}>Depict Scene Art</Text>
          </View>
          <TouchableOpacity onPress={() => setShowImageModal(false)}>
            <X size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <BottomSheetScrollView style={{ maxHeight: 440, marginVertical: 10 }}>
          <Text style={styles.imageModalLabel}>Style Preset</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
            {IMAGE_STYLE_OPTIONS.map(opt => {
              const isSel = imageStyle === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.styleChip, isSel && styles.styleChipActive]}
                  onPress={() => {
                    setImageStyle(opt.id);
                    scenePromptEditedRef.current = false;
                    const prompt = buildInstantScenePrompt(opt.id);
                    setImagePrompt(prompt);
                  }}
                >
                  <Text style={[styles.styleChipText, isSel && styles.styleChipTextActive]}>
                    {opt.label.split(' ')[0]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <Text style={[styles.imageModalLabel, { marginBottom: 0 }]}>Visual Scene Prompt</Text>
            <TouchableOpacity
              onPress={() => handleAiDirectScenePrompt(imageStyle, true)}
              disabled={isDirectingScene}
              activeOpacity={0.8}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 999,
                backgroundColor: `rgba(${palette.accentRgb}, 0.14)`,
                borderWidth: isM3 ? 0 : 1,
                borderColor: `rgba(${palette.accentRgb}, 0.35)`,
              }}
            >
              {isDirectingScene ? (
                <ActivityIndicator size="small" color={palette.accent} />
              ) : (
                <Sparkles size={12} color={palette.accent} />
              )}
              <Text style={{ color: palette.accent, fontSize: 11, fontWeight: '700' }}>
                {isDirectingScene ? 'Directing scene...' : 'AI Rewrite (6 turns)'}
              </Text>
            </TouchableOpacity>
          </View>
          <BottomSheetGestureLock>
            <TextInput
              style={[styles.textInput, { minHeight: 70, textAlignVertical: 'top', marginBottom: 12 }]}
              value={imagePrompt}
              onChangeText={txt => {
                scenePromptEditedRef.current = true;
                setImagePrompt(txt);
              }}
              multiline
              placeholder="Describe scene visual details..."
              placeholderTextColor={colors.textMuted}
            />
          </BottomSheetGestureLock>

          {imageError && (
            <View style={styles.imageErrorBox}>
              <Text style={styles.imageErrorText}>{imageError}</Text>
            </View>
          )}

          {generatedImage && (
            <View style={styles.generatedImageContainer}>
              <Image
                source={{ uri: generatedImage.imageUrl }}
                style={styles.generatedImagePreview}
                resizeMode="cover"
                onError={() => {
                  setGeneratedImage(null);
                  setImageError('Generated image failed to load or decode. Try regenerating or check Settings → Scene Art.');
                }}
              />
              <Text style={styles.generatedPromptCaption} numberOfLines={2}>
                {generatedImage.prompt}
              </Text>
            </View>
          )}

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <TouchableOpacity
              style={[styles.generateArtBtn, isGeneratingImage && { opacity: 0.6 }]}
              onPress={handleGenerateSceneArt}
              disabled={isGeneratingImage || !imagePrompt.trim()}
            >
              {isGeneratingImage ? (
                <ActivityIndicator size="small" color="#000" />
              ) : (
                <>
                  <Sparkles size={16} color="#000" style={{ marginRight: 6 }} />
                  <Text style={styles.generateArtBtnText}>
                    {generatedImage ? 'Regenerate Art' : 'Generate Scene Art'}
                  </Text>
                </>
              )}
            </TouchableOpacity>

            {generatedImage && (
              <TouchableOpacity
                style={styles.insertArtBtn}
                onPress={handleInsertSceneImageToChat}
              >
                <Check size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.insertArtBtnText}>Insert</Text>
              </TouchableOpacity>
            )}
          </View>
        </BottomSheetScrollView>
      </BottomSheetModal>
      )}

      {/* ================= MODAL: QUICK PERSONA SWITCHER ================= */}
      {personaModalMounted && (
      <BottomSheetModal
        visible={showPersonaModal}
        onClose={() => setShowPersonaModal(false)}
      >
        <View style={styles.appearanceHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Smile size={18} color={contrast.accentText} />
            <Text style={styles.modalTitle}>Switch Persona</Text>
          </View>
          <TouchableOpacity onPress={() => setShowPersonaModal(false)}>
            <X size={20} color={contrast.textPrimary} />
          </TouchableOpacity>
        </View>

        <BottomSheetScrollView
          style={{ maxHeight: 420 }}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.personaSwitchGrid}
        >
          {(() => {
            const personaList =
              allPersonas.length > 0 ? allPersonas : personas.length > 0 ? personas : [persona];
            return personaList.map((p, idx) => {
              const isCur = p.id === persona.id;
              const isFirst = idx === 0;
              const isLast = idx === personaList.length - 1;
              const previewText = (p.personality || p.description || '').replace(/\s+/g, ' ').trim();
              const m3CornerStyle = isM3
                ? isCur
                  ? { borderRadius: 20 }
                  : personaList.length === 1
                    ? { borderRadius: 22 }
                    : isFirst
                      ? { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderBottomLeftRadius: 6, borderBottomRightRadius: 6 }
                      : isLast
                        ? { borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 22, borderBottomRightRadius: 22 }
                        : { borderRadius: 6 }
                : null;

              return (
                <TouchableOpacity
                  key={p.id}
                  style={[styles.personaSwitchCard, isCur && styles.personaSwitchCardActive, m3CornerStyle]}
                  onPress={async () => {
                    setSessionPersona(p);
                    setShowPersonaModal(false);
                    const targetConvId = activeConversationId || (await ensureActiveConversationId());
                    if (targetConvId) {
                      setConversations(prev =>
                        prev.map(c => (c.id === targetConvId ? { ...c, personaId: p.id } : c))
                      );
                      storageService
                        .getConversation(targetConvId)
                        .then(conv => (conv ? storageService.updateConversation({ ...conv, personaId: p.id }) : null))
                        .catch(() => { });
                    }
                  }}
                  activeOpacity={0.78}
                >
                  {p.avatar ? (
                    <Image
                      source={{ uri: p.avatar }}
                      style={[styles.personaSwitchAvatar, isCur && styles.personaSwitchAvatarActive]}
                    />
                  ) : (
                    <View style={[styles.personaSwitchAvatarPlaceholder, isCur && styles.personaSwitchAvatarActive]}>
                      <Text style={styles.personaSwitchInitial}>
                        {(p.name || '?').charAt(0).toUpperCase()}
                      </Text>
                    </View>
                  )}

                  <View style={{ flex: 1, justifyContent: 'center' }}>
                    <Text
                      style={[styles.personaSwitchName, isCur && styles.personaSwitchNameActive]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {p.name}
                    </Text>
                    <Text
                      style={[styles.personaSwitchBio, !previewText && styles.personaSwitchBioEmpty]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {previewText || 'No description'}
                    </Text>
                  </View>

                  <View style={styles.personaCheckSlot}>
                    {isCur &&
                      (isIosGlass ? (
                        <Check size={19} color={palette.accent} strokeWidth={2.6} />
                      ) : isJanitor ? (
                        <View style={styles.personaCheckBadge}>
                          <Check size={14} color={palette.accent} strokeWidth={2.8} />
                        </View>
                      ) : (
                        <View style={styles.personaCheckBadge}>
                          <Check size={14} color={palette.bgDark} strokeWidth={3} />
                        </View>
                      ))}
                  </View>
                </TouchableOpacity>
              );
            });
          })()}
        </BottomSheetScrollView>
      </BottomSheetModal>
      )}

      {/* ================= MODAL: FULL CHARACTER PROFILE CARD (Header Name Tap) ================= */}
      {characterCardModalMounted && (
      <BottomSheetModal
        visible={showCharacterCardModal}
        onClose={() => {
          setEditingCharName(false);
          setShowCharacterCardModal(false);
        }}
        showDragHandle={false}
        sheetStyle={{ paddingHorizontal: 0, paddingTop: 0, paddingBottom: 16 }}
      >
        {/* Header Banner */}
        <View style={styles.charProfileBannerBox}>
          <Image source={{ uri: character.avatar }} style={styles.charProfileBannerImg} resizeMode="cover" />
          <LinearGradient
            colors={['transparent', 'rgba(18, 22, 34, 0.65)', '#121622']}
            locations={[0, 0.5, 1]}
            style={StyleSheet.absoluteFill}
          />
          <TouchableOpacity
            style={styles.charProfileCloseBtn}
            onPress={() => {
              setEditingCharName(false);
              setShowCharacterCardModal(false);
            }}
            activeOpacity={0.8}
          >
            <X size={18} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.charProfileBadgeRow}>
            <View style={character.contentRating === 'NSFW' ? styles.nsfwBadge : styles.sfwBadge}>
              <Text style={styles.badgeText}>{character.contentRating === 'NSFW' ? '18+ NSFW' : 'SFW'}</Text>
            </View>
            {Boolean(character.totalTokens && character.totalTokens > 0) && (
              <View style={styles.tokenBadge}>
                <Coins size={11} color={palette.accent} style={{ marginRight: 3 }} />
                <Text style={styles.tokenText}>{character.totalTokens} tokens</Text>
              </View>
            )}
          </View>
        </View>

        <BottomSheetScrollView style={styles.charProfileBodyScroll} showsVerticalScrollIndicator={false}>
          <Text style={styles.charProfileName}>{character.name}</Text>
          <Text style={styles.charProfileTagline}>{character.subtitle || character.tagline || 'Roleplay Companion'}</Text>
          <Text style={styles.charProfileCreator}>Created by @{character.creator || 'community'}</Text>

          {/* Manual Chat Display Name Override */}
          <View style={styles.charNameOverrideCard}>
            <View style={styles.charNameOverrideHeader}>
              <Text style={styles.charNameOverrideLabel}>CHAT DISPLAY NAME</Text>
              <View style={styles.charNameOverrideBadge}>
                <Text style={styles.charNameOverrideBadgeText}>
                  {customChatNameOverride.trim() ? 'Custom' : 'Auto'}
                </Text>
              </View>
            </View>
            {editingCharName ? (
              <View style={styles.charNameOverrideRow}>
                <TextInput
                  style={styles.charNameOverrideInput}
                  value={charNameDraft}
                  onChangeText={setCharNameDraft}
                  placeholder={autoChatCharName}
                  placeholderTextColor="#64748b"
                  maxLength={40}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={() => handleSaveCustomCharName()}
                />
                <TouchableOpacity
                  style={styles.charNameOverrideBtnPrimary}
                  onPress={() => handleSaveCustomCharName()}
                  activeOpacity={0.8}
                >
                  <Check size={14} color={palette.bgDark} strokeWidth={2.8} />
                </TouchableOpacity>
                {Boolean(customChatNameOverride.trim()) && (
                  <TouchableOpacity
                    style={styles.charNameOverrideBtn}
                    onPress={() => handleSaveCustomCharName('')}
                    activeOpacity={0.8}
                    accessibilityLabel="Reset to auto name"
                  >
                    <RotateCcw size={13} color="#cbd5e1" />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.charNameOverrideBtn}
                  onPress={() => setEditingCharName(false)}
                  activeOpacity={0.8}
                >
                  <X size={14} color="#9ca3af" />
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.charNameOverrideRow}>
                <Text style={styles.charNameOverrideValue} numberOfLines={1}>
                  {chatCharName}
                </Text>
                <TouchableOpacity
                  style={styles.charNameOverrideBtn}
                  onPress={() => {
                    setCharNameDraft(chatCharName);
                    setEditingCharName(true);
                  }}
                  activeOpacity={0.8}
                >
                  <Edit2 size={12} color={palette.accent} />
                  <Text style={styles.charNameOverrideBtnText}>Rename</Text>
                </TouchableOpacity>
                {Boolean(customChatNameOverride.trim()) && (
                  <TouchableOpacity
                    style={styles.charNameOverrideBtn}
                    onPress={() => handleSaveCustomCharName('')}
                    activeOpacity={0.8}
                    accessibilityLabel="Reset to auto name"
                  >
                    <RotateCcw size={13} color="#9ca3af" />
                  </TouchableOpacity>
                )}
              </View>
            )}
            <Text style={styles.charNameOverrideHint}>
              Applies to header, chat bubbles, {'{{char}}'}, and AI prompts.
            </Text>
          </View>

          {/* Tag Chips */}
          <View style={styles.charProfileTagWrap}>
            {(character.tags || []).map((t, idx) => (
              <View key={idx} style={styles.charProfileTagChip}>
                <Text style={styles.charProfileTagText}>#{typeof t === 'string' ? t : (t as any).name}</Text>
              </View>
            ))}
          </View>

          {/* Personality / Lore */}
          <Text style={styles.charProfileSectionTitle}>PERSONALITY & LORE</Text>
          <RichHtmlRenderer
            content={applyChatMacros(character.description || character.personality || 'Ready for roleplay.')}
            baseColor={contrast.textPrimary}
            fontSize={13.5}
            lineHeight={21}
          />

          {/* Scenario Context */}
          {character.scenario ? (
            <>
              <Text style={[styles.charProfileSectionTitle, { marginTop: 14 }]}>SCENARIO</Text>
              <RichHtmlRenderer
                content={applyChatMacros(character.scenario)}
                baseColor={contrast.textPrimary}
                fontSize={13.5}
                lineHeight={21}
              />
            </>
          ) : null}

          {/* First Message Greeting */}
          {character.firstMessage ? (
            <>
              <Text style={[styles.charProfileSectionTitle, { marginTop: 14 }]}>OPENING GREETING</Text>
              <View style={styles.charProfileGreetingBox}>
                <RichHtmlRenderer
                  content={applyChatMacros(character.firstMessage)}
                  baseColor="rgba(255, 255, 255, 0.88)"
                  fontSize={13}
                  lineHeight={20}
                />
              </View>
            </>
          ) : null}
        </BottomSheetScrollView>
      </BottomSheetModal>
      )}

      {/* ================= MODAL: AVATAR / PROFILE PHOTO LIGHTBOX ================= */}
      {Boolean(lightboxImageUrl) && (
      <Modal
        visible={!!lightboxImageUrl}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxImageUrl(null)}
      >
        <TouchableOpacity
          style={styles.lightboxOverlay}
          activeOpacity={1}
          onPress={() => setLightboxImageUrl(null)}
        >
          <TouchableOpacity
            style={styles.lightboxCloseBtn}
            onPress={() => setLightboxImageUrl(null)}
            activeOpacity={0.85}
            accessibilityLabel="Close lightbox"
          >
            <X size={22} color="#FFFFFF" />
          </TouchableOpacity>
          {lightboxImageUrl ? (
            <Image
              source={{ uri: lightboxImageUrl }}
              style={styles.lightboxImage}
              resizeMode="contain"
            />
          ) : null}
        </TouchableOpacity>
      </Modal>
      )}

      {/* ================= MODAL: 3-DOT CHAT CONTROL (JanitorAI / SillyTavern Style) ================= */}
      {chatControlModalMounted && (
      <BottomSheetModal
        visible={showChatControlModal}
        onClose={() => setShowChatControlModal(false)}
        fullScreen
      >
        <View style={styles.appearanceHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <MoreHorizontal size={18} color={contrast.accentText} />
            <Text style={styles.modalTitle}>{t('chat.controlTitle')}</Text>
          </View>
          <TouchableOpacity onPress={() => setShowChatControlModal(false)}>
            <X size={20} color={contrast.textPrimary} />
          </TouchableOpacity>
        </View>

        {/* Sub-Tabs: [ ⚙️ Settings ] | [ 🧠 Memory ] | [ 🎨 Customize ] */}
        <View style={{ flexDirection: 'row', gap: 6, marginHorizontal: 20, marginBottom: 14, marginTop: 4 }}>
          {[
            { id: 'model', label: `⚙️ ${t('chat.settings')}` },
            { id: 'memory', label: `🧠 ${t('chat.memory')}` },
            { id: 'syntax', label: `🎨 ${t('chat.customize')}` },
          ].map(tb => (
            <TouchableOpacity
              key={tb.id}
              style={[
                styles.sliderPill,
                chatControlTab === tb.id && [styles.sliderPillActive, { borderColor: palette.accent, backgroundColor: `rgba(${palette.accentRgb}, 0.16)` }],
                { flex: 1, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
              ]}
              onPress={() => {
                setChatControlTab(tb.id as any);
                setSettingsSubView('main');
              }}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.sliderPillText,
                  chatControlTab === tb.id && [styles.sliderPillTextActive, { color: contrast.accentText }],
                  { fontSize: 11.5, fontWeight: '700' },
                ]}
              >
                {tb.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <BottomSheetScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 16 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View style={{ opacity: chatControlTabAnim }}>
            {/* TAB 2: Memory (Summary of this chat) */}
            {chatControlTab === 'memory' && (
              <View style={{ paddingHorizontal: 20 }}>
                <View style={styles.settingsBentoCard}>
                  <Text style={{ color: contrast.textPrimary, fontSize: 15, fontWeight: '700', marginBottom: 10 }}>
                    Summary of this chat
                  </Text>

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.settingsCardTitle}>Memory replaces old messages</Text>
                      <Text style={styles.settingsHelperText}>
                        When on, older messages covered by your saved Memory are left out of the prompt (always keeping the latest {RECENT_RAW_OVERLAP_TURNS} turns for flow). Off sends as many turns as fit your context limit.
                      </Text>
                    </View>
                    <NekoSwitch
                      value={memoryReplacesOld}
                      onValueChange={val => {
                        setMemoryReplacesOld(val);
                        persistChatSettings({ memoryReplacesOld: val });
                      }}
                    />
                  </View>

                  <View style={[styles.settingsHairline, { marginVertical: 12 }]} />

                  <Text style={[styles.settingsHelperText, { marginTop: 0, marginBottom: 6 }]}>
                    Enter a summary for your chat. This will be included into the prompt as long-term memory.
                  </Text>

                  {(() => {
                    const msgsSince =
                      lastCheckpointIndex >= 0
                        ? Math.max(0, messages.length - 1 - lastCheckpointIndex)
                        : messages.length;
                    const tokensSince = messages
                      .slice(lastCheckpointIndex >= 0 ? lastCheckpointIndex + 1 : 0)
                      .reduce((acc, m) => acc + Math.ceil((m.content?.length || 0) / 4), 0);
                    return (
                      <Text style={{ color: '#94a3b8', fontSize: 11.5, marginBottom: 10 }}>
                        {hasValidMemory(chatMemory)
                          ? `You have updated the chat summary around ~${msgsSince} messages (~${tokensSince} tokens) ago.`
                          : `No summary saved yet · ${messages.length} messages (~${tokensSince} tokens) in chat.`}
                      </Text>
                    );
                  })()}

                  <BottomSheetGestureLock>
                    <TextInput
                      style={[
                        styles.personaPersonalityInput,
                        {
                          minHeight: 165,
                          fontSize: 12.5,
                          lineHeight: 18,
                          marginBottom: 6,
                        },
                      ]}
                      value={chatMemory}
                      onChangeText={text => {
                        setChatMemory(text);
                        persistSessionMemory(activeConversationId, text);
                      }}
                      placeholder="Write or auto-generate key plot points, character states, and relationship notes..."
                      placeholderTextColor={contrast.textMuted}
                      multiline
                      numberOfLines={8}
                      textAlignVertical="top"
                    />
                  </BottomSheetGestureLock>

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <Text style={{ color: '#64748b', fontSize: 11.5 }}>
                      ~{Math.ceil(chatMemory.length / 4)} tokens
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        if (!chatMemory.trim()) return;
                        Clipboard.setStringAsync(chatMemory)
                          .then(() => {
                            setMemoryNoticeText('Copied summary to clipboard.');
                          })
                          .catch(() => {
                            Share.share({ message: chatMemory }).catch(() => { });
                          });
                      }}
                      hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}
                    >
                      <Text style={{ color: '#cbd5e1', fontSize: 12, fontWeight: '600' }}>Copy</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={{ gap: 8 }}>
                    <TouchableOpacity
                      style={{
                        paddingVertical: 10,
                        paddingHorizontal: 14,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: 'rgba(255,255,255,0.14)',
                        backgroundColor: 'rgba(255,255,255,0.04)',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                      }}
                      onPress={handleIncrementalCheckpoint}
                      disabled={isSummarizingMemory}
                      activeOpacity={0.8}
                    >
                      {isSummarizingMemory && <ActivityIndicator size="small" color={contrast.accentText} />}
                      <Text style={{ color: contrast.textPrimary, fontSize: 12.5, fontWeight: '600' }}>
                        Auto summary (since last updated)
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={{
                        paddingVertical: 10,
                        paddingHorizontal: 14,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: contrast.borderSubtle,
                        backgroundColor: contrast.surfaceSubtle,
                        alignItems: 'center',
                      }}
                      onPress={handleFullRescanMemory}
                      disabled={isSummarizingMemory}
                      activeOpacity={0.8}
                    >
                      <Text style={{ color: contrast.textPrimary, fontSize: 12.5, fontWeight: '600' }}>
                        Auto summary (as far as possible)
                      </Text>
                    </TouchableOpacity>

                    {developerMode && (
                      <TouchableOpacity
                        style={{
                          paddingVertical: 10,
                          paddingHorizontal: 14,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: `rgba(${palette.accentRgb}, 0.35)`,
                          backgroundColor: `rgba(${palette.accentRgb}, 0.10)`,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                        }}
                        onPress={() => {
                          setShowChatControlModal(false);
                          setDevInspectorTab('recall');
                          setShowDevInspector(true);
                        }}
                        activeOpacity={0.8}
                      >
                        <Terminal size={14} color={contrast.accentText} />
                        <Text style={{ color: contrast.accentText, fontSize: 12.5, fontWeight: '700' }}>
                          Inspect DB, Messages (1→N) & Recall Lab
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Per-chat Auto-Memory Switch & Customizable Interval */}
                  <View
                    style={{
                      marginTop: 14,
                      paddingTop: 12,
                      borderTopWidth: 1,
                      borderTopColor: contrast.borderSubtle,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: contrast.textPrimary, fontSize: 13, fontWeight: '700' }}>
                          Auto-Update Memory
                        </Text>
                        <Text style={{ color: contrast.textSecondary, fontSize: 11.5, marginTop: 2 }}>
                          {autoMemoryEnabled
                            ? `Runs every ${autoMemoryInterval} messages in this chat (recommended: 20)`
                            : 'Off for this chat — summarize manually above'}
                        </Text>
                      </View>
                      <NekoSwitch
                        value={autoMemoryEnabled}
                        onValueChange={val => {
                          setAutoMemoryEnabled(val);
                          persistChatSettings({ autoMemoryEnabled: val, autoMemoryInterval });
                        }}
                      />
                    </View>

                    {autoMemoryEnabled && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                        {[10, 20, 30, 50].map(step => {
                          const active = autoMemoryInterval === step;
                          return (
                            <TouchableOpacity
                              key={step}
                              onPress={() => {
                                setAutoMemoryInterval(step);
                                persistChatSettings({ autoMemoryInterval: step });
                              }}
                              style={{
                                paddingHorizontal: 10,
                                paddingVertical: 5,
                                borderRadius: 999,
                                borderWidth: 1,
                                borderColor: active ? palette.accent : contrast.borderSubtle,
                                backgroundColor: active ? `rgba(${palette.accentRgb}, 0.16)` : contrast.surfaceSubtle,
                              }}
                            >
                              <Text style={{ color: active ? contrast.accentText : contrast.textSecondary, fontSize: 11.5, fontWeight: '700' }}>
                                {step}{step === 20 ? ' (Rec)' : ''}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                        <TextInput
                          value={String(autoMemoryInterval)}
                          onChangeText={txt => {
                            const num = parseInt(txt.replace(/[^0-9]/g, ''), 10);
                            if (!isNaN(num) && num >= 4 && num <= 500) {
                              setAutoMemoryInterval(num);
                              persistChatSettings({ autoMemoryInterval: num });
                            } else if (txt === '') {
                              setAutoMemoryInterval(20);
                            }
                          }}
                          keyboardType="number-pad"
                          placeholder="20"
                          placeholderTextColor={contrast.textMuted}
                          style={{
                            width: 52,
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            borderRadius: 8,
                            borderWidth: 1,
                            borderColor: contrast.borderSubtle,
                            backgroundColor: contrast.surfaceSubtle,
                            color: contrast.textPrimary,
                            fontSize: 12,
                            textAlign: 'center',
                          }}
                        />
                      </View>
                    )}
                  </View>

                  {memoryNoticeText ? (
                    <Text
                      style={{
                        color: memoryNoticeText.startsWith('⚠️') ? '#f87171' : palette.accent,
                        fontSize: 11.5,
                        fontWeight: '600',
                        marginTop: 10,
                      }}
                    >
                      {memoryNoticeText}
                    </Text>
                  ) : null}
                </View>
              </View>
            )}

            {/* TAB 1 (Settings): Calm Bento Cards + Drill-Down Sub-Views */}
            {chatControlTab === 'model' && (
              <View style={{ paddingHorizontal: 20 }}>
                {/* ── MAIN SETTINGS VIEW (Image 1) ── */}
                {settingsSubView === 'main' && (
                  <View style={{ gap: 10 }}>
                    {/* Provider / Model Card */}
                    <View style={styles.settingsBentoCard}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <Text style={styles.settingsCardTitle}>Model</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                          <TouchableOpacity
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                            onPress={handleSyncDefaultModel}
                            disabled={loadingChatModels}
                          >
                            <Text style={{ color: contrast.textMuted, fontSize: 11.5, fontWeight: '600' }}>
                              Sync Default
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                            onPress={handleFetchChatModels}
                            disabled={loadingChatModels}
                          >
                            <RotateCw size={12} color={contrast.accentText} />
                            <Text style={{ color: contrast.accentText, fontSize: 11.5, fontWeight: '600' }}>
                              {loadingChatModels ? 'Refreshing...' : 'Refresh'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                      <ModelDropdown
                        selectedModel={chatModel}
                        defaultModelLabel={syncedDefaultModel || config?.model || 'Configured in Settings'}
                        options={(fetchedChatModels.length > 0
                          ? fetchedChatModels.map(m => ({ id: m.id, label: m.name || m.id }))
                          : ['gpt-4o', 'gpt-4o-mini', 'claude-3-5-sonnet', 'gemini-2.5-flash', 'deepseek-chat'].map(id => ({
                            id,
                            label: id,
                          }))
                        )}
                        onSelect={handleSelectModel}
                      />
                    </View>

                    {/* Response Length Segmented Toggle */}
                    <View style={styles.settingsBentoCard}>
                      <Text style={[styles.settingsCardTitle, { marginBottom: 8 }]}>Response length</Text>
                      <View
                        style={{
                          flexDirection: 'row',
                          backgroundColor: contrast.surfaceSubtle,
                          borderRadius: 12,
                          padding: 3,
                          borderWidth: 1,
                          borderColor: contrast.borderSubtle,
                        }}
                      >
                        {(['concise', 'balanced', 'detailed'] as const).map(len => {
                          const active = responseLength === len;
                          const label = len === 'concise' ? 'Concise' : len === 'balanced' ? 'Balanced' : 'Detailed';
                          return (
                            <TouchableOpacity
                              key={len}
                              style={{
                                flex: 1,
                                paddingVertical: 8,
                                borderRadius: 9,
                                alignItems: 'center',
                                backgroundColor: active ? `rgba(${palette.accentRgb}, 0.16)` : 'transparent',
                                borderWidth: active ? 1 : 0,
                                borderColor: active ? `rgba(${palette.accentRgb}, 0.45)` : 'transparent',
                              }}
                              onPress={() => {
                                setResponseLength(len);
                                persistChatSettings({ responseLength: len });
                              }}
                              activeOpacity={0.8}
                            >
                              <Text
                                style={{
                                  color: active ? palette.accent : '#94a3b8',
                                  fontSize: 12.5,
                                  fontWeight: active ? '700' : '600',
                                }}
                              >
                                {label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      <Text style={{ color: '#64748b', fontSize: 11, marginTop: 6 }}>
                        Concise: 1–2 paragraphs · Balanced: adaptive 2–4 paragraphs (chat-card friendly) · Detailed: 5–7 paragraphs
                      </Text>
                    </View>

                    {/* Token Stripper (Pre-Send Context Optimizer with Live Preview) */}
                    {(() => {
                      const preview = getTokenStripperPreview(tokenOptimizerLevel);
                      const levels: { id: TokenOptimizerLevel; label: string; tag?: string }[] = [
                        { id: 'off', label: 'Off' },
                        { id: 'easy', label: 'Easy', tag: 'RP Safe' },
                        { id: 'medium', label: 'Medium' },
                        { id: 'aggressive', label: 'Aggr.' },
                      ];
                      return (
                        <View style={styles.settingsBentoCard}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                            <Text style={styles.settingsCardTitle}>Token stripper</Text>
                            <View
                              style={{
                                paddingHorizontal: 8,
                                paddingVertical: 2,
                                borderRadius: Math.min(10, skin.pillRadius),
                                backgroundColor:
                                  tokenOptimizerLevel === 'off'
                                    ? 'rgba(148, 163, 184, 0.14)'
                                    : `rgba(${palette.accentRgb}, 0.16)`,
                                borderWidth: 1,
                                borderColor:
                                  tokenOptimizerLevel === 'off'
                                    ? 'rgba(148, 163, 184, 0.25)'
                                    : `rgba(${palette.accentRgb}, 0.4)`,
                              }}
                            >
                              <Text
                                style={{
                                  color: tokenOptimizerLevel === 'off' ? '#94a3b8' : palette.accent,
                                  fontSize: 10.5,
                                  fontWeight: '700',
                                }}
                              >
                                {preview.savingsBadge}
                              </Text>
                            </View>
                          </View>

                          {/* Scrollable Color-Coded Sample Preview */}
                          <View
                            style={[
                              {
                                backgroundColor: contrast.surfaceSubtle,
                                borderWidth: 1,
                                borderColor: skin.surfaceOverrides?.cardBorderColor || contrast.borderSubtle,
                                padding: 10,
                                marginBottom: 10,
                              },
                              getCardCornerRadiiStyle(skin, 16),
                            ]}
                          >
                            <BottomSheetGestureLock>
                              <ScrollView
                                nestedScrollEnabled
                                showsVerticalScrollIndicator
                                style={{ maxHeight: 122 }}
                              >
                                <Text style={{ fontSize: 11.5, lineHeight: 17 }}>
                                  {preview.segments.map((seg, segIdx) => (
                                    <Text
                                      key={segIdx}
                                      style={
                                        seg.state === 'stripped'
                                          ? {
                                            color: contrast.isLight ? '#DC2626' : 'rgba(248, 113, 113, 0.7)',
                                            textDecorationLine: 'line-through',
                                          }
                                          : seg.state === 'compressed'
                                            ? {
                                              color: contrast.isLight ? '#B45309' : 'rgba(251, 191, 36, 0.85)',
                                              fontStyle: 'italic',
                                            }
                                            : {
                                              color: contrast.textPrimary,
                                            }
                                      }
                                    >
                                      {seg.text}
                                    </Text>
                                  ))}
                                </Text>
                              </ScrollView>
                            </BottomSheetGestureLock>
                            <View style={{ flexDirection: 'row', gap: 12, marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: contrast.borderSubtle }}>
                              <Text style={{ color: contrast.textSecondary, fontSize: 10 }}>● Kept</Text>
                              <Text style={{ color: contrast.isLight ? '#DC2626' : 'rgba(248, 113, 113, 0.78)', fontSize: 10, textDecorationLine: 'line-through' }}>● Stripped</Text>
                              <Text style={{ color: contrast.isLight ? '#B45309' : 'rgba(251, 191, 36, 0.85)', fontSize: 10 }}>● Compressed</Text>
                            </View>
                          </View>

                          {/* 4-Step Slider Track */}
                          <View
                            style={{
                              flexDirection: 'row',
                              backgroundColor: contrast.surfaceSubtle,
                              borderRadius: 12,
                              padding: 3,
                              borderWidth: 1,
                              borderColor: contrast.borderSubtle,
                            }}
                          >
                            {levels.map(lvl => {
                              const active = tokenOptimizerLevel === lvl.id;
                              return (
                                <TouchableOpacity
                                  key={lvl.id}
                                  style={{
                                    flex: 1,
                                    paddingVertical: 7,
                                    borderRadius: 9,
                                    alignItems: 'center',
                                    backgroundColor: active ? `rgba(${palette.accentRgb}, 0.16)` : 'transparent',
                                    borderWidth: active ? 1 : 0,
                                    borderColor: active ? `rgba(${palette.accentRgb}, 0.45)` : 'transparent',
                                  }}
                                  onPress={() => {
                                    setTokenOptimizerLevel(lvl.id);
                                    persistChatSettings({ tokenOptimizer: lvl.id });
                                  }}
                                  activeOpacity={0.8}
                                >
                                  <Text
                                    style={{
                                      color: active ? palette.accent : '#94a3b8',
                                      fontSize: 11.5,
                                      fontWeight: active ? '700' : '600',
                                    }}
                                  >
                                    {lvl.label}
                                  </Text>
                                  {lvl.tag && (
                                    <Text style={{ color: active ? palette.accent : '#64748b', fontSize: 8.5, fontWeight: '700', marginTop: 1 }}>
                                      {lvl.tag}
                                    </Text>
                                  )}
                                </TouchableOpacity>
                              );
                            })}
                          </View>

                          {/* Recommendation & Memory Tip */}
                          <Text style={{ color: contrast.textPrimary, fontSize: 11.5, lineHeight: 16, marginTop: 8 }}>
                            {preview.recommendation}
                          </Text>
                          <View
                            style={{
                              marginTop: 8,
                              padding: 8,
                              borderRadius: 8,
                              backgroundColor: 'rgba(251, 191, 36, 0.10)',
                              borderWidth: 1,
                              borderColor: 'rgba(217, 119, 6, 0.30)',
                            }}
                          >
                            <Text style={{ color: contrast.isLight ? '#92400E' : '#fde68a', fontSize: 11, lineHeight: 15 }}>
                              {preview.memoryTip}
                            </Text>
                            {!autoMemoryEnabled && (
                              <TouchableOpacity
                                onPress={() => {
                                  setAutoMemoryEnabled(true);
                                  setAutoMemoryInterval(20);
                                  persistChatSettings({ autoMemoryEnabled: true, autoMemoryInterval: 20 });
                                }}
                                activeOpacity={0.8}
                                style={{
                                  alignSelf: 'flex-start',
                                  marginTop: 6,
                                  paddingHorizontal: 9,
                                  paddingVertical: 4,
                                  borderRadius: 7,
                                  backgroundColor: 'rgba(251, 191, 36, 0.18)',
                                  borderWidth: 1,
                                  borderColor: 'rgba(217, 119, 6, 0.45)',
                                }}
                              >
                                <Text style={{ color: contrast.isLight ? '#92400E' : '#fde68a', fontSize: 10.5, fontWeight: '700' }}>
                                  Enable Auto-Memory (every 20 msgs)
                                </Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        </View>
                      );
                    })()}

                    {/* Generation Controls Drill-Down Row */}
                    <TouchableOpacity
                      style={[styles.settingsBentoCard, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
                      onPress={() => setSettingsSubView('generation')}
                      activeOpacity={0.75}
                    >
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={styles.settingsCardTitle}>{t('chat.generationControls')}</Text>
                        <Text style={{ color: '#94a3b8', fontSize: 12, marginTop: 2 }}>
                          Creativity & reply length · Temp {chatTemperature.toFixed(1)} · Max {chatMaxTokens === 0 ? 'Unlimited' : chatMaxTokens}
                        </Text>
                      </View>
                      <ChevronRight size={17} color="#64748b" />
                    </TouchableOpacity>

                    {/* Instructions Bento Group */}
                    <View style={[styles.settingsBentoCard, { paddingVertical: 6 }]}>
                      <Text style={[styles.settingsCardTitle, { paddingTop: 6, paddingBottom: 6 }]}>{t('chat.instructions')}</Text>

                      <TouchableOpacity
                        style={styles.settingsDrillRow}
                        onPress={() => setSettingsSubView('custom_prompt')}
                        activeOpacity={0.75}
                      >
                        <View style={{ flex: 1, paddingRight: 10 }}>
                          <Text style={styles.settingsRowLabel}>{t('chat.customPrompt')}</Text>
                          <Text style={{ color: '#64748b', fontSize: 11, marginTop: 1 }}>
                            Extra rules or writing style for the AI
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '45%' }}>
                          <Text style={styles.settingsRowValue} numberOfLines={1}>
                            {promptPresets.find(p => p.id === activePresetId || (customPrompt.trim() && p.prompt.trim() === customPrompt.trim()))?.name ||
                              (customPrompt.trim() ? 'Custom' : 'None')}
                          </Text>
                          <ChevronRight size={15} color="#64748b" />
                        </View>
                      </TouchableOpacity>

                      <View style={styles.settingsHairline} />

                      <TouchableOpacity
                        style={styles.settingsDrillRow}
                        onPress={() => setShowAdvancedControls(prev => !prev)}
                        activeOpacity={0.75}
                      >
                        <View style={{ flex: 1, paddingRight: 10 }}>
                          <Text style={styles.settingsRowLabel}>Advanced controls</Text>
                          <Text style={{ color: '#64748b', fontSize: 11, marginTop: 1 }}>
                            Prefill, forbidden words & lorebooks
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          {(() => {
                            const activeParts: string[] = [];
                            if (prefillEnabled && prefillText.trim()) activeParts.push('Prefill On');
                            if (forbiddenWords.length > 0) activeParts.push(`${forbiddenWords.length} banned`);
                            if (attachedLorebookIds.length > 0) activeParts.push(`${attachedLorebookIds.length} lore`);
                            return (
                              <Text style={styles.settingsRowValue}>
                                {activeParts.length > 0 ? activeParts.join(' · ') : (showAdvancedControls ? 'Hide' : 'Show')}
                              </Text>
                            );
                          })()}
                          <AnimatedChevron
                            expanded={showAdvancedControls}
                            size={15}
                            color={showAdvancedControls ? palette.accent : '#64748b'}
                          />
                        </View>
                      </TouchableOpacity>

                      <AnimatedCollapsible expanded={showAdvancedControls}>
                        <View style={styles.settingsHairline} />

                        <TouchableOpacity
                          style={styles.settingsDrillRow}
                          onPress={() => setSettingsSubView('prefill')}
                          activeOpacity={0.75}
                        >
                          <View style={{ flex: 1, paddingRight: 10 }}>
                            <Text style={styles.settingsRowLabel}>{t('chat.prefill')}</Text>
                            <Text style={{ color: '#64748b', fontSize: 11, marginTop: 1 }}>
                              Force how the AI starts its next reply
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={styles.settingsRowValue}>
                              {prefillEnabled && prefillText.trim() ? 'On' : 'Off'}
                            </Text>
                            <ChevronRight size={15} color="#64748b" />
                          </View>
                        </TouchableOpacity>

                        <View style={styles.settingsHairline} />

                        <TouchableOpacity
                          style={styles.settingsDrillRow}
                          onPress={() => setSettingsSubView('forbidden_words')}
                          activeOpacity={0.75}
                        >
                          <View style={{ flex: 1, paddingRight: 10 }}>
                            <Text style={styles.settingsRowLabel}>{t('chat.forbiddenWords')}</Text>
                            <Text style={{ color: '#64748b', fontSize: 11, marginTop: 1 }}>
                              Words or clichés the AI must avoid
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={styles.settingsRowValue}>{forbiddenWords.length}/10</Text>
                            <ChevronRight size={15} color="#64748b" />
                          </View>
                        </TouchableOpacity>

                        <View style={styles.settingsHairline} />

                        <TouchableOpacity
                          style={styles.settingsDrillRow}
                          onPress={() => setSettingsSubView('lorebooks')}
                          activeOpacity={0.75}
                        >
                          <View style={{ flex: 1, paddingRight: 10 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                              <BookOpen size={15} color={palette.accent} />
                              <Text style={styles.settingsRowLabel}>Attached Lorebooks</Text>
                            </View>
                            <Text style={{ color: '#64748b', fontSize: 11, marginTop: 1 }}>
                              World info injected when keywords appear
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={styles.settingsRowValue}>
                              {attachedLorebookIds.length > 0 ? `${attachedLorebookIds.length} active` : 'Global only'}
                            </Text>
                            <ChevronRight size={15} color="#64748b" />
                          </View>
                        </TouchableOpacity>
                      </AnimatedCollapsible>
                    </View>
                  </View>
                )}

                {/* ── SUB-VIEW: GENERATION CONTROLS (Image 2) ── */}
                {settingsSubView === 'generation' && (
                  <View>
                    <TouchableOpacity
                      style={styles.settingsSubHeader}
                      onPress={() => setSettingsSubView('main')}
                      activeOpacity={0.75}
                    >
                      <ChevronLeft size={18} color="#f8fafc" />
                      <Text style={styles.settingsSubHeaderTitle}>{t('chat.generationControls')}</Text>
                    </TouchableOpacity>

                    <View style={styles.settingsBentoCard}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <Text style={styles.settingsCardTitle}>Temperature</Text>
                        <View style={styles.settingsValueBadge}>
                          <Text style={styles.settingsValueBadgeText}>{chatTemperature.toFixed(1)}</Text>
                        </View>
                      </View>
                      <SmoothSlider
                        value={Math.round(chatTemperature * 10)}
                        min={0}
                        max={20}
                        step={1}
                        onValueChange={val => handleSelectTemperature(Number((val / 10).toFixed(1)))}
                        minLabel="0.0 Focused"
                        maxLabel="2.0 Creative"
                      />
                      <Text style={styles.settingsHelperText}>
                        Controls how varied replies are. Lower is more focused; higher is more creative.
                      </Text>

                      <View style={[styles.settingsHairline, { marginVertical: 14 }]} />

                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <Text style={styles.settingsCardTitle}>Max tokens</Text>
                        <View style={styles.settingsValueBadge}>
                          <Text style={styles.settingsValueBadgeText}>{chatMaxTokens === 0 ? 'Unlimited' : chatMaxTokens}</Text>
                        </View>
                      </View>
                      <SmoothSlider
                        value={Math.min(chatMaxTokens, 32768)}
                        min={0}
                        max={32768}
                        step={256}
                        onValueChange={val => {
                          setChatMaxTokens(val);
                          persistChatSettings({ maxTokens: val });
                        }}
                        minLabel="0 Unlimited"
                        maxLabel="32K+"
                      />
                      <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, marginBottom: 8 }}>
                        {[
                          { val: 0, label: 'Unlimited' },
                          { val: 1024, label: '1K' },
                          { val: 4096, label: '4K' },
                          { val: 8192, label: '8K' },
                          { val: 15000, label: '15K' },
                        ].map(preset => (
                          <TouchableOpacity
                            key={preset.val}
                            onPress={() => {
                              setChatMaxTokens(preset.val);
                              persistChatSettings({ maxTokens: preset.val });
                            }}
                            style={{
                              flex: 1,
                              paddingVertical: 6,
                              borderRadius: 8,
                              alignItems: 'center',
                              borderWidth: 1,
                              borderColor: chatMaxTokens === preset.val ? palette.accent : 'rgba(255,255,255,0.1)',
                              backgroundColor:
                                chatMaxTokens === preset.val
                                  ? `rgba(${palette.accentRgb}, 0.14)`
                                  : 'rgba(255,255,255,0.03)',
                            }}
                          >
                            <Text
                              style={{
                                color: chatMaxTokens === preset.val ? palette.accent : '#cbd5e1',
                                fontSize: 11,
                                fontWeight: '700',
                              }}
                            >
                              {preset.label}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <TextInput
                        style={{
                          backgroundColor: 'rgba(15, 23, 42, 0.7)',
                          borderWidth: 1,
                          borderColor: 'rgba(255,255,255,0.12)',
                          borderRadius: 10,
                          paddingHorizontal: 12,
                          paddingVertical: 8,
                          color: '#f8fafc',
                          fontSize: 13,
                          marginBottom: 6,
                        }}
                        value={String(chatMaxTokens)}
                        onChangeText={v => {
                          const digits = v.replace(/\D/g, '');
                          const parsed = digits === '' ? 0 : parseInt(digits, 10);
                          setChatMaxTokens(parsed);
                          persistChatSettings({ maxTokens: parsed });
                        }}
                        keyboardType="number-pad"
                        placeholder="Custom max tokens (0 = Unlimited)"
                        placeholderTextColor="#64748b"
                      />
                      <Text style={styles.settingsHelperText}>
                        Enter any custom limit (no 15K cap) or 0 = Unlimited (omits client-side cap; provider limits remain authoritative).
                      </Text>

                      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 12 }}>
                        <TouchableOpacity
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4, paddingHorizontal: 8 }}
                          onPress={() => {
                            setChatTemperature(0.7);
                            setChatMaxTokens(4096);
                            persistChatSettings({ temperature: 0.7, maxTokens: 4096 });
                          }}
                        >
                          <RotateCcw size={13} color="#94a3b8" />
                          <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: '600' }}>Reset</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                )}

                {/* ── SUB-VIEW: CUSTOM PROMPT LIST (Image 3) ── */}
                {settingsSubView === 'custom_prompt' && (
                  <View>
                    <TouchableOpacity
                      style={styles.settingsSubHeader}
                      onPress={() => setSettingsSubView('main')}
                      activeOpacity={0.75}
                    >
                      <ChevronLeft size={18} color="#f8fafc" />
                      <Text style={styles.settingsSubHeaderTitle}>Custom prompt</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.settingsBentoCard,
                        {
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: 12,
                          borderColor: !customPrompt.trim() ? palette.accent : 'rgba(255,255,255,0.08)',
                          backgroundColor: !customPrompt.trim() ? `rgba(${palette.accentRgb}, 0.1)` : 'rgba(255,255,255,0.035)',
                        },
                      ]}
                      onPress={() => handleApplyCustomPrompt('', null)}
                      activeOpacity={0.8}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.settingsCardTitle}>None</Text>
                        <Text style={{ color: '#94a3b8', fontSize: 11.5, marginTop: 2 }}>
                          {"Use NekoChat's default instructions."}
                        </Text>
                      </View>
                      {!customPrompt.trim() && <Check size={16} color={palette.accent} />}
                    </TouchableOpacity>

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <Text style={{ color: '#94a3b8', fontSize: 12.5, fontWeight: '600' }}>Prompts</Text>
                      <TouchableOpacity
                        onPress={() => {
                          setEditingPresetId(null);
                          setNewPresetName('');
                          setNewPresetBody('');
                          setSettingsSubView('new_custom_prompt');
                        }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: contrast.borderSubtle,
                          backgroundColor: contrast.surfaceSubtle,
                        }}
                      >
                        <Plus size={13} color={contrast.textPrimary} />
                        <Text style={{ color: contrast.textPrimary, fontSize: 12, fontWeight: '600' }}>New</Text>
                      </TouchableOpacity>
                    </View>

                    {promptPresets.length > 0 && (
                      <View style={[styles.settingsBentoCard, { paddingVertical: 4, marginBottom: 10 }]}>
                        {promptPresets.map((preset, idx) => {
                          const isSelected = activePresetId === preset.id || customPrompt.trim() === preset.prompt.trim();
                          const estTokens = Math.max(1, Math.ceil(preset.prompt.length / 4));
                          const dateStr = new Date(preset.updatedAt).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          });
                          return (
                            <React.Fragment key={preset.id}>
                              {idx > 0 && <View style={styles.settingsHairline} />}
                              <TouchableOpacity
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  paddingVertical: 10,
                                  gap: 8,
                                }}
                                onPress={() => handleApplyCustomPrompt(preset.prompt, preset.id)}
                                activeOpacity={0.8}
                              >
                                <View style={{ flex: 1 }}>
                                  <Text style={{ color: contrast.textPrimary, fontSize: 13.5, fontWeight: '700' }} numberOfLines={1}>
                                    {preset.name}
                                  </Text>
                                  <Text style={{ color: contrast.textSecondary, fontSize: 11.5, marginTop: 2 }} numberOfLines={1}>
                                    {preset.prompt}
                                  </Text>
                                  <Text style={{ color: contrast.textMuted, fontSize: 10.5, marginTop: 2 }}>
                                    ~{estTokens} tokens · {dateStr}
                                  </Text>
                                </View>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                  {isSelected && <Check size={16} color={contrast.accentText} />}
                                  <TouchableOpacity
                                    onPress={() => {
                                      setEditingPresetId(preset.id);
                                      setNewPresetName(preset.name);
                                      setNewPresetBody(preset.prompt);
                                      setSettingsSubView('new_custom_prompt');
                                    }}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    accessibilityLabel="Edit prompt"
                                  >
                                    <Edit2 size={14} color={contrast.textSecondary} />
                                  </TouchableOpacity>
                                  <TouchableOpacity
                                    onPress={() => handleDeletePreset(preset.id)}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    accessibilityLabel="Delete prompt"
                                  >
                                    <Trash2 size={14} color={contrast.textMuted} />
                                  </TouchableOpacity>
                                </View>
                              </TouchableOpacity>
                            </React.Fragment>
                          );
                        })}
                      </View>
                    )}

                    <Text style={styles.settingsHelperText}>
                      Your top-level system prompt for each reply. Sent before persona, scenario, and memory. Use {'{{char}}'} / {'{{user}}'} for names.
                    </Text>
                  </View>
                )}

                {/* ── SUB-VIEW: NEW / EDIT CUSTOM PROMPT (Image 4) ── */}
                {settingsSubView === 'new_custom_prompt' && (
                  <View>
                    <TouchableOpacity
                      style={styles.settingsSubHeader}
                      onPress={() => {
                        setEditingPresetId(null);
                        setSettingsSubView('custom_prompt');
                      }}
                      activeOpacity={0.75}
                    >
                      <ChevronLeft size={18} color={contrast.textPrimary} />
                      <Text style={styles.settingsSubHeaderTitle}>
                        {editingPresetId ? 'Edit custom prompt' : 'New custom prompt'}
                      </Text>
                    </TouchableOpacity>

                    <Text style={{ color: contrast.textPrimary, fontSize: 12.5, fontWeight: '600', marginBottom: 6 }}>Name</Text>
                    <TextInput
                      style={[styles.personaNameInput, { marginBottom: 12 }]}
                      value={newPresetName}
                      onChangeText={setNewPresetName}
                      placeholder="Name this prompt"
                      placeholderTextColor={contrast.textMuted}
                    />

                    <Text style={{ color: contrast.textPrimary, fontSize: 12.5, fontWeight: '600', marginBottom: 6 }}>Custom prompt</Text>
                    <BottomSheetGestureLock>
                      <TextInput
                        style={[styles.personaPersonalityInput, { minHeight: 150, marginBottom: 10 }]}
                        value={newPresetBody}
                        onChangeText={setNewPresetBody}
                        placeholder="Write the instructions the model should follow..."
                        placeholderTextColor={contrast.textMuted}
                        multiline
                        textAlignVertical="top"
                      />
                    </BottomSheetGestureLock>

                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ color: contrast.textMuted, fontSize: 11.5 }}>
                        ~{Math.ceil(newPresetBody.length / 4)} tokens
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity
                          style={{
                            paddingHorizontal: 14,
                            paddingVertical: 8,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: contrast.borderSubtle,
                          }}
                          onPress={() => {
                            setEditingPresetId(null);
                            setSettingsSubView('custom_prompt');
                          }}
                        >
                          <Text style={{ color: contrast.textSecondary, fontSize: 12.5, fontWeight: '600' }}>Cancel</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={{
                            paddingHorizontal: 16,
                            paddingVertical: 8,
                            borderRadius: 10,
                            backgroundColor:
                              newPresetName.trim() && newPresetBody.trim() ? palette.accent : contrast.surfaceSubtle,
                          }}
                          onPress={async () => {
                            await handleSaveNewPreset();
                            setSettingsSubView('custom_prompt');
                          }}
                          disabled={!newPresetName.trim() || !newPresetBody.trim()}
                        >
                          <Text
                            style={{
                              color:
                                newPresetName.trim() && newPresetBody.trim()
                                  ? contrast.onAccent
                                  : contrast.textMuted,
                              fontSize: 12.5,
                              fontWeight: '700',
                            }}
                          >
                            {editingPresetId ? 'Update' : 'Save'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                )}

                {/* ── SUB-VIEW: ATTACHED LOREBOOKS ── */}
                {settingsSubView === 'lorebooks' && (
                  <View>
                    <TouchableOpacity
                      style={styles.settingsSubHeader}
                      onPress={() => setSettingsSubView('main')}
                      activeOpacity={0.75}
                    >
                      <ChevronLeft size={18} color="#f8fafc" />
                      <Text style={styles.settingsSubHeaderTitle}>Attached Lorebooks</Text>
                    </TouchableOpacity>

                    <View style={[styles.settingsBentoCard, { marginBottom: 10 }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <Text style={{ color: '#94a3b8', fontSize: 12, flex: 1, lineHeight: 17 }}>
                          Attach any Codex Lorebook to {character.name} — works with JanitorAI, Chub.ai, and custom cards.
                        </Text>
                        <TouchableOpacity
                          onPress={() => setHelpLorebookVisible(true)}
                          activeOpacity={0.8}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 4,
                            paddingHorizontal: 9,
                            paddingVertical: 6,
                            borderRadius: 9,
                            borderWidth: 1,
                            borderColor: `rgba(${palette.accentRgb}, 0.35)`,
                            backgroundColor: `rgba(${palette.accentRgb}, 0.1)`,
                          }}
                        >
                          <HelpCircle size={13} color={palette.accent} />
                          <Text style={{ color: palette.accent, fontSize: 11.5, fontWeight: '700' }}>
                            What is a Lorebook?
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>

                    {lorebooks.length === 0 ? (
                      <View style={styles.settingsBentoCard}>
                        <Text style={{ color: contrast.textPrimary, fontSize: 13, fontWeight: '600', marginBottom: 4 }}>
                          No Lorebooks Created Yet
                        </Text>
                        <Text style={{ color: contrast.textMuted, fontSize: 12, lineHeight: 17 }}>
                          Create or import a Lorebook in Studio → Codex, then come back here to attach it to any character.
                        </Text>
                      </View>
                    ) : (
                      <View style={[styles.settingsBentoCard, { paddingVertical: 6 }]}>
                        {lorebooks.map((lb, idx) => {
                          const active = attachedLorebookIds.includes(lb.id);
                          return (
                            <React.Fragment key={lb.id}>
                              {idx > 0 && <View style={styles.settingsHairline} />}
                              <View
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  paddingVertical: 10,
                                  gap: 10,
                                }}
                              >
                                <View style={{ flex: 1 }}>
                                  <Text style={{ color: contrast.textPrimary, fontSize: 13.5, fontWeight: '700' }}>
                                    {lb.title}
                                  </Text>
                                  <Text style={{ color: contrast.textSecondary, fontSize: 11.5, marginTop: 2 }} numberOfLines={1}>
                                    {lb.entries.length} entries · {lb.description || 'Keyword-triggered lore'}
                                  </Text>
                                </View>
                                <NekoSwitch
                                  value={active}
                                  onValueChange={val => {
                                    const next = val
                                      ? Array.from(new Set([...attachedLorebookIds, lb.id]))
                                      : attachedLorebookIds.filter(id => id !== lb.id);
                                    setAttachedLorebookIds(next);
                                    persistChatSettings({ attachedLorebookIds: next });
                                  }}
                                />
                              </View>
                            </React.Fragment>
                          );
                        })}
                      </View>
                    )}
                  </View>
                )}

                {/* ── SUB-VIEW: PREFILL (Image 5) ── */}
                {settingsSubView === 'prefill' && (
                  <View>
                    <TouchableOpacity
                      style={styles.settingsSubHeader}
                      onPress={() => setSettingsSubView('main')}
                      activeOpacity={0.75}
                    >
                      <ChevronLeft size={18} color="#f8fafc" />
                      <Text style={styles.settingsSubHeaderTitle}>Prefill</Text>
                    </TouchableOpacity>

                    <View style={styles.settingsBentoCard}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <Text style={styles.settingsCardTitle}>Enable response prefill</Text>
                        <NekoSwitch
                          value={prefillEnabled}
                          onValueChange={val => {
                            setPrefillEnabled(val);
                            persistChatSettings({ prefillEnabled: val });
                          }}
                        />
                      </View>

                      <View style={[styles.settingsHairline, { marginBottom: 12 }]} />

                      <Text style={{ color: '#cbd5e1', fontSize: 12, fontWeight: '600', marginBottom: 6 }}>Prefill</Text>
                      <BottomSheetGestureLock>
                        <TextInput
                          style={[styles.personaPersonalityInput, { minHeight: 110, marginBottom: 10 }]}
                          value={prefillText}
                          onChangeText={txt => {
                            setPrefillText(txt);
                            persistChatSettings({ prefillText: txt });
                          }}
                          placeholder="Start the assistant's response with..."
                          placeholderTextColor={contrast.textMuted}
                          multiline
                          textAlignVertical="top"
                        />
                      </BottomSheetGestureLock>

                      <Text style={styles.settingsHelperText}>
                        {"Puts words in the AI's mouth: your text is slipped in as the start of its reply, right after your latest message, and it continues in that voice and format. Applies to every reply while on."}
                      </Text>
                    </View>
                  </View>
                )}

                {/* ── SUB-VIEW: FORBIDDEN WORDS (Image 6) ── */}
                {settingsSubView === 'forbidden_words' && (
                  <View>
                    <TouchableOpacity
                      style={styles.settingsSubHeader}
                      onPress={() => setSettingsSubView('main')}
                      activeOpacity={0.75}
                    >
                      <ChevronLeft size={18} color={contrast.textPrimary} />
                      <Text style={styles.settingsSubHeaderTitle}>Forbidden words</Text>
                    </TouchableOpacity>

                    <View style={styles.settingsBentoCard}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                        <Text style={styles.settingsCardTitle}>Forbidden words</Text>
                        <Text style={{ color: contrast.textMuted, fontSize: 12.5, fontWeight: '600' }}>{forbiddenWords.length}/10</Text>
                      </View>

                      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                        <TextInput
                          style={[styles.personaNameInput, { flex: 1, marginBottom: 0 }]}
                          value={forbiddenWordInput}
                          onChangeText={setForbiddenWordInput}
                          onSubmitEditing={handleAddForbiddenWord}
                          returnKeyType="done"
                          placeholder="Type a word and press Enter..."
                          placeholderTextColor={contrast.textMuted}
                          editable={forbiddenWords.length < 10}
                        />
                        {forbiddenWordInput.trim().length > 0 && (
                          <TouchableOpacity
                            style={{
                              paddingHorizontal: 14,
                              borderRadius: 10,
                              backgroundColor: palette.accent,
                              justifyContent: 'center',
                            }}
                            onPress={handleAddForbiddenWord}
                          >
                            <Text style={{ color: contrast.onAccent, fontSize: 12, fontWeight: '700' }}>Add</Text>
                          </TouchableOpacity>
                        )}
                      </View>

                      {forbiddenWords.length > 0 && (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                          {forbiddenWords.map(word => (
                            <TouchableOpacity
                              key={word}
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 5,
                                paddingHorizontal: 10,
                                paddingVertical: 5,
                                borderRadius: 999,
                                backgroundColor: `rgba(${palette.accentRgb}, 0.14)`,
                                borderWidth: 1,
                                borderColor: `rgba(${palette.accentRgb}, 0.35)`,
                              }}
                              onPress={() => handleRemoveForbiddenWord(word)}
                              activeOpacity={0.75}
                            >
                              <Text style={{ color: '#f8fafc', fontSize: 12 }}>{word}</Text>
                              <X size={12} color="#94a3b8" />
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}

                      <Text style={styles.settingsHelperText}>
                        Sent as a note with your latest message telling the AI to avoid these words and phrases. It steers strongly but is best-effort — not a hard filter.
                      </Text>
                    </View>
                  </View>
                )}
              </View>
            )}

            {/* TAB 3 (Customize): Options, Background Image & Text Settings */}
            {chatControlTab === 'syntax' && (
              <View style={{ paddingHorizontal: 20, gap: 12 }}>
                {/* ── CARD 1: OPTIONS ── */}
                <View style={styles.settingsBentoCard}>
                  <Text style={{ color: contrast.textPrimary, fontSize: 15, fontWeight: '700', marginBottom: 10 }}>
                    {t('chat.options')}
                  </Text>

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.settingsCardTitle}>{t('chat.autoscroll')}</Text>
                      <Text style={styles.settingsHelperText}>
                        {"When off, the chat won't follow replies as they're being generated."}
                      </Text>
                    </View>
                    <NekoSwitch
                      value={autoScrollEnabled}
                      onValueChange={val => {
                        setAutoScrollEnabled(val);
                        persistCustomizePrefs({ autoScrollEnabled: val });
                      }}
                    />
                  </View>

                  <View style={[styles.settingsHairline, { marginVertical: 12 }]} />

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.settingsCardTitle}>{t('chat.textStreaming')}</Text>
                      <Text style={styles.settingsHelperText}>
                        Determines if text comes all at once or bit-by-bit. Turning this off may improve performance.
                      </Text>
                    </View>
                    <NekoSwitch
                      value={textStreamingEnabled}
                      onValueChange={val => {
                        setTextStreamingEnabled(val);
                        persistCustomizePrefs({ textStreamingEnabled: val });
                      }}
                    />
                  </View>

                  {(lastStreamMode === 'non-stream-fallback' || lastStreamMode === 'sse-single-burst') && (
                    <View
                      style={{
                        marginTop: 10,
                        padding: 10,
                        borderRadius: 10,
                        backgroundColor: 'rgba(245, 158, 11, 0.12)',
                        borderWidth: 1,
                        borderColor: 'rgba(245, 158, 11, 0.35)',
                      }}
                    >
                      <Text style={{ color: '#fbbf24', fontSize: 11.5, lineHeight: 16 }}>
                        ⚠️ Your active provider/model sent a buffered reply instead of live streaming ({lastStreamMode}).
                      </Text>
                    </View>
                  )}

                  {textStreamingEnabled && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 12 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.settingsCardTitle}>Animate non-streamed replies</Text>
                        <Text style={styles.settingsHelperText}>
                          Visual-only typing reveal when a provider buffers its reply. Includes a Show All button so you never wait twice.
                        </Text>
                      </View>
                      <NekoSwitch
                        value={animateNonStreamed}
                        onValueChange={val => {
                          setAnimateNonStreamed(val);
                          persistCustomizePrefs({ animateNonStreamed: val });
                        }}
                      />
                    </View>
                  )}

                  <View style={[styles.settingsHairline, { marginVertical: 12 }]} />

                  <Text style={[styles.settingsCardTitle, { marginBottom: 8 }]}>{t('chat.readingLayout')}</Text>
                  <View
                    style={{
                      flexDirection: 'row',
                      backgroundColor: 'rgba(255,255,255,0.04)',
                      borderRadius: 12,
                      padding: 3,
                      borderWidth: 1,
                      borderColor: 'rgba(255,255,255,0.07)',
                    }}
                  >
                    {(['bubble', 'novel'] as const).map(mode => {
                      const active = chatStyle === mode;
                      return (
                        <TouchableOpacity
                          key={mode}
                          style={{
                            flex: 1,
                            paddingVertical: 8,
                            borderRadius: 9,
                            alignItems: 'center',
                            backgroundColor: active ? `rgba(${palette.accentRgb}, 0.16)` : 'transparent',
                            borderWidth: active ? 1 : 0,
                            borderColor: active ? `rgba(${palette.accentRgb}, 0.45)` : 'transparent',
                          }}
                          onPress={() => {
                            setChatStyle(mode);
                            AsyncStorage.setItem('@nekochat:chat_style', mode);
                          }}
                          activeOpacity={0.8}
                        >
                          <Text
                            style={{
                              color: active ? palette.accent : '#94a3b8',
                              fontSize: 12.5,
                              fontWeight: active ? '700' : '600',
                            }}
                          >
                            {mode === 'bubble' ? t('chat.chatBubbles') : t('chat.novelView')}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* ── CARD 2: BACKGROUND IMAGE ── */}
                <View style={styles.settingsBentoCard}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <Text style={{ color: contrast.textPrimary, fontSize: 15, fontWeight: '700' }}>
                      {t('chat.bgImage')}
                    </Text>
                    {appearance.wallpaperUrl ? (
                      <TouchableOpacity
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 13,
                          backgroundColor: `rgba(${palette.accentRgb}, 0.2)`,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        onPress={() => saveChatAppearance({ enableWallpaper: false, wallpaperUrl: '' })}
                      >
                        <X size={14} color={contrast.accentText} />
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <Text style={{ color: contrast.textPrimary, fontSize: 13, fontWeight: '600' }}>
                        Smart Auto-Darken
                      </Text>
                      <Text style={{ color: contrast.textMuted, fontSize: 11 }}>
                        Automatically darkens bright wallpapers so text stays readable
                      </Text>
                    </View>
                    <NekoSwitch
                      value={appearance.smartAutoOverlay !== false}
                      onValueChange={val => saveChatAppearance({ smartAutoOverlay: val })}
                    />
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <Text style={{ color: contrast.textPrimary, fontSize: 13, fontWeight: '600' }}>
                        Apply background to all chats
                      </Text>
                      <Text style={{ color: contrast.textMuted, fontSize: 11 }}>
                        Use this wallpaper & darkness across every character
                      </Text>
                    </View>
                    <NekoSwitch
                      value={Boolean(appearance.applyToAllChats)}
                      onValueChange={val => saveChatAppearance({ applyToAllChats: val })}
                    />
                  </View>

                  {appearance.wallpaperUrl ? (
                    <TouchableOpacity
                      onPress={handlePickWallpaper}
                      activeOpacity={0.85}
                      style={{ alignItems: 'center', marginBottom: 12 }}
                    >
                      <Image
                        source={{ uri: appearance.wallpaperUrl }}
                        style={{
                          width: 110,
                          height: 150,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: contrast.borderSubtle,
                        }}
                        resizeMode="cover"
                      />
                      <Text style={{ color: contrast.textMuted, fontSize: 11, marginTop: 5 }}>Tap image to change</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={{
                        paddingVertical: 14,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderStyle: 'dashed',
                        borderColor: contrast.borderSubtle,
                        backgroundColor: contrast.surfaceSubtle,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        marginBottom: 12,
                      }}
                      onPress={handlePickWallpaper}
                      activeOpacity={0.8}
                    >
                      <ImagePlus size={16} color={contrast.accentText} />
                      <Text style={{ color: contrast.textPrimary, fontSize: 12.5, fontWeight: '600' }}>
                        Choose background image
                      </Text>
                    </TouchableOpacity>
                  )}

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <Text style={styles.settingsRowLabel}>Background darkness</Text>
                    <View style={styles.settingsValueBadge}>
                      <Text style={styles.settingsValueBadgeText}>
                        {Math.round(appearance.overlayOpacity * 100)}%
                      </Text>
                    </View>
                  </View>
                  <SmoothSlider
                    value={Math.round(appearance.overlayOpacity * 100)}
                    min={0}
                    max={98}
                    step={1}
                    onValueChange={val => saveChatAppearance({ overlayOpacity: val / 100 })}
                    minLabel="0%"
                    maxLabel="98%"
                  />

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, marginBottom: 2 }}>
                    <Text style={styles.settingsRowLabel}>Background blur</Text>
                    <View style={styles.settingsValueBadge}>
                      <Text style={styles.settingsValueBadgeText}>{appearance.blurRadius}px</Text>
                    </View>
                  </View>
                  <SmoothSlider
                    value={appearance.blurRadius}
                    min={0}
                    max={24}
                    step={1}
                    onValueChange={val => saveChatAppearance({ blurRadius: val })}
                    minLabel="0px"
                    maxLabel="24px"
                  />

                  <View style={[styles.settingsHairline, { marginVertical: 12 }]} />

                  <Text style={{ color: contrast.textMuted, fontSize: 11.5, marginBottom: 6 }}>Or paste image URL</Text>
                  <TextInput
                    style={[styles.personaNameInput, { marginBottom: 8 }]}
                    placeholder="https://..."
                    placeholderTextColor={contrast.textMuted}
                    value={appearance.wallpaperUrl}
                    onChangeText={v => saveChatAppearance({ enableWallpaper: !!v.trim(), wallpaperUrl: v })}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingVertical: 2 }}
                    onPress={() => saveChatAppearance({ enableWallpaper: true, wallpaperUrl: character.coverUrl || character.avatar || '' })}
                    activeOpacity={0.75}
                  >
                    <RotateCcw size={12} color={palette.accent} />
                    <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '600' }}>Reset to default character art</Text>
                  </TouchableOpacity>
                </View>

                {/* ── CARD 3: TEXT SETTINGS ── */}
                <View style={styles.settingsBentoCard}>
                  <Text style={{ color: contrast.textPrimary, fontSize: 15, fontWeight: '700', marginBottom: 10 }}>
                    Text settings
                  </Text>

                  {/* Live Preview Box */}
                  <View
                    style={{
                      backgroundColor: contrast.surfaceSubtle,
                      borderRadius: 12,
                      padding: 12,
                      borderWidth: 1,
                      borderColor: contrast.borderSubtle,
                      marginBottom: 12,
                    }}
                  >
                    <Text style={{ color: contrast.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginBottom: 5 }}>
                      PREVIEW
                    </Text>
                    <Text
                      style={{
                        color: contrast.textPrimary,
                        fontSize: chatFontSize,
                        lineHeight: Math.round(chatFontSize * 1.45),
                        ...(resolveMessageFontFamily() ? { fontFamily: resolveMessageFontFamily() } : {}),
                      }}
                    >
                      This is regular text.{' '}
                      <Text
                        style={{
                          color: contrast.isLight && isLightColor(syntaxColors.narration) ? '#475569' : syntaxColors.narration,
                          fontStyle: 'italic',
                        }}
                      >
                        This is italic text.
                      </Text>{' '}
                      <Text
                        style={{
                          fontWeight: '800',
                          color: contrast.isLight && isLightColor(syntaxColors.bold) ? '#0F172A' : syntaxColors.bold,
                        }}
                      >
                        This is bold text.
                      </Text>{' '}
                      <Text
                        style={{
                          color: contrast.isLight && isLightColor(syntaxColors.code) ? '#4338CA' : syntaxColors.code,
                          fontFamily: 'JetBrainsMono_400Regular',
                        }}
                      >
                        code
                      </Text>{' '}
                      <Text
                        style={{
                          color: contrast.isLight && isLightColor(syntaxColors.dialogue) ? '#0F172A' : syntaxColors.dialogue,
                        }}
                      >
                        {'"dialogue"'}
                      </Text>
                    </Text>
                  </View>

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <Text style={styles.settingsRowLabel}>Font size</Text>
                    <View style={styles.settingsValueBadge}>
                      <Text style={styles.settingsValueBadgeText}>{chatFontSize}px</Text>
                    </View>
                  </View>
                  <SmoothSlider
                    value={chatFontSize}
                    min={12}
                    max={20}
                    step={1}
                    onValueChange={val => {
                      setChatFontSize(val);
                      persistCustomizePrefs({ chatFontSize: val });
                    }}
                    minLabel="12px"
                    maxLabel="20px"
                  />

                  <Text style={{ color: contrast.textMuted, fontSize: 12, fontWeight: '700', marginTop: 10, marginBottom: 6 }}>
                    Message Font
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                    {([
                      { id: 'default', label: 'Default' },
                      { id: 'serif', label: 'Serif' },
                      { id: 'monospace', label: 'Mono' },
                      { id: 'light', label: 'Light' },
                    ] as const).map(f => {
                      const active = chatFontFamily === f.id;
                      return (
                        <TouchableOpacity
                          key={f.id}
                          onPress={() => {
                            setChatFontFamily(f.id);
                            persistCustomizePrefs({ chatFontFamily: f.id });
                          }}
                          style={{
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: active ? palette.accent : contrast.borderSubtle,
                            backgroundColor: active ? `rgba(${palette.accentRgb}, 0.16)` : contrast.surfaceSubtle,
                          }}
                        >
                          <Text
                            style={{
                              color: active ? contrast.accentText : contrast.textSecondary,
                              fontSize: 12,
                              fontWeight: '700',
                              ...(resolveMessageFontFamily(f.id)
                                ? { fontFamily: resolveMessageFontFamily(f.id) }
                                : {}),
                            }}
                          >
                            {f.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <TouchableOpacity
                    style={{
                      alignSelf: 'flex-start',
                      marginTop: 10,
                      marginBottom: 12,
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: contrast.borderSubtle,
                      backgroundColor: contrast.surfaceSubtle,
                    }}
                    onPress={() => {
                      setChatFontSize(15);
                      setChatFontFamily('default');
                      persistCustomizePrefs({ chatFontSize: 15, chatFontFamily: 'default' });
                      handleUpdateSyntaxColors({
                        dialogue: contrast.isLight ? '#0F172A' : '#FFFFFF',
                        narration: contrast.isLight ? '#475569' : '#94A3B8',
                        thoughts: '#38BDF8',
                        bold: contrast.isLight ? '#0F172A' : '#FFFFFF',
                        code: '#A78BFA',
                      });
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={{ color: contrast.textPrimary, fontSize: 12, fontWeight: '600' }}>Reset text settings</Text>
                  </TouchableOpacity>

                  {/* Expandable Color Rows */}
                  {([
                    {
                      key: 'dialogue' as const,
                      label: 'Dialogue color',
                      color: contrast.isLight && isLightColor(syntaxColors.dialogue) ? '#0F172A' : syntaxColors.dialogue,
                      swatches: [contrast.isLight ? '#0F172A' : '#FFFFFF', palette.accent, '#38bdf8', '#fb7185', '#facc15', '#c084fc'],
                    },
                    {
                      key: 'narration' as const,
                      label: 'Italic text color',
                      color: contrast.isLight && isLightColor(syntaxColors.narration) ? '#475569' : syntaxColors.narration,
                      swatches: ['#94A3B8', '#cbd5e1', '#a3e635', '#64748b', '#e2e8f0', '#38bdf8'],
                    },
                    {
                      key: 'thoughts' as const,
                      label: 'Thoughts color',
                      color: syntaxColors.thoughts,
                      swatches: ['#38BDF8', '#94A3B8', '#A78BFA', '#34d399', palette.accent, '#f472b6'],
                    },
                    {
                      key: 'bold' as const,
                      label: 'Bold text color',
                      color: contrast.isLight && isLightColor(syntaxColors.bold) ? '#0F172A' : syntaxColors.bold,
                      swatches: [contrast.isLight ? '#0F172A' : '#FFFFFF', palette.accent, '#38bdf8', '#facc15', '#fb7185', '#cbd5e1'],
                    },
                    {
                      key: 'code' as const,
                      label: 'Code color',
                      color: syntaxColors.code,
                      swatches: ['#A78BFA', '#38BDF8', '#34d399', '#facc15', '#f472b6', '#e2e8f0'],
                    },
                  ]).map(item => {
                    const isOpen = expandedColorPicker === item.key;
                    return (
                      <View
                        key={item.key}
                        style={{
                          borderRadius: 12,
                          backgroundColor: contrast.surfaceSubtle,
                          borderWidth: 1,
                          borderColor: contrast.borderSubtle,
                          marginBottom: 8,
                          overflow: 'hidden',
                        }}
                      >
                        <TouchableOpacity
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingHorizontal: 12,
                            paddingVertical: 10,
                          }}
                          onPress={() => setExpandedColorPicker(isOpen ? null : item.key)}
                          activeOpacity={0.8}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <View
                              style={{
                                width: 20,
                                height: 20,
                                borderRadius: 6,
                                backgroundColor: item.color,
                                borderWidth: 1,
                                borderColor: contrast.borderSubtle,
                              }}
                            />
                            <Text style={{ color: contrast.textPrimary, fontSize: 13, fontWeight: '600' }}>{item.label}</Text>
                          </View>
                          <AnimatedChevron
                            expanded={isOpen}
                            size={15}
                            color={isOpen ? contrast.accentText : contrast.textMuted}
                          />
                        </TouchableOpacity>
                        <AnimatedCollapsible expanded={isOpen}>
                          <View
                            style={{
                              flexDirection: 'row',
                              gap: 10,
                              paddingHorizontal: 12,
                              paddingBottom: 12,
                              paddingTop: 2,
                            }}
                          >
                            {item.swatches.map(col => (
                              <TouchableOpacity
                                key={col}
                                style={{
                                  width: 30,
                                  height: 30,
                                  borderRadius: 15,
                                  backgroundColor: col,
                                  borderWidth: item.color === col ? 2.5 : 1,
                                  borderColor: item.color === col ? '#FFFFFF' : 'rgba(255,255,255,0.2)',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                                onPress={() => handleUpdateSyntaxColors({ [item.key]: col })}
                                activeOpacity={0.8}
                              >
                                {item.color === col && <Check size={13} color="#000000" />}
                              </TouchableOpacity>
                            ))}
                          </View>
                        </AnimatedCollapsible>
                      </View>
                    );
                  })}
                </View>
              </View>
            )}
          </Animated.View>
        </BottomSheetScrollView>

        <TouchableOpacity
          style={[styles.appearanceDoneBtn, { backgroundColor: palette.accent }]}
          onPress={() => {
            persistSessionMemory(activeConversationId, chatMemory);
            setShowChatControlModal(false);
          }}
          activeOpacity={0.8}
        >
          <Text style={[styles.appearanceDoneText, { color: contrast.onAccent }]}>{t('chat.applyClose')}</Text>
        </TouchableOpacity>
      </BottomSheetModal>
      )}
      <HelpCenterModal
        visible={helpLorebookVisible}
        onClose={() => setHelpLorebookVisible(false)}
        initialArticleId="lorebooks"
      />
      <DeveloperInspectorModal
        visible={showDevInspector}
        onClose={() => setShowDevInspector(false)}
        initialConversationId={activeConversationId}
        initialTab={devInspectorTab}
        config={config}
      />
    </SafeAreaView>
  );
};

const createStyles = (palette: ThemePalette, skin: UiSkinTokens) => {
  const screenBg = getScreenBg(palette, skin);
  const surfaceBg = getSurfaceBg(palette, skin);
  const subtleSurfaceBg = getSubtleSurfaceBg(palette, skin);
  const c = getThemeContrastColors(palette, surfaceBg);
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: screenBg,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: surfaceBg,
      borderBottomWidth: 1,
      borderBottomColor: 'rgba(255, 255, 255, 0.08)',
      gap: 12,
      ...GLASS.backdrop,
    },
    iconBtn: {
      padding: 6,
    },
    headerAvatar: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: subtleSurfaceBg,
    },
    charHeaderName: {
      color: c.textPrimary,
      fontSize: 16,
      fontWeight: '700',
    },
    costBadge: {
      color: c.textSecondary,
      fontSize: 11,
      marginTop: 1,
    },
    headerProfileTouchable: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    headerMoreBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: `rgba(${palette.accentRgb}, 0.1)`,
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.25)`,
      justifyContent: 'center',
      alignItems: 'center',
    },
    headerSessionBtn: {
      padding: 8,
      backgroundColor: `rgba(${palette.accentRgb}, 0.1)`,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.25)`,
    },
    styleSwitcher: {
      padding: 8,
      backgroundColor: 'rgba(255, 255, 255, 0.06)',
      borderRadius: 16,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.1)',
    },
    subHeaderBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 6,
      backgroundColor: 'rgba(0, 0, 0, 0.4)',
      borderBottomWidth: 1,
      borderBottomColor: 'rgba(255, 255, 255, 0.05)',
    },
    scenarioPill: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: `rgba(${palette.accentRgb}, 0.08)`,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.2)`,
    },
    scenarioPillText: {
      color: palette.accent,
      fontSize: 11,
      fontWeight: '600',
      maxWidth: 240,
    },
    greetingCyclerBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: `rgba(${palette.accentRgb}, 0.06)`,
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: `rgba(${palette.accentRgb}, 0.15)`,
    },
    greetingCyclerText: {
      color: 'rgba(255, 255, 255, 0.7)',
      fontSize: 12,
    },
    greetingCycleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: `rgba(${palette.accentRgb}, 0.15)`,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 10,
    },
    greetingCycleBtnText: {
      color: palette.accent,
      fontSize: 11,
      fontWeight: '700',
    },
    scrollContent: {
      padding: 16,
      paddingBottom: 24,
    },
    bubbleRow: {
      flexDirection: 'row',
      marginBottom: 16,
      gap: 8,
    },
    bubbleRowUser: {
      justifyContent: 'flex-end',
    },
    bubbleRowBot: {
      justifyContent: 'flex-start',
    },
    bubbleAvatar: {
      width: 32,
      height: 32,
      borderRadius: 16,
      marginTop: 2,
    },
    bubbleContainer: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 18,
    },
    bubbleUser: {
      backgroundColor: `rgba(${palette.accentRgb}, 0.14)`,
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.42)`,
      borderBottomRightRadius: 4,
    },
    bubbleBot: {
      backgroundColor: 'rgba(18, 21, 30, 0.88)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.09)',
      borderBottomLeftRadius: 4,
    },
    bubbleSelected: {
      borderColor: palette.accent,
      borderWidth: 1.5,
    },
    bubbleUserText: {
      color: '#FFFFFF',
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '500',
    },
    bubbleBotText: {
      color: c.textPrimary,
      fontSize: 14,
      lineHeight: 21,
    },
    thoughtBox: {
      backgroundColor: 'rgba(56, 189, 248, 0.08)',
      padding: 10,
      borderRadius: 10,
      marginBottom: 8,
      borderLeftWidth: 2,
      borderLeftColor: '#38BDF8',
    },
    thoughtText: {
      color: '#38BDF8',
      fontSize: 12,
      fontStyle: 'italic',
      lineHeight: 18,
    },
    bubbleActionRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      maxWidth: '100%',
      backgroundColor: surfaceBg,
      padding: 4,
      ...getCardCornerRadiiStyle(skin, 20),
      marginTop: 6,
      gap: 4,
      borderWidth: skin.surfaceOverrides?.cardFrameStyle === 'neo_brutal' ? Math.max(2, skin.cardBorderWidth || 2) : 1,
      borderColor:
        skin.surfaceOverrides?.cardBorderColor
          ? skin.surfaceOverrides.cardBorderColor
          : skin.id === 'ios'
            ? 'rgba(255, 255, 255, 0.20)'
            : c.borderSubtle,
      ...(skin.id === 'ios' && !c.isLight
        ? {
          backgroundColor: 'rgba(24, 26, 36, 0.72)',
          borderTopColor: 'rgba(255, 255, 255, 0.36)',
        }
        : null),
      ...getFrameShadowStyle(skin, 0.6),
    },
    bubbleActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
      paddingVertical: 8,
      minHeight: 36,
      minWidth: 36,
      borderRadius: skin.buttonRadius,
      ...(skin.surfaceOverrides?.cardFrameStyle === 'neo_brutal' ||
      skin.surfaceOverrides?.cardFrameStyle === 'mac_classic'
        ? {
            backgroundColor: c.surfaceSubtle,
            borderWidth: 1.5,
            borderColor: skin.surfaceOverrides?.cardBorderColor || '#000000',
            ...getFrameShadowStyle(skin, 0.35),
          }
        : null),
    },
    bubbleActionText: {
      color: c.textPrimary,
      fontSize: 12,
      fontWeight: '600',
    },
    novelRow: {
      marginBottom: 20,
      paddingHorizontal: 4,
      paddingVertical: 6,
      borderRadius: 8,
    },
    novelRowSelected: {
      backgroundColor: `rgba(${palette.accentRgb}, 0.05)`,
    },
    novelSpeaker: {
      color: palette.accent,
      fontSize: 13,
      fontWeight: '700',
      marginBottom: 4,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    novelAvatar: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.35)`,
      backgroundColor: 'rgba(255, 255, 255, 0.08)',
    },
    novelAvatarFallback: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.35)`,
      backgroundColor: `rgba(${palette.accentRgb}, 0.14)`,
      alignItems: 'center',
      justifyContent: 'center',
    },
    novelAvatarFallbackText: {
      color: palette.accent,
      fontSize: 12,
      fontWeight: '800',
    },
    lightboxOverlay: {
      flex: 1,
      backgroundColor: 'rgba(5, 7, 12, 0.94)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    lightboxCloseBtn: {
      position: 'absolute',
      top: 48,
      right: 20,
      zIndex: 10,
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: 'rgba(255, 255, 255, 0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.2)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    lightboxImage: {
      width: '100%',
      height: '82%',
      borderRadius: 14,
    },
    novelUserText: {
      color: 'rgba(255, 255, 255, 0.95)',
      fontSize: 15,
      lineHeight: 23,
      textShadowColor: 'rgba(0, 0, 0, 0.95)',
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 3,
    },
    novelBotText: {
      color: colors.textPrimary,
      fontSize: 15,
      lineHeight: 23,
      textShadowColor: 'rgba(0, 0, 0, 0.95)',
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 3,
    },
    inlineEditCard: {
      backgroundColor: skin.id === 'ios' ? 'rgba(26, 28, 38, 0.78)' : surfaceBg,
      borderRadius: skin.id === 'ios' ? 22 : 16,
      padding: 14,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: palette.accent,
      ...(skin.id === 'ios'
        ? { borderTopColor: 'rgba(255, 255, 255, 0.34)' }
        : null),
    },
    inlineEditTitle: {
      color: c.accentText,
      fontSize: 12,
      fontWeight: '700',
      marginBottom: 8,
    },
    inlineEditTextInput: {
      color: c.textPrimary,
      backgroundColor: subtleSurfaceBg,
      borderRadius: 10,
      padding: 10,
      fontSize: 14,
      minHeight: 80,
      textAlignVertical: 'top',
    },
    inlineEditBtnRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      marginTop: 10,
      gap: 8,
    },
    inlineEditCancelBtn: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: c.surfaceSubtle,
    },
    inlineEditCancelText: {
      color: c.textSecondary,
      fontSize: 12,
    },
    inlineEditSaveBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: palette.accent,
    },
    inlineEditSaveText: {
      color: c.onAccent,
      fontSize: 12,
      fontWeight: '700',
    },
    refineCard: {
      backgroundColor: skin.id === 'ios' && !c.isLight ? 'rgba(24, 26, 36, 0.80)' : surfaceBg,
      borderTopWidth: 1,
      borderTopColor:
        skin.id === 'ios' && !c.isLight ? 'rgba(255, 255, 255, 0.28)' : `rgba(${palette.accentRgb}, 0.3)`,
      padding: 14,
    },
    refineHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 6,
    },
    refineTitle: {
      color: palette.accent,
      fontSize: 12,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    refineBody: {
      color: c.textPrimary,
      fontSize: 13,
      lineHeight: 18,
      fontStyle: 'italic',
      marginBottom: 10,
    },
    refineActionRow: {
      flexDirection: 'row',
      gap: 8,
    },
    refineActionUse: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: palette.accent,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
    },
    refineActionUseText: {
      color: c.onAccent,
      fontSize: 12,
      fontWeight: '700',
    },
    refineActionDiscard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.surfaceSubtle,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
    },
    refineActionDiscardText: {
      color: c.textSecondary,
      fontSize: 12,
    },
    composerWrapper: {
      borderTopWidth: 1,
      borderTopColor: 'rgba(255, 255, 255, 0.04)',
      backgroundColor: 'rgba(10, 13, 20, 0.65)',
      paddingTop: 6,
      paddingBottom: Platform.OS === 'ios' ? 14 : 10,
    },
    actionDeck: {
      ...getCardSurfaceStyle(palette, skin),
      padding: 10,
      gap: 8,
      marginHorizontal: 12,
      marginBottom: 8,
      ...GLASS.backdropStrong,
    },
    actionDeckItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 10,
      backgroundColor: subtleSurfaceBg,
    },
    actionDeckText: {
      color: c.textPrimary,
      fontSize: 13,
      fontWeight: '500',
    },
    actionDeckTitle: {
      color: c.textPrimary,
      fontSize: 13,
      fontWeight: '700',
    },
    actionDeckSub: {
      color: c.textMuted,
      fontSize: 11,
      marginTop: 1,
    },
    modeIndicatorBadge: {
      backgroundColor: `rgba(${palette.accentRgb}, 0.15)`,
      borderWidth: 1,
      borderColor: palette.accent,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    modeIndicatorText: {
      color: palette.accent,
      fontSize: 10,
      fontWeight: '800',
      textTransform: 'uppercase',
    },
    actionDeckOoc: {
      color: palette.accent,
      fontWeight: '700',
      fontSize: 13,
      marginRight: 8,
    },
    unifiedComposerCard: {
      backgroundColor: surfaceBg,
      borderRadius: 22,
      borderWidth: 1.5,
      borderColor: c.borderSubtle,
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 8,
      marginHorizontal: 12,
      marginBottom: 4,
      ...GLASS.backdropStrong,
      ...GLASS.shadow,
      shadowColor: palette.accent,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.15,
      shadowRadius: 8,
    },
    unifiedComposerCardExpanded: {
      borderColor: palette.accent,
      minHeight: 260,
      justifyContent: 'space-between',
    },
    unifiedTextInput: {
      color: '#FFFFFF',
      fontSize: 14,
      lineHeight: 20,
      minHeight: 34,
      maxHeight: 200,
      paddingVertical: 4,
      paddingHorizontal: 2,
      textAlignVertical: 'top',
    },
    unifiedTextInputExpanded: {
      minHeight: 190,
      maxHeight: 360,
      ...(Platform.OS === 'web' ? { flex: 1 } : {}),
    },
    composerControlRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 6,
      paddingTop: 6,
      borderTopWidth: 1,
      borderTopColor: 'rgba(255, 255, 255, 0.06)',
    },
    composerLeftControls: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    composerActionBtn: {
      width: 34,
      height: 34,
      borderRadius: Math.min(12, skin.buttonRadius),
      backgroundColor: 'rgba(255, 255, 255, 0.08)',
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.1)',
    },
    composerActionBtnActive: {
      backgroundColor: palette.accent,
      borderColor: palette.accent,
    },
    personaAvatarBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      overflow: 'hidden',
      borderWidth: 1.5,
      borderColor: palette.accent,
      backgroundColor: surfaceBg,
      justifyContent: 'center',
      alignItems: 'center',
    },
    personaAvatarImg: {
      width: '100%',
      height: '100%',
    },
    personaAvatarPlaceholder: {
      width: '100%',
      height: '100%',
      backgroundColor: subtleSurfaceBg,
      justifyContent: 'center',
      alignItems: 'center',
    },
    personaAvatarInitial: {
      color: palette.accent,
      fontSize: 13,
      fontWeight: '800',
    },
    personaNameLabel: {
      color: '#9ca3af',
      fontSize: 11,
      fontWeight: '600',
      maxWidth: 90,
    },
    composerRightControls: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    expandToggleBtn: {
      width: 32,
      height: 32,
      borderRadius: 8,
      backgroundColor: 'rgba(255, 255, 255, 0.06)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    fastForwardBtn: {
      width: 34,
      height: 34,
      borderRadius: Math.min(12, skin.buttonRadius),
      backgroundColor: `rgba(${palette.accentRgb}, 0.15)`,
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.35)`,
      justifyContent: 'center',
      alignItems: 'center',
    },
    sendBtnLime: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: palette.accent,
      justifyContent: 'center',
      alignItems: 'center',
      ...(skin.cardGlowOpacity > 0
        ? {
          shadowColor: palette.accent,
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.45,
        }
        : {}),
      shadowRadius: 6,
      elevation: 4,
    },
    sessionTrashBtn: {
      padding: 6,
      borderRadius: 8,
      backgroundColor: 'rgba(239, 68, 68, 0.12)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    sendBtnDisabled: {
      opacity: 0.4,
    },
    stopBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: '#ef4444',
      justifyContent: 'center',
      alignItems: 'center',
    },
    composerBar: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      paddingHorizontal: 12,
      paddingVertical: 8,
      gap: 8,
    },
    actionBtn: {
      padding: 8,
      marginBottom: 2,
    },
    textInput: {
      flex: 1,
      backgroundColor: surfaceBg,
      color: colors.textPrimary,
      borderRadius: skin.inputRadius,
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 10,
      fontSize: 14,
      maxHeight: 120,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.08)',
    },
    sendBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: palette.accent,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 2,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(6, 8, 14, 0.68)',
      justifyContent: 'flex-end',
      ...GLASS.backdrop,
      ...(Platform.OS === 'web'
        ? ({
          backgroundColor: 'transparent',
          backgroundImage:
            'linear-gradient(to bottom, rgba(6, 8, 14, 0.12) 0%, rgba(6, 8, 14, 0.48) 50%, rgba(6, 8, 14, 0.88) 100%)',
        } as any)
        : {}),
    },
    modalSheet: {
      backgroundColor: surfaceBg,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 20,
      borderTopWidth: 1,
      borderTopColor: c.borderSubtle,
    },
    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: c.borderSubtle,
    },
    modalTitle: {
      color: c.textPrimary,
      fontSize: 16,
      fontWeight: '700',
    },
    sessionItem: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 12,
      ...getCardSurfaceStyle(palette, skin),
      backgroundColor: c.surfaceSubtle,
      marginBottom: 8,
    },
    sessionItemActive: {
      backgroundColor: `rgba(${palette.accentRgb}, 0.08)`,
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.25)`,
    },
    sessionTitle: {
      color: c.textPrimary,
      fontSize: 14,
      fontWeight: '600',
    },
    sessionMeta: {
      color: c.textMuted,
      fontSize: 11,
      marginTop: 2,
    },
    newSessionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      ...getButtonSurfaceStyle(palette, skin, true),
      paddingVertical: 12,
      marginTop: 8,
    },
    newSessionBtnText: {
      color: c.onAccent,
      fontSize: 13,
      fontWeight: '700',
    },
    scenarioCard: {
      ...getCardSurfaceStyle(palette, skin),
      backgroundColor: c.surfaceSubtle,
      padding: 14,
      marginBottom: 10,
    },
    scenarioCardActive: {
      borderColor: `rgba(${palette.accentRgb}, 0.3)`,
      backgroundColor: `rgba(${palette.accentRgb}, 0.06)`,
    },
    scenarioCardTitle: {
      color: c.textPrimary,
      fontSize: 14,
      fontWeight: '700',
      marginBottom: 4,
    },
    scenarioCardDesc: {
      color: c.textSecondary,
      fontSize: 12,
      lineHeight: 17,
    },
    scenarioCardAction: {
      color: palette.accent,
      fontSize: 11,
      fontWeight: '700',
    },
    miniVoiceBtn: {
      padding: 8,
      minWidth: 34,
      minHeight: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: skin.id === 'ios' ? 17 : 8,
      backgroundColor: skin.id === 'ios' ? 'rgba(255, 255, 255, 0.10)' : 'rgba(255, 255, 255, 0.06)',
      ...(skin.id === 'ios'
        ? {
          borderWidth: 1,
          borderColor: 'rgba(255, 255, 255, 0.16)',
          borderTopColor: 'rgba(255, 255, 255, 0.28)',
        }
        : null),
    },
    ttsPillActive: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: palette.accent,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      marginTop: 4,
      alignSelf: 'flex-start',
    },
    ttsPillText: {
      color: '#000',
      fontSize: 10,
      fontWeight: '700',
    },
    msgImageContainer: {
      marginTop: 8,
      borderRadius: 14,
      overflow: 'hidden',
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.25)`,
      maxWidth: 320,
      width: '100%',
    },
    msgInlineImage: {
      width: '100%',
      aspectRatio: 1,
      maxHeight: 280,
      borderRadius: 14,
    },
    msgImageCaption: {
      color: 'rgba(255, 255, 255, 0.6)',
      fontSize: 11,
      fontStyle: 'italic',
      padding: 6,
      textAlign: 'center',
    },
    imageModalLabel: {
      color: c.textSecondary,
      fontSize: 12,
      fontWeight: '600',
      marginBottom: 6,
    },
    styleChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 20,
      backgroundColor: c.surfaceSubtle,
      marginRight: 6,
      borderWidth: 1,
      borderColor: c.borderSubtle,
    },
    styleChipActive: {
      backgroundColor: `rgba(${palette.accentRgb}, 0.15)`,
      borderColor: palette.accent,
    },
    styleChipText: {
      color: c.textSecondary,
      fontSize: 12,
      fontWeight: '600',
    },
    styleChipTextActive: {
      color: c.accentText,
    },
    imageErrorBox: {
      backgroundColor: 'rgba(255, 107, 107, 0.15)',
      padding: 10,
      borderRadius: 10,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: 'rgba(255, 107, 107, 0.3)',
    },
    imageErrorText: {
      color: '#FF6B6B',
      fontSize: 12,
    },
    generatedImageContainer: {
      borderRadius: 14,
      overflow: 'hidden',
      marginBottom: 12,
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.3)`,
    },
    generatedImagePreview: {
      width: '100%',
      height: 240,
      backgroundColor: '#000',
    },
    generatedPromptCaption: {
      color: 'rgba(255, 255, 255, 0.65)',
      fontSize: 11,
      padding: 8,
      backgroundColor: palette.bgSurface,
    },
    generateArtBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: palette.accent,
      paddingVertical: 12,
      borderRadius: 12,
    },
    generateArtBtnText: {
      color: c.onAccent,
      fontSize: 14,
      fontWeight: '700',
    },
    insertArtBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.surfaceSubtle,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.borderSubtle,
    },
    insertArtBtnText: {
      color: c.textPrimary,
      fontSize: 14,
      fontWeight: '700',
    },

    // ── Appearance & Wallpaper Modal Styles (Blueprint Section D) ──
    appearanceSheet: {
      backgroundColor: palette.bgSurface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 20,
      maxHeight: '85%',
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.25)`,
    },
    appearanceHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16,
    },
    appearanceRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 10,
      marginBottom: 8,
    },
    appearanceLabel: {
      color: c.textPrimary,
      fontSize: 14,
      fontWeight: '700',
    },
    appearanceSub: {
      color: c.textSecondary,
      fontSize: 11,
      marginTop: 2,
    },
    appearanceSectionTitle: {
      color: c.accentText,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1,
      marginBottom: 6,
    },
    appearanceInput: {
      backgroundColor: c.surfaceSubtle,
      color: c.textPrimary,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontSize: 13,
      borderWidth: 1,
      borderColor: c.borderSubtle,
      marginBottom: 6,
    },
    uploadWallpaperBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: palette.accent,
      paddingVertical: 10,
      borderRadius: 12,
      marginTop: 4,
      marginBottom: 6,
    },
    uploadWallpaperText: {
      color: c.onAccent,
      fontSize: 13,
      fontWeight: '800',
    },
    resetWallpaperBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 4,
    },
    resetWallpaperText: {
      color: palette.accent,
      fontSize: 11,
      fontWeight: '600',
    },
    sliderPillsRow: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 8,
    },
    sliderPill: {
      flex: 1,
      paddingVertical: 8,
      ...getPillSurfaceStyle(palette, skin),
      alignItems: 'center',
    },
    sliderPillActive: {
      backgroundColor: palette.accent,
      borderColor: palette.accent,
    },
    sliderPillText: {
      color: c.textMuted,
      fontSize: 11,
      fontWeight: '700',
    },
    sliderPillTextActive: {
      color: c.onAccent,
      fontWeight: '800',
    },
    togglePill: {
      width: 44,
      height: 24,
      borderRadius: 12,
      backgroundColor: c.surfaceSubtle,
      padding: 2,
      justifyContent: 'center',
    },
    togglePillActive: {
      backgroundColor: palette.accent,
    },
    toggleThumb: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: '#FFFFFF',
    },
    toggleThumbActive: {
      alignSelf: 'flex-end',
    },
    appearanceDoneBtn: {
      ...getButtonSurfaceStyle(palette, skin, true),
      paddingVertical: 12,
      alignItems: 'center',
      marginTop: 14,
    },
    appearanceDoneText: {
      color: c.onAccent,
      fontSize: 14,
      fontWeight: '800',
    },
    personaNameInput: {
      backgroundColor: subtleSurfaceBg,
      color: c.textPrimary,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontSize: 13,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.1)',
      marginBottom: 12,
    },
    personaPersonalityInput: {
      ...getInputSurfaceStyle(palette, skin),
      color: c.textPrimary,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontSize: 13,
      minHeight: 70,
      marginBottom: 12,
    },
    personaSwitchGrid: {
      gap: skin.id === 'material' ? 3 : skin.id === 'bento' ? 10 : 8,
      paddingTop: 4,
      paddingBottom: 6,
    },
    personaSwitchCard: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 11,
      gap: 12,
      ...(skin.id === 'bento'
        ? getCardSurfaceStyle(palette, skin)
        : skin.id === 'ios'
          ? {
            borderRadius: 18,
            backgroundColor: c.surfaceSubtle,
            borderWidth: 1,
            borderColor: c.borderSubtle,
            borderTopColor: 'rgba(255, 255, 255, 0.28)',
          }
          : skin.id === 'material'
            ? {
              borderRadius: 16,
              borderWidth: 0,
              backgroundColor: getM3TonalContainer(palette, 'container'),
            }
            : {
              borderRadius: skin.cardRadius,
              backgroundColor: c.surfaceSubtle,
              borderWidth: 1,
              borderColor: c.borderSubtle,
            }),
    },
    personaSwitchCardActive:
      skin.id === 'bento'
        ? {
          backgroundColor: `rgba(${palette.accentRgb}, 0.13)`,
          borderColor: `rgba(${palette.accentRgb}, 0.55)`,
          borderTopColor: `rgba(${palette.accentRgb}, 0.65)`,
          borderBottomWidth: 3.5,
          borderBottomColor: `rgba(${palette.accentRgb}, 0.72)`,
        }
        : skin.id === 'ios'
          ? {
            backgroundColor: `rgba(${palette.accentRgb}, 0.16)`,
            borderColor: `rgba(${palette.accentRgb}, 0.45)`,
            borderTopColor: `rgba(${palette.accentRgb}, 0.65)`,
          }
          : skin.id === 'material'
            ? {
              backgroundColor: getM3TonalContainer(palette, 'primaryContainer'),
            }
            : {
              backgroundColor: `rgba(${palette.accentRgb}, 0.12)`,
              borderColor: `rgba(${palette.accentRgb}, 0.48)`,
              borderTopColor: `rgba(${palette.accentRgb}, 0.60)`,
            },
    personaSwitchAvatar: {
      width: 44,
      height: 44,
      borderRadius: skin.id === 'bento' ? 14 : 22,
      backgroundColor: skin.id === 'material' ? getM3TonalContainer(palette, 'high') : subtleSurfaceBg,
      borderWidth: 1.5,
      borderColor: 'rgba(255, 255, 255, 0.12)',
    },
    personaSwitchAvatarActive: {
      borderColor: palette.accent,
    },
    personaSwitchAvatarPlaceholder: {
      width: 44,
      height: 44,
      borderRadius: skin.id === 'bento' ? 14 : 22,
      backgroundColor: `rgba(${palette.accentRgb}, 0.14)`,
      borderWidth: 1.5,
      borderColor: `rgba(${palette.accentRgb}, 0.3)`,
      justifyContent: 'center',
      alignItems: 'center',
    },
    personaSwitchInitial: {
      color: c.accentText,
      fontSize: 16,
      fontWeight: '800',
    },
    personaSwitchName: {
      color: c.textPrimary,
      fontSize: 15,
      fontWeight: '700',
    },
    personaSwitchNameActive: {
      color: c.accentText,
    },
    personaSwitchBio: {
      color: c.textSecondary,
      fontSize: 12,
      marginTop: 2,
    },
    personaSwitchBioEmpty: {
      opacity: 0.55,
      fontStyle: 'italic',
    },
    personaCheckSlot: {
      width: 28,
      height: 28,
      alignItems: 'center',
      justifyContent: 'center',
    },
    personaCheckBadge: {
      width: 26,
      height: 26,
      borderRadius: skin.id === 'bento' ? 10 : 13,
      alignItems: 'center',
      justifyContent: 'center',
      ...(skin.id === 'janitor'
        ? {
          backgroundColor: `rgba(${palette.accentRgb}, 0.16)`,
          borderWidth: 1,
          borderColor: `rgba(${palette.accentRgb}, 0.45)`,
        }
        : {
          backgroundColor: palette.accent,
        }),
    },
    charProfileCardSheet: {
      backgroundColor: surfaceBg,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      overflow: 'hidden',
      maxHeight: '88%',
      borderTopWidth: 1,
      borderTopColor: `rgba(${palette.accentRgb}, 0.3)`,
    },
    charProfileBannerBox: {
      width: '100%',
      height: 190,
      position: 'relative',
      backgroundColor: palette.bgDark,
    },
    charProfileBannerImg: {
      width: '100%',
      height: '100%',
    },
    charProfileCloseBtn: {
      position: 'absolute',
      top: 14,
      right: 14,
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 10,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.2)',
    },
    charProfileBadgeRow: {
      position: 'absolute',
      bottom: 12,
      left: 14,
      flexDirection: 'row',
      gap: 6,
      zIndex: 10,
    },
    charProfileBodyScroll: {
      paddingHorizontal: 18,
      paddingTop: 14,
      paddingBottom: 32,
    },
    charProfileName: {
      color: c.textPrimary,
      fontSize: 18,
      fontWeight: '800',
    },
    charProfileTagline: {
      color: c.accentText,
      fontSize: 12,
      fontWeight: '600',
      marginTop: 2,
    },
    charProfileCreator: {
      color: c.textSecondary,
      fontSize: 11,
      marginTop: 2,
      marginBottom: 10,
    },
    charNameOverrideCard: {
      backgroundColor: c.surfaceSubtle,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.borderSubtle,
      padding: 10,
      marginBottom: 14,
      gap: 6,
    },
    charNameOverrideHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    charNameOverrideLabel: {
      color: c.textSecondary,
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.7,
    },
    charNameOverrideBadge: {
      backgroundColor: `rgba(${palette.accentRgb}, 0.14)`,
      borderRadius: 999,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    charNameOverrideBadgeText: {
      color: c.accentText,
      fontSize: 10,
      fontWeight: '700',
    },
    charNameOverrideValue: {
      flex: 1,
      color: c.textPrimary,
      fontSize: 14,
      fontWeight: '700',
    },
    charNameOverrideRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    charNameOverrideInput: {
      flex: 1,
      backgroundColor: c.surfaceSubtle,
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.45)`,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
      color: c.textPrimary,
      fontSize: 13.5,
      fontWeight: '600',
    },
    charNameOverrideBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: c.surfaceSubtle,
      borderRadius: 8,
      paddingHorizontal: 9,
      paddingVertical: 6,
      borderWidth: 1,
      borderColor: c.borderSubtle,
    },
    charNameOverrideBtnPrimary: {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: palette.accent,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    charNameOverrideBtnText: {
      color: c.accentText,
      fontSize: 11.5,
      fontWeight: '700',
    },
    charNameOverrideHint: {
      color: c.textSecondary,
      fontSize: 10.5,
    },
    charProfileTagWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginBottom: 14,
    },
    charProfileTagChip: {
      backgroundColor: c.surfaceSubtle,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: c.borderSubtle,
    },
    charProfileTagText: {
      color: c.textPrimary,
      fontSize: 10.5,
      fontWeight: '600',
    },
    charProfileSectionTitle: {
      color: c.textSecondary,
      fontSize: 10.5,
      fontWeight: '800',
      letterSpacing: 0.8,
      marginBottom: 6,
      textTransform: 'uppercase',
    },
    charProfileDescText: {
      color: c.textPrimary,
      fontSize: 12.5,
      lineHeight: 18,
    },
    charProfileGreetingBox: {
      backgroundColor: c.surfaceSubtle,
      padding: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.borderSubtle,
      marginTop: 4,
      marginBottom: 20,
    },
    charProfileGreetingText: {
      color: c.textPrimary,
      fontSize: 12,
      lineHeight: 17,
      fontStyle: 'italic',
    },
    tokenBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(0, 0, 0, 0.7)',
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.3)`,
    },
    tokenText: {
      color: palette.accent,
      fontSize: 10,
      fontWeight: '700',
    },
    nsfwBadge: {
      backgroundColor: 'rgba(239, 68, 68, 0.85)',
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 6,
    },
    sfwBadge: {
      backgroundColor: 'rgba(34, 197, 94, 0.85)',
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 6,
    },
    badgeText: {
      color: '#FFFFFF',
      fontSize: 10,
      fontWeight: '800',
    },
    // ── Warden AI Memory Checkpoint Styles ──
    checkpointCardContainer: {
      ...getCardSurfaceStyle(palette, skin),
      borderColor: `rgba(${palette.accentRgb}, 0.35)`,
      padding: 14,
      marginVertical: 6,
      width: '100%',
    },
    checkpointCardHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderBottomWidth: 1,
      borderBottomColor: c.borderSubtle,
      paddingBottom: 8,
      marginBottom: 8,
    },
    checkpointCardTitle: {
      color: c.accentText,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 1,
    },
    checkpointTagBadge: {
      backgroundColor: `rgba(${palette.accentRgb}, 0.12)`,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.25)`,
    },
    checkpointTagBadgeText: {
      color: c.accentText,
      fontSize: 9.5,
      fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
      fontWeight: '700',
    },
    checkpointCardBody: {
      gap: 4,
      marginBottom: 8,
    },
    checkpointMilestoneTitle: {
      color: c.textPrimary,
      fontSize: 13,
      fontWeight: '800',
      letterSpacing: 0.3,
      marginBottom: 3,
    },
    checkpointBulletRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
    },
    checkpointBulletDot: {
      color: c.accentText,
      fontSize: 13,
      lineHeight: 18,
    },
    checkpointBulletText: {
      color: c.textSecondary,
      fontSize: 12,
      lineHeight: 18,
      flex: 1,
    },
    checkpointActionRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignItems: 'center',
      gap: 8,
      borderTopWidth: 1,
      borderTopColor: c.borderSubtle,
      paddingTop: 8,
    },
    checkpointPinBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: palette.accent,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
    },
    checkpointPinBtnText: {
      color: c.onAccent,
      fontSize: 11,
      fontWeight: '800',
    },
    checkpointCopyBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: c.surfaceSubtle,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: `rgba(${palette.accentRgb}, 0.2)`,
    },
    checkpointCopyBtnText: {
      color: c.accentText,
      fontSize: 11,
      fontWeight: '700',
    },
    headerMenuBackdrop: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 999,
    },
    headerMenuCard: {
      position: 'absolute',
      top: 56,
      right: 14,
      width: 210,
      borderRadius: 16,
      borderWidth: 1,
      paddingVertical: 4,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.45,
      shadowRadius: 18,
      elevation: 14,
    },
    headerMenuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    headerMenuItemBorder: {
      borderTopWidth: 1,
      borderTopColor: c.borderSubtle,
    },
    headerMenuItemText: {
      color: c.textPrimary,
      fontSize: 13.5,
      fontWeight: '600',
    },
    scrollBottomFabWrap: {
      position: 'absolute',
      right: 16,
      bottom: 116,
      zIndex: 40,
    },
    scrollBottomFab: {
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.35,
      shadowRadius: 8,
      elevation: 8,
    },
    refiningBanner: {
      marginHorizontal: 14,
      marginBottom: 8,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 14,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    toolbarPillBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 6,
      ...getPillSurfaceStyle(palette, skin),
      minHeight: 30,
    },
    toolbarPillText: {
      color: c.textPrimary,
      fontSize: 11.5,
      fontWeight: '700',
    },
    toolbarIconBtn: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: c.surfaceSubtle,
      borderWidth: 1,
      borderColor: c.borderSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionDeckGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    actionGridTile: {
      width: '48.5%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 11,
      paddingVertical: 10,
      borderRadius: 14,
      backgroundColor: c.surfaceSubtle,
      borderWidth: 1,
      borderColor: c.borderSubtle,
    },
    actionGridIconBox: {
      width: 34,
      height: 34,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionGridTitle: {
      color: c.textPrimary,
      fontSize: 12.5,
      fontWeight: '700',
    },
    actionGridSub: {
      color: c.textSecondary,
      fontSize: 10.5,
      marginTop: 1,
    },
    settingsBentoCard: {
      ...getCardSurfaceStyle(palette, skin),
      backgroundColor: subtleSurfaceBg,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    settingsCardTitle: {
      color: c.textPrimary,
      fontSize: 14,
      fontWeight: '600',
    },
    settingsDrillRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 11,
    },
    settingsRowLabel: {
      color: c.textPrimary,
      fontSize: 13.5,
      fontWeight: '500',
    },
    settingsRowValue: {
      color: c.textSecondary,
      fontSize: 13,
    },
    settingsHairline: {
      height: 1,
      backgroundColor: c.borderSubtle,
    },
    settingsSubHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 12,
      paddingVertical: 2,
    },
    settingsSubHeaderTitle: {
      color: c.textPrimary,
      fontSize: 15.5,
      fontWeight: '700',
    },
    settingsValueBadge: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      ...getPillSurfaceStyle(palette, skin),
      minWidth: 52,
      alignItems: 'center',
    },
    settingsValueBadgeText: {
      color: c.textPrimary,
      fontSize: 13,
      fontWeight: '600',
    },
    settingsHelperText: {
      color: c.textSecondary,
      fontSize: 11.5,
      lineHeight: 16,
      marginTop: 4,
    },
  });
};
