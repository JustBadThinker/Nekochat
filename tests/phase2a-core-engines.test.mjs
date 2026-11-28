import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !/\.[cm]?[jt]sx?$/.test(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const { runLorebookEngine } = await import('../src/services/lorebookEngine.ts');
const { parseJanitorLorebookJson } = await import('../src/services/lorebookService.ts');
const {
  buildDynamicCastPromptSection,
  createPrimaryCastMember,
  createProvisionalCastMember,
  detectCastCandidates,
} = await import('../src/services/dynamicCastService.ts');
const {
  SqliteConversationRepository,
  initializeSqliteSchema,
} = await import('../src/services/sqliteDatabase.ts');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function createNodeSqliteExecutorWithTx() {
  const raw = new DatabaseSync(':memory:');
  const exec = {
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params = []) {
      const res = raw.prepare(sql).run(...params);
      return { changes: Number(res.changes || 0), lastInsertRowId: Number(res.lastInsertRowid || 0) };
    },
    async getAllAsync(sql, params = []) {
      return raw.prepare(sql).all(...params);
    },
    async getFirstAsync(sql, params = []) {
      return raw.prepare(sql).get(...params) ?? null;
    },
  };
  return {
    ...exec,
    async withExclusiveTransactionAsync(fn) {
      raw.exec('BEGIN IMMEDIATE');
      try {
        await fn(exec);
        raw.exec('COMMIT');
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

const msg = (id, role, content) => ({
  id,
  characterId: 'char_1',
  role,
  content,
  timestamp: Date.now(),
});

// ============================================================================
// P2.3 — Lorebook Engine Recursion, Deferred Runtime, & Janitor/ST Metadata
// ============================================================================

test('P2.3: cooldown decrements once per turn even with recursiveScanning multi-pass', () => {
  const lb = {
    id: 'lb_rec_cd',
    userId: 'u1',
    title: 'Recursion & Cooldown',
    description: '',
    scanDepth: 4,
    tokenBudget: 1024,
    recursiveScanning: true,
    maxRecursionDepth: 3,
    isPublic: true,
    createdAt: '',
    entries: [
      {
        id: 'e_trigger',
        title: 'Trigger',
        keys: ['portal'],
        content: 'The obsidian gate hums near silverlake.',
        priority: 50,
        enabled: true,
      },
      {
        id: 'e_rec',
        title: 'Recursive Lore',
        keys: ['silverlake'],
        content: 'Hidden lake beneath the spire.',
        priority: 40,
        enabled: true,
      },
      {
        id: 'e_cd',
        title: 'Cooldown Entry',
        keys: ['relic'],
        content: 'An ancient relic.',
        priority: 30,
        enabled: true,
        cooldown: 3,
      },
    ],
  };

  const res = runLorebookEngine([lb], [], 'Open the portal now.', {
    charName: 'Seraphina',
    userName: 'Traveler',
    runtimeState: { e_cd: { stickyRemaining: 0, cooldownRemaining: 3 } },
  });

  // Trigger + recursive entry both activated, proving recursion passes ran!
  assert.equal(res.selected.length, 2);
  // Cooldown must decrement by exactly 1 (3 -> 2), not once per recursion pass!
  assert.equal(res.nextRuntimeState.e_cd.cooldownRemaining, 2);
});

test('P2.3: probability skip is NOT re-rolled on recursion passes', () => {
  let rngCalls = 0;
  const lb = {
    id: 'lb_prob',
    userId: 'u1',
    title: 'Prob Book',
    description: '',
    scanDepth: 4,
    tokenBudget: 1024,
    recursiveScanning: true,
    maxRecursionDepth: 3,
    isPublic: true,
    createdAt: '',
    entries: [
      {
        id: 'e_a',
        title: 'Seed',
        keys: ['beacon'],
        content: 'Lights reveal spire.',
        priority: 50,
        enabled: true,
      },
      {
        id: 'e_prob',
        title: 'Rare Sighting',
        keys: ['spire'],
        content: 'A phoenix circles.',
        priority: 40,
        enabled: true,
        useProbability: true,
        probability: 10,
      },
    ],
  };

  const res = runLorebookEngine([lb], [], 'Ignite the beacon spire.', {
    charName: 'Char',
    userName: 'User',
    rng: () => {
      rngCalls += 1;
      return 0.99; // Fail probability roll (99 > 10)
    },
  });

  assert.equal(rngCalls, 1);
  assert.ok(!res.selected.some(e => e.id === 'e_prob'));
});

test('P2.3: pruned group/budget losers do NOT trigger cooldown or sticky updates', () => {
  const lb = {
    id: 'lb_group_cd',
    userId: 'u1',
    title: 'Group Prune',
    description: '',
    scanDepth: 4,
    tokenBudget: 1024,
    recursiveScanning: false,
    isPublic: true,
    createdAt: '',
    entries: [
      {
        id: 'e_win',
        title: 'Sunny Weather',
        keys: ['sky'],
        content: 'Clear skies overhead.',
        priority: 100,
        group: 'weather',
        groupWeight: 100,
        enabled: true,
      },
      {
        id: 'e_lose',
        title: 'Storm Weather',
        keys: ['sky'],
        content: 'Dark storm clouds gather.',
        priority: 10,
        group: 'weather',
        groupWeight: 10,
        sticky: 2,
        cooldown: 4,
        enabled: true,
      },
    ],
  };

  const res = runLorebookEngine([lb], [], 'Look at the sky.', {
    charName: 'Char',
    userName: 'User',
  });

  assert.equal(res.selected.length, 1);
  assert.equal(res.selected[0].id, 'e_win');
  assert.equal(res.nextRuntimeState.e_lose, undefined);
});

test('P2.3: parseJanitorLorebookJson preserves position:4, character_filter, and book limits', () => {
  const json = JSON.stringify({
    name: 'Kingdom Codex',
    enabled: false,
    maxRecursionDepth: 4,
    globalBudget: 1800,
    maxEntries: 7,
    entries: {
      1: {
        uid: 1,
        comment: 'History Primer',
        key: ['chronicle'],
        content: 'Ancient chronicle lore.',
        position: 4,
        character_filter: ['Aria', 'Clara'],
      },
    },
  });

  const parsed = parseJanitorLorebookJson(json);
  assert.equal(parsed.success, true);
  assert.equal(parsed.lorebook?.enabled, false);
  assert.equal(parsed.lorebook?.maxRecursionDepth, 4);
  assert.equal(parsed.lorebook?.globalBudget, 1800);
  assert.equal(parsed.lorebook?.maxEntries, 7);
  assert.equal(parsed.lorebook?.entries[0].position, 'before_history');
  assert.deepEqual(parsed.lorebook?.entries[0].characterFilter, ['Aria', 'Clara']);
});

// ============================================================================
// P2.4 — Dynamic Cast Unicode/Penelope/Aliases + SQLite Branch Isolation
// ============================================================================

test('P2.4: detectCastCandidates detects Penelope & Unicode names and excludes multi-word hero parts', () => {
  const candidates = detectCastCandidates({
    message: 'Hey Penelope, tell Aria Vance and Élodie that Hermès is waiting!',
    primaryCharName: 'Aria Vance',
    userName: 'Kai Mercer',
    existingCast: [],
  });

  const names = candidates.map(c => c.name);
  assert.ok(names.includes('Penelope'));
  assert.ok(names.includes('Élodie'));
  assert.ok(names.includes('Hermès'));
  assert.ok(!names.includes('Aria'));
  assert.ok(!names.includes('Vance'));
  assert.ok(!names.includes('Kai'));
  assert.ok(!names.includes('Mercer'));
});

test('P2.4: buildDynamicCastPromptSection shows aliases and trims at newline boundary', () => {
  const member = createProvisionalCastMember({
    conversationId: 'conv_1',
    characterId: 'char_1',
    name: 'Clara',
    aliases: ['Cla', 'Libby'],
    characteristics: 'Runs the quiet east wing library archive and keeps rare manuscripts safe.',
  });
  const section = buildDynamicCastPromptSection({
    primaryCharName: 'Aria',
    userName: 'User',
    castMembers: [member],
    maxTokens: 20, // ~80 chars -> forces trim
  });
  assert.ok(section.includes('[...cast trimmed]'));
  const withoutSuffix = section.replace(/\n\[\.\.\.cast trimmed\]$/, '');
  assert.ok(!withoutSuffix.endsWith('- Cl')); // Should cut cleanly at a line break

  const fullSection = buildDynamicCastPromptSection({
    primaryCharName: 'Aria',
    userName: 'User',
    castMembers: [member],
    maxTokens: 400,
  });
  assert.ok(fullSection.includes('Clara (aka Cla, Libby)'));
});

test('P2.4: upsertCastMember deletes removed cast_facts rows & branch isolates future knowledge/scene', async () => {
  const db = createNodeSqliteExecutorWithTx();
  await initializeSqliteSchema(db);
  const repo = new SqliteConversationRepository(db);

  const now = Date.now();
  await repo.upsertConversation({
    id: 'conv_branch_src',
    characterId: 'char_p',
    personaId: 'p1',
    providerId: 'prov1',
    title: 'Source',
    messages: [
      { id: 'm0', characterId: 'char_p', role: 'assistant', content: 'Hello', timestamp: now },
      { id: 'm1', characterId: 'char_p', role: 'user', content: 'Meet Clara', timestamp: now + 1 },
      { id: 'm2', characterId: 'char_p', role: 'assistant', content: 'Midpoint', timestamp: now + 2 },
      { id: 'm3', characterId: 'char_p', role: 'user', content: 'Later Rooftop', timestamp: now + 3 },
    ],
    messageCount: 4,
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
  });

  const primary = createPrimaryCastMember({
    conversationId: 'conv_branch_src',
    characterId: 'char_p',
    name: 'Aria',
  });
  primary.presence = 'away'; // changed in future turn m3
  primary.knowledge.witnessed.push('Aria saw the secret roof key at turn m3');
  await repo.upsertCastMember(primary);

  const clara = createProvisionalCastMember({
    conversationId: 'conv_branch_src',
    characterId: 'char_p',
    name: 'Clara',
    characteristics: 'Old fact;Extra deleted fact',
    sourceMessageId: 'm1',
    turnIndex: 1,
  });
  clara.knowledge.communicated.push('Told secret at turn m3');
  await repo.upsertCastMember(clara);

  // Edit clara to have only 1 fact -> deleted fact row must be removed from SQLite too!
  await repo.upsertCastMember({
    ...clara,
    facts: [clara.facts[0]],
    updatedAt: Date.now() + 10,
  });
  const loadedAfterDelete = await repo.getCastMembers('conv_branch_src', 'char_p');
  const loadedClara = loadedAfterDelete.find(m => m.name === 'Clara');
  assert.equal(loadedClara?.facts.length, 1);

  // Manual scene state WITHOUT lastTransitionTurnIndex must NOT leak into an earlier branch
  await repo.upsertSceneState({
    conversationId: 'conv_branch_src',
    characterId: 'char_p',
    currentLocation: 'Future Penthouse',
    establishedTime: '3 AM',
    ongoingActivities: [],
    unresolvedActions: [],
    updatedAt: Date.now() + 20,
  });

  const midBranch = await repo.branchConversationAtMessage({
    sourceConversationId: 'conv_branch_src',
    characterId: 'char_p',
    branchMessageId: 'm2',
  });
  assert.ok(midBranch);
  const midCast = await repo.getCastMembers(midBranch.conversation.id, 'char_p');
  const midPrimary = midCast.find(m => m.isPrimary);
  const midClara = midCast.find(m => m.name === 'Clara');
  assert.equal(midPrimary?.presence, 'present');
  assert.deepEqual(midPrimary?.knowledge.witnessed, []);
  assert.deepEqual(midClara?.knowledge.communicated, []);
  const midScene = await repo.getSceneState(midBranch.conversation.id, 'char_p');
  assert.equal(midScene, null);

  // Branching AT the final message (m3) MAY keep manual null-turn scene & knowledge
  const endBranch = await repo.branchConversationAtMessage({
    sourceConversationId: 'conv_branch_src',
    characterId: 'char_p',
    branchMessageId: 'm3',
  });
  assert.ok(endBranch);
  const endScene = await repo.getSceneState(endBranch.conversation.id, 'char_p');
  assert.equal(endScene?.currentLocation, 'Future Penthouse');
});

// ============================================================================
// P2.1–P2.4 Source Regressions
// ============================================================================

test('P2.1-P2.4 source regressions: ChatRoomScreen, aiProviderService, UserStudioScreen wiring', async () => {
  const [chatSrc, aiSrc, studioSrc] = await Promise.all([
    fs.readFile(path.join(ROOT, 'src/screens/ChatRoomScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/services/aiProviderService.ts'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/UserStudioScreen.tsx'), 'utf8'),
  ]);

  // P2.1
  assert.match(chatSrc, /activeSessionEpochRef/);
  assert.match(chatSrc, /activeStreamTokenRef/);
  assert.match(chatSrc, /forceBypassStreamingCheck/);
  assert.match(chatSrc, /prev\.syntaxColors === next\.syntaxColors/);
  assert.match(chatSrc, /\[localRevealMsgId\]/);
  assert.match(chatSrc, /autoScrollEnabled && isNearBottomRef\.current/);

  // P2.2
  assert.ok(!chatSrc.includes('Array.from(new Set([...(character.lorebookIds || []), ...attachedLorebookIds]))'));
  assert.match(chatSrc, /\[Stream Continue\]/);
  assert.match(chatSrc, /handleStartEdit\(msg\)[\s\S]{0,120}Edit/);
  assert.match(chatSrc, /charWithCustomName/);

  // P2.3
  assert.match(aiSrc, /getLorebookRuntimeState/);
  assert.match(aiSrc, /saveLorebookRuntimeState/);
  assert.match(aiSrc, /isRpgNarrator:\s*isWorldOrRpgCard\(character\)/);
  assert.match(studioSrc, /editingLorebookBase/);
  assert.match(studioSrc, /Recursive Scan/);
  assert.match(studioSrc, /Advanced Options/);

  // P2.4
  assert.match(chatSrc, /castDraftSingleTurnOnly/);
  assert.match(chatSrc, /void handleSaveSceneLocationTime\(\);\s*setShowCastSheet\(false\)/);
});
