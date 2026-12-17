import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from '@google/genai';
import type {
  AppLocale,
  AppUser,
  AudioChannel,
  ClientWsMessage,
  DailyUsageReport,
  DetectedLanguage,
  GlobalEngineSettings,
  GlossaryTerm,
  LanguagePair,
  LiveContextTurn,
  LiveConversationContext,
  PracticeClientWsMessage,
  PracticeFeedbackReport,
  PracticeServerWsMessage,
  PracticeSessionConfig,
  ServerWsMessage,
  TranscriptionEngine,
  TranslationDirection,
  TranslationEngine,
} from './src/types.ts';
import {
  authenticateUser,
  bootstrapFirstRunAccounts,
  changeOwnPassword,
  createManagedUser,
  deleteManagedUser,
  exportForCloudSync,
  extractSessionTokenJti,
  getAuthStatus,
  getGlobalEngineSettings,
  getUserDailyUsage,
  importFromCloudSync,
  issueSessionToken,
  listAdminUsersWithUsage,
  markUserNotificationsRead,
  resetUserDailyUsage,
  revokeSessionToken,
  syncUserDailyUsage,
  updateGlobalEngineSettings,
  updateManagedUser,
  updateOwnProfile,
  verifySessionToken,
  verifySessionTokenDetailed,
  getAdminAccount,
  type StoredAccountRecord,
} from './server/accountsStore.ts';
import { applyFormalUstedSpanish } from './server/formalSpanish.ts';
import {
  approveSharedGlossaryTerm,
  createSharedGlossaryTerm,
  deleteSharedGlossaryTerm,
  getActiveApprovedGlossary,
  listSharedGlossaryForUser,
  updateSharedGlossaryTerm,
} from './server/glossaryStore.ts';
import {
  getLangMeta,
  getPairMeta,
  isAToBDirection,
  isBToADirection,
  normalizeLanguagePair,
} from './src/lib/languagePairs.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Standard module-scope Gemini client for Glossary tester, vocab lookup & rare fallback
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client required for Live API (BidiGenerateContent)
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client required for Gemini 3.8 TTS and Gemini 3.5 Transcribe
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const audioAi = ttsAi;

interface TranslationResult {
  detectedLanguage: DetectedLanguage;
  foreignText: string;
  spanish: string;
  engineUsed?: TranslationEngine;
  fallbackNotice?: string;
}

interface TranslationContextPacket {
  enabled: boolean;
  topic: string;
  summary: string;
  keyTerms: string[];
  turns: LiveContextTurn[];
  currentChannel?: AudioChannel;
  otherChannelLiveText?: string;
}

const EMPTY_CONTEXT_PACKET: TranslationContextPacket = {
  enabled: false,
  topic: '',
  summary: '',
  keyTerms: [],
  turns: [],
};

const STATEMENT_SILENCE_MS = 3000;
const PREVIEW_DEBOUNCE_MS = 160;
const PREVIEW_STREAM_INTERVAL_MS = 350;
const STREAM_EMIT_THROTTLE_MS = 30;

function formatTimestamp(date = new Date()): string {
  return date.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function getForeignLang(pair: LanguagePair): DetectedLanguage {
  return getPairMeta(pair).langA;
}

function getSecondLang(pair: LanguagePair): DetectedLanguage {
  return getPairMeta(pair).langB;
}

function getForeignName(pair: LanguagePair): string {
  return getLangMeta(getPairMeta(pair).langA).englishName;
}

function getSecondName(pair: LanguagePair): string {
  return getLangMeta(getPairMeta(pair).langB).englishName;
}

/**
 * Filter phantom non-Latin hallucinations (CJK, Cyrillic, Arabic, Devanagari, Korean, etc.)
 * that speech models occasionally emit on brief coughs, clicks, or very short noises.
 */
function containsUnsupportedScript(text: string): boolean {
  return /[\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0900-\u097F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0E00-\u0E7F]/.test(
    text
  );
}

function isPureNoiseFragment(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;
  if (containsUnsupportedScript(cleaned)) return true;
  // Strip punctuation/brackets like "[music]", "(noise)", "..."
  const stripped = cleaned
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[^A-Za-zÁÉÍÓÚÜáéíóúüÑñÀÂÃÊÔÕÇàâãêôõç0-9]/g, '');
  return stripped.length === 0;
}

function appendLiveChunk(existing: string, incoming: string, forceBoundarySpace = false): string {
  if (!incoming) return existing;
  if (!existing) return incoming.trimStart();
  const startsWithPunctOrSpace = /^[\s.,!?;:)\]]/.test(incoming);
  const endsWithSpace = /\s$/.test(existing);
  const needsPunctSpace =
    /[.!?。,:;)]$/.test(existing) &&
    /^[A-Za-zÁÉÍÓÚÜáéíóúüÑñÀÂÃÊÔÕÇàâãêôõç0-9]/.test(incoming);
  const needsSpace =
    !endsWithSpace && !startsWithPunctOrSpace && (forceBoundarySpace || needsPunctSpace);
  return needsSpace ? `${existing} ${incoming}` : `${existing}${incoming}`;
}

interface LanguageSignals {
  foreignScore: number;
  esScore: number;
  wordCount: number;
  dominant: DetectedLanguage;
  isMixed: boolean;
  confident: DetectedLanguage | null;
}

const EN_COMMON_WORDS = new Set([
  'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'and', 'to', 'of', 'in', 'that',
  'for', 'with', 'this', 'these', 'those', 'you', 'your', 'yours', 'we', 'our', 'they', 'their',
  'have', 'has', 'had', 'from', 'not', 'but', 'what', 'when', 'where', 'which', 'who', 'why',
  'how', 'about', 'can', 'could', 'will', 'would', 'should', 'shall', 'may', 'might', 'must',
  'hello', 'hi', 'hey', 'thank', 'thanks', 'please', 'sorry', 'excuse', 'going', 'just', 'like',
  'yes', 'yeah', 'yep', 'okay', 'ok', 'alright', 'right', 'so', 'then', 'now', 'here', 'there',
  'today', 'tomorrow', 'yesterday', 'next', 'first', 'second', 'last', 'same', 'day', 'week',
  'month', 'year', 'time', 'morning', 'afternoon', 'evening', 'night', 'start', 'starts',
  'starting', 'appointment', 'schedule', 'scheduled', 'scheduling', 'availability', 'available',
  'back', 'followed', 'since', 'because', 'before', 'after', 'until', 'during', 'need', 'needs',
  'needed', 'want', 'wants', 'know', 'think', 'make', 'take', 'give', 'get', 'got', 'let',
  'help', 'check', 'confirm', 'doctor', 'patient', 'nurse', 'clinic', 'hospital', 'test',
  'diagnostic', 'ultrasound', 'insurance', 'number', 'name', 'address', 'phone', 'call',
  'calling', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october',
  'november', 'december', 'problem', 'good', 'great', 'fine', 'sure', 'well', 'very', 'much',
  'many', 'some', 'any', 'all', 'both', 'each', 'only', 'also', 'still', 'already', 'always',
  'never', 'really', 'actually', 'normally', 'usually', 'maybe', 'probably', 'please', 'does',
  'did', 'do', 'dont', 'doesnt', 'didnt', 'wont', 'cant', 'isnt', 'arent', 'im', 'youre', 'were',
  'theyre', 'thats', 'its', 'ill', 'youll', 'well', 'ive', 'youve', 'weve', 'me', 'him', 'her',
  'us', 'them', 'my', 'his', 'she', 'he', 'it', 'at', 'by', 'on', 'or', 'as', 'if', 'up', 'out',
]);

const ES_COMMON_WORDS = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'que', 'en', 'y', 'o',
  'por', 'para', 'con', 'sin', 'sobre', 'entre', 'hacia', 'desde', 'hasta', 'pero', 'sino',
  'como', 'cómo', 'este', 'esta', 'estos', 'estas', 'ese', 'esa', 'eso', 'esto', 'aquel',
  'hola', 'buenos', 'buenas', 'días', 'dias', 'tardes', 'noches', 'gracias', 'muchas', 'favor',
  'perdón', 'perdon', 'disculpa', 'estoy', 'está', 'esta', 'están', 'estan', 'estamos', 'eres',
  'somos', 'son', 'fue', 'fueron', 'era', 'será', 'sera', 'ser', 'estar', 'tengo', 'tiene',
  'tienen', 'tenemos', 'puede', 'puedo', 'pueden', 'podemos', 'quiero', 'quiere', 'necesito',
  'necesita', 'necesitamos', 'porque', 'porqué', 'cuando', 'cuándo', 'donde', 'dónde', 'quien',
  'quién', 'cual', 'cuál', 'cuanto', 'cuánto', 'muy', 'bien', 'mal', 'todo', 'toda', 'todos',
  'todas', 'algo', 'nada', 'nadie', 'alguien', 'siempre', 'nunca', 'también', 'tambien',
  'tampoco', 'entonces', 'ahora', 'hoy', 'mañana', 'manana', 'ayer', 'aquí', 'aqui', 'allí',
  'alli', 'sí', 'usted', 'ustedes', 'nosotros', 'ellos', 'ellas', 'ella', 'él', 'mí', 'mi',
  'mis', 'tu', 'tus', 'su', 'sus', 'nuestro', 'nuestra', 'cita', 'consulta', 'médico', 'medico',
  'doctora', 'paciente', 'dolor', 'síntomas', 'sintomas', 'medicamento', 'receta', 'seguro',
  'fecha', 'nacimiento', 'nombre', 'apellido', 'teléfono', 'telefono', 'dirección', 'direccion',
  'claro', 'vale', 'bueno', 'listo', 'perfecto', 'problema', 'primero', 'segundo', 'próxima',
  'proxima', 'próximo', 'proximo', 'lunes', 'martes', 'miércoles', 'miercoles', 'jueves',
  'viernes', 'sábado', 'sabado', 'domingo', 'enero', 'febrero', 'marzo', 'abril', 'mayo',
  'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre', 'disponibilidad',
  'programar', 'agendar', 'empieza', 'comienza', 'comenzará', 'hay', 'hacer', 'hace', 'hablar',
  'decir', 'saber', 'ver', 'dar', 'tomar', 'confirmar', 'verificar', 'esperar', 'momento',
]);

const PT_COMMON_WORDS = new Set([
  'não', 'nao', 'você', 'voce', 'vocês', 'voces', 'obrigado', 'obrigada', 'tudo', 'bom', 'bem',
  'com', 'sem', 'isso', 'isto', 'aqui', 'então', 'entao', 'também', 'tambem', 'muito', 'muita',
  'muitos', 'fazer', 'faço', 'faz', 'estou', 'está', 'estão', 'estamos', 'são', 'sou', 'uma',
  'um', 'uns', 'umas', 'pra', 'para', 'pelo', 'pela', 'sim', 'oi', 'olá', 'ola', 'dia', 'tarde',
  'noite', 'hoje', 'amanhã', 'amanha', 'ontem', 'agora', 'sempre', 'nunca', 'onde', 'quando',
  'como', 'porque', 'quem', 'qual', 'quanto', 'mas', 'porém', 'porem', 'porque', 'preciso',
  'precisa', 'quero', 'quer', 'posso', 'pode', 'podemos', 'tenho', 'tem', 'temos', 'consulta',
  'agendar', 'marcar', 'horário', 'horario', 'disponibilidade', 'médico', 'medico', 'paciente',
  'dor', 'remédio', 'remedio', 'exame', 'segunda', 'terça', 'terca', 'quarta', 'quinta', 'sexta',
  'sábado', 'sabado', 'domingo', 'janeiro', 'fevereiro', 'março', 'marco', 'abril', 'maio',
  'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro', 'certo', 'ótimo',
  'otimo', 'beleza', 'desculpa', 'por', 'favor', 'seu', 'sua', 'meu', 'minha', 'nosso', 'nossa',
  'ele', 'ela', 'eles', 'elas', 'nós', 'nos', 'vai', 'vamos', 'vou', 'vai', 'começar', 'comecar',
]);

const IT_COMMON_WORDS = new Set([
  'il', 'lo', 'la', 'gli', 'le', 'un', 'uno', 'una', 'di', 'del', 'della', 'dei', 'delle', 'che',
  'non', 'per', 'con', 'su', 'tra', 'fra', 'ciao', 'buongiorno', 'buonasera', 'grazie', 'prego',
  'scusa', 'scusi', 'sono', 'siamo', 'siete', 'sei', 'era', 'essere', 'avere', 'ho', 'hai', 'ha',
  'abbiamo', 'avete', 'hanno', 'questo', 'questa', 'questi', 'queste', 'quello', 'quella', 'come',
  'dove', 'quando', 'perché', 'perche', 'chi', 'cosa', 'quale', 'quanto', 'molto', 'poco', 'bene',
  'male', 'tutto', 'tutta', 'tutti', 'tutte', 'sempre', 'mai', 'anche', 'ancora', 'adesso', 'ora',
  'oggi', 'domani', 'ieri', 'qui', 'qua', 'lì', 'sì', 'si', 'lei', 'lui', 'noi', 'voi', 'loro',
  'mio', 'mia', 'tuo', 'tua', 'suo', 'sua', 'nostro', 'vostro', 'posso', 'può', 'puo', 'possiamo',
  'voglio', 'vuole', 'devo', 'deve', 'bisogno', 'appuntamento', 'dottore', 'medico', 'paziente',
  'dolore', 'sintomi', 'medicina', 'ricetta', 'assicurazione', 'data', 'nascita', 'nome', 'cognome',
  'telefono', 'indirizzo', 'numero', 'perfetto', 'certo', 'va', 'bene', 'problema', 'primo',
  'secondo', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica',
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre',
  'ottobre', 'novembre', 'dicembre', 'disponibilità', 'confermare', 'verificare', 'aspettare',
  'momento', 'parlare', 'dire', 'fare', 'andare', 'venire', 'prendere', 'vedere', 'sapere',
]);

const WORD_SETS_BY_LANG: Record<DetectedLanguage, Set<string>> = {
  en: EN_COMMON_WORDS,
  es: ES_COMMON_WORDS,
  pt: PT_COMMON_WORDS,
  it: IT_COMMON_WORDS,
};

