import { getLangMeta, getPairMeta, isAToBDirection, isBToADirection } from './languagePairs';
import type { LanguagePair, TranslationDirection } from '../types';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isBrowserSpeechSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function resolveBrowserSpeechLang(
  pair: LanguagePair,
  direction: TranslationDirection
): string {
  const meta = getPairMeta(pair);
  if (isAToBDirection(pair, direction)) return getLangMeta(meta.langA).bcp47;
  if (isBToADirection(pair, direction)) return getLangMeta(meta.langB).bcp47;
  // Auto mode on local mic prefers browser locale if it matches either side of the pair, otherwise langB
  const navLang = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase();
  if (navLang.startsWith(meta.langB)) return getLangMeta(meta.langB).bcp47;
  if (navLang.startsWith(meta.langA)) return getLangMeta(meta.langA).bcp47;
  return getLangMeta(meta.langB).bcp47;
}

export interface BrowserSpeechSession {
  stop: () => void;
}

export interface StartBrowserSpeechOptions {
  pair: LanguagePair;
  direction: TranslationDirection;
  onReady: () => void;
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
}

export function startBrowserSpeechSession(
  options: StartBrowserSpeechOptions
): BrowserSpeechSession | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return null;

  let stopped = false;
  let startedOnce = false;
  let restartTimer: ReturnType<typeof setTimeout> | null = null;
  const recognition = new Ctor();
  recognition.lang = resolveBrowserSpeechLang(options.pair, options.direction);
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    if (stopped) return;
    if (!startedOnce) {
      startedOnce = true;
      options.onReady();
    }
  };

  recognition.onresult = (event) => {
    if (stopped) return;
    let finalChunk = '';
    let interimChunk = '';

    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      const transcript = result?.[0]?.transcript ?? '';
      if (!transcript) continue;
      if (result.isFinal) {
        finalChunk += transcript;
      } else {
        interimChunk += transcript;
      }
    }

    if (interimChunk.trim()) {
      options.onInterim(interimChunk.trim());
    }
    if (finalChunk.trim()) {
      options.onFinal(finalChunk.trim());
    }
  };

  recognition.onerror = (event) => {
    if (stopped) return;
    if (event.error === 'no-speech' || event.error === 'aborted') {
      return;
    }
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      stopped = true;
      options.onError(
        'Permiso denegado para reconocimiento de voz del navegador. Cambiando a Gemini Live.'
      );
      return;
    }
    if (event.error === 'network') {
      options.onError(
        'Error de red en Chrome Speech. Cambiando a Gemini Live Transcribe.'
      );
      stopped = true;
    }
  };

  recognition.onend = () => {
    if (stopped) return;
    restartTimer = setTimeout(() => {
      if (stopped) return;
      try {
        recognition.start();
      } catch {
        // Ignore rapid restart race
      }
    }, 150);
  };

  try {
    recognition.start();
  } catch {
    return null;
  }

  return {
    stop: () => {
      stopped = true;
      if (restartTimer) {
        clearTimeout(restartTimer);
        restartTimer = null;
      }
      try {
        recognition.onend = null;
        recognition.onerror = null;
        recognition.onresult = null;
        recognition.stop();
      } catch {
        // Ignore stop errors
      }
    },
  };
}
