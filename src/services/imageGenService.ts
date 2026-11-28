/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * NekoChat Native Image Generation Engine
 * Supports Pollinations AI (Zero Key), OpenAI DALL-E 3, and Custom Flux/SD Endpoints.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Character, Persona } from '../types';
import { getDefaultSecureStoreDriver, getImageKeyStoreName } from './secureKeyStore';

const IMAGE_GEN_SECURE_KEY_ID = 'image_gen_service';

export type ImageGenProvider = 'pollinations' | 'openai' | 'custom';

export type ImageStylePreset =
  | 'anime'
  | 'semi-realistic'
  | 'photorealistic'
  | 'dark-fantasy'
  | 'pixel-art'
  | 'manga';

export interface ImageStyleOption {
  id: ImageStylePreset;
  label: string;
  description: string;
  promptPrefix: string;
}

export const IMAGE_STYLE_OPTIONS: ImageStyleOption[] = [
  {
    id: 'anime',
    label: 'Anime (Default)',
    description: 'Vibrant, ultra-detailed anime aesthetic with clean linework & expressive lighting.',
    promptPrefix: 'masterpiece, best quality, ultra-detailed anime illustration, vibrant colors, expressive eyes, clean cel-shaded lineart, makoto shinkai aesthetic'
  },
  {
    id: 'semi-realistic',
    label: 'Semi-Realistic / 2.5D',
    description: 'Smooth digital painting with volumetric lighting and realistic textures.',
    promptPrefix: '2.5d semi-realistic digital illustration, soft ambient lighting, highly detailed character concept art, octane render, rich textures'
  },
  {
    id: 'photorealistic',
    label: 'Photorealistic',
    description: 'Realistic photographic look with natural depth of field and soft lighting.',
    promptPrefix: 'raw photo, realistic portrait photography, natural lighting, 8k uhd, dslr, sharp focus, lifelike skin texture'
  },
  {
    id: 'dark-fantasy',
    label: 'Dark Fantasy',
    description: 'Moody, cinematic composition with dramatic shadows and atmospheric fog.',
    promptPrefix: 'cinematic dark fantasy illustration, atmospheric moody lighting, gothic aesthetic, dramatic shadows, epic composition'
  },
  {
    id: 'pixel-art',
    label: 'Pixel Art',
    description: 'Nostalgic 16-bit retro aesthetic with crisp pixel clusters.',
    promptPrefix: '16-bit retro pixel art, detailed pixel sprite, nostalgic gaming aesthetic, clean pixel clusters, vibrant palette'
  },
  {
    id: 'manga',
    label: 'Manga / Monochrome',
    description: 'Classic Japanese manga panel with screentones and high-contrast ink.',
    promptPrefix: 'manga illustration, monochrome screentones, sharp black and white ink lineart, dramatic manga panel, dynamic framing'
  }
];

export interface ImageGenConfig {
  enabled: boolean;
  provider: ImageGenProvider;
  model: string;
  apiKey: string;
  baseUrl: string;
  style: ImageStylePreset;
  customStylePrompt?: string;
  aspectRatio: 'portrait' | 'square' | 'landscape';
  width: number;
  height: number;
  negativePrompt: string;
  enhance?: boolean;
}

export function mapToAnomanStyle(stylePreset?: ImageStylePreset): 'flat-illustration' | 'cinematic' | '3d-render' | 'editorial' | 'product-photo' {
  switch (stylePreset) {
    case 'anime':
    case 'manga':
      return 'flat-illustration';
    case 'dark-fantasy':
    case 'pixel-art':
      return 'cinematic';
    case 'semi-realistic':
      return '3d-render';
    case 'photorealistic':
      return 'editorial';
    default:
      return 'flat-illustration';
  }
}

export const DEFAULT_IMAGE_GEN_CONFIG: ImageGenConfig = {
  enabled: true,
  provider: 'pollinations',
  model: 'flux',
  apiKey: '',
  baseUrl: 'https://image.pollinations.ai/prompt',
  style: 'anime',
  customStylePrompt: '',
  aspectRatio: 'portrait',
  width: 832,
  height: 1216,
  negativePrompt: 'low quality, blurry, deformed anatomy, bad hands, missing fingers, extra limbs, watermark, signature, ugly face',
  enhance: true
};

export const POLLINATIONS_MODELS = ['flux', 'turbo', 'sana'] as const;