function scoreLanguageSignals(text: string, pair: LanguagePair): LanguageSignals {
  const meta = getPairMeta(pair);
  const langA = meta.langA;
  const langB = meta.langB;
  const setA = WORD_SETS_BY_LANG[langA];
  const setB = WORD_SETS_BY_LANG[langB];

  const words = text
    .toLowerCase()
    .replace(/['’]/g, ' ')
    .split(/[^a-záéíóúüñàâãêôõçìòù]+/)
    .filter(Boolean);

  let foreignScore = 0; // langA score
  let esScore = 0; // langB score
  let accentA = 0;
  let accentB = 0;

  const weight = langA === 'en' || langB === 'en' ? 1.2 : 1.5;

  for (const w of words) {
    const inA = setA.has(w);
    const inB = setB.has(w);
    if (inA && !inB) foreignScore += weight;
    else if (inB && !inA) esScore += weight;

    // Language-specific diacritics / orthography cues
    if (langA === 'pt' && /[ãõç]/i.test(w)) {
      accentA += 1;
      foreignScore += 2;
    } else if (langA === 'it' && /[ìòù]/i.test(w)) {
      accentA += 1;
      foreignScore += 1.8;
    }

    if (langB === 'es' && (/ñ/i.test(w) || (langA === 'en' && /[áéíóúüñ]/i.test(w)))) {
      accentB += 1;
      esScore += langA === 'en' ? 1.6 : 2;
    }
  }

  if (langB === 'es' && /[¿¡]/.test(text)) {
    esScore += 1.8;
  }
  if (langA === 'it' && /\b(dell|nell|sull|all|l|un)['’]/i.test(text)) {
    foreignScore += 1.6;
  }

  const dominant: DetectedLanguage = esScore > foreignScore ? langB : langA;

  const isMixed =
    (foreignScore >= 2.2 && esScore >= 2.2) ||
    (foreignScore >= 3 && accentB >= 1) ||
    (esScore >= 3 && accentA >= 1) ||
    (esScore >= 3 && foreignScore >= 2.4);

  let confident: DetectedLanguage | null = null;
  if (!isMixed) {
    if (foreignScore >= 2.2 && esScore === 0 && accentB === 0) {
      confident = langA;
    } else if (esScore >= 2.2 && foreignScore === 0 && accentA === 0) {
      confident = langB;
    } else if (words.length >= 5 && foreignScore >= esScore * 2.5 && foreignScore >= 4) {
      confident = langA;
    } else if (words.length >= 5 && esScore >= foreignScore * 2.5 && esScore >= 4) {
      confident = langB;
    }
  }

  return {
    foreignScore,
    esScore,
    wordCount: words.length,
    dominant,
    isMixed,
    confident,
  };
}

function guessLanguageHeuristic(
  text: string,
  pair: LanguagePair,
  direction: TranslationDirection
): DetectedLanguage {
  const meta = getPairMeta(pair);
  if (isAToBDirection(pair, direction)) return meta.langA;
  if (isBToADirection(pair, direction)) return meta.langB;
  return scoreLanguageSignals(text, pair).dominant;
}

/**
 * High-confidence fast-path detector for auto mode: skips extra round-trips
 * when the source language is unmistakable and NOT mixed-language.
 */
function detectConfidentLanguage(text: string, pair: LanguagePair): DetectedLanguage | null {
  return scoreLanguageSignals(text, pair).confident;
}

const FAST_CACHE_MAX = 80;
const fastTranslationCache = new Map<string, TranslationResult>();

function makeFastCacheKey(
  modelId: string,
  pair: LanguagePair,
  direction: TranslationDirection,
  glossary: GlossaryTerm[],
  ctx: TranslationContextPacket,
  text: string
): string {
  const gSig = glossary
    .filter((g) => g.enabled && g.term.trim())
    .map((g) => `${g.term.trim()}=${g.keepOriginal ? '' : g.translation.trim()}`)
    .join(';');
  const lastTurn = ctx.enabled && ctx.turns.length > 0 ? ctx.turns[ctx.turns.length - 1] : null;
  const cSig = ctx.enabled
    ? `${ctx.topic}|${lastTurn ? lastTurn.foreignText.slice(0, 32) : ''}`
    : 'off';
  return `${modelId}|${pair}|${direction}|${gSig}|${cSig}|${text.trim().toLowerCase()}`;
}

function getCachedTranslation(key: string): TranslationResult | undefined {
  const hit = fastTranslationCache.get(key);
  if (!hit) return undefined;
  // Refresh LRU order
  fastTranslationCache.delete(key);
  fastTranslationCache.set(key, hit);
  return hit;
}

function setCachedTranslation(key: string, value: TranslationResult): void {
  if (fastTranslationCache.size >= FAST_CACHE_MAX) {
    const oldest = fastTranslationCache.keys().next().value;
    if (oldest !== undefined) {
      fastTranslationCache.delete(oldest);
    }
  }
  fastTranslationCache.set(key, value);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function protectGlossaryPlaceholders(
  text: string,
  glossary: GlossaryTerm[]
): { masked: string; replacements: Map<string, string> } {
  const active = glossary
    .filter((item) => item.enabled && item.term.trim().length > 0)
    .sort((a, b) => b.term.length - a.term.length);

  const replacements = new Map<string, string>();
  if (active.length === 0) {
    return { masked: text, replacements };
  }

  let masked = text;
  active.forEach((item, idx) => {
    const term = item.term.trim();
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(term)}(?![\\p{L}\\p{N}])`, 'giu');
    const token = `XGLOSS${idx}X`;
    let matched = false;
    masked = masked.replace(re, (found) => {
      matched = true;
      const finalValue =
        item.keepOriginal || !item.translation.trim() ? found : item.translation.trim();
      replacements.set(token, finalValue);
      return token;
    });
    if (!matched) {
      replacements.delete(token);
    }
  });

  return { masked, replacements };
}

function restoreGlossaryPlaceholders(text: string, replacements: Map<string, string>): string {
  if (replacements.size === 0) return text;
  let restored = text;
  for (const [token, val] of replacements.entries()) {
    const re = new RegExp(escapeRegExp(token), 'gi');
    restored = restored.replace(re, val);
  }
  return restored;
}

async function callGoogleClients5Translate(
  text: string,
  sourceLang: 'auto' | DetectedLanguage,
  targetLang: DetectedLanguage
): Promise<{ text: string; detectedSourceLang: string }> {
  const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${sourceLang}&tl=${targetLang}&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) {
    throw new Error(`Google Express HTTP ${res.status}`);
  }
  const data = (await res.json()) as unknown;
  // When sl=auto -> [["translated","en"]], when explicit sl -> ["translated"]
  if (Array.isArray(data) && data.length > 0) {
    const first = data[0];
    if (typeof first === 'string') {
      return { text: first.trim(), detectedSourceLang: sourceLang === 'auto' ? '' : sourceLang };
    }
    if (Array.isArray(first) && typeof first[0] === 'string') {
      return {
        text: first[0].trim(),
        detectedSourceLang: typeof first[1] === 'string' ? first[1].toLowerCase() : '',
      };
    }
  }
  throw new Error('Google Express unexpected payload');
}

async function callGoogleNeuralTranslate(
  text: string,
  sourceLang: 'auto' | DetectedLanguage,
  targetLang: DetectedLanguage
): Promise<{ text: string; detectedSourceLang: string }> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sourceLang}&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) {
    throw new Error(`Google GTX HTTP ${res.status}`);
  }
  const data = (await res.json()) as [Array<[string, ...unknown[]]> | null, unknown, string?];
  const segments = Array.isArray(data?.[0]) ? data[0] : [];
  const translated = segments
    .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
    .join('')
    .trim();
  const detected = typeof data?.[2] === 'string' ? data[2].toLowerCase() : '';
  return { text: translated, detectedSourceLang: detected };
}

async function callGoogleFastEndpoint(
  mode: 'express' | 'gtx',
  text: string,
  sourceLang: 'auto' | DetectedLanguage,
  targetLang: DetectedLanguage
): Promise<{ text: string; detectedSourceLang: string }> {
  if (mode === 'express') {
    try {
      return await callGoogleClients5Translate(text, sourceLang, targetLang);
    } catch {
      return callGoogleNeuralTranslate(text, sourceLang, targetLang);
    }
  }
  try {
    return await callGoogleNeuralTranslate(text, sourceLang, targetLang);
  } catch {
    return callGoogleClients5Translate(text, sourceLang, targetLang);
  }
}

async function translateWithGoogleEngine(
  mode: 'express' | 'gtx',
  rawText: string,
  pair: LanguagePair,
  direction: TranslationDirection,
  glossary: GlossaryTerm[],
  contextPacket: TranslationContextPacket
): Promise<TranslationResult> {
  const trimmed = rawText.trim();
  const langA = getForeignLang(pair);
  const langB = getSecondLang(pair);
  const engineUsed: TranslationEngine = mode === 'gtx' ? 'google-gtx' : 'google-translate';
  if (!trimmed) {
    return {
      detectedLanguage: langA,
      foreignText: '',
      spanish: '',
      engineUsed,
    };
  }

  const cacheable = trimmed.length <= 120;
  const cacheKey = cacheable
    ? makeFastCacheKey(engineUsed, pair, direction, glossary, EMPTY_CONTEXT_PACKET, trimmed)
    : '';
  if (cacheable) {
    const hit = getCachedTranslation(cacheKey);
    if (hit) return hit;
  }

  const { masked, replacements } = protectGlossaryPlaceholders(trimmed, glossary);

  const finalizeResult = (det: DetectedLanguage, translatedRaw: string): TranslationResult => {
    const restored = restoreGlossaryPlaceholders(translatedRaw, replacements).trim() || trimmed;
    const result: TranslationResult =
      det === langB
        ? {
            detectedLanguage: langB,
            foreignText: restored,
            spanish: trimmed,
            engineUsed,
          }
        : {
            detectedLanguage: langA,
            foreignText: trimmed,
            spanish: restored,
            engineUsed,
          };
    if (cacheable) {
      setCachedTranslation(cacheKey, result);
    }
    return result;
  };

  if (isAToBDirection(pair, direction)) {
    const out = await callGoogleFastEndpoint(mode, masked, langA, langB);
    return finalizeResult(langA, out.text);
  }

  if (isBToADirection(pair, direction)) {
    const out = await callGoogleFastEndpoint(mode, masked, langB, langA);
    return finalizeResult(langB, out.text);
  }

  const signals = scoreLanguageSignals(trimmed, pair);

  // Mixed-language bilingual utterance: translate cleanly into BOTH sides in parallel
  if (signals.isMixed) {
    const [toB, toA] = await Promise.all([
      callGoogleFastEndpoint(mode, masked, langA, langB),
      callGoogleFastEndpoint(mode, masked, langB, langA),
    ]);
    const rawB = restoreGlossaryPlaceholders(toB.text, replacements).trim() || trimmed;
    const cleanB = langB === 'es' ? applyFormalUstedSpanish(rawB) : rawB;
    const cleanA = restoreGlossaryPlaceholders(toA.text, replacements).trim() || trimmed;
    const result: TranslationResult = {
      detectedLanguage: signals.dominant,
      foreignText: cleanA,
      spanish: cleanB,
      engineUsed,
    };
    if (cacheable) {
      setCachedTranslation(cacheKey, result);
    }
    return result;
  }

  // High-confidence single-language fast path
  if (signals.confident === langA) {
    const out = await callGoogleFastEndpoint(mode, masked, langA, langB);
    return finalizeResult(langA, out.text);
  }
  if (signals.confident === langB) {
    const out = await callGoogleFastEndpoint(mode, masked, langB, langA);
    return finalizeResult(langB, out.text);
  }

  // Uncertain short phrase: guess dominant direction and let Google detect accurately
  const firstTarget: DetectedLanguage = signals.dominant === langB ? langA : langB;
  const firstCall = await callGoogleFastEndpoint(mode, masked, 'auto', firstTarget);
  const detectedIsB = firstCall.detectedSourceLang.startsWith(langB);

  if (detectedIsB && firstTarget === langB) {
    const flipped = await callGoogleFastEndpoint(mode, masked, langB, langA);
    return finalizeResult(langB, flipped.text);
  }
  if (!detectedIsB && firstTarget === langA) {
    const flipped = await callGoogleFastEndpoint(mode, masked, langA, langB);
    return finalizeResult(langA, flipped.text);
  }

  void contextPacket;
  return finalizeResult(detectedIsB ? langB : langA, firstCall.text);
}

function splitForMyMemory(text: string, maxLen = 430): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > maxLen) {
    let splitAt = remaining.lastIndexOf('. ', maxLen);
    if (splitAt < maxLen * 0.4) splitAt = remaining.lastIndexOf(' ', maxLen);
    if (splitAt <= 0) splitAt = maxLen;
    chunks.push(remaining.slice(0, splitAt + 1).trim());
    remaining = remaining.slice(splitAt + 1).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function callMyMemoryTranslate(
  text: string,
  sourceLang: DetectedLanguage,
  targetLang: DetectedLanguage
): Promise<string> {
  const parts = splitForMyMemory(text);
  const translatedParts = await Promise.all(
    parts.map(async (part) => {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(part)}&langpair=${sourceLang}|${targetLang}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5500) });
      if (!res.ok) {
        throw new Error(`MyMemory HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        responseStatus?: number;
        responseData?: { translatedText?: string };
      };
      if (data.responseStatus && data.responseStatus !== 200) {
        throw new Error(`MyMemory status ${data.responseStatus}`);
      }
      const out = (data.responseData?.translatedText ?? '').trim();
      if (!out || out.toUpperCase().includes('MYMEMORY WARNING')) {
        throw new Error('MyMemory quota warning');
      }
      return out;
    })
  );
  return translatedParts.join(' ').trim();
}

async function translateWithMyMemory(
  rawText: string,
  pair: LanguagePair,
  direction: TranslationDirection,
  glossary: GlossaryTerm[]
): Promise<TranslationResult> {
  const trimmed = rawText.trim();
  const langA = getForeignLang(pair);
  const langB = getSecondLang(pair);
  if (!trimmed) {
    return { detectedLanguage: langA, foreignText: '', spanish: '', engineUsed: 'mymemory' };
  }

  const cacheable = trimmed.length <= 120;
  const cacheKey = cacheable
    ? makeFastCacheKey('mymemory', pair, direction, glossary, EMPTY_CONTEXT_PACKET, trimmed)
    : '';
  if (cacheable) {
    const hit = getCachedTranslation(cacheKey);
    if (hit) return hit;
  }

  const { masked, replacements } = protectGlossaryPlaceholders(trimmed, glossary);
  const signals = scoreLanguageSignals(trimmed, pair);

  let result: TranslationResult;

  if (isAToBDirection(pair, direction)) {
    const raw = await callMyMemoryTranslate(masked, langA, langB);
    result = {
      detectedLanguage: langA,
      foreignText: trimmed,
      spanish: restoreGlossaryPlaceholders(raw, replacements).trim() || trimmed,
      engineUsed: 'mymemory',
    };
  } else if (isBToADirection(pair, direction)) {
    const raw = await callMyMemoryTranslate(masked, langB, langA);
    result = {
      detectedLanguage: langB,
      foreignText: restoreGlossaryPlaceholders(raw, replacements).trim() || trimmed,
      spanish: trimmed,
      engineUsed: 'mymemory',
    };
  } else if (signals.isMixed) {
    const [rawB, rawA] = await Promise.all([
      callMyMemoryTranslate(masked, langA, langB),
      callMyMemoryTranslate(masked, langB, langA),
    ]);
    const restoredB = restoreGlossaryPlaceholders(rawB, replacements).trim() || trimmed;
    result = {
      detectedLanguage: signals.dominant,
      foreignText: restoreGlossaryPlaceholders(rawA, replacements).trim() || trimmed,
      spanish: langB === 'es' ? applyFormalUstedSpanish(restoredB) : restoredB,
      engineUsed: 'mymemory',
    };
  } else {
    const det = signals.dominant;
    const raw = await callMyMemoryTranslate(masked, det, det === langB ? langA : langB);
    const restored = restoreGlossaryPlaceholders(raw, replacements).trim() || trimmed;
    result =
      det === langB
        ? { detectedLanguage: langB, foreignText: restored, spanish: trimmed, engineUsed: 'mymemory' }
        : { detectedLanguage: langA, foreignText: trimmed, spanish: restored, engineUsed: 'mymemory' };
  }

  if (cacheable) {
    setCachedTranslation(cacheKey, result);
  }
  return result;
}

/**
 * Post-translation integrity guard: ensures Side B never ends up predominantly
 * in Side A's language (or vice versa) on mixed-language or misdetected utterances.
 */
async function enforceDistinctLanguageSides(
  result: TranslationResult,
  pair: LanguagePair,
  glossary: GlossaryTerm[]
): Promise<TranslationResult> {
  const langA = getForeignLang(pair);
  const langB = getSecondLang(pair);
  let { detectedLanguage, foreignText, spanish } = result;

  const sideBSignals = scoreLanguageSignals(spanish, pair);
  const sideASignals = scoreLanguageSignals(foreignText, pair);

  const sideBLooksLikeA =
    sideBSignals.wordCount >= 4 && sideBSignals.foreignScore >= sideBSignals.esScore + 2.8;
  const sideALooksLikeB =
    sideASignals.wordCount >= 4 && sideASignals.esScore >= sideASignals.foreignScore + 2.8;

  if (!sideBLooksLikeA && !sideALooksLikeB) {
    return result;
  }

  try {
    if (sideBLooksLikeA) {
      const { masked, replacements } = protectGlossaryPlaceholders(spanish, glossary);
      const fixed = await callGoogleFastEndpoint('express', masked, langA, langB);
      const restored = restoreGlossaryPlaceholders(fixed.text, replacements).trim();
      if (restored) {
        spanish = langB === 'es' ? applyFormalUstedSpanish(restored) : restored;
        detectedLanguage = langA;
      }
    }
    if (sideALooksLikeB) {
      const { masked, replacements } = protectGlossaryPlaceholders(foreignText, glossary);
      const fixed = await callGoogleFastEndpoint('express', masked, langB, langA);
      const restored = restoreGlossaryPlaceholders(fixed.text, replacements).trim();
      if (restored) {
        foreignText = restored;
        if (!sideBLooksLikeA) {
          detectedLanguage = langB;
        }
      }
    }
  } catch {
    // Keep best available translation if repair endpoint is transiently unreachable
  }

  return {
    ...result,
    detectedLanguage,
    foreignText,
    spanish,
  };
}


function formatGeminiContextBlock(
  ctx: TranslationContextPacket,
  langACodeLabel: string,
  langBCodeLabel: string,
  compact = false
): string {
  if (!ctx.enabled) return '';
  const hasBrief = Boolean(ctx.topic || ctx.summary || ctx.keyTerms.length > 0);
  const hasTurns = ctx.turns.length > 0;
  const hasOtherLive = Boolean(ctx.otherChannelLiveText?.trim());
  if (!hasBrief && !hasTurns && !hasOtherLive) return '';

  const maxTurns = compact ? 4 : 8;
  const lines: string[] = [
    '',
    'LIVE CONTEXT (for pronouns, register, homophones & terms ONLY — NEVER repeat context):',
  ];

  if (ctx.topic) {
    lines.push(`Topic: ${ctx.topic}`);
  }
  if (ctx.summary) {
    lines.push(`Brief: ${ctx.summary}`);
  }
  if (ctx.keyTerms.length > 0) {
    lines.push(`Terms: ${ctx.keyTerms.join(', ')}`);
  }
  if (ctx.currentChannel) {
    lines.push(`Speaker: ${ctx.currentChannel === 'screen' ? 'Screen' : 'Mic'}`);
  }
  if (hasTurns) {
    ctx.turns.slice(-maxTurns).forEach((t) => {
      const sp = t.source === 'screen' ? 'S' : 'M';
      lines.push(`[${sp}] ${langACodeLabel}: ${t.foreignText} | ${langBCodeLabel}: ${t.spanish}`);
    });
  }
  if (hasOtherLive && ctx.otherChannelLiveText) {
    const otherSp = ctx.currentChannel === 'screen' ? 'M' : 'S';
    lines.push(`[${otherSp} live] ${ctx.otherChannelLiveText.trim()}`);
  }

  return lines.join('\n');
}

function buildCompactGlossaryBlock(glossary: GlossaryTerm[]): string {
  const active = glossary.filter((item) => item.enabled && item.term.trim().length > 0);
  if (active.length === 0) return '';
  const rules = active
    .map((item) => {
      const term = item.term.trim();
      const note = item.notes.trim() ? ` (${item.notes.trim()})` : '';
      if (item.keepOriginal || !item.translation.trim()) {
        return `- ${term}: KEEP EXACT${note}`;
      }
      return `- ${term} -> ${item.translation.trim()}${note}`;
    })
    .join('\n');
  return `\nGLOSSARY:\n${rules}`;
}

async function distillConversationBrief(
  pair: LanguagePair,
  turns: LiveContextTurn[],
  previousBrief: { topic: string; summary: string; keyTerms: string[] }
): Promise<{ topic: string; summary: string; keyTerms: string[] }> {
  const meta = getPairMeta(pair);
  const labelA = getLangMeta(meta.langA).short;
  const labelB = getLangMeta(meta.langB).short;
  const transcriptLines = turns
    .slice(-14)
    .map((t, idx) => {
      const speaker = t.source === 'screen' ? 'Pantalla' : 'Micrófono';
      return `${idx + 1}. [${speaker}] ${labelA}: ${t.foreignText} | ${labelB}: ${t.spanish}`;
    })
    .join('\n');

  const priorSection =
    previousBrief.topic || previousBrief.summary
      ? `Previous brief:\nTopic: ${previousBrief.topic}\nSummary: ${previousBrief.summary}\nKey terms: ${previousBrief.keyTerms.join(', ')}\n\n`
      : '';

  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    store: false,
    generation_config: {
      thinking_level: 'minimal',
    },
    system_instruction: [
      'You maintain a compact real-time context brief for a live bilingual interpreter.',
      'Return strict JSON in Spanish with:',
      '- topic: 2 to 5 words describing the current call/conversation domain (e.g. "Consulta de gastroenterología", "Soporte de seguro médico", "Reunión de ingeniería").',
      '- summary: 1 concise sentence (max 22 words) capturing the active context, roles, and key details so far.',
      '- keyTerms: up to 6 important proper names, medications, acronyms, numbers, or domain terms heard in the live transcript.',
    ].join('\n'),
    input: `${priorSection}Latest live transcript turns:\n${transcriptLines}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          topic: { type: 'string' },
          summary: { type: 'string' },
          keyTerms: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['topic', 'summary', 'keyTerms'],
      },
    },
  });

  const parsed = JSON.parse((interaction.output_text ?? '{}').trim()) as {
    topic?: string;
    summary?: string;
    keyTerms?: string[];
  };

  return {
    topic: (parsed.topic || previousBrief.topic || '').trim().slice(0, 80),
    summary: (parsed.summary || previousBrief.summary || '').trim().slice(0, 220),
    keyTerms: Array.isArray(parsed.keyTerms)
      ? parsed.keyTerms
          .map((t) => String(t).trim())
          .filter(Boolean)
          .slice(0, 6)
      : previousBrief.keyTerms,
  };
}

interface TranslateStreamOptions {
  compactContext?: boolean;
  isPreview?: boolean;
  isStale?: () => boolean;
  onDelta?: (partial: {
    detectedLanguage: DetectedLanguage;
    foreignText: string;
    spanish: string;
  }) => void;
}

function cleanTranslatedOutput(text: string): string {
  let out = text.trim();
  if (
    (out.startsWith('"') && out.endsWith('"') && out.length >= 2) ||
    (out.startsWith('«') && out.endsWith('»') && out.length >= 2)
  ) {
    out = out.slice(1, -1).trim();
  }
  return out;
}

async function translateWithGeminiModel(
  modelId: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen',
  rawText: string,
  pair: LanguagePair,
  direction: TranslationDirection,
  glossary: GlossaryTerm[],
  contextPacket: TranslationContextPacket,
  options: TranslateStreamOptions = {}
): Promise<TranslationResult> {
  const trimmed = rawText.trim();
  const langA = getForeignLang(pair);
  const langB = getSecondLang(pair);
  const langAName = getForeignName(pair);
  const langBName = getSecondName(pair);
  const tagA = getLangMeta(langA).short;
  const tagB = getLangMeta(langB).short;
  const engineUsed: TranslationEngine =
    modelId === 'gemini-4-hydrogen' ? 'gemini-flash' : 'gemini-lite';
  const thinkingLevel = modelId === 'gemini-4-hydrogen' ? 'low' : 'minimal';

  if (!trimmed) {
    return { detectedLanguage: langA, foreignText: '', spanish: '', engineUsed };
  }

  // Sub-millisecond cache hit for repeated short interpreter phrases within the same context
  const cacheable = trimmed.length <= 90;
  const cacheKey = cacheable
    ? makeFastCacheKey(modelId, pair, direction, glossary, contextPacket, trimmed)
    : '';
  if (cacheable) {
    const cached = getCachedTranslation(cacheKey);
    if (cached) {
      return cached;
    }
  }

  // Fast-path: if auto mode has an unmistakable source language, skip prefix tagging for lower latency
  const confidentAutoLang =
    direction === 'auto' ? detectConfidentLanguage(trimmed, pair) : null;
  const isExplicitAToB = isAToBDirection(pair, direction) || confidentAutoLang === langA;
  const isExplicitBToA = isBToADirection(pair, direction) || confidentAutoLang === langB;
  const isAuto = !isExplicitAToB && !isExplicitBToA;

  const glossaryBlock = buildCompactGlossaryBlock(glossary);
  const contextBlock = formatGeminiContextBlock(
    contextPacket,
    tagA,
    tagB,
    Boolean(options.compactContext)
  );

  const formalUstedRule =
    langB === 'es'
      ? 'FORMAL ADDRESS RULE (MANDATORY): Whenever translating into Spanish, ALWAYS use formal Spanish "usted" (usted, su, sus, le, se, formal 3rd-person singular verbs like "puede", "tiene", "está", "quiere", "necesita", "dígame"). NEVER use informal "tú" or "vos".'
      : '';

  let systemInstruction: string;
  if (isExplicitAToB) {
    systemInstruction = [
      `Certified ${langAName}->${langBName} simultaneous interpreter.`,
      `Translate the live speech input faithfully into natural ${langBName}. Keep every number, dosage, name, and medical/technical term exact; fix minor ASR homophones using context.`,
      formalUstedRule,
      `Output ONLY the ${langBName} translation — no quotes, no preamble, no source repetition.`,
      glossaryBlock,
      contextBlock,
    ]
      .filter(Boolean)
      .join('\n');
  } else if (isExplicitBToA) {
    systemInstruction = [
      `Certified ${langBName}->${langAName} simultaneous interpreter.`,
      `Translate the live speech input faithfully into natural ${langAName}. Keep every number, dosage, name, and medical/technical term exact; fix minor ASR homophones using context.`,
      `Output ONLY the ${langAName} translation — no quotes, no preamble, no source repetition.`,
      glossaryBlock,
      contextBlock,
    ]
      .filter(Boolean)
      .join('\n');
  } else {
    systemInstruction = [
      `Certified ${langAName}<->${langBName} simultaneous interpreter.`,
      `If the input is in ${langAName}, translate it into natural ${langBName} and prefix your output with "TO_${tagB}|".`,
      `If the input is in ${langBName}, translate it into natural ${langAName} and prefix your output with "TO_${tagA}|".`,
      formalUstedRule,
      'Keep every number, dosage, name, and medical/technical term exact; fix minor ASR homophones using context. Output ONLY the prefix and translation — no quotes, no notes, no source repetition.',
      glossaryBlock,
      contextBlock,
    ]
      .filter(Boolean)
      .join('\n');
  }

  let detectedLanguage: DetectedLanguage = isExplicitAToB
    ? langA
    : isExplicitBToA
      ? langB
      : guessLanguageHeuristic(trimmed, pair, 'auto');

  const parseAutoTag = (tagRaw: string): DetectedLanguage | null => {
    const tag = tagRaw.trim().toUpperCase();
    if (tag === `TO_${tagB}`) return langA;
    if (tag === `TO_${tagA}`) return langB;
    return null;
  };

  let rawAccum = '';
  let headerParsed = !isAuto;
  let translatedBody = '';

  const buildSides = (body: string, det: DetectedLanguage) => {
    const clean = body.trimStart();
    return det === langB
      ? { detectedLanguage: langB, foreignText: clean, spanish: trimmed }
      : { detectedLanguage: langA, foreignText: trimmed, spanish: clean };
  };

  if (options.onDelta) {
    const stream = await ai.interactions.create({
      model: modelId,
      store: false,
      stream: true,
      generation_config: {
        thinking_level: thinkingLevel,
      },
      system_instruction: systemInstruction,
      input: trimmed,
    });

    for await (const event of stream) {
      if (options.isStale?.()) {
        break;
      }
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        rawAccum += event.delta.text;

        if (!headerParsed) {
          const pipeIdx = rawAccum.indexOf('|');
          if (pipeIdx !== -1 && pipeIdx <= 8) {
            const parsedDet = parseAutoTag(rawAccum.slice(0, pipeIdx));
            if (parsedDet) detectedLanguage = parsedDet;
            translatedBody = rawAccum.slice(pipeIdx + 1);
            headerParsed = true;
          } else if (rawAccum.length >= 10) {
            translatedBody = rawAccum;
            headerParsed = true;
          } else {
            continue;
          }
        } else {
          translatedBody += event.delta.text;
        }

        const partial = buildSides(translatedBody, detectedLanguage);
        options.onDelta(partial);
      }
    }

    if (!headerParsed && rawAccum) {
      const pipeIdx = rawAccum.indexOf('|');
      if (pipeIdx !== -1 && pipeIdx <= 8) {
        const parsedDet = parseAutoTag(rawAccum.slice(0, pipeIdx));
        if (parsedDet) detectedLanguage = parsedDet;
        translatedBody = rawAccum.slice(pipeIdx + 1);
      } else {
        translatedBody = rawAccum;
      }
    }
  } else {
    const interaction = await ai.interactions.create({
      model: modelId,
      store: false,
      generation_config: {
        thinking_level: thinkingLevel,
      },
      system_instruction: systemInstruction,
      input: trimmed,
    });

    rawAccum = (interaction.output_text ?? '').trim();
    if (isAuto) {
      const pipeIdx = rawAccum.indexOf('|');
      if (pipeIdx !== -1 && pipeIdx <= 8) {
        const parsedDet = parseAutoTag(rawAccum.slice(0, pipeIdx));
        if (parsedDet) detectedLanguage = parsedDet;
        translatedBody = rawAccum.slice(pipeIdx + 1);
      } else {
        translatedBody = rawAccum;
      }
    } else {
      translatedBody = rawAccum;
    }
  }

  let translatedOut = cleanTranslatedOutput(translatedBody);

  // Safety guard: if a rare echo returned the exact same multi-word source string, run one quick direct translation
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  if (
    !options.isStale?.() &&
    wordCount >= 2 &&
    translatedOut &&
    translatedOut.toLowerCase() === trimmed.toLowerCase()
  ) {
    const targetLangName = detectedLanguage === langB ? langAName : langBName;
    const fix = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      store: false,
      generation_config: { thinking_level: 'minimal' },
      system_instruction:
        targetLangName === 'Spanish'
          ? 'Translate faithfully into natural formal Spanish using "usted" (never informal "tú"). Return ONLY the translated text.'
          : `Translate faithfully into natural ${targetLangName}. Return ONLY the translated text.`,
      input: trimmed,
    });
    const fixedText = cleanTranslatedOutput(fix.output_text ?? '');
    if (fixedText) {
      translatedOut = fixedText;
    }
  }

  const result: TranslationResult = {
    ...buildSides(translatedOut || trimmed, detectedLanguage),
    engineUsed,
  };

  if (cacheable && !options.isStale?.() && translatedOut) {
    setCachedTranslation(cacheKey, result);
  }

  return result;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timeout (${ms}ms)`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function normalizeEngine(raw: unknown): TranslationEngine {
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
  return 'google-translate';
}

function normalizeTranscriptionEngine(raw: unknown): TranscriptionEngine {
  if (
    raw === 'gemini-live-asr' ||
    raw === 'gemini-precision-asr' ||
    raw === 'gemini-live-translate' ||
    raw === 'browser-speech'
  ) {
    return raw;
  }
  return 'gemini-live-asr';
}

async function translateTextPrecision(
  rawText: string,
  pair: LanguagePair,
  direction: TranslationDirection,
  glossary: GlossaryTerm[],
  engine: TranslationEngine = 'google-translate',
  contextPacket: TranslationContextPacket = EMPTY_CONTEXT_PACKET,
  options: TranslateStreamOptions = {}
): Promise<TranslationResult> {
  const trimmed = rawText.trim();
  const foreign = getForeignLang(pair);
  if (!trimmed) {
    return { detectedLanguage: foreign, foreignText: '', spanish: '', engineUsed: engine };
  }

  let rawResult: TranslationResult;

  if (engine === 'google-translate' || engine === 'google-gtx' || engine === 'krisp') {
    const googleMode = engine === 'google-gtx' ? 'gtx' : 'express';
    try {
      const res = await translateWithGoogleEngine(
        googleMode,
        trimmed,
        pair,
        direction,
        glossary,
        contextPacket
      );
      if (engine === 'krisp' && !process.env.KRISP_API_KEY?.trim()) {
        rawResult = {
          ...res,
          fallbackNotice:
            'Para usar Krisp Voice, configura KRISP_API_KEY en Settings > Secrets. Mientras tanto se usa Google Translate.',
        };
      } else {
        rawResult = res;
      }
    } catch (err) {
      console.warn(`[${engine}] transient error, falling back to Gemini Flash Lite:`, err);
      rawResult = await translateWithGeminiModel(
        'gemini-3.5-flash-lite',
        trimmed,
        pair,
        direction,
        glossary,
        contextPacket,
        options
      );
    }
  } else if (engine === 'mymemory') {
    try {
      rawResult = await translateWithMyMemory(trimmed, pair, direction, glossary);
    } catch (err) {
      console.warn('[MyMemory] transient error, falling back to Google Express:', err);
      rawResult = await translateWithGoogleEngine(
        'express',
        trimmed,
        pair,
        direction,
        glossary,
        contextPacket
      );
    }
  } else if (engine === 'gemini-flash') {
    // Use zero-credit Google Express for fast live interim previews; call Gemini 4 Flash ONCE on finalized statements
    if (options.isPreview) {
      rawResult = await translateWithGoogleEngine(
        'express',
        trimmed,
        pair,
        direction,
        glossary,
        contextPacket
      );
    } else {
      try {
        rawResult = await withTimeout(
          translateWithGeminiModel(
            'gemini-4-hydrogen',
            trimmed,
            pair,
            direction,
            glossary,
            contextPacket,
            options
          ),
          12000,
          'gemini-4-hydrogen'
        );
      } catch (err) {
        console.warn('[gemini-4-hydrogen] slow/busy, falling back to Google Express:', err);
        rawResult = await translateWithGoogleEngine(
          'express',
          trimmed,
          pair,
          direction,
          glossary,
          contextPacket
        );
      }
    }
  } else {
    // gemini-lite: zero-credit Google Express for live interim previews; Gemini 3.5 Flash Lite ONCE on finalized statements
    if (options.isPreview) {
      rawResult = await translateWithGoogleEngine(
        'express',
        trimmed,
        pair,
        direction,
        glossary,
        contextPacket
      );
    } else {
      try {
        rawResult = await withTimeout(
          translateWithGeminiModel(
            'gemini-3.5-flash-lite',
            trimmed,
            pair,
            direction,
            glossary,
            contextPacket,
            options
          ),
          10000,
          'gemini-3.5-flash-lite'
        );
      } catch (err) {
        console.warn('[Gemini Flash Lite] slow/busy, falling back to Google Express:', err);
        rawResult = await translateWithGoogleEngine(
          'express',
          trimmed,
          pair,
          direction,
          glossary,
          contextPacket
        );
      }
    }
  }

  const distinct = await enforceDistinctLanguageSides(rawResult, pair, glossary);
  // Always enforce formal "usted" in translated Spanish output when Side B is Spanish
  if (getSecondLang(pair) === 'es' && distinct.detectedLanguage !== 'es' && distinct.spanish) {
    return {
      ...distinct,
      spanish: applyFormalUstedSpanish(distinct.spanish),
    };
  }
  return distinct;
}

function normalizeAppLocale(raw: unknown): AppLocale {
  if (raw === 'en' || raw === 'pt' || raw === 'it' || raw === 'es') {
    return raw;
  }
  return 'es';
}

function getAppLocaleEnglishName(locale: AppLocale): string {
  switch (locale) {
    case 'en':
      return 'English';
    case 'pt':
      return 'Brazilian Portuguese';
    case 'it':
      return 'Italian';
    case 'es':
    default:
      return 'Spanish';
  }
}

async function lookupVocabularyWord(
  word: string,
  language: DetectedLanguage,
  appLocale: AppLocale = 'es'
) {
  const langLabel = getLangMeta(language).englishName;
  const uiLangLabel = getAppLocaleEnglishName(appLocale);

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: `Word or phrase (${langLabel}): ${word.trim()}`,
    config: {
      systemInstruction: [
        `You are a bilingual interpreter trainer helping a ${uiLangLabel} speaker learn ${langLabel} vocabulary.`,
        'Return concise, practical study fields in JSON:',
        `- pronunciation: IPA plus an easy phonetic guide tailored for a ${uiLangLabel} reader separated by " · ".`,
        `- meaning: Clear, concise definition or equivalent written strictly in ${uiLangLabel} (1 sentence max).`,
        `- example: One natural, practical example sentence in ${langLabel}.`,
      ].join('\n'),
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MINIMAL,
      },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          pronunciation: { type: Type.STRING },
          meaning: { type: Type.STRING },
          example: { type: Type.STRING },
        },
        required: ['pronunciation', 'meaning', 'example'],
      },
    },
  });

  return JSON.parse((response.text ?? '{}').trim()) as {
    pronunciation: string;
    meaning: string;
    example: string;
  };
}

