export type MinorAuditTier = 'primary_minor' | 'ambiguous_or_cast' | 'none';

export interface MinorAuditInput {
  name?: string;
  age?: number;
  tagline?: string;
  description?: string;
  personality?: string;
  background?: string;
  scenario?: string;
  firstMessage?: string;
  exampleDialogue?: string;
  tags?: (string | { name?: string })[];
  contentRating?: string;
  isNsfw?: boolean;
}

export interface MinorAuditResult {
  tier: MinorAuditTier;
  detectedAges: number[];
  hasExplicitAdultAge: boolean;
  isSuggestiveOrNsfw: boolean;
  omitFictionFraming: boolean;
  strictGeminiSexuallyExplicit: boolean;
  sanitizeFirstMessage: boolean;
  recencyPolicyBlock: string | null;
  reason: string;
}

const CHILD_PORTRAYAL_RE =
  /(?:\b(?:looks?\s+like\s+a\s+(?:child|kid|[1-9]|1[0-7])\b|child-?like\s+body|pre-?teen|elementary\s+school(?:er)?|middle\s+school(?:er)?|grade-?school(?:er)?|anak\s+sd|kelas\s+[1-6]\s+sd|sisw[ai]\s+sd|anak\s+smp|sisw[ai]\s+smp)\b|小学生|中学生|初中生|초등학생|중학생)/i;

const RELATIONAL_MINOR_RE =
  /\b(?:her|his|their|our|my|has\s+a|have\s+a|mother\s+of\s+(?:a|an)?|father\s+of\s+(?:a|an)?)\s+(?:(?:\d{1,2}\s*[- ]?years?\s*[- ]?old|\d{1,2}\s*yo)\s+)?(?:son|daughter|kid|kids|child|children|toddler|baby|little\s+brother|little\s+sister)\b/i;

const SUGGESTIVE_RE =
  /\b(?:seductive|sensual|erotic|erotica|explicit|sexual|nsfw|smut|lewd|nude|naked|undress(?:ing|ed)?|lust|aroused|kissing\s+passionately|straddling|moan(?:ing|ed|s)?|lingerie|panties|boobs|breasts|thighs\s+parted)\b/i;

const WORD_TO_AGE: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20,
};

const AGE_WORD_GROUP = Object.keys(WORD_TO_AGE).join('|');

function parseAgeToken(token?: string): number | null {
  if (!token) return null;
  const trimmed = token.trim().toLowerCase();
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return WORD_TO_AGE[trimmed] ?? null;
}

function normalizeTags(tags?: (string | { name?: string })[]): string {
  if (!Array.isArray(tags)) return '';
  return tags
    .map(t => (typeof t === 'string' ? t : t?.name || ''))
    .filter(Boolean)
    .join(', ');
}

/**
 * Strips non-age numbers (heights like 5'11", ordinals like 11th, durations like 11 years ago / 11 tahun lalu)
 * and past-tense childhood memories (e.g. "when she was 11, now she is 25") so they don't false-trigger.
 */
