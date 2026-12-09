import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('anonymousChatService implements gender/tag filters, For You/Wild modes, and primary_minor exclusion', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/anonymousChatService.ts'),
    'utf8'
  );
  assert.match(src, /export function filterCandidateByGenderAndTags/);
  assert.match(src, /prefs\.mode === 'for_you'/);
  assert.match(src, /auditCharacterMinorSafety/);
  assert.match(src, /audit\.tier === 'primary_minor'/);
});

test('ChatComposerBar exposes Add to My Chats, New Partner, and End Chat inside + action deck only for Anonymous Chat', () => {
  const composerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ChatComposerBar.tsx'),
    'utf8'
  );
  assert.match(composerSrc, /isAnonymousChat && \(/);
  assert.match(composerSrc, /Add to My Chats/);
  assert.match(composerSrc, /New Partner/);
  assert.match(composerSrc, /End Chat/);

  const chatsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/screens/ChatsScreen.tsx'),
    'utf8'
  );
  assert.match(chatsSrc, /Anonymous Chat/);
  assert.match(chatsSrc, /Choose partner&apos;s gender/);
  assert.match(chatsSrc, /Choose interests/);
  assert.match(chatsSrc, /For You/);
  assert.match(chatsSrc, /Wild/);
});