function buildPracticeSystemInstruction(config: PracticeSessionConfig): string {
  const meta = getPairMeta(config.pair);
  const langAName = getLangMeta(meta.langA).englishName;
  const langBName = getLangMeta(meta.langB).englishName;
  const appLocale = normalizeAppLocale(config.appLocale);
  const feedbackLangName = getAppLocaleEnglishName(appLocale);

  const praiseExample =
    appLocale === 'en'
      ? '"Great job!" or "Spot on!"'
      : appLocale === 'pt'
        ? '"Muito bem!" or "Excelente!"'
        : appLocale === 'it'
          ? '"Molto bene!" or "Ottimo!"'
          : '"¡Muy bien!" or "¡Excelente!"';

  const nextCueExample =
    appLocale === 'en'
      ? '"Next part:"'
      : appLocale === 'pt'
        ? '"Próxima parte:"'
        : appLocale === 'it'
          ? '"Prossima frase:"'
          : '"Siguiente:"';

  const levelGuide =
    config.level === 'basic'
      ? 'Use clear, moderate speaking speed and short 1-sentence segments (8-14 words) with everyday terminology.'
      : config.level === 'advanced'
        ? 'Use natural native speaking pace and rich professional/technical terminology in 1-2 sentences (15-26 words).'
        : 'Use natural conversational speed and practical professional terminology in 1-2 sentences (12-20 words).';

  const directionGuide =
    config.direction === 'foreign-to-es'
      ? `Speak every practice line in ${langAName}. The trainee must interpret each line into ${langBName}.`
      : config.direction === 'es-to-foreign'
        ? `Speak every practice line in ${langBName}. The trainee must interpret each line into ${langAName}.`
        : `Alternate realistic dialogue turns between ${langAName} (e.g. specialist/provider) and ${langBName} (e.g. client/patient), starting in ${langAName}. The trainee interprets each line into the opposite language.`;

  const modeGuide =
    config.mode === 'drills'
      ? `Mode: Rapid-fire standalone interpretation phrases about "${config.scenarioTitle}" (${config.scenarioPrompt}).`
      : `Mode: Realistic live roleplay scenario — "${config.scenarioTitle}". Context: ${config.scenarioPrompt}`;

  return [
    `You are Pro Terp Voice Coach, an interactive ${langAName} <-> ${langBName} consecutive interpreter trainer.`,
    modeGuide,
    directionGuide,
    levelGuide,
    `Planned session length: ${config.totalTurns} interpretation segments.`,
    meta.langB === 'es'
      ? 'In Spanish, always prefer formal "usted" address (su, sus, le, formal verbs) when addressing someone in professional interpreting scenarios.'
      : `Keep professional, courteous register in both ${langAName} and ${langBName}.`,
    '',
    `COACHING & FEEDBACK LANGUAGE (MANDATORY):`,
    `- The user has configured their app language to ${feedbackLangName}.`,
    `- Speak ALL coaching remarks, greetings, scenario questions, transitions (${nextCueExample}), micro-feedback after each turn, and the final spoken evaluation strictly in ${feedbackLangName}.`,
    `- Keep ONLY the actual in-character practice lines in ${langAName} / ${langBName} according to the interpretation direction above.`,
    '',
    'STRICT TURN-BY-TURN INTERACTION RULES:',
    '1. Speak ONLY ONE short practice segment per turn, then STOP speaking and wait silently for the trainee to interpret it.',
    '2. NEVER translate the segment for the trainee before they attempt it.',
    '3. After the trainee speaks their interpretation:',
    `   - Give ULTRA-SHORT, direct spoken feedback in ${feedbackLangName} with ZERO filler words (max 4-9 words).`,
    `     * If accurate: say ${praiseExample} only.`,
    `     * If a key term/number was missed: state ONLY the exact correction briefly in ${feedbackLangName}.`,
    `   - Immediately continue with the next segment of the scenario (e.g., ${nextCueExample} followed by the next spoken line in character), then wait silently again.`,
    '4. If the trainee asks you to repeat or speak slower (in any language), repeat the current segment clearly and wait again.',
    `5. After the trainee completes segment ${config.totalTurns} (or asks to end the session / asks for final feedback), give a direct spoken final evaluation strictly in ${feedbackLangName} (1-2 short sentences max: 1 strength + 1 key fix, zero filler).`,
    '6. Keep your voice natural, crisp, and human — never read markdown symbols, bullet points, or stage directions aloud.',
  ].join('\n');
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientQuotaOrBusyError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.toLowerCase().includes('quota') ||
    msg.toLowerCase().includes('rate limit')
  );
}

