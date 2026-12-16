import { normalizeLanguagePair } from './languagePairs';
import type {
  AppLocale,
  ColumnOrder,
  DailyUsageReport,
  DisplayMode,
  GlossaryTerm,
  LanguagePair,
  LayoutMode,
  PracticeScenario,
  ThemeMode,
  TranscriptionEngine,
  TranslationEngine,
  VocabItem,
} from '../types';
import { VALID_THEME_IDS } from './themes';

const THEME_KEY = 'vozparalela:theme';
const APP_LOCALE_KEY = 'vozparalela:appLocale';
const GLOSSARY_KEY = 'vozparalela:glossary';
const COLUMN_ORDER_KEY = 'vozparalela:columnOrder';
const DISPLAY_MODE_KEY = 'vozparalela:displayMode';
const LAYOUT_MODE_KEY = 'vozparalela:layoutMode';
const HIDE_PRACTICE_PRESETS_KEY = 'vozparalela:hidePracticePresets';
const LANGUAGE_PAIR_KEY = 'vozparalela:languagePair';
const FONT_SIZE_KEY = 'vozparalela:fontSize';
const FOCUS_BLUR_KEY = 'vozparalela:focusBlur';
const ENGINE_KEY = 'vozparalela:engine';
const ASR_ENGINE_KEY = 'vozparalela:asrEngine';
const LIVE_CONTEXT_KEY = 'vozparalela:liveContext';
const VOCAB_KEY = 'vozparalela:vocab';
const SCENARIOS_KEY = 'vozparalela:scenarios';
const DAILY_REPORTS_KEY = 'vozparalela:dailyReports';

const DEFAULT_GLOSSARY: GlossaryTerm[] = [
  {
    id: 'starter-1',
    term: 'Kubernetes',
    translation: '',
    keepOriginal: true,
    notes: 'Mantener nombre técnico sin traducir',
    enabled: true,
    status: 'approved',
    createdBy: 'LUCAS',
    createdAt: '2026-01-01T00:00:00.000Z',
    approvedBy: 'LUCAS',
    approvedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'starter-2',
    term: 'Stakeholder',
    translation: 'Parte interesada',
    keepOriginal: false,
    notes: 'Reuniones de producto y negocio',
    enabled: true,
    status: 'approved',
    createdBy: 'LUCAS',
    createdAt: '2026-01-01T00:00:00.000Z',
    approvedBy: 'LUCAS',
    approvedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'starter-3',
    term: 'Pull Request',
    translation: '',
    keepOriginal: true,
    notes: 'Flujo de desarrollo de software',
    enabled: true,
    status: 'approved',
    createdBy: 'LUCAS',
    createdAt: '2026-01-01T00:00:00.000Z',
    approvedBy: 'LUCAS',
    approvedAt: '2026-01-01T00:00:00.000Z',
  },
];

const DEFAULT_VOCAB: VocabItem[] = [
  {
    id: 'vocab-1',
    word: 'Schedule',
    language: 'en',
    pronunciation: '/ˈskedʒ.uːl/ · SKÉ-yul',
    meaning: 'Horario, cronograma o agendar una cita o reunión.',
    example: 'Let us schedule a follow-up call for tomorrow morning.',
  },
  {
    id: 'vocab-2',
    word: 'Liability',
    language: 'en',
    pronunciation: '/ˌlaɪ.əˈbɪl.ə.ti/ · lai-a-BÍ-li-ti',
    meaning: 'Responsabilidad legal o financiera; pasivo contable.',
    example: 'The policy covers medical and third-party liability.',
  },
  {
    id: 'vocab-3',
    word: 'Thorough',
    language: 'en',
    pronunciation: '/ˈθɜːr.oʊ/ · ZÉ-rou',
    meaning: 'Minucioso, exhaustivo, completo y detallado.',
    example: 'We completed a thorough review of the patient record.',
  },
  {
    id: 'vocab-4',
    word: 'Acompanhamento',
    language: 'pt',
    pronunciation: '/a.kõ.pa.ɲaˈmẽ.tu/ · a-kom-pa-ña-MÉN-tu',
    meaning: 'Seguimiento continuo de un caso, cita o proceso.',
    example: 'Precisamos agendar uma consulta de acompanhamento.',
  },
  {
    id: 'vocab-5',
    word: 'Prazo',
    language: 'pt',
    pronunciation: '/ˈpɾa.zu/ · PRÁ-zu',
    meaning: 'Plazo o fecha límite para entregar o completar algo.',
    example: 'Qual é o prazo para enviar os documentos?',
  },
  {
    id: 'vocab-6',
    word: 'Esclarecimento',
    language: 'pt',
    pronunciation: '/is.kla.ɾe.siˈmẽ.tu/ · is-kla-re-si-MÉN-tu',
    meaning: 'Aclaración o explicación para despejar dudas.',
    example: 'Obrigado pelo esclarecimento sobre o contrato.',
  },
];