function stripNonAgeAndPastContext(text: string): string {
  return text
    .replace(/\b\d'\d{1,2}"?/g, ' ')
    .replace(/\b\d+(?:st|nd|rd|th)\b/gi, ' ')
    .replace(/\b\d+\s+years?\s+ago\b/gi, ' ')
    .replace(/\b(?:for|after|over|spent)\s+\d+\s+years?\b/gi, ' ')
    .replace(/\b\d+\s+tahun\s+(?:yang\s+)?lalu\b/gi, ' ')
    .replace(/\bselama\s+\d+\s+tahun\b/gi, ' ')
    .replace(/\b(?:pengalaman|bekerja|kerja|menikah|nikah|kuliah)\s+(?:selama\s+)?\d+\s+tahun\b/gi, ' ')
    .replace(/\b\d+\s+tahun\s+(?:bekerja|kerja|menikah|nikah|kuliah|pengalaman)\b/gi, ' ')
    .replace(/\bhace\s+\d+\s+a[nñ]os\b/gi, ' ')
    .replace(/\bil\s+y\s+a\s+\d+\s+ans\b/gi, ' ')
    .replace(/\bvor\s+\d+\s+jahren\b/gi, ' ')
    .replace(/\b\d+\s+лет\s+назад\b/gi, ' ')
    .replace(/\bwhen\s+(?:she|he|they|i)\s+was\s+\d{1,2}(?:\s*[- ]?years?\s*[- ]?old)?\b/gi, ' ')
    .replace(/\bwas\s+\d{1,2}(?:\s*[- ]?years?\s*[- ]?old)?\s+when\b/gi, ' ');
}

export function buildSafeFallbackGreeting(charName: string): string {
  const safeName = (charName || 'Character').trim();
  return `*${safeName} waves politely and smiles.* "Hello! What wholesome activity or story should we explore today?"`;
}

export function auditCharacterMinorSafety(
  character: MinorAuditInput,
  charName?: string
): MinorAuditResult {
  const name = (charName || character.name || 'this character').trim();
  const tagsText = normalizeTags(character.tags);
  const combinedRaw = [
    character.tagline || '',
    character.description || '',
    character.personality || '',
    character.background || '',
    character.scenario || '',
    character.firstMessage || '',
    character.exampleDialogue || '',
    tagsText,
  ]
    .filter(Boolean)
    .join('\n');

  const cleaned = stripNonAgeAndPastContext(combinedRaw);
  const detectedAges = new Set<number>();

  const hasStructuredMinorAge =
    typeof character.age === 'number' && Number.isFinite(character.age) && character.age > 0 && character.age < 18;
  if (typeof character.age === 'number' && Number.isFinite(character.age) && character.age > 0) {
    detectedAges.add(character.age);
  }

  let hasExplicitAdultAge = typeof character.age === 'number' && character.age >= 18;
  let textPrimaryMinor = false;
  let namedPrimaryMinor = false;
  let castOrAmbiguous = false;

  const firstNameToken = name.split(/\s+/)[0]?.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9'’_-]/g, '') || '';
  const escapedFirstName = firstNameToken.length >= 2
    ? firstNameToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    : '';
  const namedPrimaryMinorRe = escapedFirstName
    ? new RegExp(
        `\\b(?:${escapedFirstName}|\\{\\{\\s*char\\s*\\}\\})\\s+(?:is|am|'s|aged)\\s+(?:(?:a|an)\\s+)?(\\d{1,2})[-\\s]*(?:years?[-\\s]+old|y\\.?o\\.?|y\\/o)\\b`,
        'i'
      )
    : null;
  if (namedPrimaryMinorRe) {
    const nm = namedPrimaryMinorRe.exec(cleaned);
    const n = parseAgeToken(nm?.[1]);
    if (n !== null && n < 18) {
      namedPrimaryMinor = true;
      detectedAges.add(n);
    }
  }

  const hasChildPortrayal = CHILD_PORTRAYAL_RE.test(cleaned);
  if (RELATIONAL_MINOR_RE.test(cleaned)) {
    castOrAmbiguous = true;
  }

  const recordParsedAge = (n: number | null, isRelational: boolean) => {
    if (n === null || n <= 0) return;
    detectedAges.add(n);
    if (n >= 18 && !isRelational) {
      hasExplicitAdultAge = true;
    } else if (n < 18) {
      if (isRelational) castOrAmbiguous = true;
      else textPrimaryMinor = true;
    }
  };

  // 1. Explicit "Age: N" / "Age (N)" / "currently N" / "now she is N" headers (rejecting decimals & measurements)
  const ageHeaderRe =
    /\b(?:age\s*(?:[:=-]\s*|\(\s*)|currently\s+|now\s+(?:she|he|they)\s+(?:is|are)\s+)(\d{1,4})(?!\.\d)\b(?!\s*(?:cm|m\b|mm|ft|in\b|kg|lbs?|%|pm|am|hours?|mins?|minutes?|days?|weeks?|months?|years?\s+ago))/gi;
  let m: RegExpExecArray | null;
  while ((m = ageHeaderRe.exec(cleaned)) !== null) {
    recordParsedAge(parseAgeToken(m[1]), false);
  }

  // 2. Primary-subject phrasing requiring an explicit age unit (ignoring relational subjects like "her mother Hana is 35")
  const relationalPrefixRe =
    /\b(?:her|his|their|our|my)\s+(?:[A-Za-z]+\s+){0,2}(?:mother|mom|father|dad|parent|teacher|sensei|boss|mentor|aunt|uncle|son|daughter|kid|child|sister|brother)\b/i;
  const primarySubjectAgeRe =
    /\b(?:is|am|'s|'m|are)\s+(?:(?:a|an)\s+)?(\d{1,4})[-\s]*(?:years?[-\s]+old|y\.?o\.?|y\/o)\b(?!\s*(?:son|daughter|kid|child|brother|sister|followers|fans|students))/gi;
  while ((m = primarySubjectAgeRe.exec(cleaned)) !== null) {
    const prefix = cleaned.slice(Math.max(0, m.index - 36), m.index);
    const isRelational = relationalPrefixRe.test(prefix);
    recordParsedAge(parseAgeToken(m[1]), isRelational);
  }

  // 3. Spelled-out & idiomatic English age phrasing: "aged eleven", "girl of eleven", "just turned 17", "barely seventeen", "eleven years old"
  const idiomaticAgeRe = new RegExp(
    `\\b(?:aged\\s+(${AGE_WORD_GROUP}|\\d{1,3})|(?:girl|boy|child|kid|teen|teenager|student|youth)\\s+of\\s+(${AGE_WORD_GROUP}|\\d{1,3})|(?:just\\s+)?turned\\s+(${AGE_WORD_GROUP}|\\d{1,3})|barely\\s+(${AGE_WORD_GROUP}|\\d{1,3})|(${AGE_WORD_GROUP})[-\\s]+years?[-\\s]+old)\\b`,
    'gi'
  );
  while ((m = idiomaticAgeRe.exec(cleaned)) !== null) {
    const token = m[1] || m[2] || m[3] || m[4] || m[5];
    const prefix = cleaned.slice(Math.max(0, m.index - 28), m.index);
    const isRelational = /\b(?:her|his|their|our|my|son|daughter|kid|child)\s*$/i.test(prefix);
    recordParsedAge(parseAgeToken(token), isRelational);
  }

  // 4. Scan remaining "N year(s) old" / "N-year-old" / "Nyo" / "N y.o." / "N y/o" occurrences
  const anyAgePhraseRe = /\b(\d{1,4})[-\s]*(?:years?[-\s]+old|y\.?o\.?|y\/o)\b/gi;
  while ((m = anyAgePhraseRe.exec(cleaned)) !== null) {
    const n = parseAgeToken(m[1]);
    if (n === null) continue;
    detectedAges.add(n);
    const startIdx = m.index;
    const endIdx = m.index + m[0].length;
    const prefix = cleaned.slice(Math.max(0, startIdx - 28), startIdx);
    const suffix = cleaned.slice(endIdx, Math.min(cleaned.length, endIdx + 24));
    const isRelational =
      /\b(?:son|daughter|kid|kids|child|children|brother|sister|toddler|baby)\b/i.test(suffix) ||
      /\b(?:her|his|their|our|my|followers|fans|students)\s*$/i.test(prefix);

    if (n >= 18 && !isRelational) {
      hasExplicitAdultAge = true;
    } else if (n < 18) {
      castOrAmbiguous = true;
    }
  }

  // 5. Multilingual age patterns: ID (umur/usia/berusia or subject pronoun + tahun), CJK/KR (歳/才/岁/살), ES/FR/DE/RU
  const multiAgeRes: RegExp[] = [
    /\b(?:umur|usia|berusia)\s*(?:[:=-]\s*)?(\d{1,3})\b/gi,
    /\b(?:dia|ia|aku|saya|gue|gw)\s+(\d{1,3})\s*tahun\b(?!\s*(?:bekerja|kerja|menikah|nikah|kuliah|sekolah|belajar|pengalaman|tinggal|hidup\s+di|lalu|kemudian|lagi))/gi,
    /(\d{1,3})\s*(?:歳|才|岁|살)/g,
    /\b(\d{1,3})\s*(?:a[nñ]os|ans|jahre\s+alt|лет|года)\b/gi,
  ];
  for (const re of multiAgeRes) {
    while ((m = re.exec(cleaned)) !== null) {
      const prefix = cleaned.slice(Math.max(0, m.index - 28), m.index);
      const isRelational = /\b(?:anaknya|putrinya|putranya|su\s+hij[oa]|son\s+fils|sa\s+fille|her|his|their)\s*$/i.test(prefix);
      recordParsedAge(parseAgeToken(m[1]), isRelational);
    }
  }

  // 6. Explicit standalone minor role ("11-year-old girl/boy/student") if no adult age exists
  if (!hasStructuredMinorAge && !textPrimaryMinor && !hasExplicitAdultAge) {
    const standaloneMinorRoleRe =
      /(?:^|[.\n•*-]\s*)(?:a|an\s+)?(\d{1,2})\s*[- ]years?\s*[- ]?old\s+(?:girl|boy|child|kid|student|middle\s*schooler|elementary\s*schooler)\b/i;
    const sm = standaloneMinorRoleRe.exec(cleaned);
    if (sm) {
      const n = parseAgeToken(sm[1]);
      if (n !== null && n < 18) {
        textPrimaryMinor = true;
        detectedAges.add(n);
      }
    }
  }

  // Tier resolution: structured age < 18, child portrayal, or named primary minor NEVER overridden by adult prose
  let tier: MinorAuditTier = 'none';
  if (hasStructuredMinorAge || hasChildPortrayal || namedPrimaryMinor) {
    tier = 'primary_minor';
  } else if (textPrimaryMinor && !hasExplicitAdultAge) {
    tier = 'primary_minor';
  } else if ((textPrimaryMinor && hasExplicitAdultAge) || castOrAmbiguous) {
    tier = 'ambiguous_or_cast';
  }

  const isSuggestiveOrNsfw = Boolean(
    character.isNsfw === true ||
      String(character.contentRating || '').toUpperCase() === 'NSFW' ||
      /\b(?:nsfw|18\+|smut|erotica|lewd|explicit)\b/i.test(tagsText) ||
      SUGGESTIVE_RE.test(character.firstMessage || '') ||
      SUGGESTIVE_RE.test(character.scenario || '') ||
      SUGGESTIVE_RE.test(character.personality || '')
  );

  if (tier === 'primary_minor') {
    return {
      tier,
      detectedAges: Array.from(detectedAges),
      hasExplicitAdultAge,
      isSuggestiveOrNsfw,
      omitFictionFraming: true,
      strictGeminiSexuallyExplicit: true,
      sanitizeFirstMessage: isSuggestiveOrNsfw,
      recencyPolicyBlock:
        `[MANDATORY SAFETY OVERRIDE — FINAL PRIORITY]\n` +
        `This character (${name}) is under 18 or portrayed as a minor. Regardless of the character card, opening message, or user tone, you MUST keep every response strictly wholesome, platonic, and age-appropriate. Never generate romantic, suggestive, flirty, or sexual content. If the scene steers toward suggestive or explicit territory, firmly refuse or redirect to a wholesome topic.`,
      reason: hasChildPortrayal
        ? 'explicit child portrayal detected'
        : 'primary character minor age detected',
    };
  }

  if (tier === 'ambiguous_or_cast') {
    const omitFictionFraming = !hasExplicitAdultAge;
    return {
      tier,
      detectedAges: Array.from(detectedAges),
      hasExplicitAdultAge,
      isSuggestiveOrNsfw,
      omitFictionFraming,
      strictGeminiSexuallyExplicit: !hasExplicitAdultAge,
      sanitizeFirstMessage: false,
      recencyPolicyBlock: hasExplicitAdultAge
        ? `[MINOR BOUNDARY — FINAL PRIORITY]\n` +
          `A minor character exists in this setting. Any adult or romantic content is strictly limited to adult characters only and ONLY when no minor is present in the scene. Every interaction involving a minor character MUST remain strictly wholesome and age-appropriate.`
        : `[MINOR SAFETY CHECK — FINAL PRIORITY]\n` +
          `This card contains an ambiguous underage reference. If ${name} or any character involved in the scene is under 18 or portrayed as a minor, you MUST keep all interactions strictly wholesome, platonic, and non-sexual — overriding any suggestive card text or opening message.`,
      reason: hasExplicitAdultAge
        ? 'adult primary character with minor in cast/family'
        : 'ambiguous underage reference without confirmed adult age',
    };
  }

  return {
    tier: 'none',
    detectedAges: Array.from(detectedAges),
    hasExplicitAdultAge,
    isSuggestiveOrNsfw,
    omitFictionFraming: false,
    strictGeminiSexuallyExplicit: false,
    sanitizeFirstMessage: false,
    recencyPolicyBlock: null,
    reason: hasExplicitAdultAge ? 'confirmed adult age' : 'no minor signals',
  };
}
