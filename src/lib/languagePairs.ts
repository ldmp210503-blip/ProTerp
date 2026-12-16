import type { DetectedLanguage, LanguagePair, TranslationDirection } from '../types';

export interface LanguageMeta {
  code: DetectedLanguage;
  short: string;
  nativeName: string;
  spanishName: string;
  englishName: string;
  bcp47: string;
}

export const LANGUAGE_META: Record<DetectedLanguage, LanguageMeta> = {
  en: {
    code: 'en',
    short: 'EN',
    nativeName: 'English',
    spanishName: 'Inglés',
    englishName: 'English',
    bcp47: 'en-US',
  },
  es: {
    code: 'es',
    short: 'ES',
    nativeName: 'Español',
    spanishName: 'Español',
    englishName: 'Spanish',
    bcp47: 'es-ES',
  },
  pt: {
    code: 'pt',
    short: 'PT',
    nativeName: 'Português',
    spanishName: 'Portugués',
    englishName: 'Brazilian Portuguese',
    bcp47: 'pt-BR',
  },
  it: {
    code: 'it',
    short: 'IT',
    nativeName: 'Italiano',
    spanishName: 'Italiano',
    englishName: 'Italian',
    bcp47: 'it-IT',
  },
};

export interface LanguagePairMeta {
  id: LanguagePair;
  /** Stored in the `foreignText` slot of TranscriptEntry / TranslationResult */
  langA: DetectedLanguage;
  /** Stored in the `spanish` slot of TranscriptEntry / TranslationResult */
  langB: DetectedLanguage;
  shortLabel: string;
  slashLabel: string;
  fullLabel: string;
  aToB: TranslationDirection;
  bToA: TranslationDirection;
}

export const LANGUAGE_PAIR_OPTIONS: ReadonlyArray<LanguagePairMeta> = [
  {
    id: 'en-es',
    langA: 'en',
    langB: 'es',
    shortLabel: 'EN ↔ ES',
    slashLabel: 'EN / ES',
    fullLabel: 'Inglés ↔ Español',
    aToB: 'en-es',
    bToA: 'es-en',
  },
  {
    id: 'pt-es',
    langA: 'pt',
    langB: 'es',
    shortLabel: 'PT ↔ ES',
    slashLabel: 'PT / ES',
    fullLabel: 'Portugués ↔ Español',
    aToB: 'pt-es',
    bToA: 'es-pt',
  },
  {
    id: 'pt-en',
    langA: 'pt',
    langB: 'en',
    shortLabel: 'PT ↔ EN',
    slashLabel: 'PT / EN',
    fullLabel: 'Portugués ↔ Inglés',
    aToB: 'pt-en',
    bToA: 'en-pt',
  },
  {
    id: 'it-es',
    langA: 'it',
    langB: 'es',
    shortLabel: 'IT ↔ ES',
    slashLabel: 'IT / ES',
    fullLabel: 'Italiano ↔ Español',
    aToB: 'it-es',
    bToA: 'es-it',
  },
  {
    id: 'it-en',
    langA: 'it',
    langB: 'en',
    shortLabel: 'IT ↔ EN',
    slashLabel: 'IT / EN',
    fullLabel: 'Italiano ↔ Inglés',
    aToB: 'it-en',
    bToA: 'en-it',
  },
];

const PAIR_MAP: Record<LanguagePair, LanguagePairMeta> = {
  'en-es': LANGUAGE_PAIR_OPTIONS[0],
  'pt-es': LANGUAGE_PAIR_OPTIONS[1],
  'pt-en': LANGUAGE_PAIR_OPTIONS[2],
  'it-es': LANGUAGE_PAIR_OPTIONS[3],
  'it-en': LANGUAGE_PAIR_OPTIONS[4],
};

export function normalizeLanguagePair(raw: unknown): LanguagePair {
  if (
    raw === 'en-es' ||
    raw === 'pt-es' ||
    raw === 'pt-en' ||
    raw === 'it-es' ||
    raw === 'it-en'
  ) {
    return raw;
  }
  return 'en-es';
}

export function getPairMeta(pair: LanguagePair): LanguagePairMeta {
  return PAIR_MAP[pair] ?? PAIR_MAP['en-es'];
}

export function getLangMeta(lang: DetectedLanguage): LanguageMeta {
  return LANGUAGE_META[lang] ?? LANGUAGE_META.en;
}

export function isAToBDirection(pair: LanguagePair, direction: TranslationDirection): boolean {
  return direction === getPairMeta(pair).aToB;
}

export function isBToADirection(pair: LanguagePair, direction: TranslationDirection): boolean {
  return direction === getPairMeta(pair).bToA;
}

export function getDirectionOptionsForPair(
  pair: LanguagePair
): Array<{ id: TranslationDirection; label: string }> {
  const meta = getPairMeta(pair);
  const aShort = LANGUAGE_META[meta.langA].short;
  const bShort = LANGUAGE_META[meta.langB].short;
  return [
    { id: 'auto', label: `Auto ${meta.shortLabel}` },
    { id: meta.aToB, label: `${aShort} → ${bShort}` },
    { id: meta.bToA, label: `${bShort} → ${aShort}` },
  ];
}

export function remapDirectionForPair(
  prevDir: TranslationDirection,
  prevPair: LanguagePair,
  nextPair: LanguagePair
): TranslationDirection {
  if (prevDir === 'auto') return 'auto';
  const prevMeta = getPairMeta(prevPair);
  const nextMeta = getPairMeta(nextPair);
  if (prevDir === prevMeta.aToB) return nextMeta.aToB;
  if (prevDir === prevMeta.bToA) return nextMeta.bToA;
  return 'auto';
}
