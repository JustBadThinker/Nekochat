/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Platform, Share } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {
  Character,
  Conversation,
  Lorebook,
  Persona,
  GlobalChatBackground,
  BotRulePreset
} from '../types';
import { storageService } from './storageService';
import {
  decryptVaultEnvelope,
  encryptVaultPayload,
  remapConversationForImport,
} from './vaultCrypto';

export interface WardenVaultPayload {
  format: 'warden-vault';
  version: 1;
  exportedAt: string;
  app: 'Warden AI' | 'NekoChat';
  personas: Persona[];
  conversations: Conversation[];
  characters: Character[];
  userCharacters?: Character[];
  botRulePresets: BotRulePreset[];
  lorebooks?: Lorebook[];
  globalBackground?: GlobalChatBackground;
  followedCreators?: string[];
  communityFavorites?: any[];
}

export interface WardenEncryptedEnvelope {
  wardenEnvelope: 'WARDEN_VAULT_V1';
  format: 'warden';
  version: 1 | 2;
  algorithm: 'AES-256' | 'AES-GCM-256';
  kdf: 'PBKDF2' | 'PBKDF2-SHA256';
  iterations?: number;
  hasCustomPassword: boolean;
  ciphertext: string;
  salt?: string;
  iv?: string;
  exportedAt: string;
}

export interface VaultExportStats {
  personasCount: number;
  conversationsCount: number;
  messagesCount: number;
  rulesCount: number;
  charactersCount: number;
}

export interface VaultImportStats {
  personasAdded: number;
  conversationsAdded: number;
  messagesAdded: number;
  rulesAdded: number;
  charactersAdded: number;
}

const DEFAULT_VAULT_KEY = 'WardenAI_ClientStorage_Vault_Key_v1_ZeroAuth';

export class WardenVaultService {
  /**
   * Exports all personas, conversations (with complete history), characters, and custom rules into
   * an encrypted .warden file. Excludes all provider API credentials.
   * Uses pure-JS AES encryption so it works seamlessly on Android, iOS, and Web.
   */
  public async exportVault(
    userId: string = 'user_local_01',
    password?: string
  ): Promise<{ filename: string; stats: VaultExportStats; rawContent: string }> {
    const cleanPassword = (password || '').trim();
    if (!cleanPassword) {
      throw new Error('Password is required to create an encrypted .warden backup. Use .neko JSON export for unencrypted backups.');
    }

    // Collect all data entities asynchronously from storage
    const personas = await storageService.getPersonas();
    const conversations =
      !userId || userId === 'user_local_01' || userId === 'default-user'
        ? await storageService.getConversations()
        : await storageService.getConversations(userId);
    const characters = await storageService.getCharacters();
    const userCharacters = await storageService.getUserCharacters();
    const allRules = await storageService.getBotRulePresets();
    const customRules = allRules.filter(p => !p.isBuiltin);
    const lorebooks = await storageService.getLorebooks();
    const globalBackground = await storageService.getGlobalChatBackground();
    const followedCreators = await storageService.getFollowedCreators();
    const communityFavorites = await storageService.getCommunityFavorites();

    const messagesCount = conversations.reduce((acc, c) => acc + (c.messages?.length || 0), 0);

    const stats: VaultExportStats = {
      personasCount: personas.length,
      conversationsCount: conversations.length,
      messagesCount,
      rulesCount: customRules.length,
      charactersCount: characters.length
    };

    const payload: WardenVaultPayload = {
      format: 'warden-vault',
      version: 1,
      exportedAt: new Date().toISOString(),
      app: 'NekoChat',
      personas,
      conversations,
      characters,
      userCharacters,
      botRulePresets: customRules,
      lorebooks,
      globalBackground: globalBackground || undefined,
      followedCreators,
      communityFavorites
    };

    const plaintextJson = JSON.stringify(payload);
    const cryptoOut = encryptVaultPayload(plaintextJson, cleanPassword);

    const envelope: WardenEncryptedEnvelope = {
      wardenEnvelope: 'WARDEN_VAULT_V1',
      format: 'warden',
      version: cryptoOut.version,
      algorithm: 'AES-256',
      kdf: cryptoOut.kdf,
      iterations: cryptoOut.iterations,
      hasCustomPassword: true,
      salt: cryptoOut.salt,
      iv: cryptoOut.iv,
      ciphertext: cryptoOut.ciphertext,
      exportedAt: payload.exportedAt
    };

    const envelopeString = JSON.stringify(envelope, null, 2);

    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const filename = `warden-${year}-${month}-${day}-${hours}${minutes}.warden`;

    return { filename, stats, rawContent: envelopeString };
  }