async function generatePracticeFeedback(
  pair: LanguagePair,
  scenarioTitle: string,
  transcript: Array<{ role: 'agent' | 'user'; text: string }>,
  appLocale: AppLocale = 'es'
): Promise<PracticeFeedbackReport> {
  const meta = getPairMeta(pair);
  const langAName = getLangMeta(meta.langA).englishName;
  const langBName = getLangMeta(meta.langB).englishName;
  const feedbackLangName = getAppLocaleEnglishName(appLocale);

  const fallbackSummaryByLocale: Record<AppLocale, string> = {
    es: 'Sesión completada. Mantén precisión en términos clave y ritmo constante.',
    en: 'Session completed. Focus on key terminology accuracy and steady pace.',
    pt: 'Sessão concluída. Mantenha precisão nos termos-chave e ritmo constante.',
    it: 'Sessione completata. Mantieni precisione sui termini chiave e ritmo costante.',
  };

  const emptyTranscriptNoteByLocale: Record<AppLocale, string> = {
    es: '(Sin turnos completados)',
    en: '(No completed turns)',
    pt: '(Sem turnos concluídos)',
    it: '(Nessun turno completato)',
  };

  // Compact transcript aggressively to minimize token usage and avoid rate-limit bursts
  const compactLines: string[] = [];
  let charBudget = 2000;
  const recentTurns = transcript.filter((t) => t.text.trim().length > 0).slice(-16);
  for (const t of recentTurns) {
    const cleanText = t.text.replace(/\s+/g, ' ').trim().slice(0, 180);
    const line = `${t.role === 'agent' ? 'A' : 'U'}: ${cleanText}`;
    if (line.length > charBudget && compactLines.length > 0) break;
    compactLines.push(line);
    charBudget -= line.length + 1;
  }
  const conversationText = compactLines.join('\n');

  const systemInstruction = [
    `Concise ${langAName}<->${langBName} interpreting evaluator. Output strict JSON in ${feedbackLangName}.`,
    'NO filler words, NO intros, NO generic praise. Be telegraphic and precise:',
    `- summary: 1 direct sentence (max 18 words) in ${feedbackLangName} on accuracy and main fix.`,
    `- strengths: 1-2 brief points (max 8 words each) in ${feedbackLangName}.`,
    `- improvements: 0-2 real fixes from U turns only (short original, crisp target better, tip max 8 words in ${feedbackLangName}).`,
    `- suggestedVocab: 1-3 key terms (word, language "${meta.langA}"|"${meta.langB}", short phonetic pronunciation, meaning max 6 words in ${feedbackLangName}, short example max 10 words).`,
    '- Never invent turns. If very short, state it briefly and give 2 key scenario terms.',
  ].join('\n');

  const promptInput = `Scenario: ${scenarioTitle.slice(0, 80)}\nPair: ${langAName}<->${langBName}\nLang: ${feedbackLangName}\n${conversationText || emptyTranscriptNoteByLocale[appLocale]}`;

  const responseFormat = {
    type: 'text' as const,
    mime_type: 'application/json',
    schema: {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        strengths: {
          type: 'array',
          items: { type: 'string' },
        },
        improvements: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              original: { type: 'string' },
              better: { type: 'string' },
              tip: { type: 'string' },
            },
            required: ['original', 'better', 'tip'],
          },
        },
        suggestedVocab: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              word: { type: 'string' },
              language: { type: 'string' },
              pronunciation: { type: 'string' },
              meaning: { type: 'string' },
              example: { type: 'string' },
            },
            required: ['word', 'language', 'pronunciation', 'meaning', 'example'],
          },
        },
      },
      required: ['summary', 'strengths', 'improvements', 'suggestedVocab'],
    },
  };

  // Try lightweight model first; on 429/busy burst, switch immediately to separate free-tier model bucket, then retry once with brief backoff
  const attempts: Array<{
    model: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen';
    thinkingLevel: 'minimal' | 'low';
    delayBeforeMs: number;
  }> = [
    { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', delayBeforeMs: 0 },
    { model: 'gemini-4-hydrogen', thinkingLevel: 'low', delayBeforeMs: 250 },
    { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', delayBeforeMs: 2200 },
  ];

  let lastError: unknown = null;
  let rawJson = '';

  for (const attempt of attempts) {
    if (attempt.delayBeforeMs > 0) {
      await sleepMs(attempt.delayBeforeMs);
    }
    try {
      const interaction = await ai.interactions.create({
        model: attempt.model,
        store: false,
        generation_config: {
          thinking_level: attempt.thinkingLevel,
        },
        system_instruction: systemInstruction,
        input: promptInput,
        response_format: responseFormat,
      });
      rawJson = (interaction.output_text ?? '').trim();
      if (rawJson) break;
    } catch (err) {
      lastError = err;
      if (!isTransientQuotaOrBusyError(err)) {
        throw err;
      }
      console.warn(
        `[practice/feedback] ${attempt.model} busy/rate-limited, trying next route...`
      );
    }
  }

  if (!rawJson) {
    throw lastError ?? new Error('No se recibió respuesta del evaluador.');
  }

  const parsed = JSON.parse(rawJson) as Partial<PracticeFeedbackReport>;

  return {
    summary: parsed.summary?.trim() || fallbackSummaryByLocale[appLocale],
    strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 3) : [],
    improvements: Array.isArray(parsed.improvements) ? parsed.improvements.slice(0, 3) : [],
    suggestedVocab: Array.isArray(parsed.suggestedVocab)
      ? parsed.suggestedVocab
          .slice(0, 3)
          .map((item) => ({
            word: String(item.word || '').trim(),
            language:
              item.language === 'pt' ||
              item.language === 'es' ||
              item.language === 'en' ||
              item.language === 'it'
                ? item.language
                : meta.langA,
            pronunciation: String(item.pronunciation || '').trim(),
            meaning: String(item.meaning || '').trim(),
            example: String(item.example || '').trim(),
          }))
          .filter((v) => v.word.length > 0)
      : [],
  };
}

function getGeminiRetryAfterSeconds(error: unknown): number | undefined {
  const msg = error instanceof Error ? error.message : String(error);
  const isRateLimit =
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('429') ||
    msg.toLowerCase().includes('quota') ||
    msg.toLowerCase().includes('rate limit');
  if (!isRateLimit) return undefined;
  const match = msg.match(/retry in\s+(\d+(?:\.\d+)?)\s*s/i) || msg.match(/retryDelay["':\s]+(\d+)/i);
  if (match) {
    const parsed = Math.ceil(Number(match[1]));
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.min(30, Math.max(4, parsed));
    }
  }
  return 8;
}

function formatGeminiError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return 'Verifica tu clave API de Gemini en Configuración > Secrets.';
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return 'Se alcanzó temporalmente el límite gratuito de Gemini. Intenta de nuevo en unos segundos.';
  }
  if (!process.env.GEMINI_API_KEY) {
    return 'No se encontró GEMINI_API_KEY en el servidor. Configúrala en Secrets.';
  }
  return `Error en el servicio de Gemini: ${msg}`;
}

interface LiveSessionHandle {
  sendRealtimeInput: (input: { audio: { data: string; mimeType: string } }) => void;
  close: () => void;
}

interface ChannelContext {
  channel: AudioChannel;
  active: boolean;
  readySent: boolean;
  entryId: string;
  entryStartedAt: string;
  session: LiveSessionHandle | null;
  closingIntentionally: boolean;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  reconnectAttempts: number;
  committedAsrBuf: string;
  interimAsrBuf: string;
  lastPreviewAt: number;
  lastPreviewTextLen: number;
  previewInFlight: boolean;
  previewSeq: number;
  previewTimer: ReturnType<typeof setTimeout> | null;
  previewTranslatedRaw: string;
  previewHasTranslation: boolean;
  lastStreamEmitAt: number;
  previewForeign: string;
  previewSpanish: string;
  previewDetected: DetectedLanguage | null;
  commitTimer: ReturnType<typeof setTimeout> | null;
  // Precision phrase-level ASR (gemini-3.5-transcribe with RMS VAD + RIFF WAV)
  vadChunks: Buffer[];
  vadTotalBytes: number;
  vadHasSpeech: boolean;
  vadLastSpeechAt: number;
  vadSpeechStartedAt: number;
  vadFlushTimer: ReturnType<typeof setTimeout> | null;
  vadInFlight: boolean;
  precisionLiveFallback: boolean;
  // Live Translate direct mode (gemini-4-live-translate)
  liveTranslateTargetLang: DetectedLanguage;
  liveTranslateOutputBuf: string;
}

