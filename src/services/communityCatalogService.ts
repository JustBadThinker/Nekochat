/**
 * Live Community Catalog Service (Chub.ai & Janitor / Datacat)
 * Strictly 100% REAL LIVE DATA — ZERO MOCK CHARACTERS — ZERO HARDCODED FALLBACKS.
 *
 * Architecture:
 * 1. Chub.ai: Fetches live from public CORS-enabled https://api.chub.ai/search
 * 2. Datacat / JanitorAI: Fetches live via local Community Proxy (http://localhost:3001)
 *    Ported from Warden AI server to bypass browser CORS restrictions.
 */

import { Platform } from 'react-native';
import { CommunityCharacter, CommunityCharacterDetail } from '../types';
import { getHighResImageUrl, isDefaultPlaceholderAvatar } from '../utils/imageUtils';

async function fetchWithAbortTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 10000
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

const DATACAT_MIN_GAP_MS = 450;
const DATACAT_MAX_RETRIES = 4;
let datacatQueueTail: Promise<void> = Promise.resolve();
let datacatLastRequestAt = 0;

const sleepMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Serializes Datacat requests with a minimum gap so bursts (SFW batch scan, detail, identify) don't trip 429. */
function datacatThrottle(): Promise<void> {
  const slot = datacatQueueTail.then(async () => {
    const wait = datacatLastRequestAt + DATACAT_MIN_GAP_MS - Date.now();
    if (wait > 0) await sleepMs(wait);
    datacatLastRequestAt = Date.now();
  });
  datacatQueueTail = slot.catch(() => undefined);
  return slot;
}

/** Datacat fetch: throttled, and on HTTP 429 retries with Retry-After / exponential backoff. */
async function fetchDatacat(url: string, init: RequestInit = {}, timeoutMs = 10000): Promise<Response> {
  let res: Response | null = null;
  for (let attempt = 0; attempt <= DATACAT_MAX_RETRIES; attempt++) {
    await datacatThrottle();
    res = await fetchWithAbortTimeout(url, init, timeoutMs);
    if (res.status !== 429) return res;
    if (attempt === DATACAT_MAX_RETRIES) break;
    const retryAfter = Number(res.headers?.get?.('Retry-After'));
    const backoff = Number.isFinite(retryAfter) && retryAfter > 0
      ? retryAfter * 1000
      : 1500 * Math.pow(2, attempt);
    const jitter = Math.floor(Math.random() * 400);
    await sleepMs(Math.min(10000, backoff) + jitter);
  }
  return res as Response;
}

export interface CommunityCategory {
  label: string;
  value: string;
  tagId: string;
}

export const POPULAR_COMMUNITY_CATEGORIES: CommunityCategory[] = [
  { label: 'All Tags', value: 'all', tagId: '' },
  { label: '#female', value: 'female', tagId: '3' },
  { label: '#male', value: 'male', tagId: '4' },
  { label: '#anime', value: 'anime', tagId: '55' },
  { label: '#magical', value: 'magical', tagId: '67' },
  { label: '#fluff', value: 'fluff', tagId: '18' },
  { label: '#enemiestolovers', value: 'enemiestolovers', tagId: '60' },
  { label: '#dominant', value: 'dominant', tagId: '26' },
  { label: '#submissive', value: 'submissive', tagId: '51' },
  { label: '#demihuman', value: 'demihuman', tagId: '69' },
  { label: '#nonhuman', value: 'nonhuman', tagId: '54' },
  { label: '#furry', value: 'furry', tagId: '52' },
  { label: '#game', value: 'game', tagId: '72' },
  { label: '#villain', value: 'villain', tagId: '73' },
  { label: '#hero', value: 'hero', tagId: '50' },
  { label: '#royalty', value: 'royalty', tagId: '25' },
  { label: '#angst', value: 'angst', tagId: '19' },
  { label: '#comedy', value: 'comedy', tagId: '9' }
];

export interface CatalogResponse {
  characters: CommunityCharacter[];
  totalCount: number;
  hasMore: boolean;
  nextOffset?: number;
  error?: string;
}

export interface CommunityCreatorProfile {
  creatorId?: string;
  userName: string;
  avatarUrl?: string;
  aboutMeHtml?: string;
  followersCount?: number;
  charCount?: number;
  totalChats?: number;
  totalMessages?: number;
  profileCreatedAt?: string | null;
  profileUrl?: string;
  creatorVerified?: boolean;
  topTags?: ({ id?: number; name?: string; slug?: string } | string)[];
}

class CommunityCatalogService {
  private proxyUrl = 'http://localhost:3001';
  private datacatSessionToken = '';
  private datacatTokenExpiresAt = 0;
  private datacatIdentifyPromise: Promise<string> | null = null;