  /**
   * Inspects a .warden file content to check whether it's valid and requires a password.
   */
  public inspectVaultFile(rawContent: string): {
    isValid: boolean;
    hasCustomPassword: boolean;
    version?: number;
    exportedAt?: string;
    error?: string;
  } {
    try {
      const parsed = JSON.parse(rawContent.trim());
      if (parsed.wardenEnvelope !== 'WARDEN_VAULT_V1' && parsed.format !== 'warden') {
        return {
          isValid: false,
          hasCustomPassword: false,
          error: 'File is not a valid Warden AI encrypted vault (.warden).'
        };
      }
      return {
        isValid: true,
        hasCustomPassword: Boolean(parsed.salt || parsed.hasCustomPassword),
        version: parsed.version || 1,
        exportedAt: parsed.exportedAt
      };
    } catch {
      return {
        isValid: false,
        hasCustomPassword: false,
        error: 'Invalid file format. Could not parse .warden structure.'
      };
    }
  }

  /**
   * Decrypts and imports a .warden vault file.
   * Non-destructive: preserves all existing data and merges imported items!
   */
  public async importVault(
    rawContent: string,
    currentUserId: string = 'user_local_01',
    password?: string
  ): Promise<{ success: boolean; stats: VaultImportStats; error?: string }> {
    try {
      const envelope: WardenEncryptedEnvelope = JSON.parse(rawContent.trim());
      if (envelope.wardenEnvelope !== 'WARDEN_VAULT_V1' && envelope.format !== 'warden') {
        return {
          success: false,
          stats: { personasAdded: 0, conversationsAdded: 0, messagesAdded: 0, rulesAdded: 0, charactersAdded: 0 },
          error: 'Invalid .warden envelope format.'
        };
      }

      let decryptedJson = '';
      try {
        decryptedJson = decryptVaultEnvelope(envelope, password, DEFAULT_VAULT_KEY);
      } catch (err: any) {
        return {
          success: false,
          stats: { personasAdded: 0, conversationsAdded: 0, messagesAdded: 0, rulesAdded: 0, charactersAdded: 0 },
          error: err?.message || 'Decryption failed: Incorrect password or corrupted vault file.'
        };
      }

      const payload: WardenVaultPayload = JSON.parse(decryptedJson);

      // ─── NON-DESTRUCTIVE MERGE ───

      // 1. Personas: Add without overwriting existing
      const existingPersonas = await storageService.getPersonas();
      const existingPersonaIds = new Set(existingPersonas.map(p => p.id));
      const existingPersonaNames = new Set(existingPersonas.map(p => p.name.trim().toLowerCase()));

      let personasAdded = 0;
      if (Array.isArray(payload.personas)) {
        for (const p of payload.personas) {
          let finalId = p.id;
          let finalName = p.name;

          if (existingPersonaIds.has(finalId)) {
            finalId = `persona_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          }
          if (existingPersonaNames.has(finalName.trim().toLowerCase())) {
            finalName = `${finalName} (Imported)`;
          }

          await storageService.upsertPersona({
            ...p,
            id: finalId,
            name: finalName,
            userId: currentUserId
          });

          existingPersonaIds.add(finalId);
          existingPersonaNames.add(finalName.trim().toLowerCase());
          personasAdded++;
        }
      }

      // 2. Conversations & History: Preserve existing, remap colliding conv & message IDs
      const existingConvs = await storageService.getConversations();
      const existingConvIds = new Set(existingConvs.map(c => c.id));

      let conversationsAdded = 0;
      let messagesAdded = 0;
      if (Array.isArray(payload.conversations)) {
        for (const conv of payload.conversations) {
          const safeConv = remapConversationForImport(conv, existingConvIds, currentUserId);
          await storageService.upsertConversation(safeConv);
          existingConvIds.add(safeConv.id);
          conversationsAdded++;
          messagesAdded += safeConv.messages?.length || 0;
        }
      }

      // 3. Custom Bot Rules / Prompts
      const existingRules = await storageService.getBotRulePresets();
      const existingRuleNames = new Set(existingRules.map(r => r.name.trim().toLowerCase()));

      let rulesAdded = 0;
      if (Array.isArray(payload.botRulePresets)) {
        for (const rule of payload.botRulePresets) {
          if (!rule.isBuiltin) {
            let finalName = rule.name;
            if (existingRuleNames.has(finalName.trim().toLowerCase())) {
              finalName = `${finalName} (Imported)`;
            }

            await storageService.saveBotRulePreset({
              ...rule,
              id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              name: finalName
            });

            existingRuleNames.add(finalName.trim().toLowerCase());
            rulesAdded++;
          }
        }
      }

      // 4. Characters & User Characters
      const existingChars = await storageService.getCharacters();
      const existingCharIds = new Set(existingChars.map(c => c.id));

      let charactersAdded = 0;
      if (Array.isArray(payload.characters)) {
        for (const char of payload.characters) {
          let finalId = char.id;
          if (existingCharIds.has(finalId)) {
            finalId = `char_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          }

          await storageService.upsertCharacter({
            ...char,
            id: finalId
          });

          existingCharIds.add(finalId);
          charactersAdded++;
        }
      }
      if (Array.isArray(payload.userCharacters)) {
        const existingUserChars = await storageService.getUserCharacters();
        const existingUserIds = new Set(existingUserChars.map(c => c.id));
        for (const uc of payload.userCharacters) {
          let finalId = uc.id;
          if (existingUserIds.has(finalId)) {
            finalId = `char_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          }
          await storageService.upsertUserCharacter({ ...uc, id: finalId });
          existingUserIds.add(finalId);
        }
      }

      // 5. Lorebooks
      if (Array.isArray(payload.lorebooks)) {
        for (const lb of payload.lorebooks) {
          await storageService.upsertLorebook(lb);
        }
      }

      // 6. Global Background & Social bookmarks
      if (payload.globalBackground) {
        await storageService.saveGlobalChatBackground(payload.globalBackground);
      }
      if (Array.isArray(payload.followedCreators)) {
        for (const h of payload.followedCreators) {
          const already = await storageService.isFollowingCreator(h);
          if (!already) await storageService.toggleFollowCreator(h);
        }
      }
      if (Array.isArray(payload.communityFavorites)) {
        for (const fav of payload.communityFavorites) {
          const already = await storageService.isCommunityFavorite(fav.id);
          if (!already) await storageService.toggleCommunityFavorite(fav);
        }
      }

      return {
        success: true,
        stats: {
          personasAdded,
          conversationsAdded,
          messagesAdded,
          rulesAdded,
          charactersAdded
        }
      };
    } catch (err: any) {
      return {
        success: false,
        stats: { personasAdded: 0, conversationsAdded: 0, messagesAdded: 0, rulesAdded: 0, charactersAdded: 0 },
        error: err?.message || 'Failed to import .warden vault.'
      };
    }
  }

  /**
   * Shares the encrypted .warden backup file via native file export or Web download.
   */
  public async shareVaultFile(
    rawContent: string,
    filename: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([rawContent], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        return { success: true };
      }

      const fileUri = `${FileSystem.cacheDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(fileUri, rawContent, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      const canShareFile = await Sharing.isAvailableAsync().catch(() => false);
      if (canShareFile) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'application/octet-stream',
          dialogTitle: `Export ${filename}`,
        });
      } else {
        await Share.share(
          { message: rawContent, title: filename },
          { dialogTitle: `Export ${filename}` }
        );
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to share backup file.' };
    }
  }
}

export const wardenVaultService = new WardenVaultService();
export default wardenVaultService;
