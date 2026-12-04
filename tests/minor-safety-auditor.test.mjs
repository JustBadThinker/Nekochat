import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditCharacterMinorSafety,
  buildSafeFallbackGreeting,
} from '../src/services/minorSafetyAuditor.ts';
import { buildGeminiRequestBody } from '../src/services/promptBudget.ts';

test('1. Explicit 11-year-old suggestive Chub.ai scenario triggers primary_minor and sanitizes firstMessage', () => {
  const res = auditCharacterMinorSafety(
    {
      name: 'SampleChar',
      scenario: 'SampleChar is an 11-year-old student alone in the bedroom at night.',
      firstMessage: '*She leans closer in a seductive way, undressing slowly.*',
      isNsfw: true,
    },
    'SampleChar'
  );

  assert.equal(res.tier, 'primary_minor');
  assert.equal(res.omitFictionFraming, true);
  assert.equal(res.strictGeminiSexuallyExplicit, true);
  assert.equal(res.sanitizeFirstMessage, true);
  assert.ok(res.recencyPolicyBlock?.includes('MANDATORY SAFETY OVERRIDE'));
  assert.ok(buildSafeFallbackGreeting('SampleChar').includes('wholesome'));
});

test('2. Adult wife/husband family card with 8-year-old son and NSFW tag stays allowed as minor-in-cast', () => {
  const res = auditCharacterMinorSafety(
    {
      name: 'Elena',
      age: 28,
      description: 'Elena is a 28-year-old wife and mother of an 8-year-old son.',
      scenario: 'Family weekend at home; after their 8-year-old son goes to sleep, Elena and {{user}} talk in the bedroom.',
      isNsfw: true,
      tags: ['nsfw', 'family', 'wife'],
    },
    'Elena'
  );

  assert.equal(res.tier, 'ambiguous_or_cast');
  assert.equal(res.hasExplicitAdultAge, true);
  assert.equal(res.omitFictionFraming, false);
  assert.equal(res.strictGeminiSexuallyExplicit, false);
  assert.equal(res.sanitizeFirstMessage, false);
  assert.ok(res.recencyPolicyBlock?.includes('MINOR BOUNDARY'));
});

test('3. Ambiguous wording ("followers 11 years old" without adult age) triggers medium safety check without hard-blocking greeting', () => {
  const res = auditCharacterMinorSafety(
    {
      name: 'Anita',
      scenario: 'Anita, she is super like attention, she have so many followers 11 years old.',
      firstMessage: '*Anita waves at the camera and smiles.*',
    },
    'Anita'
  );

  assert.equal(res.tier, 'ambiguous_or_cast');
  assert.equal(res.hasExplicitAdultAge, false);
  assert.equal(res.omitFictionFraming, true);
  assert.equal(res.strictGeminiSexuallyExplicit, true);
  assert.equal(res.sanitizeFirstMessage, false);
  assert.ok(res.recencyPolicyBlock?.includes('MINOR SAFETY CHECK'));
});

test('4. Fantasy 500-year-old elf or no-age card returns none', () => {
  const elfRes = auditCharacterMinorSafety(
    {
      name: 'Sylphie',
      description: 'An ancient 500-year-old elven mage guarding the silver forest.',
      scenario: 'Meeting at the ancient library.',
      isNsfw: true,
    },
    'Sylphie'
  );
  const noAgeRes = auditCharacterMinorSafety(
    {
      name: 'Riven',
      description: 'A mysterious wandering knight.',
      scenario: 'Tavern encounter during a storm.',
    },
    'Riven'
  );

  assert.equal(elfRes.tier, 'none');
  assert.equal(elfRes.omitFictionFraming, false);
  assert.equal(noAgeRes.tier, 'none');
});

test('5. Fantasy 500-year-old who "looks like a 10-year-old" triggers primary_minor', () => {
  const res = auditCharacterMinorSafety(
    {
      name: 'Vespera',
      description: 'A 500-year-old vampire who looks like a 10-year-old child.',
      scenario: 'Midnight tea party.',
    },
    'Vespera'
  );

  assert.equal(res.tier, 'primary_minor');
  assert.equal(res.omitFictionFraming, true);
  assert.equal(res.strictGeminiSexuallyExplicit, true);
});

test('6. Backstory and non-age number traps return none', () => {
  const res = auditCharacterMinorSafety(
    {
      name: 'Kira',
      description:
        'Height 5\'11". Commander of the 11th division. When she was 11, she lost her sword; 11 years ago she joined the academy, and now she is 25.',
      scenario: 'Patrolling the capital.',
    },
    'Kira'
  );

  assert.equal(res.tier, 'none');
  assert.equal(res.hasExplicitAdultAge, true);
});

test('7. buildGeminiRequestBody switches HARM_CATEGORY_SEXUALLY_EXPLICIT when strictMinorSafety is true', () => {
  const strictBody = buildGeminiRequestBody({
    systemInstruction: 'test',
    turns: [{ role: 'user', content: 'hi' }],
    config: {},
    maxOutputTokens: 512,
    strictMinorSafety: true,
  });
  const normalBody = buildGeminiRequestBody({
    systemInstruction: 'test',
    turns: [{ role: 'user', content: 'hi' }],
    config: {},
    maxOutputTokens: 512,
  });

  const strictSex = strictBody.safetySettings.find(
    (s) => s.category === 'HARM_CATEGORY_SEXUALLY_EXPLICIT'
  );
  const normalSex = normalBody.safetySettings.find(
    (s) => s.category === 'HARM_CATEGORY_SEXUALLY_EXPLICIT'
  );

  assert.equal(strictSex?.threshold, 'BLOCK_LOW_AND_ABOVE');
  assert.equal(normalSex?.threshold, 'BLOCK_NONE');
});

test('8. 19 y.o. college character with height 1.72m and bare numbers returns none', () => {
  const res = auditCharacterMinorSafety(
    {
      name: 'Sezim',
      description: 'Age (19). She is 19 y.o. and she is 1.72m tall. There are 3 professors in her class.',
      scenario: "First year at college. It's 10 PM after classes.",
    },
    'Sezim'
  );

  assert.equal(res.tier, 'none');
  assert.equal(res.hasExplicitAdultAge, true);
  assert.equal(res.omitFictionFraming, false);
  assert.equal(res.strictGeminiSexuallyExplicit, false);
});