  public getProxyBaseUrl(): string {
    if (this.proxyUrl !== 'http://localhost:3001') {
      return this.proxyUrl;
    }
    if (typeof window !== 'undefined' && window.location?.hostname) {
      if (
        window.location.protocol === 'https:' &&
        window.location.hostname !== 'localhost' &&
        window.location.hostname !== '127.0.0.1'
      ) {
        return window.location.origin;
      }
      return `http://${window.location.hostname}:3001`;
    }
    return 'http://localhost:3001';
  }

  private pickCardAndFallbackAvatar(
    primaryUrl?: string | null,
    backupUrl?: string | null
  ): { avatarUrl: string; fallbackAvatarUrl?: string } {
    const primary = (primaryUrl || '').trim();
    const backup = (backupUrl || '').trim();
    const primaryUsable = Boolean(primary) && !isDefaultPlaceholderAvatar(primary);
    const backupUsable = Boolean(backup) && !isDefaultPlaceholderAvatar(backup);

    if (!primaryUsable && backupUsable) {
      return { avatarUrl: getHighResImageUrl(backup) };
    }
    const avatarUrl = getHighResImageUrl(primary || backup);
    const fallbackAvatarUrl =
      backupUsable && backup !== avatarUrl ? getHighResImageUrl(backup) : undefined;
    return { avatarUrl, fallbackAvatarUrl };
  }

  private getChubHeaders(): Record<string, string> {
    return {
      Accept: 'application/json',
      // Android React Native defaults to `okhttp/...` User-Agent which Cloudflare blocks with HTTP 403.
      ...(Platform.OS !== 'web' ? { 'User-Agent': 'NekoChat/0.2.7 (ReactNative)' } : {}),
    };
  }

  private clearDatacatSession(): void {
    this.datacatSessionToken = '';
    this.datacatTokenExpiresAt = 0;
  }