export function loadTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved && VALID_THEME_IDS.has(saved)) {
      return saved as ThemeMode;
    }
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}

export function loadColumnOrder(): ColumnOrder {
  try {
    const saved = localStorage.getItem(COLUMN_ORDER_KEY);
    if (saved === 'foreign-es' || saved === 'es-foreign') {
      return saved;
    }
    if (saved === 'es-en') return 'es-foreign';
  } catch {
    // Ignore storage errors
  }
  return 'foreign-es';
}

export function saveColumnOrder(order: ColumnOrder): void {
  try {
    localStorage.setItem(COLUMN_ORDER_KEY, order);
  } catch {
    // Ignore storage errors
  }
}

export function loadDisplayMode(): DisplayMode {
  try {
    const saved = localStorage.getItem(DISPLAY_MODE_KEY);
    if (saved === 'continuous' || saved === 'blocks') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'continuous';
}

export function saveDisplayMode(mode: DisplayMode): void {
  try {
    localStorage.setItem(DISPLAY_MODE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export function loadLayoutMode(): LayoutMode {
  try {
    const saved = localStorage.getItem(LAYOUT_MODE_KEY);
    if (saved === 'dual-language' || saved === 'original-translation') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'dual-language';
}

export function saveLayoutMode(mode: LayoutMode): void {
  try {
    localStorage.setItem(LAYOUT_MODE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export function loadHidePracticePresets(): boolean {
  try {
    return localStorage.getItem(HIDE_PRACTICE_PRESETS_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveHidePracticePresets(hidden: boolean): void {
  try {
    localStorage.setItem(HIDE_PRACTICE_PRESETS_KEY, String(hidden));
  } catch {
    // Ignore storage errors
  }
}

export function loadLanguagePair(): LanguagePair {
  try {
    const saved = localStorage.getItem(LANGUAGE_PAIR_KEY);
    if (saved) {
      return normalizeLanguagePair(saved);
    }
  } catch {
    // Ignore storage errors
  }
  return 'en-es';
}

export function saveLanguagePair(pair: LanguagePair): void {
  try {
    localStorage.setItem(LANGUAGE_PAIR_KEY, pair);
  } catch {
    // Ignore storage errors
  }
}

export function loadAppLocale(): AppLocale {
  try {
    const saved = localStorage.getItem(APP_LOCALE_KEY);
    if (saved === 'es' || saved === 'en' || saved === 'pt' || saved === 'it') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'es';
}

export function saveAppLocale(locale: AppLocale): void {
  try {
    localStorage.setItem(APP_LOCALE_KEY, locale);
  } catch {
    // Ignore storage errors
  }
}

export function loadFontSize(): number {
  try {
    const raw = localStorage.getItem(FONT_SIZE_KEY);
    const num = Number(raw);
    if (Number.isFinite(num) && num >= 13 && num <= 28) {
      return num;
    }
  } catch {
    // Ignore storage errors
  }
  return 16;
}

export function saveFontSize(size: number): void {
  try {
    localStorage.setItem(FONT_SIZE_KEY, String(size));
  } catch {
    // Ignore storage errors
  }
}

export function loadFocusBlur(): boolean {
  try {
    const raw = localStorage.getItem(FOCUS_BLUR_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
  } catch {
    // Ignore storage errors
  }
  return true;
}

export function saveFocusBlur(enabled: boolean): void {
  try {
    localStorage.setItem(FOCUS_BLUR_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

export function loadTranslationEngine(): TranslationEngine {
  try {
    const raw = localStorage.getItem(ENGINE_KEY);
    if (
      raw === 'google-translate' ||
      raw === 'google-gtx' ||
      raw === 'gemini-lite' ||
      raw === 'gemini-flash' ||
      raw === 'mymemory' ||
      raw === 'krisp'
    ) {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'google-translate';
}

export function saveTranslationEngine(engine: TranslationEngine): void {
  try {
    localStorage.setItem(ENGINE_KEY, engine);
  } catch {
    // Ignore storage errors
  }
}

export function loadTranscriptionEngine(): TranscriptionEngine {
  try {
    const raw = localStorage.getItem(ASR_ENGINE_KEY);
    if (
      raw === 'gemini-live-asr' ||
      raw === 'gemini-precision-asr' ||
      raw === 'gemini-live-translate' ||
      raw === 'browser-speech'
    ) {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'gemini-precision-asr';
}

export function saveTranscriptionEngine(engine: TranscriptionEngine): void {
  try {
    localStorage.setItem(ASR_ENGINE_KEY, engine);
  } catch {
    // Ignore storage errors
  }
}

export function loadLiveContext(): boolean {
  try {
    const raw = localStorage.getItem(LIVE_CONTEXT_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
  } catch {
    // Ignore storage errors
  }
  return true;
}

export function saveLiveContext(enabled: boolean): void {
  try {
    localStorage.setItem(LIVE_CONTEXT_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

export function loadGlossary(): GlossaryTerm[] {
  try {
    const raw = localStorage.getItem(GLOSSARY_KEY);
    if (raw === null) {
      return DEFAULT_GLOSSARY;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_GLOSSARY;
}

export function saveGlossary(terms: GlossaryTerm[]): void {
  try {
    localStorage.setItem(GLOSSARY_KEY, JSON.stringify(terms));
  } catch {
    // Ignore storage errors
  }
}

export function loadVocab(): VocabItem[] {
  try {
    const raw = localStorage.getItem(VOCAB_KEY);
    if (raw === null) {
      return DEFAULT_VOCAB;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_VOCAB;
}

export function saveVocab(items: VocabItem[]): void {
  try {
    localStorage.setItem(VOCAB_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

export function loadScenarios(): PracticeScenario[] {
  try {
    const raw = localStorage.getItem(SCENARIOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return [];
}

export function saveScenarios(scenarios: PracticeScenario[]): void {
  try {
    localStorage.setItem(SCENARIOS_KEY, JSON.stringify(scenarios));
  } catch {
    // Ignore storage errors
  }
}

function normalizeHourlyArray(value: unknown): number[] {
  const out = new Array<number>(24).fill(0);
  if (Array.isArray(value)) {
    for (let i = 0; i < 24; i++) {
      const n = Number(value[i]);
      out[i] = Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    }
  }
  return out;
}

export function createEmptyDailyReport(date: string): DailyUsageReport {
  return {
    date,
    appSeconds: 0,
    screenSeconds: 0,
    micSeconds: 0,
    translatedWords: 0,
    untranslatedWords: 0,
    segmentsCount: 0,
    screenWords: 0,
    micWords: 0,
    langWords: { en: 0, pt: 0, es: 0 },
    hourlySeconds: new Array<number>(24).fill(0),
    hourlyWords: new Array<number>(24).fill(0),
  };
}

function getDailyReportsStorageKey(userId?: string | null): string {
  return userId ? `${DAILY_REPORTS_KEY}:${userId}` : DAILY_REPORTS_KEY;
}

export function loadDailyReports(userId?: string | null): Record<string, DailyUsageReport> {
  try {
    const raw = localStorage.getItem(getDailyReportsStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, DailyUsageReport> = {};
    for (const [dateKey, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !entry || typeof entry !== 'object') {
        continue;
      }
      const item = entry as Partial<DailyUsageReport>;
      const num = (v: unknown) => {
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
      };
      result[dateKey] = {
        date: dateKey,
        appSeconds: num(item.appSeconds),
        screenSeconds: num(item.screenSeconds),
        micSeconds: num(item.micSeconds),
        translatedWords: num(item.translatedWords),
        untranslatedWords: num(item.untranslatedWords),
        segmentsCount: num(item.segmentsCount),
        screenWords: num(item.screenWords),
        micWords: num(item.micWords),
        langWords: {
          en: num(item.langWords?.en),
          pt: num(item.langWords?.pt),
          es: num(item.langWords?.es),
          it: num(item.langWords?.it),
        },
        hourlySeconds: normalizeHourlyArray(item.hourlySeconds),
        hourlyWords: normalizeHourlyArray(item.hourlyWords),
      };
    }
    return result;
  } catch {
    return {};
  }
}

export function saveDailyReports(
  reports: Record<string, DailyUsageReport>,
  userId?: string | null
): void {
  try {
    // Keep up to 365 days so Diario, Semanal y Mensual reports have full history
    const sortedKeys = Object.keys(reports).sort().slice(-365);
    const trimmed: Record<string, DailyUsageReport> = {};
    for (const key of sortedKeys) {
      trimmed[key] = reports[key];
    }
    localStorage.setItem(getDailyReportsStorageKey(userId), JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors
  }
}