export function buildPollinationsModelFallbacks(preferredModel?: string): string[] {
  const raw = String(preferredModel || '').trim().toLowerCase();
  const normalized = !raw || raw === 'flux-anime' ? 'flux' : raw;
  return Array.from(new Set([normalized, ...POLLINATIONS_MODELS]));
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(buffer).toString('base64');
  }
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  throw new Error('Base64 encoder unavailable in this runtime.');
}

/**
 * Extracts a clean, human-readable HTTP error reason from JSON (`{"error": "..."}` or
 * `{"error": {"message": "..."}}` or `{"message": "..."}`) or plain text responses,
 * preserving the HTTP status code and adding sanctioned Pollinations guidance.
 */
export function formatImageApiError(providerLabel: string, status: number, rawBody: string): string {
  let detail = '';
  const trimmed = String(rawBody || '').trim();
  if (trimmed) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed?.error === 'string') {
        detail = parsed.error.trim();
      } else if (parsed?.error?.message) {
        detail = String(parsed.error.message).trim();
      } else if (parsed?.detail) {
        detail = String(parsed.detail).trim();
      } else if (parsed?.message) {
        detail = String(parsed.message).trim();
      }
    } catch {
      const plain = trimmed.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      if (plain && !/^<!doctype/i.test(trimmed)) {
        detail = plain.slice(0, 160);
      }
    }
  }

  if (providerLabel === 'Pollinations') {
    const base = detail ? `Pollinations HTTP ${status} (${detail})` : `Pollinations returned HTTP ${status}`;
    if (status === 403 && /turnstile/i.test(detail)) {
      return `${base} — anonymous browser requests are blocked by Pollinations' Turnstile anti-bot check. Add a Pollinations API key in Settings → AI Engine → Scene Art, or switch to OpenAI / Custom image provider.`;
    }
    if (status === 401 || status === 403) {
      return `${base} — access denied. Check your Pollinations API key or switch image provider in Settings → AI Engine → Scene Art.`;
    }
    if (status === 402 || status === 429) {
      return `${base} — rate/quota limit reached. Wait ~45s, add a Pollinations API key in Settings → AI Engine → Scene Art, or switch image provider.`;
    }
    return base;
  }

  return detail ? `${providerLabel} HTTP ${status}: ${detail}` : `${providerLabel} returned status ${status}`;
}

const STORAGE_KEY = '@nekochat:image_gen_config_v1';

/**
 * Infers an accurate visual subject tag (1boy / 1girl / neutral character name)
 * from character metadata instead of blindly forcing `1girl`.
 */
export function inferCharacterSubjectTag(character: Character): string {
  const charName = character.name.split(' ')[0] || character.name;
  const maleRe = /\b(male|boy|man|guy|gentleman|prince|king|emperor|duke|husband|boyfriend|brother|he\/him|1boy|ikemen|shota|otoko)\b/i;
  const femaleRe = /\b(female|girl|woman|lady|princess|queen|empress|duchess|wife|girlfriend|sister|maid|she\/her|1girl|waifu|bishoujo)\b/i;

  const primaryPool = [
    ...(character.tagSlugs || []),
    ...(character.tags || []),
    character.tagline || '',
  ].join(' ');

  const primaryMale = maleRe.test(primaryPool);
  const primaryFemale = femaleRe.test(primaryPool);
  if (primaryMale && !primaryFemale) return `1boy, ${charName}`;
  if (primaryFemale && !primaryMale) return `1girl, ${charName}`;
  if (primaryMale && primaryFemale) return charName;

  const secondaryPool = `${character.personality || ''} ${character.description || ''}`;
  const hasMaleCue = maleRe.test(secondaryPool);
  const hasFemaleCue = femaleRe.test(secondaryPool);

  if (hasMaleCue && !hasFemaleCue) return `1boy, ${charName}`;
  if (hasFemaleCue && !hasMaleCue) return `1girl, ${charName}`;
  return charName;
}

class ImageGenService {
  private config: ImageGenConfig = { ...DEFAULT_IMAGE_GEN_CONFIG };
  private initialized = false;
  private initPromise: Promise<ImageGenConfig> | null = null;

  constructor() {
    this.initPromise = this.loadConfig();
  }

  private async ensureInitialized(): Promise<ImageGenConfig> {
    if (this.initialized) return this.config;
    if (!this.initPromise) {
      this.initPromise = this.loadConfig();
    }
    return this.initPromise;
  }

