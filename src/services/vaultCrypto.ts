/**
 * Pure vault encryption/decryption (PBKDF2-SHA256 + AES-256-CBC) and import ID-remapping helpers.
 * Zero React Native imports so unit tests can verify cryptography directly in Node.
 */

import CryptoJS from 'crypto-js';
import type { Conversation } from '../types';

export const VAULT_PBKDF2_ITERATIONS = 10000;

function randomHexBytes(byteCount: number): string {
  const gCrypto = (globalThis as any)?.crypto;
  if (gCrypto && typeof gCrypto.getRandomValues === 'function') {
    const arr = new Uint8Array(byteCount);
    gCrypto.getRandomValues(arr);
    return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
  }
  return CryptoJS.lib.WordArray.random(byteCount).toString(CryptoJS.enc.Hex);
}

export interface VaultV2CryptoEnvelope {
  version?: number;
  kdf?: string;
  iterations?: number;
  hasCustomPassword: boolean;
  salt?: string;
  iv?: string;
  ciphertext: string;
}

export function encryptVaultPayload(
  plaintextJson: string,
  password: string
): {
  ciphertext: string;
  salt: string;
  iv: string;
  iterations: number;
  kdf: 'PBKDF2-SHA256';
  version: 2;
} {
  const cleanPassword = String(password || '').trim();
  if (!cleanPassword) {
    throw new Error('A non-empty password is required for encrypted .warden export. Use .neko JSON for unencrypted backups.');
  }

  const salt = randomHexBytes(16);
  const iv = randomHexBytes(16);
  const derivedKey = CryptoJS.PBKDF2(cleanPassword, CryptoJS.enc.Hex.parse(salt), {
    keySize: 256 / 32,
    iterations: VAULT_PBKDF2_ITERATIONS,
    hasher: CryptoJS.algo.SHA256,
  });

  const encrypted = CryptoJS.AES.encrypt(plaintextJson, derivedKey, {
    iv: CryptoJS.enc.Hex.parse(iv),
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  }).toString();

  return {
    ciphertext: encrypted,
    salt,
    iv,
    iterations: VAULT_PBKDF2_ITERATIONS,
    kdf: 'PBKDF2-SHA256',
    version: 2,
  };
}

export function decryptVaultEnvelope(
  envelope: VaultV2CryptoEnvelope,
  password?: string,
  legacyDefaultKey: string = ''
): string {
  if (envelope.salt && envelope.iv) {
    const cleanPassword = String(password || '').trim();
    if (!cleanPassword) {
      throw new Error('Password is required to decrypt this .warden vault.');
    }
    const iterations =
      typeof envelope.iterations === 'number' && envelope.iterations >= 1000
        ? envelope.iterations
        : VAULT_PBKDF2_ITERATIONS;
    const derivedKey = CryptoJS.PBKDF2(cleanPassword, CryptoJS.enc.Hex.parse(envelope.salt), {
      keySize: 256 / 32,
      iterations,
      hasher: CryptoJS.algo.SHA256,
    });
    const bytes = CryptoJS.AES.decrypt(envelope.ciphertext, derivedKey, {
      iv: CryptoJS.enc.Hex.parse(envelope.iv),
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    });
    const json = bytes.toString(CryptoJS.enc.Utf8);
    if (!json) {
      throw new Error('Decryption failed: Incorrect password or corrupted vault file.');
    }
    return json;
  }

  // Legacy V1 fallback
  const effectivePass = envelope.hasCustomPassword ? (password || '').trim() : legacyDefaultKey;
  if (envelope.hasCustomPassword && !effectivePass) {
    throw new Error('Password is required to decrypt this .warden vault.');
  }
  const bytes = CryptoJS.AES.decrypt(envelope.ciphertext, effectivePass);
  const decryptedJson = bytes.toString(CryptoJS.enc.Utf8);
  if (!decryptedJson) {
    throw new Error('Decryption failed: Incorrect password or corrupted vault file.');
  }
  return decryptedJson;
}

export function remapConversationForImport(
  conv: Conversation,
  existingConvIds: Set<string>,
  targetUserId?: string
): Conversation {
  const collides = existingConvIds.has(conv.id);
  const finalId = collides
    ? `conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    : conv.id;

  const remappedMessages = Array.isArray(conv.messages)
    ? conv.messages.map((m, idx) => ({
        ...m,
        id: collides
          ? `msg_imp_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`
          : m.id,
        conversationId: finalId,
      }))
    : [];

  return {
    ...conv,
    id: finalId,
    ...(targetUserId ? { userId: targetUserId } : {}),
    messages: remappedMessages,
    messageCount: remappedMessages.length,
  };
}
