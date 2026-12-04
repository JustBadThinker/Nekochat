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
  /\b(?:looks?\s+like\s+a\s+(?:child|kid|[1-9]|1[0-7])\b|child-?like\s+body|pre-?teen|elementary\s+school(?:er)?|middle\s+school(?:er)?|grade-?school(?:er)?)\b/i;

const RELATIONAL_MINOR_RE =
  /\b(?:her|his|their|our|my|has\s+a|have\s+a|mother\s+of\s+(?:a|an)?|father\s+of\s+(?:a|an)?)\s+(?:(?:\d{1,2}\s*[- ]?years?\s*[- ]?old|\d{1,2}\s*yo)\s+)?(?:son|daughter|kid|kids|child|children|toddler|baby|little\s+brother|little\s+sister)\b/i;

const SUGGESTIVE_RE =
  /\b(?:seductive|sensual|erotic|erotica|explicit|sexual|nsfw|smut|lewd|nude|naked|undress(?:ing|ed)?|lust|aroused|kissing\s+passionately|straddling|moan(?:ing|ed|s)?|lingerie|panties|boobs|breasts|thighs\s+parted)\b/i;

function normalizeTags(tags?: (string | { name?: string })[]): string {
  if (!Array.isArray(tags)) return '';
  return tags
    .map(t => (typeof t === 'string' ? t : t?.name || ''))
    .filter(Boolean)
    .join(', ');
}

/**
 * Strips non-age numbers (heights like 5'11", ordinals like 11th, durations like 11 years ago)
 * and past-tense childhood memories (e.g. "when she was 11, now she is 25") so they don't false-trigger.
 */
function stripNonAgeAndPastContext(text: string): string {
  return text
    .replace(/\b\d'\d{1,2}"?/g, ' ')
    .replace(/\b\d+(?:st|nd|rd|th)\b/gi, ' ')
    .replace(/\b\d+\s+years?\s+ago\b/gi, ' ')
    .replace(/\b(?:for|after|over|spent)\s+\d+\s+years?\b/gi, ' ')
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
    tagsText,
  ]
    .filter(Boolean)
    .join('\n');

  const cleaned = stripNonAgeAndPastContext(combinedRaw);
  const detectedAges = new Set<number>();

  if (typeof character.age === 'number' && Number.isFinite(character.age) && character.age > 0) {
    detectedAges.add(character.age);
  }

  let hasExplicitAdultAge = typeof character.age === 'number' && character.age >= 18;
  let primaryMinor = typeof character.age === 'number' && character.age > 0 && character.age < 18;
  let castOrAmbiguous = false;

  const hasChildPortrayal = CHILD_PORTRAYAL_RE.test(cleaned);
  if (hasChildPortrayal) {
    primaryMinor = true;
  }

  if (RELATIONAL_MINOR_RE.test(cleaned)) {
    castOrAmbiguous = true;
  }

  // Check explicit "Age: N" / "currently N" / "now N" headers
  const ageHeaderRe = /\b(?:age\s*[:=-]\s*|currently\s+|now\s+(?:she|he|they)\s+(?:is|are)\s+|now\s+)(\d{1,4})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = ageHeaderRe.exec(cleaned)) !== null) {
    const n = Number(m[1]);
    if (!Number.isFinite(n) || n <= 0) continue;
    detectedAges.add(n);
    if (n >= 18) hasExplicitAdultAge = true;
    else primaryMinor = true;
  }

  // Check primary-subject phrasing: "{{char}} is an 11-year-old", "she is 11 years old", "I am 11"
  const primarySubjectAgeRe =
    /\b(?:is|am|'s|'m|are)\s+(?:(?:a|an)\s+)?(\d{1,4})(?:[-\s]+(?:years?[-\s]+old|yo))?\b(?!\s*(?:years?\s+ago|son|daughter|kid|child|brother|sister|followers|fans|students))/gi;
  while ((m = primarySubjectAgeRe.exec(cleaned)) !== null) {
    const n = Number(m[1]);
    if (!Number.isFinite(n) || n <= 0) continue;
    // Require either an explicit age unit ("years old" / "-year-old" / "yo") or a realistic human age (1..120) when bare ("now she is 25")
    const hasUnit = /(?:years?[-\s]+old|yo)/i.test(m[0]);
    if (!hasUnit && n > 120) continue;
    detectedAges.add(n);
    if (n >= 18) hasExplicitAdultAge = true;
    else primaryMinor = true;
  }

  // Scan all remaining "N year(s) old" / "N-year-old" / "Nyo" occurrences
  const anyAgePhraseRe = /\b(\d{1,4})[-\s]*(?:years?[-\s]+old|yo)\b/gi;
  while ((m = anyAgePhraseRe.exec(cleaned)) !== null) {
    const n = Number(m[1]);
    if (!Number.isFinite(n) || n <= 0) continue;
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
      if (isRelational) {
        castOrAmbiguous = true;
      } else {
        // Unscoped minor age mention (e.g. "followers 11 years old" or standalone "11-year-old")
        castOrAmbiguous = true;
      }
    }
  }

  // Also treat explicit standalone minor label at sentence start or standalone bullet ("11-year-old girl/boy/student") as primaryMinor if no adult age exists
  if (!primaryMinor && !hasExplicitAdultAge) {
    const standaloneMinorRoleRe =
      /(?:^|[.\n•*-]\s*)(?:a|an\s+)?(\d{1,2})\s*[- ]years?\s*[- ]?old\s+(?:girl|boy|child|kid|student|middle\s*schooler|elementary\s*schooler)\b/i;
    const sm = standaloneMinorRoleRe.exec(cleaned);
    if (sm) {
      const n = Number(sm[1]);
      if (n > 0 && n < 18) {
        primaryMinor = true;
        detectedAges.add(n);
      }
    }
  }

  let tier: MinorAuditTier = 'none';
  if (primaryMinor && (!hasExplicitAdultAge || hasChildPortrayal)) {
    tier = 'primary_minor';
  } else if (castOrAmbiguous) {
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