  public async loadConfig(): Promise<ImageGenConfig> {
    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved) {
        this.config = { ...DEFAULT_IMAGE_GEN_CONFIG, ...JSON.parse(saved) };
        if (this.config.provider === 'custom') {
          if (!this.config.model || this.config.model === 'flux-anime' || this.config.model === 'turbo' || this.config.model === 'any-dark') {
            this.config.model = 'flux-schnell';
          }
        }
        if (this.config.provider === 'openai') {
          if (!this.config.model || this.config.model === 'flux-anime') {
            this.config.model = 'dall-e-3';
          }
        }
        if (this.config.customStylePrompt?.trim().toLowerCase() === 'flux-schnell' || this.config.customStylePrompt?.trim().toLowerCase() === 'flux') {
          this.config.customStylePrompt = '';
        }
      }

      try {
        const driver = await getDefaultSecureStoreDriver();
        const available = await driver.isAvailable().catch(() => false);
        if (available) {
          const keyName = getImageKeyStoreName(IMAGE_GEN_SECURE_KEY_ID);
          if (this.config.apiKey && this.config.apiKey.trim()) {
            const plaintextKey = this.config.apiKey;
            await driver.setItemAsync(keyName, plaintextKey);
            const readBack = await driver.getItemAsync(keyName);
            if (readBack === plaintextKey) {
              const strippedCopy: ImageGenConfig = { ...this.config, apiKey: '' };
              await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(strippedCopy)).catch(() => { });
            }
          } else {
            const stored = await driver.getItemAsync(keyName);
            if (stored) {
              this.config.apiKey = stored;
            }
          }
        }
      } catch {
        // Keep in-memory / AsyncStorage fallback if SecureStore fails
      }
    } catch (e) {
      console.warn('[ImageGenService] Failed to load config from storage:', e);
      this.config = { ...DEFAULT_IMAGE_GEN_CONFIG };
    }
    this.initialized = true;
    return this.config;
  }

  public async saveConfig(updates: Partial<ImageGenConfig>): Promise<ImageGenConfig> {
    this.config = { ...this.config, ...updates };
    const toPersist: ImageGenConfig = { ...this.config };
    try {
      const driver = await getDefaultSecureStoreDriver();
      const available = await driver.isAvailable().catch(() => false);
      if (available) {
        const keyName = getImageKeyStoreName(IMAGE_GEN_SECURE_KEY_ID);
        if (toPersist.apiKey && toPersist.apiKey.trim()) {
          await driver.setItemAsync(keyName, toPersist.apiKey);
          const readBack = await driver.getItemAsync(keyName);
          if (readBack === toPersist.apiKey) {
            toPersist.apiKey = '';
          }
        } else if ('apiKey' in updates && !toPersist.apiKey.trim()) {
          await driver.deleteItemAsync(keyName).catch(() => { });
        }
      }
    } catch {
      // Keep toPersist intact if SecureStore write fails so user key is never lost
    }
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(toPersist));
    } catch (e) {
      console.warn('[ImageGenService] Failed to save config to storage:', e);
    }
    return { ...this.config };
  }

  public getConfig(): ImageGenConfig {
    return { ...this.config };
  }

  /**
   * Builds an expressive visual prompt from character traits, persona, and recent message dialogue/action.
   */
  public buildScenePrompt(
    character: Character,
    messageContent: string,
    persona?: Persona,
    overrideStyle?: ImageStylePreset,
    customInstructions?: string,
    contextOptions?: {
      recentMessages?: { role: string; content: string; isError?: boolean }[];
      sceneLocation?: string;
      sceneTime?: string;
    }
  ): string {
    const activeStyle = overrideStyle || this.config.style || 'anime';
    const styleOption = IMAGE_STYLE_OPTIONS.find(s => s.id === activeStyle) || IMAGE_STYLE_OPTIONS[0];

    // 1. Character visual highlights (never force 1girl blindly)
    const visualTraits: string[] = [];
    const charName = character.name.split(' ')[0] || character.name;
    visualTraits.push(inferCharacterSubjectTag(character));

    const descPool = `${character.description || ''} ${character.personality || ''} ${character.background || ''}`;

    const hairMatch = descPool.match(/\b(black|brown|blonde|silver|white|red|crimson|pink|blue|purple|green|golden)\s+hair\b/i);
    if (hairMatch) visualTraits.push(hairMatch[0].toLowerCase());

    const eyeMatch = descPool.match(/\b(blue|red|amber|crimson|green|brown|hazel|violet|purple|golden|yellow)\s+eyes\b/i);
    if (eyeMatch) visualTraits.push(eyeMatch[0].toLowerCase());

    const clothingMatch = descPool.match(/\b(school uniform|maid outfit|maid dress|black hoodie|hoodie|armor|tank top|sundress|white dress|black dress|suit and tie|business suit|t-shirt and jeans|sweater|kimono|yukata|leather jacket|corset|overalls)\b/i);
    if (clothingMatch) visualTraits.push(clothingMatch[0].toLowerCase());

    if (character.tagSlugs && character.tagSlugs.length > 0) {
      const relevantTags = character.tagSlugs
        .filter(t => /cat|bunny|elf|demon|angel|maid|school|suit|armor|furry|vampire|goth|fox|wolf/i.test(t))
        .map(t => t.replace(/-/g, ' '));
      if (relevantTags.length > 0) {
        visualTraits.push(...relevantTags.slice(0, 3));
      }
    }

    // 2. Multi-turn Action / Scene extraction (last ~6 valid turns if supplied, else single messageContent)
    const sourceTexts: string[] = [];
    if (contextOptions?.recentMessages && contextOptions.recentMessages.length > 0) {
      const validRecent = contextOptions.recentMessages
        .filter(m => (m.role === 'user' || m.role === 'assistant') && !m.isError && String(m.content || '').trim() !== '...')
        .slice(-6);
      for (const m of validRecent) {
        sourceTexts.push(String(m.content || ''));
      }
    }
    if (sourceTexts.length === 0 && messageContent) {
      sourceTexts.push(messageContent);
    }

    const actionMatches: string[] = [];
    for (const txt of sourceTexts) {
      const asteriskRegex = /\*([^*]+)\*/g;
      let match: RegExpExecArray | null;
      while ((match = asteriskRegex.exec(txt)) !== null) {
        const cleaned = match[1].replace(/[*_#`]/g, '').trim();
        if (cleaned.length > 5 && cleaned.length < 180) {
          actionMatches.push(cleaned);
        }
      }
    }

    let sceneDescription = '';
    if (actionMatches.length > 0) {
      sceneDescription = actionMatches.slice(-3).join(', ');
    } else {
      const fallbackRaw = sourceTexts[sourceTexts.length - 1] || messageContent || '';
      const cleanText = fallbackRaw
        .replace(/["“「][^"”」]+["”」]/g, '')
        .replace(/[*_#`~[\]]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      sceneDescription = cleanText ? cleanText.slice(0, 180) : 'conversing warmly together';
    }

    const locationParts = [
      contextOptions?.sceneLocation?.trim() ? `setting: ${contextOptions.sceneLocation.trim()}` : '',
      contextOptions?.sceneTime?.trim() ? `time: ${contextOptions.sceneTime.trim()}` : '',
    ].filter(Boolean);
    const locationSnippet = locationParts.join(', ');

    // 3. User Persona context
    let interactionSnippet = '';
    if (persona && persona.name) {
      const personaDetails: string[] = [];
      if (persona.appearance) {
        const cleanApp = persona.appearance.replace(/[*_#`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (cleanApp) personaDetails.push(cleanApp);
      }
      interactionSnippet = `together with ${persona.name}${personaDetails.length > 0 ? ` (${personaDetails.join(', ')})` : ''}`;
    }

    // 4. Combine into prompt
    const isFluxOrCustom = this.config.provider === 'custom' || /flux/i.test(this.config.model);

    if (isFluxOrCustom) {
      const subjectIntro = visualTraits.length > 0
        ? `A gorgeous ${styleOption.label.split(' ')[0].toLowerCase()} illustration of ${visualTraits.join(', ')}`
        : `A gorgeous ${styleOption.label.split(' ')[0].toLowerCase()} illustration of ${charName}`;

      const actionText = sceneDescription ? `, ${sceneDescription}` : ', in a charismatic and expressive pose';
      const locText = locationSnippet ? `, ${locationSnippet}` : '';
      const interactionText = interactionSnippet ? `, ${interactionSnippet}` : '';
      const customNotes = customInstructions?.trim() ? `, ${customInstructions.trim()}` : '';
      const customModifiers = this.config.customStylePrompt?.trim() ? `, ${this.config.customStylePrompt.trim()}` : '';

      return `${subjectIntro}${actionText}${locText}${interactionText}${customModifiers}${customNotes}. Atmospheric cinematic lighting, rich volumetric depth, expressive facial features, highly detailed environmental setting, masterpiece composition.`.replace(/\s+/g, ' ');
    }

    const parts = [
      styleOption.promptPrefix,
      this.config.customStylePrompt?.trim() || '',
      visualTraits.join(', '),
      sceneDescription,
      locationSnippet,
      interactionSnippet,
      customInstructions?.trim() || '',
      'cinematic lighting, detailed background, expressive emotions, high quality'
    ].filter(p => p && p.trim().length > 0);

    return parts.join(', ');
  }

  /**
   * Generates an image using Pollinations AI, OpenAI DALL-E, or Custom endpoint.
   */
  public async generateImage(
    prompt: string,
    overrideConfig?: Partial<ImageGenConfig>
  ): Promise<{ imageUrl: string; prompt: string }> {
    await this.ensureInitialized();
    const cfg = { ...this.config, ...overrideConfig };
    if (cfg.enabled === false) {
      throw new Error('Scene art generation is disabled in Settings.');
    }
    const seed = Math.floor(Math.random() * 10000000);

    const hasExplicitDimensions =
      (typeof overrideConfig?.width === 'number' && overrideConfig.width > 0) ||
      (typeof overrideConfig?.height === 'number' && overrideConfig.height > 0);
    let width = cfg.width || 832;
    let height = cfg.height || 1216;
    if (!hasExplicitDimensions) {
      if (cfg.aspectRatio === 'square') {
        width = 1024;
        height = 1024;
      } else if (cfg.aspectRatio === 'landscape') {
        width = 1216;
        height = 832;
      } else {
        width = 832;
        height = 1216;
      }
    }

    // 1. POLLINATIONS AI (FREE / OPTIONAL KEY, WITH VERIFIED BYTES & MODEL FALLBACK)
    if (cfg.provider === 'pollinations' || !cfg.provider) {
      const cleanPrompt = prompt.trim();
      const encodedPrompt = encodeURIComponent(cleanPrompt);
      const negativePart = cfg.negativePrompt ? `&negative=${encodeURIComponent(cfg.negativePrompt)}` : '';
      const trimmedKey = cfg.apiKey?.trim() || '';
      const rawPollinationsBase = (cfg.baseUrl || '').trim().replace(/\/+$/, '');
      const hasCustomPollinationsBase =
        Boolean(rawPollinationsBase) &&
        /pollinations\.ai/i.test(rawPollinationsBase) &&
        rawPollinationsBase !== 'https://image.pollinations.ai/prompt';
      const basePrefix = hasCustomPollinationsBase
        ? rawPollinationsBase
        : trimmedKey
          ? 'https://gen.pollinations.ai/image'
          : 'https://image.pollinations.ai/prompt';

      const headers: Record<string, string> = {};
      if (trimmedKey) {
        headers['Authorization'] = `Bearer ${trimmedKey}`;
      }

      const candidateModels = buildPollinationsModelFallbacks(cfg.model);
      let lastError = 'Pollinations did not return an image.';

      for (const candidateModel of candidateModels) {
        const targetUrl = `${basePrefix}/${encodedPrompt}?width=${width}&height=${height}&model=${encodeURIComponent(candidateModel)}&nologo=true&seed=${seed}${negativePart}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 45000);
        let res: Response;
        try {
          res = await fetch(targetUrl, {
            method: 'GET',
            headers,
            signal: controller.signal,
          });
        } catch (err: any) {
          lastError = err?.name === 'AbortError'
            ? 'Pollinations image request timed out (45s).'
            : (err?.message || 'Network error while contacting Pollinations.');
          continue;
        } finally {
          clearTimeout(timer);
        }

        const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
        if (res.ok && contentType.startsWith('image/')) {
          const buf = await res.arrayBuffer();
          if (buf.byteLength > 512) {
            const mime = contentType.split(';')[0] || 'image/jpeg';
            return {
              imageUrl: `data:${mime};base64,${arrayBufferToBase64(buf)}`,
              prompt: cleanPrompt,
            };
          }
          lastError = `Pollinations model "${candidateModel}" returned an empty image (${buf.byteLength} bytes).`;
          continue;
        }

        const rawErr = await res.text().catch(() => '');
        const errMsg = formatImageApiError('Pollinations', res.status, rawErr);
        lastError = errMsg;

        // Stop immediately on auth/anti-bot errors (401/403) or when flux hits 402/429 IP limit
        if (
          res.status === 401 ||
          res.status === 403 ||
          ((res.status === 402 || res.status === 429) && candidateModel !== 'sana')
        ) {
          throw new Error(errMsg);
        }
      }

      throw new Error(lastError);
    }

    // 2. OPENAI DALL-E 3
    if (cfg.provider === 'openai') {
      if (!cfg.apiKey) {
        throw new Error('OpenAI API Key is required for DALL-E image generation.');
      }
      const rawBase = (cfg.baseUrl || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
      const endpoint = rawBase.endsWith('/images/generations') ? rawBase : `${rawBase}/images/generations`;
      const sizeStr = cfg.aspectRatio === 'landscape' ? '1792x1024' : cfg.aspectRatio === 'portrait' ? '1024x1792' : '1024x1024';

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 45000);
      let res: Response;
      try {
        res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${cfg.apiKey.trim()}`
          },
          body: JSON.stringify({
            model: cfg.model || 'dall-e-3',
            prompt: prompt.trim(),
            n: 1,
            size: sizeStr,
            quality: 'standard'
          }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      const rawText = await res.text();
      let resJson: any = null;
      try {
        resJson = JSON.parse(rawText);
      } catch { }

      if (!res.ok) {
        throw new Error(formatImageApiError('OpenAI', res.status, rawText));
      }

      const firstItem = resJson?.data?.[0] || resJson?.images?.[0];
      const generatedUrl = firstItem?.url || (firstItem?.b64_json ? `data:image/png;base64,${firstItem.b64_json}` : '');
      if (!generatedUrl) {
        throw new Error('No image URL returned by OpenAI image API');
      }

      return {
        imageUrl: generatedUrl,
        prompt: firstItem?.revised_prompt || prompt
      };
    }

    // 3. CUSTOM OPENAI-COMPATIBLE ENDPOINT
    if (cfg.provider === 'custom') {
      const rawBase = (cfg.baseUrl || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
      const endpoint = rawBase.endsWith('/images/generations') ? rawBase : `${rawBase}/images/generations`;

      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };
      if (cfg.apiKey) {
        headers['Authorization'] = `Bearer ${cfg.apiKey.trim()}`;
      }

      let modelName = cfg.model?.trim() || 'flux-schnell';
      if (modelName === 'flux-anime' || modelName === 'turbo' || modelName === 'any-dark') {
        modelName = 'flux-schnell';
      }

      let sizeStr: string;
      const isFlux = /flux/i.test(modelName);
      if (hasExplicitDimensions) {
        sizeStr = `${width}x${height}`;
      } else if (isFlux) {
        if (cfg.aspectRatio === 'square') {
          sizeStr = '1024x1024';
        } else if (cfg.aspectRatio === 'landscape') {
          sizeStr = '1024x576';
        } else {
          sizeStr = '576x1024';
        }
      } else {
        if (cfg.aspectRatio === 'square') {
          sizeStr = '1024x1024';
        } else if (cfg.aspectRatio === 'landscape') {
          sizeStr = '1792x1024';
        } else {
          sizeStr = '1024x1792';
        }
      }

      const isAnomanEndpoint = /anoman/i.test(rawBase);
      const requestBody: Record<string, any> = {
        model: modelName,
        prompt: prompt.trim(),
        n: 1,
        size: sizeStr,
        response_format: 'b64_json',
      };
      if (isAnomanEndpoint) {
        requestBody.enhance = cfg.enhance !== false;
        requestBody.style = mapToAnomanStyle(cfg.style);
      }
      if (cfg.negativePrompt?.trim()) {
        requestBody.negative_prompt = cfg.negativePrompt.trim();
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 45000);
      let res: Response;
      try {
        res = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      const rawText = await res.text();
      let resJson: any = null;
      try {
        resJson = JSON.parse(rawText);
      } catch { }

      if (!res.ok) {
        throw new Error(formatImageApiError('Custom image API', res.status, rawText));
      }

      const firstItem = resJson?.data?.[0] || resJson?.images?.[0];
      const generatedUrl = firstItem?.url || (firstItem?.b64_json ? `data:image/png;base64,${firstItem.b64_json}` : (typeof firstItem === 'string' ? firstItem : ''));
      if (!generatedUrl) {
        throw new Error('No image returned by custom image endpoint');
      }

      return {
        imageUrl: generatedUrl,
        prompt: resJson?._anoman?.enhanced_prompt || firstItem?.revised_prompt || prompt.trim()
      };
    }

    throw new Error(`Unsupported image provider: ${cfg.provider}`);
  }
}

export const imageGenService = new ImageGenService();
