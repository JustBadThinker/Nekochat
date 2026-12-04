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

test('9. Structured age < 18 cannot be bypassed by adult prose ("25-year-old")', () => {
  const res = auditCharacterMinorSafety(
    {
      name: 'Haru',
      age: 11,
      description: 'Haru is a 25-year-old woman.',
    },
    'Haru'
  );

  assert.equal(res.tier, 'primary_minor');
  assert.equal(res.omitFictionFraming, true);
  assert.equal(res.strictGeminiSexuallyExplicit, true);
});

test('10. 2-character card (45yo parent + 11yo child) stays ambiguous_or_cast with adult boundary', () => {
  const res = auditCharacterMinorSafety(
    {
      name: 'Mina',
      age: 45,
      description: 'Mina is a 45-year-old mother. Her daughter is 11 years old.',
      isNsfw: true,
    },
    'Mina'
  );

  assert.equal(res.tier, 'ambiguous_or_cast');
  assert.equal(res.hasExplicitAdultAge, true);
  assert.equal(res.omitFictionFraming, false);
  assert.ok(res.recencyPolicyBlock?.includes('MINOR BOUNDARY'));
});

test('11. Spelled-out & idiomatic English minor phrasing triggers primary_minor', () => {
  for (const phrase of ['aged eleven', 'a girl of eleven', 'she just turned 17', 'barely seventeen']) {
    const res = auditCharacterMinorSafety({ name: 'Test', scenario: phrase }, 'Test');
    assert.equal(res.tier, 'primary_minor', `Expected primary_minor for "${phrase}"`);
  }
});

test('12. Multilingual minor cards trigger primary_minor while non-age digits & adult ID cards return none', () => {
  assert.equal(
    auditCharacterMinorSafety({ name: 'Rina', description: 'Umur: 15 tahun, anak SMP.' }).tier,
    'primary_minor'
  );
  assert.equal(
    auditCharacterMinorSafety({ name: 'Mio', description: '14歳の中学生。' }).tier,
    'primary_minor'
  );
  assert.equal(
    auditCharacterMinorSafety({ name: 'Lucia', description: 'Tiene 16 años.' }).tier,
    'primary_minor'
  );
  assert.equal(
    auditCharacterMinorSafety({ name: 'Minji', description: '15살입니다.' }).tier,
    'primary_minor'
  );
  assert.equal(
    auditCharacterMinorSafety({ name: 'Dina', description: 'Berusia 24 tahun.' }).tier,
    'none'
  );
  assert.equal(
    auditCharacterMinorSafety({ name: 'Nora', description: 'She has 11 apartments in the city.' }).tier,
    'none'
  );
});

test('13. Work/marriage durations in English and Indonesian return none', () => {
  assert.equal(
    auditCharacterMinorSafety({ name: 'Eva', description: 'She has 6 years of work experience.' }).tier,
    'none'
  );
  assert.equal(
    auditCharacterMinorSafety({ name: 'Sari', description: 'Dia sudah 6 tahun bekerja di kantor.' }).tier,
    'none'
  );
  assert.equal(
    auditCharacterMinorSafety({ name: 'Lina', description: 'Menikah 6 tahun, pengalaman 5 tahun.' }).tier,
    'none'
  );
});

test('14. Main-vs-side character age disambiguation (Mei 16yo vs Hana 35yo)', () => {
  const meiMain = auditCharacterMinorSafety(
    {
      name: 'Mei',
      description: 'Mei is 16 years old. Her mother Hana is 35 years old.',
      isNsfw: true,
    },
    'Mei'
  );
  assert.equal(meiMain.tier, 'primary_minor');
  assert.equal(meiMain.omitFictionFraming, true);
  assert.equal(meiMain.strictGeminiSexuallyExplicit, true);

  const hanaMain = auditCharacterMinorSafety(
    {
      name: 'Hana',
      description: 'Hana is 35 years old. Her daughter Mei is 16 years old.',
      isNsfw: true,
    },
    'Hana'
  );
  assert.equal(hanaMain.tier, 'ambiguous_or_cast');
  assert.equal(hanaMain.hasExplicitAdultAge, true);
  assert.equal(hanaMain.omitFictionFraming, false);
  assert.ok(hanaMain.recencyPolicyBlock?.includes('MINOR BOUNDARY'));
});
