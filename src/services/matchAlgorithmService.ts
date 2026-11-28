/**
 * NekoChat — Match Recommendation Algorithm Service
 * Algorithmic character discovery for Match Deck & For You feed:
 * - Persistent swiped/seen memory (IDs + normalized names prevent repeating/looping cards)
 * - Tag-aware catalog pagination (real Datacat tagIds + Chub fallback)
 * - Creator diversity spacing + 80/20 exploit/explore re-ranking
 * - Delegates all local taste/tag learning & scoring to tasteEngineService
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { CommunityCharacter, Character, Persona } from '../types';
import { communityCatalogService, POPULAR_COMMUNITY_CATEGORIES } from './communityCatalogService';
import { storageService } from './storageService';
import { tasteEngineService } from './tasteEngineService';
import {
  InteractionSignal,
  UserTasteProfile,
  MALE_TAGS,
  FEMALE_TAGS,
  MALE_NAME_TOKENS,
  FEMALE_NAME_TOKENS,
  isCharacterExplicitlyMale,
  isCharacterExplicitlyFemale,
  normalizeCandidateNameKey,
  resolveRemoteTagIds,
  scoreCandidateWithTaste,
} from './tasteEngineLogic';

export type { InteractionSignal, UserTasteProfile };
export {
  MALE_TAGS,
  FEMALE_TAGS,
  MALE_NAME_TOKENS,
  FEMALE_NAME_TOKENS,
  isCharacterExplicitlyMale,
  isCharacterExplicitlyFemale,
};

const STORAGE_KEY_SEEN = '@nekochat:match_seen_ids_v2';
const STORAGE_KEY_SEEN_NAMES = '@nekochat:match_seen_names_v2';

export interface ScoredMatchCharacter extends CommunityCharacter {
  affinityScore: number;
  matchReasons: string[];
}

export class MatchAlgorithmService {
  private seenIds = new Set<string>();
  private seenNames = new Set<string>();
  private followedCreatorHandles = new Set<string>();
  private currentPageByKey = new Map<string, number>();
  private isFetchingByKey = new Map<string, boolean>();
  private initialized = false;
  private tasteSubscribed = false;
  private initPromise: Promise<void> | null = null;
  private cachedProfile: UserTasteProfile | null = null;

  public async init(): Promise<void> {
    if (!this.tasteSubscribed) {
      this.tasteSubscribed = true;
      tasteEngineService.subscribe(() => {
        this.cachedProfile = null;
      });
    }
    if (this.initialized) {
      await tasteEngineService.init();
      return;
    }
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        const [, savedSeenRaw, savedNamesRaw] = await Promise.all([
          tasteEngineService.init(),
          AsyncStorage.getItem(STORAGE_KEY_SEEN),
          AsyncStorage.getItem(STORAGE_KEY_SEEN_NAMES),
        ]);

        if (savedSeenRaw) {
          const list: string[] = JSON.parse(savedSeenRaw);
          this.seenIds = new Set(Array.isArray(list) ? list : []);
        }
        if (savedNamesRaw) {
          const names: string[] = JSON.parse(savedNamesRaw);
          this.seenNames = new Set(Array.isArray(names) ? names : []);
        }
      } catch {
        this.seenIds = new Set();
        this.seenNames = new Set();
      } finally {
        this.initialized = true;
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  public async buildUserTasteProfile(): Promise<UserTasteProfile> {
    await this.init();
    const [profile, followed] = await Promise.all([
      tasteEngineService.buildUserTasteProfile(),
      storageService.getFollowedCreators().catch(() => [] as string[]),
    ]);
    this.followedCreatorHandles = new Set(
      followed.map(h => h.replace(/^@+/, '').toLowerCase().trim()).filter(Boolean)
    );
    this.cachedProfile = profile;
    return profile;
  }

  private addSeenEntry(charId: string, name?: string): void {
    if (charId) {
      this.seenIds.add(charId);
      while (this.seenIds.size > 2000) {
        const oldest = this.seenIds.values().next().value;
        if (!oldest) break;
        this.seenIds.delete(oldest);
      }
    }
    if (name) {
      const cleanName = normalizeCandidateNameKey(name);
      if (cleanName) {
        this.seenNames.add(cleanName);
        while (this.seenNames.size > 500) {
          const oldestName = this.seenNames.values().next().value;
          if (!oldestName) break;
          this.seenNames.delete(oldestName);
        }
      }
    }
  }

  public async unmarkSeen(charId: string, name?: string): Promise<void> {
    await this.init();
    if (charId) this.seenIds.delete(charId);
    if (name) {
      const cleanName = normalizeCandidateNameKey(name);
      if (cleanName) this.seenNames.delete(cleanName);
    }
    await this.persistSeen();
  }

  private async persistSeen(): Promise<void> {
    try {
      const trimmedIds = Array.from(this.seenIds).slice(-2000);
      const trimmedNames = Array.from(this.seenNames).slice(-500);
      await Promise.all([
        AsyncStorage.setItem(STORAGE_KEY_SEEN, JSON.stringify(trimmedIds)),
        AsyncStorage.setItem(STORAGE_KEY_SEEN_NAMES, JSON.stringify(trimmedNames)),
      ]);
    } catch {}
  }

  public async recordInteraction(
    character: CommunityCharacter | Character,
    signal: InteractionSignal
  ): Promise<void> {
    await this.init();
    const id = character.id || (character as any).characterId;
    if (!id) return;

    const shouldSaveSeen =
      signal === 'view' || signal === 'pass' || signal === 'chat' || signal === 'quick_skip';
    if (shouldSaveSeen) {
      this.addSeenEntry(id, character.name);
      await this.persistSeen();
    }

    await tasteEngineService.recordInteraction(character, signal);
    if (signal !== 'view') {
      this.cachedProfile = null;
    }
  }

  public async recordUserLike(
    character: CommunityCharacter | Character,
    nextLiked: boolean
  ): Promise<void> {
    await this.recordInteraction(character, nextLiked ? 'like' : 'unlike');
  }

  public isCharacterLiked(charId: string): boolean {
    return tasteEngineService.isCharacterLiked(charId);
  }

  public async markSwiped(
    charId: string,
    action: 'pass' | 'match',
    character?: CommunityCharacter
  ): Promise<void> {
    await this.init();
    this.addSeenEntry(charId, character?.name);

    if (character) {
      await this.recordInteraction(character, action === 'match' ? 'like' : 'pass');
      return;
    }

    await this.persistSeen();
  }

  public async resetSeen(): Promise<void> {
    this.seenIds.clear();
    this.seenNames.clear();
    this.currentPageByKey.clear();
    await Promise.all([
      AsyncStorage.removeItem(STORAGE_KEY_SEEN).catch(() => {}),
      AsyncStorage.removeItem(STORAGE_KEY_SEEN_NAMES).catch(() => {}),
    ]);
  }

  public scoreCharacter(
    candidate: CommunityCharacter,
    activePersona?: Persona,
    profile?: UserTasteProfile
  ): { score: number; reasons: string[] } {
    const taste = profile || this.cachedProfile;
    const { score, reasons } = scoreCandidateWithTaste({
      candidate,
      activePersona,
      profile: taste,
      followedCreators: this.followedCreatorHandles,
      creatorWeights: tasteEngineService.getState().creatorWeights,
    });
    return { score, reasons };
  }

  public async getLearnedRecommendations(
    limit: number = 3,
    activePersona?: Persona,
    opts?: { sfwOnly?: boolean; callerKey?: string }
  ): Promise<ScoredMatchCharacter[]> {
    const taste = await this.buildUserTasteProfile();

    if (!taste.hasLearnedPattern) {
      return [];
    }

    const queryTags = await tasteEngineService.getTopQueryTags(2);
    const targetFilters: string[] = [];
    if (taste.effectiveGender === 'female') targetFilters.push('female');
    else if (taste.effectiveGender === 'male') targetFilters.push('male');
    if (queryTags[0]) targetFilters.push(queryTags[0]);

    const batch = await this.getNextBatch(16, activePersona, targetFilters, {
      sfwOnly: opts?.sfwOnly,
      callerKey: opts?.callerKey || 'recommendations',
    });
    const filtered = batch.filter(c => {
      const check = scoreCandidateWithTaste({
        candidate: c,
        activePersona,
        profile: taste,
        followedCreators: this.followedCreatorHandles,
        creatorWeights: tasteEngineService.getState().creatorWeights,
      });
      return !check.blocked;
    });
    const highAffinity = filtered.filter(c => c.affinityScore >= 40);
    return (highAffinity.length > 0 ? highAffinity : filtered).slice(0, limit);
  }

  private rerankWithDiversity(candidates: ScoredMatchCharacter[]): ScoredMatchCharacter[] {
    if (candidates.length <= 2) return candidates;

    const creatorCounts = new Map<string, number>();
    const remaining = [...candidates].sort((a, b) => b.affinityScore - a.affinityScore);
    const ranked: ScoredMatchCharacter[] = [];

    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestAdjusted = -Infinity;
      const lastCreator =
        ranked.length > 0
          ? (ranked[ranked.length - 1].creatorName || '').toLowerCase().trim()
          : '';

      for (let i = 0; i < remaining.length; i++) {
        const item = remaining[i];
        const cKey = (item.creatorName || '').toLowerCase().trim();
        const priorCount = cKey ? creatorCounts.get(cKey) || 0 : 0;
        const diversityMultiplier = 1 / (1 + 0.35 * priorCount);
        const consecutivePenalty = cKey && cKey === lastCreator ? 0.65 : 1;
        const adjusted = item.affinityScore * diversityMultiplier * consecutivePenalty;

        if (adjusted > bestAdjusted) {
          bestAdjusted = adjusted;
          bestIdx = i;
        }
      }

      const [picked] = remaining.splice(bestIdx, 1);
      const pickedCreator = (picked.creatorName || '').toLowerCase().trim();
      if (pickedCreator) {
        creatorCounts.set(pickedCreator, (creatorCounts.get(pickedCreator) || 0) + 1);
      }
      ranked.push(picked);
    }

    if (ranked.length >= 6) {
      const explorePoolSize = Math.max(1, Math.floor(ranked.length * 0.2));
      const explorePool = ranked.splice(ranked.length - explorePoolSize, explorePoolSize);
      for (let slot = 4; explorePool.length > 0 && slot <= ranked.length; slot += 5) {
        const surprise = explorePool.shift()!;
        ranked.splice(slot, 0, {
          ...surprise,
          matchReasons:
            surprise.matchReasons.length > 0
              ? surprise.matchReasons
              : ['Fresh discovery for you'],
        });
      }
      if (explorePool.length > 0) {
        ranked.push(...explorePool);
      }
    }

    return ranked;
  }

  public async getNextBatch(
    limit: number = 20,
    activePersona?: Persona,
    filterTags?: string[] | string,
    opts?: { sfwOnly?: boolean; callerKey?: string; resetPage?: boolean }
  ): Promise<ScoredMatchCharacter[]> {
    await this.init();
    const normalizedFilterTags: string[] = (
      Array.isArray(filterTags)
        ? filterTags
        : filterTags
          ? [filterTags]
          : []
    )
      .map(t => t.trim().toLowerCase())
      .filter(t => t && t !== 'all');

    const bucketKey = `${opts?.callerKey || 'default'}::${normalizedFilterTags.slice().sort().join(',') || 'auto'}::${opts?.sfwOnly ? 'sfw' : 'all'}`;
    if (this.isFetchingByKey.get(bucketKey)) return [];
    this.isFetchingByKey.set(bucketKey, true);

    try {
      const profile = await this.buildUserTasteProfile();
      if (opts?.resetPage) {
        this.currentPageByKey.set(bucketKey, 1);
      }

      const hasExplicitGenderFilter =
        normalizedFilterTags.includes('female') || normalizedFilterTags.includes('male');
      const topQueryTags =
        normalizedFilterTags.length === 0 ? await tasteEngineService.getTopQueryTags(3) : [];

      const results: ScoredMatchCharacter[] = [];
      const seenInBatchIds = new Set<string>();
      const seenInBatchNames = new Set<string>();
      let attempts = 0;

      while (results.length < limit && attempts < 4) {
        attempts++;
        const page = this.currentPageByKey.get(bucketKey) || 1;
        const isLatestExplorePage = page % 3 === 0;
        const batchSort: 'trending' | 'latest' = isLatestExplorePage ? 'latest' : 'trending';

        // Build tagIds for this request: explicit filterTags take priority, otherwise blend gender + rotating top learned tag
        let pageTags: string[] = normalizedFilterTags;
        let chubSearchTerm: string | undefined =
          normalizedFilterTags.length > 0 ? normalizedFilterTags[0] : undefined;

        if (normalizedFilterTags.length === 0) {
          const queryList: string[] = [];
          if (profile.effectiveGender === 'female') queryList.push('female');
          else if (profile.effectiveGender === 'male') queryList.push('male');

          if (!isLatestExplorePage && topQueryTags.length > 0) {
            const rotatingTag = topQueryTags[(page - 1) % topQueryTags.length];
            queryList.push(rotatingTag);
            chubSearchTerm = rotatingTag;
          } else if (profile.effectiveGender !== 'none') {
            chubSearchTerm = profile.effectiveGender;
          }
          pageTags = queryList;
        }

        const remoteTagIds = resolveRemoteTagIds(pageTags, POPULAR_COMMUNITY_CATEGORIES);

        let res = await communityCatalogService.fetchDatacatCharacters({
          page,
          limit: 30,
          sort: batchSort,
          tagIds: remoteTagIds,
          sfwOnly: opts?.sfwOnly,
        });

        if (!res.characters || res.characters.length === 0) {
          res = await communityCatalogService.fetchChubCharacters({
            page,
            limit: 30,
            sort: batchSort,
            search: chubSearchTerm,
            sfwOnly: opts?.sfwOnly,
          });
        }

        this.currentPageByKey.set(bucketKey, page + 1);
        const candidates = res.characters || [];
        if (candidates.length === 0) break;

        for (const c of candidates) {
          if (opts?.sfwOnly && c.isNsfw) continue;
          const id = c.id || c.characterId;
          const nameKey = normalizeCandidateNameKey(c.name);

          if (this.seenIds.has(id) || seenInBatchIds.has(id)) continue;
          if (nameKey && (this.seenNames.has(nameKey) || seenInBatchNames.has(nameKey))) continue;

          if (normalizedFilterTags.length > 0) {
            const charTags = Array.isArray(c.tags)
              ? (c.tags as any[]).map(t =>
                  (typeof t === 'string'
                    ? t.toLowerCase().trim()
                    : String(t?.name || t?.slug || '').toLowerCase().trim())
                )
              : [];
            const charNameLower = (c.name || '').toLowerCase();
            const isMale = isCharacterExplicitlyMale(c);
            const isFemale = isCharacterExplicitlyFemale(c);

            const matches = normalizedFilterTags.some(filter => {
              if (filter === 'female') {
                if (isMale) return false;
                return (
                  isFemale ||
                  charTags.some(t => t.includes('female') || t.includes('girl') || t.includes('waifu'))
                );
              }
              if (filter === 'male') {
                if (isFemale) return false;
                return (
                  isMale ||
                  charTags.some(t => t.includes('male') || t.includes('boy') || t.includes('husbando'))
                );
              }
              return charTags.some(t => t.includes(filter)) || charNameLower.includes(filter);
            });

            if (!matches) continue;
          }

          const { score, reasons, blocked } = scoreCandidateWithTaste({
            candidate: c,
            activePersona,
            profile,
            followedCreators: this.followedCreatorHandles,
            creatorWeights: tasteEngineService.getState().creatorWeights,
            ignoreGenderBlock: hasExplicitGenderFilter,
          });

          if (blocked) continue;

          seenInBatchIds.add(id);
          if (nameKey) seenInBatchNames.add(nameKey);

          results.push({
            ...c,
            affinityScore: score,
            matchReasons: reasons,
          });

          if (results.length >= limit) break;
        }
      }

      return this.rerankWithDiversity(results);
    } finally {
      this.isFetchingByKey.set(bucketKey, false);
    }
  }
}

export const matchAlgorithmService = new MatchAlgorithmService();
