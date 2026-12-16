import {
  KrispVTSDK,
  LogLevel,
  VOCABULARY_WORD_MAX_LENGTH,
  VOCABULARY_WORD_MIN_LENGTH,
  VOCABULARY_WORD_PATTERN,
  VtErrorType,
  isAudioFormatSupported,
  type IErrorPayload,
  type IVtTextEvent,
} from '@krisp.ai/krisp-vt-sdk';
import type {
  AudioChannel,
  DetectedLanguage,
  GlossaryTerm,
  LanguagePair,
  TranslationDirection,
} from '../types';
import { authFetch } from './authClient';

export interface KrispSessionTokenResult {
  configured: boolean;
  sessionKey?: string;
  expiresAt?: string | null;
  error?: string;
}

let cachedToken: { sessionKey: string; expiresAtMs: number } | null = null;

export async function fetchKrispSessionToken(forceRefresh = false): Promise<KrispSessionTokenResult> {
  if (!forceRefresh && cachedToken && Date.now() < cachedToken.expiresAtMs - 30_000) {
    return {
      configured: true,
      sessionKey: cachedToken.sessionKey,
      expiresAt: new Date(cachedToken.expiresAtMs).toISOString(),
    };
  }

  try {
    const res = await authFetch('/api/krisp/session', {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
    const data = (await res.json().catch(() => ({}))) as KrispSessionTokenResult;

    if (data.sessionKey) {
      const parsedExpiry = data.expiresAt ? Date.parse(data.expiresAt) : NaN;
      const expiresAtMs = Number.isFinite(parsedExpiry) ? parsedExpiry : Date.now() + 240_000;
      cachedToken = { sessionKey: data.sessionKey, expiresAtMs };
      return data;
    }

    cachedToken = null;
    return {
      configured: Boolean(data.configured),
      error:
        data.error ||
        'Para usar Krisp Voice, configura KRISP_API_KEY en Settings > Secrets. Mientras tanto se usa Google Translate.',
    };
  } catch {
    cachedToken = null;
    return {
      configured: false,
      error:
        'No se pudo obtener la sesión de Krisp Voice. Mientras tanto se usa Google Translate.',
    };
  }
}

export function clearCachedKrispToken(): void {
  cachedToken = null;
}

export interface KrispLanguageConfig {
  from: string;
  to: string;
  sourceLang: DetectedLanguage;
}

export function resolveKrispLanguages(
  pair: LanguagePair,
  direction: TranslationDirection,
  channel: AudioChannel
): KrispLanguageConfig {
  if (pair === 'pt-es') {
    if (direction === 'pt-es') {
      return { from: 'pt-BR', to: 'es-ES', sourceLang: 'pt' };
    }
    if (direction === 'es-pt') {
      return { from: 'es-ES', to: 'pt-BR', sourceLang: 'es' };
    }
    // Auto mode: remote screen audio defaults to PT -> ES; local mic defaults to ES -> PT
    return channel === 'screen'
      ? { from: 'pt-BR', to: 'es-ES', sourceLang: 'pt' }
      : { from: 'es-ES', to: 'pt-BR', sourceLang: 'es' };
  }

  if (direction === 'en-es') {
    return { from: 'en-US', to: 'es-ES', sourceLang: 'en' };
  }
  if (direction === 'es-en') {
    return { from: 'es-ES', to: 'en-US', sourceLang: 'es' };
  }
  // Auto mode: remote screen audio defaults to EN -> ES; local mic defaults to ES -> EN
  return channel === 'screen'
    ? { from: 'en-US', to: 'es-ES', sourceLang: 'en' }
    : { from: 'es-ES', to: 'en-US', sourceLang: 'es' };
}

function isValidKrispTerm(value: string): boolean {
  const trimmed = value.trim();
  if (
    trimmed.length < VOCABULARY_WORD_MIN_LENGTH ||
    trimmed.length > VOCABULARY_WORD_MAX_LENGTH
  ) {
    return false;
  }
  if (trimmed.split(/\s+/).length > 3) {
    return false;
  }
  const specialMatches = trimmed.match(/[.!?&\-0-9]/g);
  if (specialMatches && specialMatches.length > 2) {
    return false;
  }
  return VOCABULARY_WORD_PATTERN.test(trimmed);
}

export function buildKrispGlossaryConfig(glossary: GlossaryTerm[]): {
  vocabulary?: string[];
  dictionary?: Record<string, string>;
} {
  const vocabulary: string[] = [];
  const dictionary: Record<string, string> = {};

  for (const item of glossary) {
    if (!item.enabled) continue;
    const term = item.term.trim();
    if (!isValidKrispTerm(term)) continue;

    if (!vocabulary.includes(term)) {
      vocabulary.push(term);
    }

    if (item.keepOriginal || !item.translation.trim()) {
      dictionary[term] = term;
    } else {
      const target = item.translation.trim();
      if (isValidKrispTerm(target)) {
        dictionary[term] = target;
      }
    }
  }

  return {
    vocabulary: vocabulary.length > 0 ? vocabulary : undefined,
    dictionary: Object.keys(dictionary).length > 0 ? dictionary : undefined,
  };
}

export function formatKrispError(error: IErrorPayload): string {
  switch (error.code) {
    case VtErrorType.InvalidAuthToken:
      clearCachedKrispToken();
      return 'Token de Krisp Voice inválido o expirado. Verifica KRISP_API_KEY en Settings > Secrets.';
    case VtErrorType.NetworkError:
      return 'Error de red o límite de uso en Krisp Voice. Se cambió a Google Translate.';
    case VtErrorType.ValidationErrorServer:
    case VtErrorType.ValidationErrorClient:
    case VtErrorType.InvalidSessionConfigurations:
      return 'Configuración no aceptada por Krisp Voice. Se cambió a Google Translate.';
    default:
      return error.message || 'Krisp Voice encontró un error temporal.';
  }
}

export interface KrispChannelSession {
  channel: AudioChannel;
  sourceLang: DetectedLanguage;
  sendAudio: (pcm16k: Float32Array) => void;
  stop: () => Promise<void>;
}

interface StartKrispSessionOptions {
  channel: AudioChannel;
  pair: LanguagePair;
  direction: TranslationDirection;
  glossary: GlossaryTerm[];
  sessionKey: string;
  onTranscript: (event: IVtTextEvent, sourceLang: DetectedLanguage) => void;
  onTranslate: (event: IVtTextEvent, sourceLang: DetectedLanguage) => void;
  onError: (message: string, code: VtErrorType) => void;
  onDisconnected: () => void;
}

export async function startKrispChannelSession(
  options: StartKrispSessionOptions
): Promise<KrispChannelSession> {
  const {
    channel,
    pair,
    direction,
    glossary,
    sessionKey,
    onTranscript,
    onTranslate,
    onError,
    onDisconnected,
  } = options;

  const langConfig = resolveKrispLanguages(pair, direction, channel);
  const { vocabulary, dictionary } = buildKrispGlossaryConfig(glossary);
  const wireFormat = isAudioFormatSupported('opus') ? 'opus' : 'pcm_s16le';

  const sdk = new KrispVTSDK({
    apiKey: sessionKey,
    disableInternalPlayback: true,
    logLevel: LogLevel.WARN,
  });

  let stopped = false;

  sdk.setHooks({
    onTranscript: (event) => {
      if (stopped) return;
      onTranscript(event, langConfig.sourceLang);
    },
    onTranslate: (event) => {
      if (stopped) return;
      onTranslate(event, langConfig.sourceLang);
    },
    onError: (err) => {
      if (stopped) return;
      onError(formatKrispError(err), err.code);
    },
    onDisconnected: () => {
      if (stopped) return;
      onDisconnected();
    },
  });

  await sdk.start({
    from: langConfig.from,
    to: langConfig.to,
    audio: {
      format: wireFormat,
      sample_rate: 16000,
    },
    transcript: {
      interim: true,
      final: true,
      translate: true,
    },
    features: {
      background_voice_cancellation: channel === 'mic',
    },
    vocabulary,
    dictionary,
  });

  return {
    channel,
    sourceLang: langConfig.sourceLang,
    sendAudio: (pcm16k: Float32Array) => {
      if (stopped) return;
      sdk.sendAudio(pcm16k);
    },
    stop: async () => {
      if (stopped) return;
      stopped = true;
      try {
        await sdk.stop();
      } catch {
        // Ignore teardown errors
      }
    },
  };
}
