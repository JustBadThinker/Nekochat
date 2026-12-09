import type { Character, CommunityCharacter, CommunityCharacterDetail, Persona } from '../types';
import { communityCatalogService } from './communityCatalogService';
import { matchAlgorithmService } from './matchAlgorithmService';
import { auditCharacterMinorSafety } from './minorSafetyAuditor';
import { storageService } from './storageService';

export type AnonGenderFilter = 'male' | 'female' | 'any';
export type AnonMatchMode = 'for_you' | 'wild';

export interface AnonMatchPrefs {
  gender: AnonGenderFilter;
  mode: AnonMatchMode;
  tags: string[];
}

const MALE_TAG_RE = /\b(?:male|boy|man|husband|boyfriend|father|dad|brother|prince|king|ceo|mlm|yaoi|bl)\b/i;
const FEMALE_TAG_RE = /\b(?:female|girl|woman|wife|girlfriend|mother|mom|sister|princess|queen|wlw|yuri|gl)\b/i;

/**
 * Pure filter for gender and interest tags on candidate cards.
 */
export function filterCandidateByGenderAndTags(
  c: Pick<CommunityCharacter, 'name' | 'shortDescription' | 'tags'>,
  prefs: AnonMatchPrefs
): boolean {
  const tagText = (c.tags || [])
    .map(t => (typeof t === 'string' ? t : t?.name || t?.slug || ''))
    .join(' ')
    .toLowerCase();
  const hay = `${c.name || ''} ${c.shortDescription || ''} ${tagText}`.toLowerCase();

  if (prefs.gender === 'male') {
    const hasMale = MALE_TAG_RE.test(hay);
    const hasFemaleOnly = FEMALE_TAG_RE.test(tagText) && !hasMale;
    if (hasFemaleOnly || (!hasMale && FEMALE_TAG_RE.test(hay))) return false;
  } else if (prefs.gender === 'female') {
    const hasFemale = FEMALE_TAG_RE.test(hay);
    const hasMaleOnly = MALE_TAG_RE.test(tagText) && !hasFemale;
    if (hasMaleOnly || (!hasFemale && MALE_TAG_RE.test(hay))) return false;
  }

  if (prefs.tags.length > 0) {
    const matchedTag = prefs.tags.some(rawTag => {
      const needle = rawTag.trim().toLowerCase().replace(/^#/, '');
      if (!needle) return true;
      return hay.includes(needle);
    });
    if (!matchedTag) return false;
  }

  return true;
}

function normalizeCandidateToCharacter(
  card: CommunityCharacter,
  detail?: CommunityCharacterDetail | null
): Character {
  const rawId = card.id || card.characterId || `anon_${Date.now()}`;
  const creator = card.creatorName || detail?.creatorName || 'community';
  const tags = Array.isArray(card.tags)
    ? card.tags.map(t => (typeof t === 'string' ? t : t?.name || t?.slug || String(t)))
    : ['anime'];

  return {
    id: rawId,
    name: card.name || 'Anonymous Companion',
    chatName: detail?.chatName || card.chatName || '',
    subtitle: detail?.chatName || card.chatName || '',
    tagline: `Created by @${creator}`,
    avatar: card.avatarUrl || card.fallbackAvatarUrl || '',
    description:
      detail?.descriptionHtml ||
      card.shortDescription ||
      detail?.personality ||
      'Companion ready to chat.',
    firstMessage:
      detail?.firstMessage ||
      `*${card.chatName || card.name || 'They'} look over and greet you.*`,
    personality: detail?.personality || card.shortDescription || '',
    scenario: detail?.scenario || '',
    alternateGreetings: Array.isArray(detail?.alternateGreetings) ? detail.alternateGreetings : [],
    tags,
    isFavorite: false,
    contentRating: card.isNsfw ? 'NSFW' : 'SFW',
    creator,
    chatCount: card.chatCount || 0,
    totalTokens: card.totalTokens || detail?.totalTokens || 0,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Finds a random matching character card (For You algorithm or Wild random),
 * fetches its full detail + greetings, and skips any primary_minor card.
 */
export async function findAnonymousMatch(
  prefs: AnonMatchPrefs,
  excludeIds: string[] = [],
  userPersona?: Persona | null
): Promise<Character | null> {
  const excluded = new Set(excludeIds);
  const settings = await storageService.getSettings().catch(() => null);
  const allowNsfw = Boolean(settings?.ageConfirmed);
  const primaryTag = prefs.tags[0]?.replace(/^#/, '').trim() || undefined;

  let pool: CommunityCharacter[] = [];

  if (prefs.mode === 'for_you') {
    try {
      const filterTags: string[] = [];
      if (prefs.gender !== 'any') filterTags.push(prefs.gender);
      for (const tg of prefs.tags) {
        const clean = tg.replace(/^#/, '').trim();
        if (clean) filterTags.push(clean);
      }
      pool = await matchAlgorithmService.getNextBatch(
        24,
        userPersona || undefined,
        filterTags.length > 0 ? filterTags : undefined,
        { sfwOnly: !allowNsfw, callerKey: 'anonymous_chat' }
      );
    } catch { }
  }

  if (pool.length === 0) {
    const randomPage = Math.floor(Math.random() * 6) + 1;
    const [chubRes, janitorRes] = await Promise.allSettled([
      communityCatalogService.fetchChubCharacters({
        tag: primaryTag,
        page: randomPage,
        limit: 18,
        sort: prefs.mode === 'wild' ? 'latest' : 'trending',
        sfwOnly: !allowNsfw,
      }),
      communityCatalogService.fetchDatacatCharacters({
        search: primaryTag,
        page: randomPage,
        limit: 14,
        sort: prefs.mode === 'wild' ? 'latest' : 'popular',
        sfwOnly: !allowNsfw,
      }),
    ]);
    const chubList = chubRes.status === 'fulfilled' ? chubRes.value.characters || [] : [];
    const janitorList = janitorRes.status === 'fulfilled' ? janitorRes.value.characters || [] : [];
    pool = [...chubList, ...janitorList];
  }

  // Fallback broader Chub query if tag/gender filter returned too few
  let filtered = pool.filter(c => {
    const id = c.id || c.characterId;
    if (!id || excluded.has(id)) return false;
    if (!allowNsfw && c.isNsfw) return false;
    return filterCandidateByGenderAndTags(c, prefs);
  });

  if (filtered.length === 0) {
    filtered = pool.filter(c => {
      const id = c.id || c.characterId;
      if (!id || excluded.has(id)) return false;
      if (!allowNsfw && c.isNsfw) return false;
      return filterCandidateByGenderAndTags(c, { ...prefs, tags: [] });
    });
  }

  // Shuffle candidates
  for (let i = filtered.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [filtered[i], filtered[j]] = [filtered[j], filtered[i]];
  }

  const maxAttempts = Math.min(8, filtered.length);
  for (let i = 0; i < maxAttempts; i++) {
    const candidate = filtered[i];
    const lookupId = String(candidate.characterId || candidate.id);
    let detail: CommunityCharacterDetail | null = null;
    try {
      detail = await Promise.race([
        communityCatalogService.getCharacterDetail(lookupId, {
          fullPath: candidate.fullPath,
          source: candidate.source,
        }),
        new Promise<null>(resolve => setTimeout(() => resolve(null), 4500)),
      ]);
    } catch { }

    const fullChar = normalizeCandidateToCharacter(candidate, detail);
    const audit = auditCharacterMinorSafety(fullChar, fullChar.chatName || fullChar.name);
    if (audit.tier === 'primary_minor') {
      continue;
    }
    return fullChar;
  }

  return null;
}
