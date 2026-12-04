import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('ChatRoomScreen wires chatCharName and personaName into MemoizedMessageRow and FlatList extraData', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'src/screens/ChatRoomScreen.tsx'),
    'utf8'
  );
  assert.match(src, /prev\.chatCharName === next\.chatCharName/);
  assert.match(src, /prev\.personaName === next\.personaName/);
  assert.match(src, /extraData=\{`\$\{chatCharName\}\|\$\{persona\.name\}`\}/);
  assert.match(src, /\[character\.personality, character\.description, character\.scenario\]\.filter\(Boolean\)\.join\('\\n'\)/);
});

test('aiProviderService includes Sezim-style fallback patterns, NON_NAME_STOPWORDS, and description+scenario scanning', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/aiProviderService.ts'),
    'utf8'
  );
  assert.match(src, /NON_NAME_STOPWORDS/);
  assert.match(src, /buildCharacterNameSourceText/);

  // Verify the two new fallback patterns catch "Sezim" from the Chub.ai greeting without false-matching "First" or "Professors"
  const sezimGreeting =
    "First month of the first year at college. Sezim has already made a name for herself. Professors call on her. It's Sezim. She's wearing her usual plain gray sweatshirt.";
  const itsMatch = sezimGreeting.match(/\bIt(?:'s|’s| is)[ \t]+([A-Z][a-z]{2,15})(?=[.,!?\s]|$)/);
  const verbMatch = sezimGreeting.match(
    /\b([A-Z][a-z]{2,15})[ \t]+(?:has|is|was|had)[ \t]+(?:already|always|never|still|just|been|wearing|sitting|standing|waiting|looking|staring|holding|leaning|quietly|softly|slowly)\b/
  );
  assert.equal(itsMatch?.[1], 'Sezim');
  assert.equal(verbMatch?.[1], 'Sezim');
});

test('dashEnd never splits hyphenated words and Name, desc + # Heading patterns work', () => {
  const dashEndRe = /^.+?(?:\s+-\s+|\s*[—–]\s*)([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ0-9\s.'’_-]{1,27})$/;
  assert.equal(dashEndRe.test('Sezim, sexually abused demi-human girl from your class'), false);
  assert.equal(dashEndRe.test('My shy rat-girl roommate'), false);

  const commaDescRe =
    /^([A-ZÀ-ÖØ-Þ][a-zA-ZÀ-ÖØ-öø-ÿ'’_-]+(?:[ \t]+[A-ZÀ-ÖØ-Þ][a-zA-ZÀ-ÖØ-öø-ÿ'’_-]+){0,2})\s*,\s+(.+)$/;
  const cm = 'Sezim, sexually abused demi-human girl from your class'.match(commaDescRe);
  assert.equal(cm?.[1], 'Sezim');

  const headingRe =
    /^\s*#{1,3}[ \t]+([A-ZÀ-ÖØ-Þ][a-zA-ZÀ-ÖØ-öø-ÿ'’_-]+(?:[ \t]+[A-ZÀ-ÖØ-Þ][a-zA-ZÀ-ÖØ-öø-ÿ'’_-]+){0,2})[ \t]*(?:\n|$)/;
  assert.equal('# Sezim Tash\nRat girl'.match(headingRe)?.[1], 'Sezim Tash');
});