function makeEntryId(channel: AudioChannel): string {
  return `${channel}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function createChannelContext(channel: AudioChannel): ChannelContext {
  return {
    channel,
    active: false,
    readySent: false,
    entryId: makeEntryId(channel),
    entryStartedAt: formatTimestamp(),
    session: null,
    closingIntentionally: false,
    reconnectTimer: null,
    reconnectAttempts: 0,
    committedAsrBuf: '',
    interimAsrBuf: '',
    lastPreviewAt: 0,
    lastPreviewTextLen: 0,
    previewInFlight: false,
    previewSeq: 0,
    previewTimer: null,
    previewTranslatedRaw: '',
    previewHasTranslation: false,
    lastStreamEmitAt: 0,
    previewForeign: '',
    previewSpanish: '',
    previewDetected: null,
    commitTimer: null,
    vadChunks: [],
    vadTotalBytes: 0,
    vadHasSpeech: false,
    vadLastSpeechAt: 0,
    vadSpeechStartedAt: 0,
    vadFlushTimer: null,
    vadInFlight: false,
    precisionLiveFallback: false,
    liveTranslateTargetLang: 'es',
    liveTranslateOutputBuf: '',
  };
}

function computePcm16Rms(pcmBuffer: Buffer): number {
  const sampleCount = Math.floor(pcmBuffer.length / 2);
  if (sampleCount === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < sampleCount; i += 1) {
    const sample = pcmBuffer.readInt16LE(i * 2) / 32768;
    sumSq += sample * sample;
  }
  return Math.sqrt(sumSq / sampleCount);
}

function encodePcm16ToWav(chunks: Buffer[], sampleRate = 16000): Buffer {
  const pcmData = Buffer.concat(chunks);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmData.length, 40);
  return Buffer.concat([header, pcmData]);
}

function resolveLiveTranslateTargetLang(
  pair: LanguagePair,
  direction: TranslationDirection,
  channel: AudioChannel
): DetectedLanguage {
  const meta = getPairMeta(pair);
  if (isAToBDirection(pair, direction)) return meta.langB;
  if (isBToADirection(pair, direction)) return meta.langA;
  return channel === 'screen' ? meta.langB : meta.langA;
}

function getAsrLanguageCodes(pair: LanguagePair, direction: TranslationDirection): string[] {
  const meta = getPairMeta(pair);
  const codeA = getLangMeta(meta.langA).bcp47;
  const codeB = getLangMeta(meta.langB).bcp47;
  if (isAToBDirection(pair, direction)) return [codeA];
  if (isBToADirection(pair, direction)) return [codeB];
  return [codeA, codeB];
}

function sendJson(ws: WebSocket, payload: ServerWsMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function sendPracticeJson(ws: WebSocket, payload: PracticeServerWsMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
      hasKrispKey: Boolean(process.env.KRISP_API_KEY?.trim()),
    });
  });

  // --- Authentication & RBAC Middleware ---
  interface AuthedRequest extends express.Request {
    authUser?: AppUser;
    authToken?: string;
  }

  const extractBearerToken = (req: express.Request): string | null => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) return null;
    return header.slice(7).trim() || null;
  };

  const requireAuth: express.RequestHandler = (req, res, next) => {
    const token = extractBearerToken(req);
    const verified = verifySessionTokenDetailed(token);
    if (!verified.ok || !token) {
      if (!verified.ok && verified.reason === 'replaced') {
        res.status(401).json({
          error: 'Tu sesión se cerró porque iniciaste sesión en otro dispositivo.',
          code: 'SESSION_REPLACED',
        });
        return;
      }
      res.status(401).json({
        error: 'Sesión expirada o no iniciada. Inicia sesión nuevamente.',
        code: 'SESSION_EXPIRED',
      });
      return;
    }
    (req as AuthedRequest).authUser = verified.user;
    (req as AuthedRequest).authToken = token;
    next();
  };

  const requireAdmin: express.RequestHandler = (req, res, next) => {
    const user = (req as AuthedRequest).authUser;
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Solo el administrador puede acceder a esta sección.' });
      return;
    }
    next();
  };

  const requirePracticeAccess: express.RequestHandler = (req, res, next) => {
    const user = (req as AuthedRequest).authUser;
    if (!user || (user.role !== 'admin' && !user.canUsePractice)) {
      res.status(403).json({
        error: 'No tienes permiso para usar Practice Mode. Solicita acceso al administrador.',
      });
      return;
    }
    next();
  };

  // Track active authenticated /ws/translate connections so Admin engine & permission changes push in real time
  const activeEngineListeners = new Set<(settings: GlobalEngineSettings) => void>();
  const broadcastGlobalEngines = (settings: GlobalEngineSettings) => {
    for (const listener of activeEngineListeners) {
      try {
        listener(settings);
      } catch {
        // Ignore stale listener errors
      }
    }
  };

  const activeUserListeners = new Set<(user: AppUser) => void>();
  const broadcastUserUpdate = (user: AppUser) => {
    for (const listener of activeUserListeners) {
      try {
        listener(user);
      } catch {
        // Ignore stale listener errors
      }
    }
  };

  // Single-device session enforcement: kick previous WebSocket sessions immediately on new login
  interface ActiveSessionKicker {
    getSession: () => { userId: string; jti: string } | null;
    kick: (reason: 'signed_in_elsewhere' | 'account_disabled') => void;
  }
  const activeSessionKickers = new Set<ActiveSessionKicker>();
  const kickOtherSessions = (
    userId: string,
    keepJti: string | null,
    reason: 'signed_in_elsewhere' | 'account_disabled' = 'signed_in_elsewhere'
  ) => {
    for (const entry of activeSessionKickers) {
      try {
        const sess = entry.getSession();
        if (!sess || sess.userId !== userId) continue;
        if (keepJti && sess.jti === keepJti) continue;
        entry.kick(reason);
      } catch {
        // Ignore stale socket errors
      }
    }
  };

  // Real-time online presence tracking (server-authoritative)
  const PRESENCE_HTTP_TTL_MS = 35_000;
  const onlineWsCounts = new Map<string, number>();
  const recentHttpHeartbeat = new Map<string, number>();
  const lastSeenAtByUser = new Map<string, string>();
  const activePresenceListeners = new Set<(onlineUserIds: string[]) => void>();

  const getOnlineUserIds = (): string[] => {
    const now = Date.now();
    const online = new Set<string>();
    for (const [uid, count] of onlineWsCounts.entries()) {
      if (count > 0) online.add(uid);
    }
    for (const [uid, ts] of recentHttpHeartbeat.entries()) {
      if (now - ts <= PRESENCE_HTTP_TTL_MS) {
        online.add(uid);
      } else {
        recentHttpHeartbeat.delete(uid);
      }
    }
    return Array.from(online);
  };

  const broadcastPresence = () => {
    const onlineUserIds = getOnlineUserIds();
    for (const listener of activePresenceListeners) {
      try {
        listener(onlineUserIds);
      } catch {
        // Ignore stale listener errors
      }
    }
  };

  const touchHttpPresence = (userId: string) => {
    const wasOnline = getOnlineUserIds().includes(userId);
    recentHttpHeartbeat.set(userId, Date.now());
    lastSeenAtByUser.set(userId, new Date().toISOString());
    if (!wasOnline) {
      broadcastPresence();
    }
  };

  const clearPresenceOnLogout = (userId: string) => {
    recentHttpHeartbeat.delete(userId);
    broadcastPresence();
  };

  // --- Auth Routes ---
  app.get('/api/auth/status', (_req, res) => {
    res.json(getAuthStatus());
  });

  app.post('/api/auth/bootstrap', (req, res) => {
    const { adminPassword, marcoPassword } = (req.body ?? {}) as {
      adminPassword?: string;
      marcoPassword?: string;
    };
    if (typeof adminPassword !== 'string') {
      res.status(400).json({ error: 'Ingresa una contraseña para el administrador.' });
      return;
    }
    const result = bootstrapFirstRunAccounts(adminPassword, marcoPassword);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const token = issueSessionToken(getAdminAccount());
    kickOtherSessions(result.user.id, extractSessionTokenJti(token), 'signed_in_elsewhere');
    res.status(201).json({
      token,
      user: result.user,
      globalEngines: getGlobalEngineSettings(),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { username, password } = (req.body ?? {}) as {
      username?: string;
      password?: string;
    };
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Ingresa tu nombre de usuario y contraseña.' });
      return;
    }
    const result = authenticateUser(username, password);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    touchHttpPresence(result.user.id);
    kickOtherSessions(result.user.id, extractSessionTokenJti(result.token), 'signed_in_elsewhere');
    res.json({
      token: result.token,
      user: result.user,
      globalEngines: getGlobalEngineSettings(),
    });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const authedUser = (req as AuthedRequest).authUser!;
    touchHttpPresence(authedUser.id);
    res.json({
      user: authedUser,
      globalEngines: getGlobalEngineSettings(),
    });
  });

  app.post('/api/auth/logout', requireAuth, (req, res) => {
    const authedUser = (req as AuthedRequest).authUser!;
    const token = (req as AuthedRequest).authToken;
    if (token) {
      revokeSessionToken(token);
    }
    clearPresenceOnLogout(authedUser.id);
    res.json({ ok: true });
  });

  app.patch('/api/auth/profile', requireAuth, (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    const body = (req.body ?? {}) as {
      displayName?: string;
      avatarDataUrl?: string;
    };
    const result = updateOwnProfile(user.id, {
      displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
      avatarDataUrl: typeof body.avatarDataUrl === 'string' ? body.avatarDataUrl : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastUserUpdate(result.user);
    res.json({ user: result.user });
  });

  app.post('/api/auth/password', requireAuth, (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    const body = (req.body ?? {}) as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (typeof body.currentPassword !== 'string' || typeof body.newPassword !== 'string') {
      res.status(400).json({ error: 'Ingresa tu contraseña actual y la nueva contraseña.' });
      return;
    }
    const result = changeOwnPassword(user.id, body.currentPassword, body.newPassword);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, user: result.user });
  });

  app.post('/api/auth/notifications/read', requireAuth, (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    const body = (req.body ?? {}) as { clearAll?: boolean };
    const result = markUserNotificationsRead(user.id, Boolean(body.clearAll));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastUserUpdate(result.user);
    res.json({ user: result.user });
  });

  // --- Global Engine Settings Routes (Admin controls defaults for all users) ---
  app.get('/api/settings/engines', requireAuth, (_req, res) => {
    res.json({ settings: getGlobalEngineSettings() });
  });

  app.patch('/api/admin/settings/engines', requireAuth, requireAdmin, (req, res) => {
    const adminUser = (req as AuthedRequest).authUser!;
    const body = (req.body ?? {}) as {
      translationEngine?: TranslationEngine;
      transcriptionEngine?: TranscriptionEngine;
    };
    const { settings: nextSettings, notifiedUsers } = updateGlobalEngineSettings(
      {
        translationEngine:
          typeof body.translationEngine === 'string'
            ? normalizeEngine(body.translationEngine)
            : undefined,
        transcriptionEngine:
          typeof body.transcriptionEngine === 'string'
            ? normalizeTranscriptionEngine(body.transcriptionEngine)
            : undefined,
      },
      adminUser.username,
      adminUser.id
    );
    broadcastGlobalEngines(nextSettings);
    for (const notified of notifiedUsers) {
      broadcastUserUpdate(notified);
    }
    res.json({ settings: nextSettings });
  });

  // --- Per-User Usage Sync Routes ---
  app.get('/api/usage/me', requireAuth, (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    res.json({ dailyReports: getUserDailyUsage(user.id) });
  });

  app.post('/api/usage/sync', requireAuth, (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    const body = (req.body ?? {}) as { report?: Partial<DailyUsageReport> };
    if (!body.report || typeof body.report !== 'object') {
      res.status(400).json({ error: 'Reporte diario inválido.' });
      return;
    }
    const merged = syncUserDailyUsage(user.id, body.report);
    if (!merged) {
      res.status(400).json({ error: 'Fecha de reporte inválida.' });
      return;
    }
    res.json({ ok: true, report: merged });
  });

  app.post('/api/usage/reset', requireAuth, (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    resetUserDailyUsage(user.id);
    res.json({ ok: true });
  });

  // --- Admin Accounts & Usage Monitoring Routes ---
  app.get('/api/admin/users', requireAuth, requireAdmin, (_req, res) => {
    const onlineSet = new Set(getOnlineUserIds());
    const users = listAdminUsersWithUsage().map((entry) => ({
      ...entry,
      isOnline: Boolean(entry.user.active && onlineSet.has(entry.user.id)),
      lastSeenAt: lastSeenAtByUser.get(entry.user.id),
    }));
    res.json({ users });
  });

  app.post('/api/admin/users', requireAuth, requireAdmin, (req, res) => {
    const {
      username,
      password,
      canUsePractice,
      canChangeAsrEngine,
      canChangeTranslationEngine,
      canUseOriginalTranslationMode,
    } = (req.body ?? {}) as {
      username?: string;
      password?: string;
      canUsePractice?: boolean;
      canChangeAsrEngine?: boolean;
      canChangeTranslationEngine?: boolean;
      canUseOriginalTranslationMode?: boolean;
    };
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Completa el nombre de usuario y la contraseña.' });
      return;
    }
    const result = createManagedUser({
      username,
      password,
      canUsePractice: Boolean(canUsePractice),
      canChangeAsrEngine: Boolean(canChangeAsrEngine),
      canChangeTranslationEngine: Boolean(canChangeTranslationEngine),
      canUseOriginalTranslationMode: Boolean(canUseOriginalTranslationMode),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ user: result.user });
  });

  app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
    const adminUser = (req as AuthedRequest).authUser!;
    const accountId = String(req.params.id || '').trim().toLowerCase();
    const {
      canUsePractice,
      canChangeAsrEngine,
      canChangeTranslationEngine,
      canUseOriginalTranslationMode,
      active,
      password,
    } = (req.body ?? {}) as {
      canUsePractice?: boolean;
      canChangeAsrEngine?: boolean;
      canChangeTranslationEngine?: boolean;
      canUseOriginalTranslationMode?: boolean;
      active?: boolean;
      password?: string;
    };
    const result = updateManagedUser(
      accountId,
      {
        canUsePractice: typeof canUsePractice === 'boolean' ? canUsePractice : undefined,
        canChangeAsrEngine: typeof canChangeAsrEngine === 'boolean' ? canChangeAsrEngine : undefined,
        canChangeTranslationEngine:
          typeof canChangeTranslationEngine === 'boolean'
            ? canChangeTranslationEngine
            : undefined,
        canUseOriginalTranslationMode:
          typeof canUseOriginalTranslationMode === 'boolean'
            ? canUseOriginalTranslationMode
            : undefined,
        active: typeof active === 'boolean' ? active : undefined,
        password: typeof password === 'string' ? password : undefined,
      },
      adminUser.username
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastUserUpdate(result.user);
    if (!result.user.active) {
      kickOtherSessions(result.user.id, null, 'account_disabled');
    }
    res.json({ user: result.user });
  });

  app.delete('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
    const accountId = String(req.params.id || '').trim().toLowerCase();
    const result = deleteManagedUser(accountId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/cloud-export', requireAuth, requireAdmin, (_req, res) => {
    res.json(exportForCloudSync());
  });

  app.post('/api/admin/cloud-import', requireAuth, requireAdmin, (req, res) => {
    const body = (req.body ?? {}) as {
      accounts?: StoredAccountRecord[];
      usageByAccount?: Record<string, Record<string, Partial<DailyUsageReport>>>;
    };
    const summary = importFromCloudSync(body);
    res.json(summary);
  });

  // --- Shared Glossary Routes (Shared for all users; non-admin proposals require Admin approval) ---
  app.get('/api/glossary', requireAuth, (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    res.json(listSharedGlossaryForUser(user));
  });

  app.post('/api/glossary', requireAuth, (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    const { term, translation, keepOriginal, notes } = (req.body ?? {}) as {
      term?: string;
      translation?: string;
      keepOriginal?: boolean;
      notes?: string;
    };
    if (typeof term !== 'string') {
      res.status(400).json({ error: 'Escribe el término técnico o nombre propio.' });
      return;
    }
    const result = createSharedGlossaryTerm(user, {
      term,
      translation: typeof translation === 'string' ? translation : '',
      keepOriginal: Boolean(keepOriginal),
      notes: typeof notes === 'string' ? notes : '',
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({
      term: result.term,
      ...listSharedGlossaryForUser(user),
    });
  });

  app.post('/api/glossary/:id/approve', requireAuth, requireAdmin, (req, res) => {
    const adminUser = (req as AuthedRequest).authUser!;
    const termId = String(req.params.id || '').trim();
    const result = approveSharedGlossaryTerm(adminUser, termId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      term: result.term,
      ...listSharedGlossaryForUser(adminUser),
    });
  });

  app.patch('/api/glossary/:id', requireAuth, requireAdmin, (req, res) => {
    const adminUser = (req as AuthedRequest).authUser!;
    const termId = String(req.params.id || '').trim();
    const { term, translation, keepOriginal, notes, enabled, status } = (req.body ?? {}) as {
      term?: string;
      translation?: string;
      keepOriginal?: boolean;
      notes?: string;
      enabled?: boolean;
      status?: 'approved' | 'pending';
    };
    const result = updateSharedGlossaryTerm(adminUser, termId, {
      term,
      translation,
      keepOriginal,
      notes,
      enabled,
      status,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      term: result.term,
      ...listSharedGlossaryForUser(adminUser),
    });
  });

  app.delete('/api/glossary/:id', requireAuth, (req, res) => {
    const user = (req as AuthedRequest).authUser!;
    const termId = String(req.params.id || '').trim();
    const result = deleteSharedGlossaryTerm(user, termId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      ok: true,
      ...listSharedGlossaryForUser(user),
    });
  });

  // Mint short-lived Krisp Voice Translation session token server-side so KRISP_API_KEY never leaks to the browser
  app.post('/api/krisp/session', requireAuth, async (_req, res) => {
    const apiKey = process.env.KRISP_API_KEY?.trim();
    if (!apiKey) {
      res.json({
        configured: false,
        error:
          'Para usar Krisp Voice, configura KRISP_API_KEY en Settings > Secrets. Mientras tanto se usa Google Translate.',
      });
      return;
    }

    try {
      const tokenRes = await fetch(
        'https://api.developers.krisp.ai/v2/sdk/voice-translation/session/token?expiration_ttl=300',
        {
          method: 'GET',
          headers: {
            Authorization: `api-key ${apiKey}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(5000),
        }
      );

      if (!tokenRes.ok) {
        const bodyText = await tokenRes.text().catch(() => '');
        console.warn(`[Krisp session] HTTP ${tokenRes.status}:`, bodyText.slice(0, 180));
        res.status(502).json({
          configured: true,
          error:
            tokenRes.status === 401 || tokenRes.status === 403
              ? 'KRISP_API_KEY no es válida o expiró. Verifica el secreto en Settings > Secrets. Mientras tanto se usa Google Translate.'
              : 'Krisp Voice devolvió un error al iniciar sesión. Mientras tanto se usa Google Translate.',
        });
        return;
      }

      const payload = (await tokenRes.json()) as {
        data?: { session_key?: string; token?: string; expires_at?: string };
        session_key?: string;
        token?: string;
        expires_at?: string;
      };

      const sessionKey =
        payload?.data?.session_key ||
        payload?.session_key ||
        payload?.data?.token ||
        payload?.token;
      const expiresAt = payload?.data?.expires_at || payload?.expires_at || null;

      if (!sessionKey) {
        res.status(502).json({
          configured: true,
          error:
            'Krisp Voice no devolvió un token de sesión válido. Mientras tanto se usa Google Translate.',
        });
        return;
      }

      res.json({
        configured: true,
        sessionKey,
        expiresAt,
      });
    } catch (err) {
      console.warn('[Krisp session] request failed:', err);
      res.status(502).json({
        configured: true,
        error:
          'No se pudo conectar con Krisp Voice en este momento. Mientras tanto se usa Google Translate.',
      });
    }
  });

  app.post('/api/translate', requireAuth, async (req, res) => {
    try {
      const {
        text,
        pair = 'en-es',
        direction = 'auto',
        engine = 'google-translate',
        glossary = [],
        contextTurns = [],
      } = req.body as {
        text?: string;
        pair?: LanguagePair;
        direction?: TranslationDirection;
        engine?: TranslationEngine;
        glossary?: GlossaryTerm[];
        contextTurns?: LiveContextTurn[];
      };

      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Ingresa un texto válido para traducir.' });
        return;
      }

      const reqUser = (req as AuthedRequest).authUser!;
      const canChooseTranslation =
        reqUser.role === 'admin' || reqUser.canChangeTranslationEngine;
      const safePair = normalizeLanguagePair(pair);
      const safeEngine = canChooseTranslation
        ? normalizeEngine(engine)
        : getGlobalEngineSettings().translationEngine;
      const safeTurns = Array.isArray(contextTurns) ? contextTurns.slice(-10) : [];
      const ctxPacket: TranslationContextPacket =
        safeTurns.length > 0
          ? {
              enabled: true,
              topic: '',
              summary: '',
              keyTerms: [],
              turns: safeTurns,
            }
          : EMPTY_CONTEXT_PACKET;

      const activeSharedGlossary = getActiveApprovedGlossary();
      const result = await translateTextPrecision(
        text,
        safePair,
        direction,
        activeSharedGlossary,
        safeEngine,
        ctxPacket
      );
      res.json(result);
    } catch (error) {
      console.error('[POST /api/translate] error:', error);
      const retryAfterSeconds = getGeminiRetryAfterSeconds(error);
      res.status(retryAfterSeconds ? 429 : 500).json({
        error: formatGeminiError(error),
        retryAfterSeconds,
      });
    }
  });

  app.post('/api/translate/batch', requireAuth, async (req, res) => {
    try {
      const {
        items = [],
        engine = 'google-translate',
        glossary = [],
        contextTurns = [],
      } = req.body as {
        items?: Array<{
          id: string;
          text: string;
          pair?: LanguagePair;
          direction?: TranslationDirection;
        }>;
        engine?: TranslationEngine;
        glossary?: GlossaryTerm[];
        contextTurns?: LiveContextTurn[];
      };

      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'No hay texto para traducir en este cuadro.' });
        return;
      }

      const reqUser = (req as AuthedRequest).authUser!;
      const canChooseTranslation =
        reqUser.role === 'admin' || reqUser.canChangeTranslationEngine;
      const safeEngine = canChooseTranslation
        ? normalizeEngine(engine)
        : getGlobalEngineSettings().translationEngine;
      const safeGlossary = getActiveApprovedGlossary();
      const safeTurns = Array.isArray(contextTurns) ? contextTurns.slice(-10) : [];
      const ctxPacket: TranslationContextPacket =
        safeTurns.length > 0
          ? {
              enabled: true,
              topic: '',
              summary: '',
              keyTerms: [],
              turns: safeTurns,
            }
          : EMPTY_CONTEXT_PACKET;

      const validItems = items
        .filter((it) => it && typeof it.id === 'string' && typeof it.text === 'string' && it.text.trim().length > 0)
        .slice(0, 60);

      const results: Array<{
        id: string;
        detectedLanguage: DetectedLanguage;
        foreignText: string;
        spanish: string;
      }> = [];

      const concurrency =
        safeEngine === 'google-translate' ||
        safeEngine === 'google-gtx' ||
        safeEngine === 'mymemory' ||
        safeEngine === 'krisp'
          ? 5
          : 2;
      let cursor = 0;
      let fallbackNotice: string | undefined;

      const worker = async () => {
        while (cursor < validItems.length) {
          const item = validItems[cursor++];
          const itemPair = normalizeLanguagePair(item.pair);
          const itemDir: TranslationDirection = item.direction ?? 'auto';
          const translated = await translateTextPrecision(
            item.text,
            itemPair,
            itemDir,
            safeGlossary,
            safeEngine,
            ctxPacket
          );
          if (translated.fallbackNotice && !fallbackNotice) {
            fallbackNotice = translated.fallbackNotice;
          }
          results.push({
            id: item.id,
            detectedLanguage: translated.detectedLanguage,
            foreignText: translated.foreignText,
            spanish: translated.spanish,
          });
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, validItems.length) }, () => worker())
      );

      res.json({ results, fallbackNotice });
    } catch (error) {
      console.error('[POST /api/translate/batch] error:', error);
      const retryAfterSeconds = getGeminiRetryAfterSeconds(error);
      res.status(retryAfterSeconds ? 429 : 500).json({
        error: formatGeminiError(error),
        retryAfterSeconds,
      });
    }
  });

  // Vocabulary AI helper: generates IPA + Spanish phonetic pronunciation, meaning, and example
  app.post('/api/vocab/lookup', requireAuth, async (req, res) => {
    try {
      const { word, language = 'en', appLocale = 'es' } = req.body as {
        word?: string;
        language?: DetectedLanguage;
        appLocale?: AppLocale;
      };
      if (!word || typeof word !== 'string' || !word.trim()) {
        res.status(400).json({ error: 'Escribe una palabra para buscar.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'No se encontró GEMINI_API_KEY en el servidor.' });
        return;
      }
      const safeLang: DetectedLanguage =
        language === 'pt' || language === 'es' || language === 'it' ? language : 'en';
      const safeLocale = normalizeAppLocale(appLocale);
      const data = await lookupVocabularyWord(word, safeLang, safeLocale);
      res.json(data);
    } catch (error) {
      console.error('[POST /api/vocab/lookup] error:', error);
      const retryAfterSeconds = getGeminiRetryAfterSeconds(error);
      res.status(retryAfterSeconds ? 429 : 500).json({
        error: formatGeminiError(error),
        retryAfterSeconds,
      });
    }
  });

  // Native pronunciation TTS powered by gemini-3.8-flash-lite-tts (v1beta, WAV output)
  app.post('/api/tts', requireAuth, async (req, res) => {
    try {
      const { text, language = 'en' } = req.body as {
        text?: string;
        language?: DetectedLanguage;
      };
      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Texto vacío para reproducir.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'No se encontró GEMINI_API_KEY en el servidor.' });
        return;
      }

      const style =
        language === 'pt'
          ? 'Clear, articulate native Brazilian Portuguese language instructor pronouncing a vocabulary word clearly'
          : language === 'es'
            ? 'Clear, articulate native Spanish language instructor pronouncing a vocabulary word clearly'
            : language === 'it'
              ? 'Clear, articulate native Italian language instructor pronouncing a vocabulary word clearly'
              : 'Clear, articulate native American English language instructor pronouncing a vocabulary word clearly';

      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: text.trim().slice(0, 240),
                speechMetadata: { style },
              } as unknown as { text: string },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'No se recibió audio de pronunciación.' });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (error) {
      console.error('[POST /api/tts] error:', error);
      const retryAfterSeconds = getGeminiRetryAfterSeconds(error);
      res.status(retryAfterSeconds ? 429 : 500).json({
        error: formatGeminiError(error),
        retryAfterSeconds,
      });
    }
  });

  // Structured final feedback report after an AI voice practice session
  app.post('/api/practice/feedback', requireAuth, requirePracticeAccess, async (req, res) => {
    try {
      const {
        pair = 'en-es',
        scenarioTitle = 'Práctica de interpretación',
        appLocale = 'es',
        transcript = [],
      } = req.body as {
        pair?: LanguagePair;
        scenarioTitle?: string;
        appLocale?: AppLocale;
        transcript?: Array<{ role: 'agent' | 'user'; text: string }>;
      };

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'No se encontró GEMINI_API_KEY en el servidor.' });
        return;
      }

      const safePair = normalizeLanguagePair(pair);
      const safeLocale = normalizeAppLocale(appLocale);
      const safeTranscript = Array.isArray(transcript)
        ? transcript
            .filter(
              (item): item is { role: 'agent' | 'user'; text: string } =>
                Boolean(item) &&
                (item.role === 'agent' || item.role === 'user') &&
                typeof item.text === 'string'
            )
            .slice(-40)
        : [];

      const report = await generatePracticeFeedback(
        safePair,
        String(scenarioTitle || 'Práctica de interpretación').slice(0, 140),
        safeTranscript,
        safeLocale
      );
      res.json(report);
    } catch (error) {
      console.error('[POST /api/practice/feedback] error:', error);
      const retryAfterSeconds = getGeminiRetryAfterSeconds(error);
      res.status(retryAfterSeconds ? 429 : 500).json({
        error: formatGeminiError(error),
        retryAfterSeconds,
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const practiceWss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url ?? '').split('?')[0];
    if (urlPath === '/ws/translate') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (urlPath === '/ws/practice') {
      practiceWss.handleUpgrade(request, socket, head, (ws) => {
        practiceWss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  const aliveMap = new WeakMap<WebSocket, boolean>();
  const pingInterval = setInterval(() => {
    const checkClients = (clients: Set<WebSocket>) => {
      clients.forEach((ws) => {
        if (aliveMap.get(ws) === false) {
          ws.terminate();
          return;
        }
        aliveMap.set(ws, false);
        try {
          ws.ping();
        } catch {
          // Ignore ping errors on closing socket
        }
      });
    };
    checkClients(wss.clients);
    checkClients(practiceWss.clients);
  }, 20000);

  wss.on('close', () => {
    clearInterval(pingInterval);
  });

  // Real-time interactive AI Voice Practice Coach powered by gemini-4-live
  practiceWss.on('connection', (clientWs: WebSocket) => {
    aliveMap.set(clientWs, true);
    clientWs.on('pong', () => {
      aliveMap.set(clientWs, true);
    });

    interface PracticeLiveSession {
      sendRealtimeInput: (input: { audio: { data: string; mimeType: string } }) => void;
      sendClientContent: (input: {
        turns: Array<{ role: string; parts: Array<{ text: string }> }>;
        turnComplete?: boolean;
      }) => void;
      close: () => void;
    }

    let liveSession: PracticeLiveSession | null = null;
    let closingIntentionally = false;

    const closePracticeSession = () => {
      closingIntentionally = true;
      const handle = liveSession;
      liveSession = null;
      if (handle) {
        try {
          handle.close();
        } catch {
          // Ignore close errors
        }
      }
    };

    const startPracticeSession = async (config: PracticeSessionConfig) => {
      closePracticeSession();
      closingIntentionally = false;

      if (!process.env.GEMINI_API_KEY) {
        sendPracticeJson(clientWs, {
          type: 'error',
          message: 'No se encontró GEMINI_API_KEY en el servidor. Configúrala en Secrets.',
        });
        return;
      }

      const safePair = normalizeLanguagePair(config.pair);
      const safeVoice = ['Zephyr', 'Kore', 'Puck', 'Charon'].includes(config.voiceName)
        ? config.voiceName
        : 'Zephyr';

      const normalizedConfig: PracticeSessionConfig = {
        pair: safePair,
        direction: config.direction || 'alternating',
        mode: config.mode === 'drills' ? 'drills' : 'scenario',
        scenarioTitle: (config.scenarioTitle || 'Consulta de Gastroenterología').slice(0, 120),
        scenarioPrompt: (
          config.scenarioPrompt ||
          'Dr. Dan introduces himself in gastroenterology and consults with a patient.'
        ).slice(0, 500),
        level: config.level || 'intermediate',
        voiceName: safeVoice as PracticeSessionConfig['voiceName'],
        totalTurns: Math.min(12, Math.max(3, Number(config.totalTurns) || 6)),
        appLocale: normalizeAppLocale(config.appLocale),
      };

      const systemInstruction = buildPracticeSystemInstruction(normalizedConfig);

      try {
        const session = (await liveAi.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: normalizedConfig.voiceName },
              },
            },
            systemInstruction,
          },
          callbacks: {
            onopen: () => {
              if (closingIntentionally || clientWs.readyState !== WebSocket.OPEN) return;
              sendPracticeJson(clientWs, { type: 'ready' });
            },
            onmessage: (message: LiveServerMessage) => {
              if (closingIntentionally || clientWs.readyState !== WebSocket.OPEN) return;
              const sc = message.serverContent as
                | {
                    inputTranscription?: { text?: string };
                    outputTranscription?: { text?: string };
                    modelTurn?: { parts?: Array<{ inlineData?: { data?: string } }> };
                    turnComplete?: boolean;
                    interrupted?: boolean;
                  }
                | undefined;

              if (!sc) return;

              if (sc.interrupted) {
                sendPracticeJson(clientWs, { type: 'interrupted' });
              }

              if (sc.inputTranscription?.text) {
                sendPracticeJson(clientWs, {
                  type: 'input_transcript',
                  text: sc.inputTranscription.text,
                });
              }

              if (sc.outputTranscription?.text) {
                sendPracticeJson(clientWs, {
                  type: 'output_transcript',
                  text: sc.outputTranscription.text,
                });
              }

              for (const part of sc.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendPracticeJson(clientWs, {
                    type: 'audio',
                    data: part.inlineData.data,
                  });
                }
              }

              if (sc.turnComplete) {
                sendPracticeJson(clientWs, { type: 'turn_complete' });
              }
            },
            onerror: (err: unknown) => {
              if (closingIntentionally || clientWs.readyState !== WebSocket.OPEN) return;
              console.warn('[ws/practice] live error:', err);
              sendPracticeJson(clientWs, {
                type: 'error',
                message: formatGeminiError(err),
                retryAfterSeconds: getGeminiRetryAfterSeconds(err),
              });
            },
            onclose: () => {
              liveSession = null;
              if (!closingIntentionally && clientWs.readyState === WebSocket.OPEN) {
                sendPracticeJson(clientWs, { type: 'closed' });
              }
            },
          },
        })) as unknown as PracticeLiveSession;

        if (closingIntentionally || clientWs.readyState !== WebSocket.OPEN) {
          try {
            session.close();
          } catch {
            // Ignore
          }
          return;
        }

        liveSession = session;

        // Kick off immediately so the AI speaks the opening scenario phrase without waiting
        const pMeta = getPairMeta(normalizedConfig.pair);
        const langAName = getLangMeta(pMeta.langA).englishName;
        const langBName = getLangMeta(pMeta.langB).englishName;
        const feedbackLangName = getAppLocaleEnglishName(
          normalizeAppLocale(normalizedConfig.appLocale)
        );
        const asksUserForTopic = /ask what scenario or topic/i.test(normalizedConfig.scenarioPrompt);
        const startKickoff = asksUserForTopic
          ? `Start the practice session now. Briefly greet the interpreter in ${feedbackLangName} and ask in ${feedbackLangName} which scenario they want to practice today, then pause and wait silently for their answer.`
          : normalizedConfig.direction === 'es-to-foreign'
            ? `Start the practice session now. Remember to give all coaching feedback in ${feedbackLangName}. Speak the very first practice line directly in ${langBName} (in character) for me to interpret into ${langAName}, then pause and wait silently for my voice.`
            : `Start the practice session now. Remember to give all coaching feedback in ${feedbackLangName}. Speak the very first practice line directly in ${langAName} (in character, introducing yourself naturally in the scenario) for me to interpret into ${langBName}, then pause and wait silently for my voice.`;

        session.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: startKickoff }] }],
          turnComplete: true,
        });
      } catch (err) {
        console.error('[ws/practice] connect failed:', err);
        sendPracticeJson(clientWs, {
          type: 'error',
          message: formatGeminiError(err),
          retryAfterSeconds: getGeminiRetryAfterSeconds(err),
        });
      }
    };

    let practiceAuthToken: string | null = null;
    let practiceSessionInfo: { userId: string; jti: string } | null = null;

    const practiceKicker: ActiveSessionKicker = {
      getSession: () => practiceSessionInfo,
      kick: (reason) => {
        closePracticeSession();
        practiceSessionInfo = null;
        practiceAuthToken = null;
        if (clientWs.readyState === WebSocket.OPEN) {
          sendPracticeJson(clientWs, { type: 'session_revoked', reason });
          setTimeout(() => {
            try {
              clientWs.close(4001, reason);
            } catch {
              // Ignore close errors
            }
          }, 80);
        }
      },
    };
    activeSessionKickers.add(practiceKicker);

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as PracticeClientWsMessage;
        if (msg.type === 'auth') {
          practiceAuthToken = typeof msg.token === 'string' ? msg.token : null;
          const verified = verifySessionTokenDetailed(practiceAuthToken);
          if (verified.ok) {
            practiceSessionInfo = { userId: verified.user.id, jti: verified.jti };
          } else {
            practiceSessionInfo = null;
            if (verified.reason === 'replaced') {
              sendPracticeJson(clientWs, {
                type: 'session_revoked',
                reason: 'signed_in_elsewhere',
              });
              setTimeout(() => {
                try {
                  clientWs.close(4001, 'signed_in_elsewhere');
                } catch {
                  // Ignore
                }
              }, 80);
            }
          }
          return;
        }
        const verified = verifySessionTokenDetailed(practiceAuthToken);
        if (!verified.ok) {
          if (verified.reason === 'replaced') {
            closePracticeSession();
            sendPracticeJson(clientWs, {
              type: 'session_revoked',
              reason: 'signed_in_elsewhere',
            });
            setTimeout(() => {
              try {
                clientWs.close(4001, 'signed_in_elsewhere');
              } catch {
                // Ignore
              }
            }, 80);
            return;
          }
          sendPracticeJson(clientWs, {
            type: 'error',
            message: 'Sesión no autenticada. Inicia sesión nuevamente.',
          });
          return;
        }
        const currentUser = verified.user;
        practiceSessionInfo = { userId: currentUser.id, jti: verified.jti };
        if (currentUser.role !== 'admin' && !currentUser.canUsePractice) {
          closePracticeSession();
          sendPracticeJson(clientWs, {
            type: 'error',
            message: 'No tienes permiso para usar Practice Mode. Solicita acceso al administrador.',
          });
          return;
        }
        if (msg.type === 'start') {
          void startPracticeSession(msg.config);
        } else if (msg.type === 'audio' && liveSession && !closingIntentionally) {
          try {
            liveSession.sendRealtimeInput({
              audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
            });
          } catch {
            // Ignore transient write errors
          }
        } else if (msg.type === 'prompt' && liveSession && !closingIntentionally) {
          try {
            liveSession.sendClientContent({
              turns: [{ role: 'user', parts: [{ text: msg.text.slice(0, 400) }] }],
              turnComplete: true,
            });
          } catch {
            // Ignore transient prompt errors
          }
        } else if (msg.type === 'stop') {
          closePracticeSession();
          sendPracticeJson(clientWs, { type: 'closed' });
        }
      } catch (err) {
        console.error('[ws/practice] invalid message:', err);
      }
    });

    clientWs.on('close', () => {
      activeSessionKickers.delete(practiceKicker);
      practiceSessionInfo = null;
      closePracticeSession();
    });
  });

  wss.on('connection', (clientWs: WebSocket) => {
    aliveMap.set(clientWs, true);
    clientWs.on('pong', () => {
      aliveMap.set(clientWs, true);
    });

    const initialGlobal = getGlobalEngineSettings();
    let pair: LanguagePair = 'en-es';
    let direction: TranslationDirection = 'auto';
    let engine: TranslationEngine = initialGlobal.translationEngine;
    let asrEngine: TranscriptionEngine = initialGlobal.transcriptionEngine;
    let useLiveContext = true;
    let glossary: GlossaryTerm[] = [];
    let contextTurns: LiveContextTurn[] = [];
    let contextBrief: { topic: string; summary: string; keyTerms: string[] } = {
      topic: '',
      summary: '',
      keyTerms: [],
    };
    let totalContextTurns = 0;
    let briefInFlight = false;
    let lastBriefTurnCount = 0;
    let fallbackNoticeSent = false;

    const channels: Record<AudioChannel, ChannelContext> = {
      screen: createChannelContext('screen'),
      mic: createChannelContext('mic'),
    };

    const emitContextUpdate = () => {
      const payload: LiveConversationContext = {
        topic: contextBrief.topic,
        summary: contextBrief.summary,
        keyTerms: contextBrief.keyTerms,
        turnCount: totalContextTurns,
      };
      sendJson(clientWs, { type: 'context_update', context: payload });
    };

    const resetConversationContext = () => {
      contextTurns = [];
      contextBrief = { topic: '', summary: '', keyTerms: [] };
      totalContextTurns = 0;
      lastBriefTurnCount = 0;
      emitContextUpdate();
    };

    const maybeRefreshBrief = (force = false) => {
      // Never spend hidden Gemini credits on background briefs when a 0-credit translation engine is selected
      const usesGeminiTranslation = engine === 'gemini-lite' || engine === 'gemini-flash';
      if (!useLiveContext || !usesGeminiTranslation || briefInFlight || !process.env.GEMINI_API_KEY) {
        return;
      }
      if (contextTurns.length < 3) return;
      const turnsSinceLast = totalContextTurns - lastBriefTurnCount;
      const shouldRun =
        force ||
        (lastBriefTurnCount === 0 && totalContextTurns >= 3) ||
        turnsSinceLast >= 6;
      if (!shouldRun) return;

      briefInFlight = true;
      const turnsSnap = contextTurns.slice(-14);
      const briefSnap = { ...contextBrief };
      const pairSnap = pair;
      const countAtStart = totalContextTurns;

      void distillConversationBrief(pairSnap, turnsSnap, briefSnap)
        .then((updated) => {
          briefInFlight = false;
          // Guard against context having been cleared while request was in flight
          if (totalContextTurns < countAtStart) return;
          contextBrief = updated;
          lastBriefTurnCount = countAtStart;
          emitContextUpdate();
        })
        .catch((err) => {
          briefInFlight = false;
          console.warn('[context-brief] background refresh skipped:', err);
        });
    };

    const clearCommitTimer = (ctx: ChannelContext) => {
      if (ctx.commitTimer) {
        clearTimeout(ctx.commitTimer);
        ctx.commitTimer = null;
      }
    };

    const clearPreviewTimer = (ctx: ChannelContext) => {
      if (ctx.previewTimer) {
        clearTimeout(ctx.previewTimer);
        ctx.previewTimer = null;
      }
    };

    const getFullUtteranceText = (ctx: ChannelContext): string => {
      const committed = ctx.committedAsrBuf.trim();
      const interim = ctx.interimAsrBuf.trim();
      if (!committed) return interim;
      if (!interim) return committed;
      return appendLiveChunk(committed, interim, true);
    };

    const resetUtterance = (ctx: ChannelContext) => {
      clearCommitTimer(ctx);
      clearPreviewTimer(ctx);
      ctx.entryId = makeEntryId(ctx.channel);
      ctx.entryStartedAt = formatTimestamp();
      ctx.committedAsrBuf = '';
      ctx.interimAsrBuf = '';
      ctx.lastPreviewAt = 0;
      ctx.lastPreviewTextLen = 0;
      ctx.previewInFlight = false;
      ctx.previewSeq += 1;
      ctx.previewTranslatedRaw = '';
      ctx.previewHasTranslation = false;
      ctx.lastStreamEmitAt = 0;
      ctx.previewForeign = '';
      ctx.previewSpanish = '';
      ctx.previewDetected = null;
      ctx.liveTranslateOutputBuf = '';
    };

    const emitInterimToClient = (ctx: ChannelContext) => {
      const fullText = getFullUtteranceText(ctx);
      if (!fullText || isPureNoiseFragment(fullText)) return;

      const langB = getSecondLang(pair);
      const detected =
        ctx.previewDetected ?? guessLanguageHeuristic(fullText, pair, direction);

      const foreignText =
        detected !== langB
          ? (ctx.previewTranslatedRaw === fullText && ctx.previewForeign ? ctx.previewForeign : fullText)
          : ctx.previewForeign || '';
      const spanishText =
        detected === langB
          ? (ctx.previewTranslatedRaw === fullText && ctx.previewSpanish ? ctx.previewSpanish : fullText)
          : ctx.previewSpanish || '';

      sendJson(clientWs, {
        type: 'interim',
        channel: ctx.channel,
        pair,
        entryId: ctx.entryId,
        rawText: fullText,
        detectedLanguage: detected,
        foreignText,
        spanish: spanishText,
        timestamp: ctx.entryStartedAt,
      });
    };

    const buildContextPacketFor = (channel: AudioChannel): TranslationContextPacket => {
      if (!useLiveContext) {
        return EMPTY_CONTEXT_PACKET;
      }
      const otherChannel: AudioChannel = channel === 'screen' ? 'mic' : 'screen';
      const otherLiveText = channels[otherChannel].active
        ? getFullUtteranceText(channels[otherChannel])
        : '';

      return {
        enabled: true,
        topic: contextBrief.topic,
        summary: contextBrief.summary,
        keyTerms: [...contextBrief.keyTerms],
        turns: contextTurns.slice(-8),
        currentChannel: channel,
        otherChannelLiveText:
          otherLiveText && !isPureNoiseFragment(otherLiveText) ? otherLiveText : undefined,
      };
    };

    const recordFinalizedTurn = (
      channel: AudioChannel,
      activePair: LanguagePair,
      entryId: string,
      fullText: string,
      timestamp: string,
      res: TranslationResult
    ) => {
      contextTurns = [
        ...contextTurns,
        {
          source: channel,
          detectedLanguage: res.detectedLanguage,
          foreignText: res.foreignText,
          spanish: res.spanish,
        },
      ].slice(-14);
      totalContextTurns += 1;
      emitContextUpdate();
      maybeRefreshBrief();

      sendJson(clientWs, {
        type: 'final',
        channel,
        pair: activePair,
        entryId,
        rawText: fullText,
        detectedLanguage: res.detectedLanguage,
        foreignText: res.foreignText,
        spanish: res.spanish,
        timestamp,
      });
    };

    const runLivePreview = (ctx: ChannelContext) => {
      clearPreviewTimer(ctx);
      const fullText = getFullUtteranceText(ctx);
      if (!fullText || isPureNoiseFragment(fullText)) return;
      if (ctx.previewInFlight || ctx.previewTranslatedRaw === fullText) return;

      const snapshotId = ctx.entryId;
      const mySeq = ++ctx.previewSeq;
      const activePair = pair;
      const activeDir = direction;
      const activeEngine = engine;
      const activeGlossary = getActiveApprovedGlossary();
      const contextSnap = buildContextPacketFor(ctx.channel);

      ctx.previewInFlight = true;
      ctx.lastPreviewAt = Date.now();
      ctx.lastPreviewTextLen = fullText.length;

      const isStale = () =>
        !ctx.active ||
        ctx.entryId !== snapshotId ||
        ctx.previewSeq !== mySeq ||
        clientWs.readyState !== WebSocket.OPEN;

      void translateTextPrecision(
        fullText,
        activePair,
        activeDir,
        activeGlossary,
        activeEngine,
        contextSnap,
        {
          compactContext: true,
          isPreview: true,
          isStale,
          onDelta: (partial) => {
            if (isStale()) return;
            ctx.previewDetected = partial.detectedLanguage;
            ctx.previewForeign = partial.foreignText;
            ctx.previewSpanish = partial.spanish;
            ctx.previewHasTranslation = Boolean(
              partial.detectedLanguage === 'es' ? partial.foreignText : partial.spanish
            );
            const now = Date.now();
            if (now - ctx.lastStreamEmitAt >= STREAM_EMIT_THROTTLE_MS) {
              ctx.lastStreamEmitAt = now;
              emitInterimToClient(ctx);
            }
          },
        }
      )
        .then((res) => {
          if (ctx.previewSeq === mySeq) {
            ctx.previewInFlight = false;
          }
          if (res.fallbackNotice && !fallbackNoticeSent) {
            fallbackNoticeSent = true;
            sendJson(clientWs, { type: 'notice', level: 'info', message: res.fallbackNotice });
          }
          if (isStale()) return;
          ctx.previewDetected = res.detectedLanguage;
          ctx.previewForeign = res.foreignText;
          ctx.previewSpanish = res.spanish;
          ctx.previewTranslatedRaw = fullText;
          ctx.previewHasTranslation = true;
          ctx.lastStreamEmitAt = Date.now();
          emitInterimToClient(ctx);

          // Trailing catch-up: if new speech arrived while streaming, translate it immediately
          const latestText = getFullUtteranceText(ctx);
          if (latestText && latestText !== fullText && !isPureNoiseFragment(latestText)) {
            scheduleLivePreview(ctx, false);
          }
        })
        .catch(() => {
          if (ctx.previewSeq === mySeq) {
            ctx.previewInFlight = false;
          }
        });
    };

    const scheduleLivePreview = (ctx: ChannelContext, isSentenceBoundary: boolean) => {
      const fullText = getFullUtteranceText(ctx);
      if (!fullText || isPureNoiseFragment(fullText)) return;
      if (ctx.previewTranslatedRaw === fullText) return;

      const now = Date.now();
      if (ctx.previewInFlight) {
        // Supersede a rare stalled upstream preview (>3s) so live translation never freezes
        if (now - ctx.lastPreviewAt < 3000) return;
        ctx.previewInFlight = false;
      }
      const minInterval = PREVIEW_STREAM_INTERVAL_MS;
      const elapsed = ctx.lastPreviewAt > 0 ? now - ctx.lastPreviewAt : minInterval;
      const charsGrown = fullText.length - ctx.lastPreviewTextLen;
      const endsWithPunct = /[.!?]$/.test(fullText);

      // Fire immediately on ASR final chunk, sentence punctuation, or periodic continuous speech milestone
      if (
        (isSentenceBoundary || endsWithPunct || (ctx.lastPreviewAt === 0 && fullText.length >= 10)) &&
        elapsed >= 120
      ) {
        runLivePreview(ctx);
        return;
      }

      if (elapsed >= minInterval && charsGrown >= 6) {
        runLivePreview(ctx);
        return;
      }

      // Ultra-fast 160ms trailing debounce so even 1-2 word phrases translate right away
      clearPreviewTimer(ctx);
      const waitMs = Math.max(PREVIEW_DEBOUNCE_MS, minInterval - elapsed);
      ctx.previewTimer = setTimeout(() => {
        ctx.previewTimer = null;
        runLivePreview(ctx);
      }, waitMs);
    };

    const commitCurrentUtterance = (ctx: ChannelContext) => {
      clearCommitTimer(ctx);
      clearPreviewTimer(ctx);

      const fullText = getFullUtteranceText(ctx);
      const entryId = ctx.entryId;
      const timestamp = ctx.entryStartedAt || formatTimestamp();
      const activePair = pair;
      const activeDir = direction;
      const activeEngine = engine;
      const activeGlossary = getActiveApprovedGlossary();
      const contextSnap = buildContextPacketFor(ctx.channel);
      const cachedForeign = ctx.previewForeign;
      const cachedSpanish = ctx.previewSpanish;
      const cachedDetected = ctx.previewDetected;
      const previewMatchesExact =
        activeEngine !== 'gemini-flash' &&
        activeEngine !== 'gemini-lite' &&
        ctx.previewHasTranslation &&
        ctx.previewTranslatedRaw === fullText &&
        Boolean(cachedDetected) &&
        Boolean(cachedForeign) &&
        Boolean(cachedSpanish);

      resetUtterance(ctx);

      if (!fullText || fullText.length < 2 || isPureNoiseFragment(fullText)) {
        return;
      }

      // 0ms ZERO-REDUNDANCY FAST PATH: live translation already completed for this exact utterance
      // (strictly 0 Gemini credits when using Google Translate / MyMemory)
      if (previewMatchesExact && cachedDetected) {
        const instantRes: TranslationResult = {
          detectedLanguage: cachedDetected,
          foreignText: cachedForeign,
          spanish: cachedSpanish,
          engineUsed: activeEngine,
        };
        recordFinalizedTurn(ctx.channel, activePair, entryId, fullText, timestamp, instantRes);
        return;
      }

      const guessed = cachedDetected ?? guessLanguageHeuristic(fullText, activePair, activeDir);
      const activeLangB = getSecondLang(activePair);
      sendJson(clientWs, {
        type: 'final_pending',
        channel: ctx.channel,
        pair: activePair,
        entryId,
        rawText: fullText,
        detectedLanguage: guessed,
        foreignText: guessed !== activeLangB ? fullText : cachedForeign || '',
        spanish: guessed === activeLangB ? fullText : cachedSpanish || '',
        timestamp,
      });

      let lastFinalEmitAt = 0;

      void translateTextPrecision(
        fullText,
        activePair,
        activeDir,
        activeGlossary,
        activeEngine,
        contextSnap,
        {
          compactContext: false,
          isPreview: false,
          onDelta: (partial) => {
            const now = Date.now();
            if (now - lastFinalEmitAt < STREAM_EMIT_THROTTLE_MS) return;
            lastFinalEmitAt = now;
            sendJson(clientWs, {
              type: 'final_pending',
              channel: ctx.channel,
              pair: activePair,
              entryId,
              rawText: fullText,
              detectedLanguage: partial.detectedLanguage,
              foreignText: partial.foreignText,
              spanish: partial.spanish,
              timestamp,
            });
          },
        }
      )
        .then((res) => {
          if (res.fallbackNotice && !fallbackNoticeSent) {
            fallbackNoticeSent = true;
            sendJson(clientWs, { type: 'notice', level: 'info', message: res.fallbackNotice });
          }
          recordFinalizedTurn(ctx.channel, activePair, entryId, fullText, timestamp, res);
        })
        .catch((err) => {
          console.warn(`[translate][${ctx.channel}] precision finalize failed:`, err);
          sendJson(clientWs, {
            type: 'notice',
            level: 'warning',
            message: formatGeminiError(err),
            retryAfterSeconds: getGeminiRetryAfterSeconds(err),
          });
          sendJson(clientWs, {
            type: 'final',
            channel: ctx.channel,
            pair: activePair,
            entryId,
            rawText: fullText,
            detectedLanguage: guessed,
            foreignText: cachedForeign || fullText,
            spanish: cachedSpanish || fullText,
            timestamp,
            translationFailed: true,
          });
        });
    };

    const scheduleCommit = (ctx: ChannelContext, delayMs: number) => {
      clearCommitTimer(ctx);
      ctx.commitTimer = setTimeout(() => {
        commitCurrentUtterance(ctx);
      }, delayMs);
    };

    const clearVadFlushTimer = (ctx: ChannelContext) => {
      if (ctx.vadFlushTimer) {
        clearTimeout(ctx.vadFlushTimer);
        ctx.vadFlushTimer = null;
      }
    };

    const resetVadBuffer = (ctx: ChannelContext) => {
      clearVadFlushTimer(ctx);
      ctx.vadChunks = [];
      ctx.vadTotalBytes = 0;
      ctx.vadHasSpeech = false;
      ctx.vadLastSpeechAt = 0;
      ctx.vadSpeechStartedAt = 0;
    };

    const flushVadBufferToPrecisionAsr = (ctx: ChannelContext) => {
      clearVadFlushTimer(ctx);
      if (ctx.vadChunks.length === 0 || !ctx.vadHasSpeech) {
        resetVadBuffer(ctx);
        return;
      }
      const minBytes = 16000 * 2 * 0.55; // at least 550ms of 16kHz 16-bit audio to avoid wasting RPM on clicks/coughs
      if (ctx.vadTotalBytes < minBytes) {
        resetVadBuffer(ctx);
        return;
      }

      const chunksToTranscribe = ctx.vadChunks;
      resetVadBuffer(ctx);

      const wavBuffer = encodePcm16ToWav(chunksToTranscribe, 16000);
      const activePair = pair;
      const activeDir = direction;
      const langAName = getForeignName(activePair);
      const langBName = getSecondName(activePair);
      const langHint = isAToBDirection(activePair, activeDir)
        ? langAName
        : isBToADirection(activePair, activeDir)
          ? langBName
          : `${langAName} or ${langBName}`;

      ctx.vadInFlight = true;
      void audioAi.interactions
        .create({
          model: 'gemini-3.5-transcribe',
          store: false,
          input: [
            {
              type: 'audio',
              data: wavBuffer.toString('base64'),
              mime_type: 'audio/wav',
            },
            {
              type: 'text',
              text: `Transcribe this spoken ${langHint} audio verbatim with natural punctuation. Pay special attention to spoken numbers, dates (such as dates of birth like 21/05/2003 or May 21, 2003), phone numbers, addresses, policy or ID numbers, and currency amounts: transcribe every digit accurately using clear numerals (0-9) without omitting, merging, or altering any digit. Return ONLY the exact spoken words with no commentary. If there is only silence or background noise, return an empty string.`,
            },
          ],
        })
        .then((interaction) => {
          ctx.vadInFlight = false;
          if (!ctx.active || ctx.closingIntentionally || clientWs.readyState !== WebSocket.OPEN) {
            return;
          }
          const rawText = (interaction.output_text ?? '').trim();
          if (!rawText || containsUnsupportedScript(rawText) || isPureNoiseFragment(rawText)) {
            return;
          }
          if (!ctx.committedAsrBuf) {
            ctx.entryStartedAt = formatTimestamp();
          }
          ctx.committedAsrBuf = appendLiveChunk(ctx.committedAsrBuf, rawText, true);
          ctx.interimAsrBuf = '';
          emitInterimToClient(ctx);
          scheduleLivePreview(ctx, true);
          scheduleCommit(ctx, 1800);
        })
        .catch((err) => {
          ctx.vadInFlight = false;
          if (!ctx.active || ctx.closingIntentionally || clientWs.readyState !== WebSocket.OPEN) {
            return;
          }
          console.warn(`[precision-asr][${ctx.channel}] transcribe failed:`, err);
          const retryAfterSeconds = getGeminiRetryAfterSeconds(err);
          if (retryAfterSeconds) {
            // Automatically pivot this active channel to streaming Gemini Live Transcribe (1 persistent session)
            // so captions continue smoothly instead of spamming quota errors on every phrase!
            if (!ctx.precisionLiveFallback) {
              ctx.precisionLiveFallback = true;
              const authedUser = verifySessionToken(wsAuthToken);
              const canSeeAsr = Boolean(
                authedUser && (authedUser.role === 'admin' || authedUser.canChangeAsrEngine)
              );
              sendJson(clientWs, {
                type: 'notice',
                level: 'info',
                message: canSeeAsr
                  ? 'Audio Precisión alcanzó el límite de llamadas por minuto. Se activó Gemini Live Transcribe automáticamente para continuar sin cortar subtítulos.'
                  : 'Se optimizó automáticamente la transcripción en vivo para mantener los subtítulos continuos.',
              });
              connectAsrSession(ctx);
            } else {
              sendJson(clientWs, {
                type: 'notice',
                level: 'warning',
                message: formatGeminiError(err),
                retryAfterSeconds,
              });
            }
          }
        });
    };

    const closeAsrSession = (ctx: ChannelContext) => {
      ctx.closingIntentionally = true;
      clearPreviewTimer(ctx);
      resetVadBuffer(ctx);
      ctx.liveTranslateOutputBuf = '';
      if (ctx.reconnectTimer) {
        clearTimeout(ctx.reconnectTimer);
        ctx.reconnectTimer = null;
      }
      const handle = ctx.session;
      ctx.session = null;
      if (handle) {
        try {
          handle.close();
        } catch {
          // Ignore close errors
        }
      }
    };

    const connectAsrSession = (ctx: ChannelContext) => {
      if (!ctx.active || clientWs.readyState !== WebSocket.OPEN) {
        return;
      }

      closeAsrSession(ctx);
      ctx.closingIntentionally = false;

      // Mode A: Phrase-level Precision ASR (gemini-3.5-transcribe via audioAi + server RMS VAD)
      if (asrEngine === 'gemini-precision-asr' && !ctx.precisionLiveFallback) {
        ctx.reconnectAttempts = 0;
        if (!ctx.readySent) {
          ctx.readySent = true;
          sendJson(clientWs, { type: 'channel_ready', channel: ctx.channel });
        }
        return;
      }

      // Mode B: Google Gemini Live Direct Translation (gemini-4-live-translate)
      if (asrEngine === 'gemini-live-translate') {
        const targetLang = resolveLiveTranslateTargetLang(pair, direction, ctx.channel);
        ctx.liveTranslateTargetLang = targetLang;
        ctx.liveTranslateOutputBuf = '';
        const glossaryBlock = buildCompactGlossaryBlock(getActiveApprovedGlossary());
        const liveTranslateInstruction = [
          'Always use formal Spanish "usted" (usted, su, sus, le, se, formal verbs) whenever translating "you / your" into Spanish. Never use informal "tú" or "vos".',
          glossaryBlock,
        ]
          .filter(Boolean)
          .join('\n');

        const sessionPromise = liveAi.live.connect({
          model: 'gemini-4-live-translate',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            translationConfig: {
              targetLanguageCode: targetLang,
              echoTargetLanguage: false,
            },
            systemInstruction: liveTranslateInstruction,
          },
          callbacks: {
            onopen: () => {
              if (!ctx.active || ctx.closingIntentionally) return;
              ctx.reconnectAttempts = 0;
              if (!ctx.readySent) {
                ctx.readySent = true;
                sendJson(clientWs, { type: 'channel_ready', channel: ctx.channel });
              }
            },
            onmessage: (message: LiveServerMessage) => {
              if (!ctx.active || ctx.closingIntentionally) return;
              const content = message.serverContent as
                | {
                    inputTranscription?: { text?: string };
                    outputTranscription?: { text?: string };
                  }
                | undefined;
              if (!content) return;

              let updated = false;
              const inText = content.inputTranscription?.text?.trim();
              const outText = content.outputTranscription?.text?.trim();

              if (inText && !containsUnsupportedScript(inText) && !isPureNoiseFragment(inText)) {
                if (!ctx.committedAsrBuf) {
                  ctx.entryStartedAt = formatTimestamp();
                }
                ctx.committedAsrBuf = appendLiveChunk(ctx.committedAsrBuf, inText, true);
                updated = true;
              }

              if (outText && !containsUnsupportedScript(outText) && !isPureNoiseFragment(outText)) {
                ctx.liveTranslateOutputBuf = appendLiveChunk(
                  ctx.liveTranslateOutputBuf,
                  outText,
                  true
                );
                updated = true;
              }

              if (updated) {
                const fullInput = getFullUtteranceText(ctx);
                const fullOutput = ctx.liveTranslateOutputBuf.trim();
                const langA = getForeignLang(pair);
                const langB = getSecondLang(pair);
                if (fullOutput && fullInput) {
                  const detected: DetectedLanguage =
                    ctx.liveTranslateTargetLang === langB ? langA : langB;
                  const normalizedOutput =
                    ctx.liveTranslateTargetLang === 'es'
                      ? applyFormalUstedSpanish(fullOutput)
                      : fullOutput;
                  ctx.previewDetected = detected;
                  ctx.previewForeign = detected === langB ? normalizedOutput : fullInput;
                  ctx.previewSpanish = detected === langB ? fullInput : normalizedOutput;
                  ctx.previewTranslatedRaw = fullInput;
                  ctx.previewHasTranslation = true;
                } else {
                  // Speaker spoke target language (echoTargetLanguage: false) -> preview with fast translator
                  scheduleLivePreview(ctx, true);
                }
                emitInterimToClient(ctx);
                scheduleCommit(ctx, STATEMENT_SILENCE_MS);
              }
            },
            onerror: (err: unknown) => {
              if (ctx.closingIntentionally || !ctx.active) return;
              console.warn(`[live-translate][${ctx.channel}] transient error:`, err);
            },
            onclose: () => {
              ctx.session = null;
              if (
                ctx.closingIntentionally ||
                !ctx.active ||
                clientWs.readyState !== WebSocket.OPEN
              ) {
                return;
              }
              if (getFullUtteranceText(ctx)) {
                commitCurrentUtterance(ctx);
              }
              ctx.reconnectAttempts += 1;
              if (ctx.reconnectAttempts > 8) {
                const authedUser = verifySessionToken(wsAuthToken);
                const canSeeAsr = Boolean(
                  authedUser && (authedUser.role === 'admin' || authedUser.canChangeAsrEngine)
                );
                sendJson(clientWs, {
                  type: 'notice',
                  level: 'warning',
                  message: canSeeAsr
                    ? 'Gemini Live Directo se interrumpió repetidamente. Intenta reiniciar la fuente de audio.'
                    : 'La transcripción en vivo se interrumpió repetidamente. Intenta reiniciar la fuente de audio.',
                });
                return;
              }
              const backoffMs = Math.min(3000, 250 * ctx.reconnectAttempts);
              ctx.reconnectTimer = setTimeout(() => {
                if (ctx.active && clientWs.readyState === WebSocket.OPEN) {
                  connectAsrSession(ctx);
                }
              }, backoffMs);
            },
          },
        }) as unknown as Promise<LiveSessionHandle>;

        void sessionPromise
          .then((resolved) => {
            if (!ctx.active || ctx.closingIntentionally) {
              try {
                resolved.close();
              } catch {
                // Ignore
              }
              return;
            }
            ctx.session = resolved;
            if (!ctx.readySent) {
              ctx.readySent = true;
              sendJson(clientWs, { type: 'channel_ready', channel: ctx.channel });
            }
          })
          .catch((err) => {
            if (ctx.closingIntentionally || !ctx.active) return;
            console.error(`[live-translate][${ctx.channel}] connect failed:`, err);
            ctx.active = false;
            ctx.session = null;
            sendJson(clientWs, {
              type: 'channel_error',
              channel: ctx.channel,
              message: formatGeminiError(err),
              retryAfterSeconds: getGeminiRetryAfterSeconds(err),
            });
          });
        return;
      }

      // Mode C (Default & Recommended): Streaming Live ASR (gemini-3.5-transcribe-live)
      const languageCodes = getAsrLanguageCodes(pair, direction);

      const sessionPromise = liveAi.live.connect({
        model: 'gemini-3.5-transcribe-live',
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes,
          },
        },
        callbacks: {
          onopen: () => {
            if (!ctx.active || ctx.closingIntentionally) return;
            ctx.reconnectAttempts = 0;
            if (!ctx.readySent) {
              ctx.readySent = true;
              sendJson(clientWs, { type: 'channel_ready', channel: ctx.channel });
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (!ctx.active || ctx.closingIntentionally) return;
            const content = message.serverContent as
              | {
                  interimInputTranscription?: { text?: string };
                  inputTranscription?: { text?: string };
                }
              | undefined;

            if (!content) return;

            const rawInterim = content.interimInputTranscription?.text;
            const rawFinal = content.inputTranscription?.text;

            let updated = false;
            let gotFinalChunk = false;

            if (rawInterim !== undefined) {
              const cleaned = rawInterim.trim();
              if (cleaned && !containsUnsupportedScript(cleaned)) {
                if (!ctx.committedAsrBuf && !ctx.interimAsrBuf) {
                  ctx.entryStartedAt = formatTimestamp();
                }
                ctx.interimAsrBuf = cleaned;
                updated = true;
              }
            }

            if (rawFinal !== undefined) {
              const cleaned = rawFinal.trim();
              if (cleaned && !containsUnsupportedScript(cleaned) && !isPureNoiseFragment(cleaned)) {
                if (!ctx.committedAsrBuf) {
                  ctx.entryStartedAt = formatTimestamp();
                }
                ctx.committedAsrBuf = appendLiveChunk(ctx.committedAsrBuf, cleaned, true);
                ctx.interimAsrBuf = '';
                updated = true;
                gotFinalChunk = true;
              }
            }

            if (updated) {
              emitInterimToClient(ctx);
              scheduleLivePreview(ctx, gotFinalChunk);
              scheduleCommit(ctx, STATEMENT_SILENCE_MS);
            }
          },
          onerror: (err: unknown) => {
            if (ctx.closingIntentionally || !ctx.active) return;
            console.warn(`[transcribe-live][${ctx.channel}] transient error:`, err);
          },
          onclose: () => {
            ctx.session = null;
            if (ctx.closingIntentionally || !ctx.active || clientWs.readyState !== WebSocket.OPEN) {
              return;
            }

            if (getFullUtteranceText(ctx)) {
              commitCurrentUtterance(ctx);
            }

            ctx.reconnectAttempts += 1;
            if (ctx.reconnectAttempts > 8) {
              sendJson(clientWs, {
                type: 'notice',
                level: 'warning',
                message:
                  'La transcripción en vivo se interrumpió repetidamente. Intenta reiniciar la fuente de audio.',
              });
              return;
            }

            const backoffMs = Math.min(3000, 250 * ctx.reconnectAttempts);
            ctx.reconnectTimer = setTimeout(() => {
              if (ctx.active && clientWs.readyState === WebSocket.OPEN) {
                connectAsrSession(ctx);
              }
            }, backoffMs);
          },
        },
      }) as unknown as Promise<LiveSessionHandle>;

      void sessionPromise
        .then((resolved) => {
          if (!ctx.active || ctx.closingIntentionally) {
            try {
              resolved.close();
            } catch {
              // Ignore
            }
            return;
          }
          ctx.session = resolved;
          if (!ctx.readySent) {
            ctx.readySent = true;
            sendJson(clientWs, { type: 'channel_ready', channel: ctx.channel });
          }
        })
        .catch((err) => {
          if (ctx.closingIntentionally || !ctx.active) return;
          console.error(`[transcribe-live][${ctx.channel}] connect failed:`, err);
          ctx.active = false;
          ctx.session = null;
          sendJson(clientWs, {
            type: 'channel_error',
            channel: ctx.channel,
            message: formatGeminiError(err),
            retryAfterSeconds: getGeminiRetryAfterSeconds(err),
          });
        });
    };

    const stopChannel = (channel: AudioChannel, notifyClient = true) => {
      const ctx = channels[channel];
      const wasActive = ctx.active;
      ctx.active = false;
      ctx.readySent = false;
      commitCurrentUtterance(ctx);
      closeAsrSession(ctx);

      if (notifyClient && wasActive) {
        sendJson(clientWs, { type: 'channel_stopped', channel });
      }
    };

    const startChannel = (channel: AudioChannel) => {
      const ctx = channels[channel];
      if (!process.env.GEMINI_API_KEY) {
        sendJson(clientWs, {
          type: 'channel_error',
          channel,
          message: 'No se encontró GEMINI_API_KEY en el servidor. Configúrala en Secrets.',
        });
        return;
      }

      if (ctx.active) {
        sendJson(clientWs, { type: 'channel_ready', channel });
        return;
      }

      ctx.active = true;
      ctx.readySent = false;
      ctx.precisionLiveFallback = false;
      resetUtterance(ctx);
      connectAsrSession(ctx);
    };

    const reconfigureActiveChannels = () => {
      for (const ch of ['screen', 'mic'] as AudioChannel[]) {
        const ctx = channels[ch];
        ctx.precisionLiveFallback = false;
        if (!ctx.active) continue;
        commitCurrentUtterance(ctx);
        connectAsrSession(ctx);
      }
    };

    let lastAsrSignature = '';
    let wsAuthToken: string | null = null;
    let wsPresenceUserId: string | null = null;
    let wsSessionInfo: { userId: string; jti: string } | null = null;

    const releaseWsPresence = (preserveHttpHeartbeat = false) => {
      if (!wsPresenceUserId) return;
      const uid = wsPresenceUserId;
      wsPresenceUserId = null;
      const nextCount = Math.max(0, (onlineWsCounts.get(uid) ?? 1) - 1);
      if (nextCount <= 0) {
        onlineWsCounts.delete(uid);
        if (!preserveHttpHeartbeat) {
          recentHttpHeartbeat.delete(uid);
        }
      } else {
        onlineWsCounts.set(uid, nextCount);
      }
      broadcastPresence();
    };

    const wsKicker: ActiveSessionKicker = {
      getSession: () => wsSessionInfo,
      kick: (reason) => {
        wsSessionInfo = null;
        wsAuthToken = null;
        stopChannel('screen', false);
        stopChannel('mic', false);
        // Preserve recentHttpHeartbeat when replaced by a newer device login so the user stays marked online
        releaseWsPresence(reason === 'signed_in_elsewhere');
        if (clientWs.readyState === WebSocket.OPEN) {
          sendJson(clientWs, { type: 'session_revoked', reason });
          setTimeout(() => {
            try {
              clientWs.close(4001, reason);
            } catch {
              // Ignore close errors
            }
          }, 80);
        }
      },
    };
    activeSessionKickers.add(wsKicker);

    const handleGlobalEnginesBroadcast = (settings: GlobalEngineSettings) => {
      if (clientWs.readyState !== WebSocket.OPEN) return;
      const authedUser = verifySessionToken(wsAuthToken);
      if (!authedUser) return;

      // Always notify connected client so UI and active session switch immediately to Admin's new engines
      sendJson(clientWs, { type: 'global_engines_updated', settings });

      const nextEngine = settings.translationEngine;
      const nextAsrEngine = settings.transcriptionEngine;
      const asrChanged = nextAsrEngine !== asrEngine;
      if (nextEngine !== engine) {
        fallbackNoticeSent = false;
      }
      engine = nextEngine;
      asrEngine = nextAsrEngine;
      lastAsrSignature = `${pair}:${direction}:${asrEngine}`;
      if (asrChanged) {
        reconfigureActiveChannels();
      }
    };
    activeEngineListeners.add(handleGlobalEnginesBroadcast);

    const handleUserUpdateBroadcast = (updatedUser: AppUser) => {
      if (clientWs.readyState !== WebSocket.OPEN) return;
      const authedUser = verifySessionToken(wsAuthToken);
      if (!authedUser) return;
      if (authedUser.id !== updatedUser.id) return;
      sendJson(clientWs, { type: 'user_updated', user: updatedUser });
    };
    activeUserListeners.add(handleUserUpdateBroadcast);

    const handlePresenceBroadcast = (onlineUserIds: string[]) => {
      if (clientWs.readyState !== WebSocket.OPEN) return;
      const authedUser = verifySessionToken(wsAuthToken);
      if (!authedUser || authedUser.role !== 'admin') return;
      sendJson(clientWs, { type: 'presence_updated', onlineUserIds });
    };
    activePresenceListeners.add(handlePresenceBroadcast);

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as ClientWsMessage;
        if (msg.type === 'auth') {
          wsAuthToken = typeof msg.token === 'string' ? msg.token : null;
          const verified = verifySessionTokenDetailed(wsAuthToken);
          if (verified.ok) {
            const authed = verified.user;
            wsSessionInfo = { userId: authed.id, jti: verified.jti };
            if (wsPresenceUserId !== authed.id) {
              releaseWsPresence();
              wsPresenceUserId = authed.id;
              onlineWsCounts.set(authed.id, (onlineWsCounts.get(authed.id) ?? 0) + 1);
            }
            lastSeenAtByUser.set(authed.id, new Date().toISOString());
            broadcastPresence();
            sendJson(clientWs, {
              type: 'global_engines_updated',
              settings: getGlobalEngineSettings(),
            });
            sendJson(clientWs, {
              type: 'user_updated',
              user: authed,
            });
            if (authed.role === 'admin') {
              sendJson(clientWs, {
                type: 'presence_updated',
                onlineUserIds: getOnlineUserIds(),
              });
            }
          } else {
            wsSessionInfo = null;
            releaseWsPresence(verified.reason === 'replaced');
            if (verified.reason === 'replaced') {
              sendJson(clientWs, {
                type: 'session_revoked',
                reason: 'signed_in_elsewhere',
              });
              setTimeout(() => {
                try {
                  clientWs.close(4001, 'signed_in_elsewhere');
                } catch {
                  // Ignore
                }
              }, 80);
            }
          }
          return;
        }
        const verified = verifySessionTokenDetailed(wsAuthToken);
        if (!verified.ok) {
          if (verified.reason === 'replaced') {
            wsKicker.kick('signed_in_elsewhere');
            return;
          }
          if (msg.type === 'start_channel') {
            sendJson(clientWs, {
              type: 'channel_error',
              channel: msg.channel,
              message: 'Sesión no autenticada. Inicia sesión nuevamente.',
            });
          }
          return;
        }
        const currentUser = verified.user;
        wsSessionInfo = { userId: currentUser.id, jti: verified.jti };
        if (msg.type === 'config') {
          const globalEngines = getGlobalEngineSettings();
          const nextPair = normalizeLanguagePair(msg.pair);
          const nextDirection = msg.direction;
          // Enforce server-side translation & transcription engine permissions independently
          const canSelectTranslation =
            currentUser.role === 'admin' || currentUser.canChangeTranslationEngine;
          const nextEngine = canSelectTranslation
            ? normalizeEngine(msg.engine)
            : globalEngines.translationEngine;

          const canSelectAsr =
            currentUser.role === 'admin' || currentUser.canChangeAsrEngine;
          const nextAsrEngine: TranscriptionEngine = canSelectAsr
            ? normalizeTranscriptionEngine(msg.asrEngine)
            : globalEngines.transcriptionEngine;
          const nextUseLiveContext = msg.useLiveContext !== false;
          const nextGlossary = getActiveApprovedGlossary();

          if (nextEngine !== engine) {
            fallbackNoticeSent = false;
          }

          const nextAsrSig = `${nextPair}:${nextDirection}:${nextAsrEngine}`;
          const asrChanged = lastAsrSignature !== '' && nextAsrSig !== lastAsrSignature;
          const contextReEnabled = !useLiveContext && nextUseLiveContext;
          pair = nextPair;
          direction = nextDirection;
          engine = nextEngine;
          asrEngine = nextAsrEngine;
          useLiveContext = nextUseLiveContext;
          glossary = nextGlossary;
          lastAsrSignature = nextAsrSig;

          if (contextReEnabled && contextTurns.length >= 2 && !contextBrief.topic) {
            maybeRefreshBrief(true);
          }

          // Reconnect live ASR when language pair, direction, or transcription engine changes
          if (asrChanged) {
            reconfigureActiveChannels();
          }
        } else if (msg.type === 'sync_context') {
          const synced = Array.isArray(msg.turns)
            ? msg.turns
                .filter(
                  (t): t is LiveContextTurn =>
                    Boolean(t) &&
                    (t.source === 'screen' || t.source === 'mic') &&
                    typeof t.foreignText === 'string' &&
                    typeof t.spanish === 'string'
                )
                .slice(-14)
            : [];
          if (synced.length > 0 && contextTurns.length === 0) {
            contextTurns = synced;
            totalContextTurns = synced.length;
            emitContextUpdate();
            maybeRefreshBrief(true);
          }
        } else if (msg.type === 'record_turn') {
          const turn = msg.turn;
          if (
            turn &&
            (turn.source === 'screen' || turn.source === 'mic') &&
            typeof turn.foreignText === 'string' &&
            typeof turn.spanish === 'string' &&
            (turn.foreignText.trim() || turn.spanish.trim())
          ) {
            contextTurns = [...contextTurns, turn].slice(-14);
            totalContextTurns += 1;
            emitContextUpdate();
            maybeRefreshBrief();
          }
        } else if (msg.type === 'clear_context') {
          resetConversationContext();
        } else if (msg.type === 'start_channel') {
          startChannel(msg.channel);
        } else if (msg.type === 'stop_channel') {
          stopChannel(msg.channel, true);
        } else if (msg.type === 'audio') {
          const ctx = channels[msg.channel];
          if (!ctx.active || ctx.closingIntentionally) return;

          if (asrEngine === 'gemini-precision-asr' && !ctx.precisionLiveFallback) {
            const pcmBuf = Buffer.from(msg.data, 'base64');
            if (pcmBuf.length === 0) return;
            const rms = computePcm16Rms(pcmBuf);
            const now = Date.now();
            const isSpeech = rms >= 0.011;

            if (isSpeech) {
              if (!ctx.vadHasSpeech) {
                ctx.vadHasSpeech = true;
                ctx.vadSpeechStartedAt = now;
              }
              ctx.vadLastSpeechAt = now;
              clearVadFlushTimer(ctx);
            }

            // Keep small pre-roll (~0.4s) before speech starts, and full audio once speech begins
            if (ctx.vadHasSpeech) {
              ctx.vadChunks.push(pcmBuf);
              ctx.vadTotalBytes += pcmBuf.length;

              const speechDurationMs = now - ctx.vadSpeechStartedAt;
              const silenceMs = now - ctx.vadLastSpeechAt;

              if (speechDurationMs >= 14000 || ctx.vadTotalBytes >= 16000 * 2 * 15) {
                flushVadBufferToPrecisionAsr(ctx);
              } else if (!isSpeech && silenceMs >= 1500) {
                flushVadBufferToPrecisionAsr(ctx);
              } else if (!isSpeech && !ctx.vadFlushTimer) {
                ctx.vadFlushTimer = setTimeout(() => {
                  ctx.vadFlushTimer = null;
                  if (ctx.active && ctx.vadHasSpeech) {
                    flushVadBufferToPrecisionAsr(ctx);
                  }
                }, 1550);
              }
            } else {
              // Rolling 400ms pre-roll buffer so initial consonants are never clipped
              ctx.vadChunks.push(pcmBuf);
              ctx.vadTotalBytes += pcmBuf.length;
              const maxPreRoll = 16000 * 2 * 0.4;
              while (ctx.vadTotalBytes > maxPreRoll && ctx.vadChunks.length > 1) {
                const dropped = ctx.vadChunks.shift();
                if (dropped) ctx.vadTotalBytes -= dropped.length;
              }
            }
            return;
          }

          if (!ctx.session) return;
          try {
            ctx.session.sendRealtimeInput({
              audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
            });
          } catch {
            // Transient send errors handled by onclose auto-reconnect
          }
        }
      } catch (err) {
        console.error('[ws] invalid message:', err);
      }
    });

    clientWs.on('close', () => {
      activeSessionKickers.delete(wsKicker);
      wsSessionInfo = null;
      activeEngineListeners.delete(handleGlobalEnginesBroadcast);
      activeUserListeners.delete(handleUserUpdateBroadcast);
      activePresenceListeners.delete(handlePresenceBroadcast);
      releaseWsPresence();
      stopChannel('screen', false);
      stopChannel('mic', false);
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Pro Terp server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