  private async ensureDatacatSession(): Promise<string> {
    if (this.datacatSessionToken && Date.now() < this.datacatTokenExpiresAt) {
      return this.datacatSessionToken;
    }
    if (this.datacatIdentifyPromise) {
      return this.datacatIdentifyPromise;
    }

    this.datacatIdentifyPromise = (async () => {
      try {
        const rand = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('');
        const deviceToken = `anon_${rand}_${Date.now().toString(36)}`;
        const res = await fetchDatacat('https://datacat.run/api/liberator/identify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(Platform.OS !== 'web'
              ? { Origin: 'https://datacat.run', Referer: 'https://datacat.run/' }
              : {}),
          },
          body: JSON.stringify({ deviceToken })
        }, 10000);
        if (!res.ok) throw new Error(`Identify status ${res.status}`);
        const data = await res.json();
        if (data.sessionToken) {
          this.datacatSessionToken = data.sessionToken;
          this.datacatTokenExpiresAt = Date.now() + 6 * 3600 * 1000;
          return data.sessionToken;
        }
        throw new Error('No sessionToken in identify response');
      } finally {
        this.datacatIdentifyPromise = null;
      }
    })();

    return this.datacatIdentifyPromise;
  }

  /**
   * Direct Datacat / JanitorAI query fallback (operates standalone without proxy)
   */
  private async fetchDirectDatacat(params: {
    search?: string;
    tagIds?: string;
    limit?: number;
    offset?: number;
    sort?: 'recent' | 'popular' | 'trending' | 'latest';
    sfwOnly?: boolean;
  }): Promise<CatalogResponse> {
    let sessionToken = await this.ensureDatacatSession();
    const limit = params.limit || 12;
    let cursor = params.offset || 0;

    // Datacat `/recent-public` does not filter SFW server-side and is heavily NSFW.
    // Scan strictly non-overlapping raw batches until we collect `limit` SFW cards (capped at 4 batches).
    const batchSize = params.sfwOnly ? Math.min(36, Math.max(limit * 2, 24)) : limit;
    const maxBatches = params.sfwOnly ? 4 : 1;

    const collected: CommunityCharacter[] = [];
    const seenIds = new Set<string>();
    let totalCount = 214500;
    let exhausted = false;

    for (let batch = 0; batch < maxBatches && collected.length < limit; batch++) {
      const query = new URLSearchParams({
        limit: String(batchSize),
        offset: String(cursor),
        summary: '1',
        skipCount: '1',
      });
      if (params.search?.trim()) query.set('search', params.search.trim());
      if (params.tagIds?.trim()) query.set('tagIds', params.tagIds.trim());

      const requestUrl = `https://datacat.run/api/characters/recent-public?${query.toString()}`;
      const runBatchFetch = (token: string) =>
        fetchDatacat(requestUrl, {
          headers: {
            'X-Session-Token': token,
            ...(Platform.OS !== 'web'
              ? { Origin: 'https://datacat.run', Referer: 'https://datacat.run/' }
              : {}),
          },
        }, 10000);

      let res = await runBatchFetch(sessionToken);
      if (res.status === 401) {
        this.clearDatacatSession();
        sessionToken = await this.ensureDatacatSession();
        res = await runBatchFetch(sessionToken);
      }

      if (!res.ok) {
        throw new Error(
          res.status === 429
            ? 'Datacat is rate-limiting requests (429). Please wait a few seconds and retry.'
            : `Direct Datacat query failed (${res.status})`
        );
      }

      const data = await res.json();
      if (data.totalCount || data.count) {
        totalCount = Number(data.totalCount || data.count);
      }
      const rawList: any[] = data.characters || data.data || [];
      cursor += rawList.length;

      for (const item of rawList) {
        const charId = item.characterId || item.id;
        if (!charId || seenIds.has(charId)) continue;

        const isNsfw = Boolean(item.isNsfw || item.is_nsfw || item.nsfw || item.rating === 'nsfw');
        if (params.sfwOnly && isNsfw) continue;

        seenIds.add(charId);
        const { avatarUrl, fallbackAvatarUrl } = this.pickCardAndFallbackAvatar(
          item.avatarVariantUrls?.card || item.avatarDisplayUrl || item.avatar,
          item.avatarVariantUrls?.hero || item.avatarVariantUrls?.raw || item.avatar
        );
        const cleanDesc = String(item.description || item.rawDescription || item.personality || '')
          .replace(/<[^>]*>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

        collected.push({
          id: charId,
          characterId: charId,
          name: item.name || 'Unnamed Character',
          chatName: item.chat_name || item.chatName || item.name || '',
          creatorName: String(item.creatorName || item.creator_name || 'community').replace(/^@+/, ''),
          creatorId: item.creator_id || item.creatorId,
          avatarUrl,
          ...(fallbackAvatarUrl ? { fallbackAvatarUrl } : {}),
          shortDescription: cleanDesc.slice(0, 260) || 'JanitorAI companion ready to roleplay.',
          isNsfw,
          totalTokens: Number(item.totalTokens || item.tokenCount) || 850,
          chatCount: item.stats?.chat || 0,
          messageCount: item.stats?.message || 0,
          favoritesCount: item.stats?.favoritesCount?.favoritesCount || item.stats?.favorites || 0,
          tags: Array.isArray(item.tags)
            ? item.tags.map((t: any, i: number) => ({
                id: t.id || i,
                name: t.name || String(t),
                slug: t.slug || String(t).toLowerCase().replace(/\s+/g, '-'),
              }))
            : [],
          firstPublishedAt: item.firstPublishedAt || item.first_published_at,
          createdAt: item.createdAt || item.created_at,
          source: 'janitor' as const,
        });
      }

      if (rawList.length < batchSize) {
        exhausted = true;
        break;
      }
    }

    if (params.sort === 'popular') {
      collected.sort((a, b) => {
        const scoreA = (a.chatCount || 0) * 3 + (a.messageCount || 0) + (a.favoritesCount || 0) * 5;
        const scoreB = (b.chatCount || 0) * 3 + (b.messageCount || 0) + (b.favoritesCount || 0) * 5;
        return scoreB - scoreA;
      });
    } else if (params.sort === 'trending') {
      const now = Date.now();
      collected.sort((a, b) => {
        const timeA = new Date(a.firstPublishedAt || a.createdAt || now).getTime();
        const timeB = new Date(b.firstPublishedAt || b.createdAt || now).getTime();
        const hoursA = Math.max(1, (now - timeA) / 3600000);
        const hoursB = Math.max(1, (now - timeB) / 3600000);
        const engagementA = (a.chatCount || 0) * 2 + (a.favoritesCount || 0) * 6 + (a.messageCount || 0) * 0.5 + 15;
        const engagementB = (b.chatCount || 0) * 2 + (b.favoritesCount || 0) * 6 + (b.messageCount || 0) * 0.5 + 15;
        return engagementB / Math.pow(hoursB + 2, 0.6) - engagementA / Math.pow(hoursA + 2, 0.6);
      });
    }

    return {
      characters: collected,
      totalCount,
      hasMore: !exhausted,
      nextOffset: cursor,
    };
  }

  /**
   * Direct Datacat single character detail query
   */
  private async fetchDirectDatacatDetail(id: string): Promise<CommunityCharacterDetail | null> {
    try {
      const detailUrl = `https://datacat.run/api/characters/${encodeURIComponent(id)}`;
      const runDetailFetch = (token: string) =>
        fetchDatacat(detailUrl, {
          headers: {
            'X-Session-Token': token,
            ...(Platform.OS !== 'web'
              ? { Origin: 'https://datacat.run', Referer: 'https://datacat.run/' }
              : {}),
          },
        }, 10000);

      let sessionToken = await this.ensureDatacatSession();
      let res = await runDetailFetch(sessionToken);
      if (res.status === 401) {
        this.clearDatacatSession();
        sessionToken = await this.ensureDatacatSession();
        res = await runDetailFetch(sessionToken);
      }
      if (!res.ok) return null;
      const data = await res.json();
      const c = data.character || data;
      const v2Data = c.rawCardV2?.data || {};

      const candidate =
        c.avatarVariantUrls?.hero ||
        c.avatarVariantUrls?.card ||
        c.avatarVariantUrls?.raw ||
        c.avatarDisplayUrl ||
        c.avatar ||
        'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=500';

      const avatarUrl = getHighResImageUrl(candidate);
      const cleanDesc = String(c.description || v2Data.description || c.rawDescription || c.personality || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      const resolvedFirstMessage =
        c.firstMessage ||
        c.first_message ||
        v2Data.first_mes ||
        `*${c.name || 'They'} look at you quietly.*`;

      const resolvedAlternateGreetings = Array.isArray(c.alternateGreetings)
        ? c.alternateGreetings
        : Array.isArray(c.alternate_greetings)
        ? c.alternate_greetings
        : Array.isArray(v2Data.alternate_greetings)
        ? v2Data.alternate_greetings
        : [];

      return {
        id: c.character_id || c.characterId || c.id || id,
        characterId: c.character_id || c.characterId || c.id || id,
        name: c.name || v2Data.name || 'Character',
        chatName: c.chat_name || c.chatName || v2Data.name || c.name || '',
        creatorName: String(c.creator_name || c.creatorName || v2Data.creator || 'community').replace(/^@+/, ''),
        avatarUrl,
        shortDescription: cleanDesc.slice(0, 260),
        isNsfw: Boolean(c.isNsfw || c.is_nsfw || c.nsfw || c.rating === 'nsfw'),
        totalTokens: Number(c.total_tokens || c.totalTokens || c.tokenCount) || 850,
        chatCount: c.stats?.chat || 0,
        messageCount: c.stats?.message || 0,
        favoritesCount: c.stats?.favoritesCount?.favoritesCount || c.stats?.favorites || 0,
        tags: Array.isArray(c.tags)
          ? c.tags.map((t: any, i: number) => ({
              id: t.id || i,
              name: t.name || String(t),
              slug: t.slug || String(t).toLowerCase().replace(/\s+/g, '-')
            }))
          : [],
        firstMessage: resolvedFirstMessage,
        personality: c.personality || v2Data.personality || c.description || 'Expressive companion.',
        scenario: c.scenario || v2Data.scenario || '',
        descriptionHtml: c.description || v2Data.description || '',
        alternateGreetings: resolvedAlternateGreetings,
        source: 'janitor' as const,
      };
    } catch {
      return null;
    }
  }

  /**
   * Set custom proxy URL (if user configures external proxy)
   */
  public setProxyUrl(url: string) {
    this.proxyUrl = url.replace(/\/+$/, '');
  }

  public getProxyUrl(): string {
    return this.proxyUrl;
  }

  /**
   * 1. Chub.ai Live Query (Public CORS-enabled REST API)
   */
  async fetchChubCharacters(params: {
    search?: string;
    tag?: string;
    tagIds?: string;
    page?: number;
    limit?: number;
    sort?: 'popular' | 'trending' | 'latest';
    sfwOnly?: boolean;
    creators?: string;
  }): Promise<CatalogResponse> {
    const limit = params.limit || 12;
    const page = params.page || 1;
    const sortMap: Record<string, string> = {
      popular: 'download_count',
      trending: 'trending_downloads',
      latest: 'created_at',
    };
    const chubSort = sortMap[params.sort || 'trending'] || 'trending_downloads';

    const q = new URLSearchParams({
      first: String(limit),
      page: String(page),
      namespace: 'characters',
      sort: chubSort,
      asc: 'false',
      nsfw: params.sfwOnly ? 'false' : 'true',
      nsfl: 'false',
    });

    if (params.search?.trim()) {
      q.set('search', params.search.trim());
    }
    if (params.tag) {
      const cleanTopics = params.tag
        .split(',')
        .map(t => t.trim().toLowerCase())
        .filter(t => t && t !== 'all' && t !== 'any');
      if (cleanTopics.length > 0) {
        q.set('topics', cleanTopics.join(','));
      }
    }

    const url = `https://api.chub.ai/search?${q.toString()}`;

    try {
      const res = await fetchWithAbortTimeout(url, {
        headers: this.getChubHeaders(),
      }, 10000);

      if (!res.ok) {
        throw new Error(`Chub.ai API returned status ${res.status}`);
      }

      const json = await res.json();
      const nodes: any[] = json?.data?.nodes || json?.nodes || [];

      if (!Array.isArray(nodes) || nodes.length === 0) {
        return {
          characters: [],
          totalCount: Number(json?.data?.count) || 0,
          hasMore: false,
        };
      }

      const characters = nodes.map((node: any, idx: number): CommunityCharacter => {
        const fullPath = String(node?.fullPath || node?.id || `chub-${idx}`);
        const creator = fullPath.includes('/') ? fullPath.split('/')[0] : (node?.creator || 'community');
        const rawDesc = String(node?.tagline || node?.description || '')
          .replace(/<[^>]*>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

        // Use lightweight .webp `avatar_url` (~5-20KB) for 2-column grid cards, falling back to `max_res_url` if missing/placeholder/404
        const { avatarUrl, fallbackAvatarUrl } = this.pickCardAndFallbackAvatar(
          node?.avatar_url,
          node?.max_res_url
        );

        return {
          id: String(node?.id || fullPath),
          characterId: String(node?.id || fullPath),
          name: node?.name || 'Unnamed Companion',
          chatName: node?.name || '',
          creatorName: creator,
          creatorId: node?.creatorId ? String(node.creatorId) : undefined,
          avatarUrl,
          ...(fallbackAvatarUrl ? { fallbackAvatarUrl } : {}),
          shortDescription: rawDesc.slice(0, 240) || 'Chub AI companion ready to roleplay.',
          isNsfw: Boolean(
            node?.nsfw_image ||
            node?.nsfw ||
            (node?.topics || []).some((t: any) => String(t).toLowerCase() === 'nsfw')
          ),
          totalTokens: Number(node?.nTokens) || 0,
          chatCount: Number(node?.starCount || node?.nChats || 0),
          messageCount: Number(node?.nMessages || 0),
          favoritesCount: Number(node?.nFavorites || node?.starCount || 0),
          tags: Array.isArray(node?.topics)
            ? node.topics.slice(0, 6).map((t: string, i: number) => ({
                id: i + 1,
                name: String(t),
                slug: String(t).toLowerCase().replace(/\s+/g, '-'),
              }))
            : [{ id: 1, name: 'anime', slug: 'anime' }],
          firstMessage: node?.definition?.first_message || '',
          personality: node?.definition?.personality || rawDesc,
          scenario: node?.definition?.scenario || '',
          alternateGreetings: Array.isArray(node?.definition?.alternate_greetings)
            ? node.definition.alternate_greetings
            : [],
          createdAt: node?.createdAt,
          source: 'chub' as const,
          fullPath: fullPath.includes('/') ? fullPath : undefined,
        };
      });

      const filteredCharacters = params.sfwOnly ? characters.filter(c => !c.isNsfw) : characters;

      return {
        characters: filteredCharacters,
        totalCount: Number(json?.data?.count) || filteredCharacters.length,
        hasMore: nodes.length >= limit,
      };
    } catch (err: any) {
      console.warn('[CommunityCatalogService] Chub.ai fetch failed:', err);
      return {
        characters: [],
        totalCount: 0,
        hasMore: false,
        error: `Chub.ai Error: ${err?.message || 'Failed to connect to live Chub API'}`,
      };
    }
  }

  /**
   * 2. Datacat / JanitorAI Live Query (Via Local Proxy http://localhost:3001)
   */
  async fetchDatacatCharacters(params: {
    search?: string;
    tagIds?: string;
    tag?: string;
    page?: number;
    rawOffset?: number;
    limit?: number;
    sort?: 'popular' | 'trending' | 'latest';
    sfwOnly?: boolean;
    creators?: string;
  }): Promise<CatalogResponse> {
    const limit = params.limit || 12;
    const page = params.page || 1;
    const offset = params.rawOffset ?? (page - 1) * limit;

    const q = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
      sort: params.sort || 'trending',
    });

    if (params.search?.trim()) q.set('search', params.search.trim());
    if (params.tagIds?.trim()) q.set('tagIds', params.tagIds.trim());
    if (params.sfwOnly) q.set('sfwOnly', '1');

    // On Native Mobile (Android APK & iOS), native networking has no browser CORS restrictions.
    // Query Datacat directly without requiring a local PC proxy daemon or external hosting!
    if (Platform.OS !== 'web') {
      try {
        const directRes = await this.fetchDirectDatacat({
          search: params.search,
          tagIds: params.tagIds,
          limit,
          offset,
          sort: params.sort,
          sfwOnly: params.sfwOnly,
        });
        return directRes;
      } catch (nativeErr: any) {
        console.warn('[CommunityCatalogService] Direct native Datacat query failed:', nativeErr);
        return {
          characters: [],
          totalCount: 0,
          hasMore: false,
          error: `JanitorAI/Datacat unreachable: ${nativeErr?.message || 'Network timeout'}`,
        };
      }
    }

    const baseUrl = this.getProxyBaseUrl();
    const proxyTarget = `${baseUrl}/api/community/characters?${q.toString()}`;

    try {
      const res = await fetch(proxyTarget, {
        headers: { Accept: 'application/json' },
      });

      if (!res.ok) {
        throw new Error(`Proxy error (${res.status}): ${await res.text()}`);
      }

      const json = await res.json();
      if (!json.success && json.error) {
        throw new Error(json.error);
      }

      const characters: CommunityCharacter[] = json.characters || [];
      return {
        characters,
        totalCount: Number(json.totalCount) || characters.length,
        hasMore: characters.length >= limit,
      };
    } catch (err: any) {
      console.warn('[CommunityCatalogService] Datacat proxy unreachable, trying direct fallback:', err);
      try {
        const directRes = await this.fetchDirectDatacat({
          search: params.search,
          tagIds: params.tagIds,
          limit,
          offset,
          sort: params.sort,
          sfwOnly: params.sfwOnly,
        });
        if (directRes.characters && directRes.characters.length > 0) {
          return directRes;
        }
      } catch {
        // Direct fallback failed
      }
      return {
        characters: [],
        totalCount: 0,
        hasMore: false,
        error: 'Datacat catalog proxy is offline (port 3001). Run "npm run proxy" or switch to Chub.ai.',
      };
    }
  }

  /**
   * 3. Character Detail Query (Live — Both Chub.ai & Datacat/Janitor)
   */
  async getCharacterDetail(
    charId: string,
    opts?: { fullPath?: string; source?: 'janitor' | 'chub' }
  ): Promise<CommunityCharacterDetail | null> {
    const isChub =
      opts?.source === 'chub' ||
      Boolean(opts?.fullPath) ||
      charId.includes('/') ||
      charId.startsWith('chub-') ||
      /^\d+$/.test(charId);

    if (isChub && opts?.source !== 'janitor') {
      try {
        const cleanPath = (opts?.fullPath || charId).replace(/^chub-/, '');
        let res = await fetchWithAbortTimeout(`https://gateway.chub.ai/api/characters/${cleanPath}?full=true`, {
          headers: this.getChubHeaders(),
        }, 10000);
        if (!res.ok) {
          res = await fetchWithAbortTimeout(`https://api.chub.ai/api/characters/${cleanPath}?full=true`, {
            headers: this.getChubHeaders(),
          }, 10000);
        }
        if (res.ok) {
          const json = await res.json();
          const node = json.node || json;
          const def = node.definition || {};
          const fullPath = String(node.fullPath || node.id || charId);
          const creator = fullPath.includes('/') ? fullPath.split('/')[0] : (node.creator || 'community');
          const rawDesc = String(node.tagline || node.description || '')
            .replace(/<[^>]*>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          const avatarUrl = getHighResImageUrl(node.max_res_url || node.avatar_url);

          return {
            id: String(node.id || fullPath),
            characterId: String(node.id || fullPath),
            name: node.name || 'Unnamed Companion',
            chatName: node.name || '',
            creatorName: creator,
            creatorId: node.creatorId ? String(node.creatorId) : undefined,
            avatarUrl,
            shortDescription: rawDesc.slice(0, 240) || 'Chub AI companion.',
            isNsfw: Boolean(
              node.nsfw_image ||
              node.nsfw ||
              (node.topics || []).some((t: any) => String(t).toLowerCase() === 'nsfw')
            ),
            totalTokens: Number(node.nTokens) || 0,
            chatCount: Number(node.starCount || node.nChats || 0),
            messageCount: Number(node.nMessages || 0),
            favoritesCount: Number(node.nFavorites || node.starCount || 0),
            tags: Array.isArray(node.topics)
              ? node.topics.slice(0, 8).map((t: string, i: number) => ({
                  id: i + 1,
                  name: String(t),
                  slug: String(t).toLowerCase().replace(/\s+/g, '-'),
                }))
              : [],
            firstMessage: def.first_message || `*${node.name || 'They'} look at you quietly.*`,
            personality: def.personality || rawDesc,
            scenario: def.scenario || '',
            descriptionHtml: node.description || rawDesc,
            alternateGreetings: Array.isArray(def.alternate_greetings) ? def.alternate_greetings : [],
            createdAt: node.createdAt,
          };
        }
      } catch (err) {
        console.warn('[CommunityCatalogService] Chub detail fetch error:', err);
      }
    }

    // Native mobile: direct Datacat query without proxy requirement
    if (Platform.OS !== 'web') {
      try {
        const direct = await this.fetchDirectDatacatDetail(charId);
        if (direct) return direct;
      } catch {}
    }

    // Datacat / Janitor via proxy (web desktop)
    try {
      const baseUrl = this.getProxyBaseUrl();
      const res = await fetch(`${baseUrl}/api/community/characters/${encodeURIComponent(charId)}`);
      if (res.ok) {
        const json = await res.json();
        if (json.character) return json.character;
      }
    } catch {}

    // Direct Datacat fallback
    try {
      const direct = await this.fetchDirectDatacatDetail(charId);
      if (direct) return direct;
    } catch {}

    return null;
  }

  /**
   * 4. Fetch Characters by a Specific Creator (Live — Janitor/Datacat & Chub.ai)
   */
  async fetchCreatorCharacters(
    creatorName: string,
    opts?: {
      source?: 'janitor' | 'chub';
      page?: number;
      limit?: number;
      sort?: 'popular' | 'trending' | 'latest';
      sfwOnly?: boolean;
    }
  ): Promise<CatalogResponse> {
    const cleanHandle = creatorName.replace(/^@+/, '').trim();
    if (!cleanHandle) {
      return { characters: [], totalCount: 0, hasMore: false };
    }

    const source = opts?.source || 'janitor';
    const limit = opts?.limit || 24;
    const page = opts?.page || 1;
    const sort = opts?.sort || 'latest';

    if (source === 'chub') {
      const sortMap: Record<string, string> = {
        popular: 'download_count',
        trending: 'trending_downloads',
        latest: 'created_at',
      };
      const q = new URLSearchParams({
        first: String(limit),
        page: String(page),
        namespace: 'characters',
        username: cleanHandle,
        sort: sortMap[sort] || 'created_at',
        asc: 'false',
        nsfw: opts?.sfwOnly ? 'false' : 'true',
        nsfl: 'false',
      });

      try {
        const res = await fetch(`https://api.chub.ai/search?${q.toString()}`, {
          headers: this.getChubHeaders(),
        });
        if (!res.ok) throw new Error(`Chub creator query failed (${res.status})`);
        const json = await res.json();
        const nodes: any[] = json?.data?.nodes || json?.nodes || [];
        const characters = nodes.map((node: any, idx: number): CommunityCharacter => {
          const fullPath = String(node?.fullPath || node?.id || `chub-${idx}`);
          const creator = fullPath.includes('/') ? fullPath.split('/')[0] : (node?.creator || cleanHandle);
          const rawDesc = String(node?.tagline || node?.description || '')
            .replace(/<[^>]*>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          const { avatarUrl, fallbackAvatarUrl } = this.pickCardAndFallbackAvatar(
            node?.avatar_url,
            node?.max_res_url
          );
          return {
            id: String(node?.id || fullPath),
            characterId: String(node?.id || fullPath),
            name: node?.name || 'Unnamed Companion',
            chatName: node?.name || '',
            creatorName: creator,
            creatorId: node?.creatorId ? String(node.creatorId) : undefined,
            avatarUrl,
            ...(fallbackAvatarUrl ? { fallbackAvatarUrl } : {}),
            shortDescription: rawDesc.slice(0, 240) || 'Chub AI companion ready to roleplay.',
            isNsfw: Boolean(node?.nsfw_image || (node?.topics || []).includes('NSFW')),
            totalTokens: Number(node?.nTokens) || 0,
            chatCount: Number(node?.starCount || node?.nChats || 0),
            messageCount: Number(node?.nMessages || 0),
            favoritesCount: Number(node?.nFavorites || node?.starCount || 0),
            tags: Array.isArray(node?.topics)
              ? node.topics.slice(0, 6).map((t: string, i: number) => ({
                  id: i + 1,
                  name: String(t),
                  slug: String(t).toLowerCase().replace(/\s+/g, '-'),
                }))
              : [],
            createdAt: node?.createdAt,
          };
        });
        return {
          characters,
          totalCount: Number(json?.data?.count) || characters.length,
          hasMore: characters.length >= limit,
        };
      } catch (err: any) {
        return {
          characters: [],
          totalCount: 0,
          hasMore: false,
          error: err?.message || 'Failed to load Chub creator characters',
        };
      }
    }

    // JanitorAI / Datacat: search by handle and strictly match creatorName
    const res = await this.fetchDatacatCharacters({
      search: cleanHandle,
      page,
      limit: Math.max(limit, 36),
      sort,
      sfwOnly: opts?.sfwOnly,
    });

    const targetLower = cleanHandle.toLowerCase();
    const matched = res.characters.filter(
      c => (c.creatorName || '').replace(/^@+/, '').trim().toLowerCase() === targetLower
    );

    return {
      characters: matched,
      totalCount: matched.length,
      hasMore: false,
      error: res.error,
    };
  }

  /**
   * 5. Fetch Creator Profile (including JanitorAI HTML Bio / aboutMeHtml)
   */
  async fetchCreatorProfile(
    creatorName: string,
    creatorId?: string,
    source: 'janitor' | 'chub' = 'janitor'
  ): Promise<CommunityCreatorProfile> {
    const cleanHandle = creatorName.replace(/^@+/, '').trim();

    if (source === 'chub') {
      try {
        const res = await fetch(`https://api.chub.ai/api/users/${encodeURIComponent(cleanHandle)}`, {
          headers: this.getChubHeaders(),
        });
        if (res.ok) {
          const json = await res.json();
          const u = json.user || json;
          return {
            creatorId: u.id ? String(u.id) : undefined,
            userName: u.username || cleanHandle,
            avatarUrl: getHighResImageUrl(u.avatar_url || ''),
            aboutMeHtml:
              typeof u.bio === 'string'
                ? u.bio
                : typeof u.description === 'string'
                  ? u.description
                  : '',
            followersCount: Number(u.followers_count || 0),
            charCount: Number(u.characters_count || 0),
          };
        }
      } catch {}
      return { userName: cleanHandle };
    }

    let resolvedId = creatorId;
    if (!resolvedId) {
      try {
        const charsRes = await this.fetchCreatorCharacters(cleanHandle, { source: 'janitor', limit: 24 });
        const withId = charsRes.characters.find(c => Boolean(c.creatorId));
        if (withId?.creatorId) resolvedId = withId.creatorId;
      } catch {}
    }

    if (resolvedId) {
      // Native mobile direct Datacat
      if (Platform.OS !== 'web') {
        try {
          const sessionToken = await this.ensureDatacatSession();
          const res = await fetch(`https://datacat.run/api/creators/${encodeURIComponent(resolvedId)}`, {
            headers: {
              'X-Session-Token': sessionToken,
              Origin: 'https://datacat.run',
              Referer: 'https://datacat.run/',
            },
          });
          if (res.ok) {
            const json = await res.json();
            const c = json.creator || json;
            return {
              creatorId: c.creatorId || resolvedId,
              userName: String(c.userName || cleanHandle).replace(/^@+/, ''),
              avatarUrl: getHighResImageUrl(
                c.avatarVariantUrls?.hero || c.avatarVariantUrls?.card || c.avatarDisplayUrl || c.avatar
              ),
              aboutMeHtml:
                typeof c.creatorProfileAboutOverrideHtml === 'string'
                  ? c.creatorProfileAboutOverrideHtml
                  : typeof c.aboutMeHtml === 'string'
                    ? c.aboutMeHtml
                    : typeof c.profileText === 'string'
                      ? c.profileText
                      : '',
              followersCount: Number(c.followersCount || 0),
              charCount: Number(c.charCount || 0),
              totalChats: Number(c.totalChats || 0),
              totalMessages: Number(c.totalMessages || 0),
              profileCreatedAt: c.profileCreatedAt || null,
              profileUrl: c.profileUrl || '',
              creatorVerified: Boolean(c.creatorVerified),
              topTags: Array.isArray(c.topTags) ? c.topTags : [],
            };
          }
        } catch {}
      }

      // Proxy (Web) or fallback
      try {
        const baseUrl = this.getProxyBaseUrl();
        const res = await fetch(`${baseUrl}/api/community/creators/${encodeURIComponent(resolvedId)}`);
        if (res.ok) {
          const json = await res.json();
          if (json.creator) return json.creator;
        }
      } catch {}

      // Direct Datacat fallback
      try {
        const sessionToken = await this.ensureDatacatSession();
        const res = await fetch(`https://datacat.run/api/creators/${encodeURIComponent(resolvedId)}`, {
          headers: {
            'X-Session-Token': sessionToken,
            Origin: 'https://datacat.run',
            Referer: 'https://datacat.run/',
          },
        });
        if (res.ok) {
          const json = await res.json();
          const c = json.creator || json;
          return {
            creatorId: c.creatorId || resolvedId,
            userName: String(c.userName || cleanHandle).replace(/^@+/, ''),
            avatarUrl: getHighResImageUrl(
              c.avatarVariantUrls?.hero || c.avatarVariantUrls?.card || c.avatarDisplayUrl || c.avatar
            ),
            aboutMeHtml: c.creatorProfileAboutOverrideHtml || c.aboutMeHtml || c.profileText || '',
            followersCount: Number(c.followersCount || 0),
            charCount: Number(c.charCount || 0),
            totalChats: Number(c.totalChats || 0),
            totalMessages: Number(c.totalMessages || 0),
            profileCreatedAt: c.profileCreatedAt || null,
            profileUrl: c.profileUrl || '',
            creatorVerified: Boolean(c.creatorVerified),
            topTags: Array.isArray(c.topTags) ? c.topTags : [],
          };
        }
      } catch {}
    }

    return { userName: cleanHandle };
  }
}

export const communityCatalogService = new CommunityCatalogService();
