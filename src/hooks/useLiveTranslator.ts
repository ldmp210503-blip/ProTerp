import { useCallback, useEffect, useRef, useState } from 'react';
import { startAudioCapture, type AudioCaptureHandle } from '../lib/audioCapture';
import {
  isBrowserSpeechSupported,
  startBrowserSpeechSession,
  type BrowserSpeechSession,
} from '../lib/browserSpeech';
import {
  fetchKrispSessionToken,
  startKrispChannelSession,
  type KrispChannelSession,
} from '../lib/krispClient';
import { authFetch, getAuthToken } from '../lib/authClient';
import { getPairMeta, isBToADirection } from '../lib/languagePairs';
import type {
  AppUser,
  AudioChannel,
  ChannelConnectionState,
  ClientWsMessage,
  DetectedLanguage,
  GlobalEngineSettings,
  GlossaryTerm,
  LanguagePair,
  LiveContextTurn,
  LiveConversationContext,
  ServerWsMessage,
  TranscriptEntry,
  TranscriptionEngine,
  TranslationDirection,
  TranslationEngine,
} from '../types';

interface UseLiveTranslatorOptions {
  authenticated: boolean;
  pair: LanguagePair;
  direction: TranslationDirection;
  engine: TranslationEngine;
  asrEngine: TranscriptionEngine;
  useLiveContext: boolean;
  glossary: GlossaryTerm[];
  onGlobalEnginesUpdated?: (settings: GlobalEngineSettings) => void;
  onUserUpdated?: (user: AppUser) => void;
  onPresenceUpdated?: (onlineUserIds: string[]) => void;
  onSessionRevoked?: (reason: 'signed_in_elsewhere' | 'account_disabled' | 'expired') => void;
}

const EMPTY_LIVE_CONTEXT: LiveConversationContext = {
  topic: '',
  summary: '',
  keyTerms: [],
  turnCount: 0,
};

interface ChannelUiState {
  status: ChannelConnectionState;
  level: number;
  deviceLabel: string;
  error: string | null;
  errorRetryAfter?: number;
}

const INITIAL_CHANNEL_STATE: ChannelUiState = {
  status: 'idle',
  level: 0,
  deviceLabel: '',
  error: null,
  errorRetryAfter: undefined,
};

export function useLiveTranslator({
  authenticated,
  pair,
  direction,
  engine,
  asrEngine,
  useLiveContext,
  glossary,
  onGlobalEnginesUpdated,
  onUserUpdated,
  onPresenceUpdated,
  onSessionRevoked,
}: UseLiveTranslatorOptions) {
  const [channels, setChannels] = useState<Record<AudioChannel, ChannelUiState>>({
    screen: { ...INITIAL_CHANNEL_STATE },
    mic: { ...INITIAL_CHANNEL_STATE },
  });

  const [entries, setEntries] = useState<TranscriptEntry[]>([]);
  const [interimByChannel, setInterimByChannel] = useState<Record<AudioChannel, TranscriptEntry | null>>({
    screen: null,
    mic: null,
  });

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeRetryAfter, setNoticeRetryAfter] = useState<number | undefined>(undefined);
  const [retryingNotice, setRetryingNotice] = useState(false);
  const [translatingColumn, setTranslatingColumn] = useState<'foreign' | 'es' | 'all' | null>(null);
  const [liveContext, setLiveContext] = useState<LiveConversationContext>(EMPTY_LIVE_CONTEXT);
  const [hasKrispKey, setHasKrispKey] = useState<boolean | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectingPromiseRef = useRef<Promise<WebSocket> | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountedRef = useRef(false);
  const authenticatedRef = useRef(authenticated);
  const capturesRef = useRef<Record<AudioChannel, AudioCaptureHandle | null>>({
    screen: null,
    mic: null,
  });
  const krispSessionsRef = useRef<Record<AudioChannel, KrispChannelSession | null>>({
    screen: null,
    mic: null,
  });
  const browserSpeechRef = useRef<BrowserSpeechSession | null>(null);
  const browserSpeechEntryIdRef = useRef<string>('');
  const krispPendingKeyRef = useRef<Record<AudioChannel, string>>({
    screen: '',
    mic: '',
  });
  const krispUtteranceTextRef = useRef<
    Map<
      string,
      {
        sourceText: string;
        translatedText: string;
        sourceLang: DetectedLanguage;
        timestamp: string;
        committed?: boolean;
      }
    >
  >(new Map());
  const channelActiveRef = useRef<Record<AudioChannel, boolean>>({
    screen: false,
    mic: false,
  });
  const pairRef = useRef(pair);
  const directionRef = useRef(direction);
  const engineRef = useRef(engine);
  const asrEngineRef = useRef(asrEngine);
  const useLiveContextRef = useRef(useLiveContext);
  const glossaryRef = useRef(glossary);
  const entriesRef = useRef(entries);
  const interimByChannelRef = useRef(interimByChannel);
  const onGlobalEnginesUpdatedRef = useRef(onGlobalEnginesUpdated);
  const onUserUpdatedRef = useRef(onUserUpdated);
  const onPresenceUpdatedRef = useRef(onPresenceUpdated);
  const onSessionRevokedRef = useRef(onSessionRevoked);

  authenticatedRef.current = authenticated;
  pairRef.current = pair;
  directionRef.current = direction;
  engineRef.current = engine;
  asrEngineRef.current = asrEngine;
  useLiveContextRef.current = useLiveContext;
  glossaryRef.current = glossary;
  entriesRef.current = entries;
  interimByChannelRef.current = interimByChannel;
  onGlobalEnginesUpdatedRef.current = onGlobalEnginesUpdated;
  onUserUpdatedRef.current = onUserUpdated;
  onPresenceUpdatedRef.current = onPresenceUpdated;
  onSessionRevokedRef.current = onSessionRevoked;

  const isAnyListening =
    channels.screen.status === 'listening' ||
    channels.screen.status === 'connecting' ||
    channels.mic.status === 'listening' ||
    channels.mic.status === 'connecting';

  const sendWs = useCallback((msg: ClientWsMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const refreshMicDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices.filter((d) => d.kind === 'audioinput');
      setMicDevices(inputs);
    } catch {
      // Ignore device enumeration errors before permissions are granted
    }
  }, []);

  useEffect(() => {
    void refreshMicDevices();
  }, [refreshMicDevices]);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { hasKrispKey?: boolean } | null) => {
        setHasKrispKey(Boolean(data?.hasKrispKey));
      })
      .catch(() => {
        setHasKrispKey(false);
      });
  }, []);

  useEffect(() => {
    if (!isAnyListening) return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isAnyListening]);

  // Sync pair, direction, engine, asrEngine, live context & glossary changes in real time whenever WebSocket is open
  useEffect(() => {
    sendWs({
      type: 'config',
      pair,
      direction,
      engine,
      asrEngine,
      useLiveContext,
      glossary,
    });
  }, [pair, direction, engine, asrEngine, useLiveContext, glossary, sendWs]);

  const handleServerMessage = useCallback((msg: ServerWsMessage) => {
    if (msg.type === 'channel_ready') {
      setChannels((prev) => ({
        ...prev,
        [msg.channel]: {
          ...prev[msg.channel],
          status: channelActiveRef.current[msg.channel] ? 'listening' : 'idle',
          error: null,
        },
      }));
      return;
    }

    if (msg.type === 'channel_stopped') {
      setChannels((prev) => ({
        ...prev,
        [msg.channel]: {
          ...prev[msg.channel],
          status: prev[msg.channel].error ? 'error' : 'idle',
          level: 0,
        },
      }));
      setInterimByChannel((prev) => ({
        ...prev,
        [msg.channel]: null,
      }));
      return;
    }

    if (msg.type === 'channel_error') {
      const capture = capturesRef.current[msg.channel];
      if (capture) {
        capture.stop();
        capturesRef.current[msg.channel] = null;
      }
      channelActiveRef.current[msg.channel] = false;
      setChannels((prev) => ({
        ...prev,
        [msg.channel]: {
          ...prev[msg.channel],
          status: 'error',
          level: 0,
          error: msg.message,
          errorRetryAfter: msg.retryAfterSeconds,
        },
      }));
      setInterimByChannel((prev) => ({
        ...prev,
        [msg.channel]: null,
      }));
      return;
    }

    if (msg.type === 'notice') {
      setNotice(msg.message);
      setNoticeRetryAfter(msg.retryAfterSeconds);
      return;
    }

    if (msg.type === 'context_update') {
      setLiveContext(msg.context);
      return;
    }

    if (msg.type === 'global_engines_updated') {
      onGlobalEnginesUpdatedRef.current?.(msg.settings);
      return;
    }

    if (msg.type === 'user_updated') {
      onUserUpdatedRef.current?.(msg.user);
      return;
    }

    if (msg.type === 'presence_updated') {
      onPresenceUpdatedRef.current?.(msg.onlineUserIds);
      return;
    }

    if (msg.type === 'session_revoked') {
      authenticatedRef.current = false;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      onSessionRevokedRef.current?.(msg.reason);
      return;
    }

    if (msg.type === 'interim') {
      setInterimByChannel((prev) => ({
        ...prev,
        [msg.channel]: {
          id: msg.entryId,
          source: msg.channel,
          pair: msg.pair,
          status: 'interim',
          rawText: msg.rawText,
          detectedLanguage: msg.detectedLanguage,
          foreignText: msg.foreignText ?? '',
          spanish: msg.spanish ?? '',
          timestamp: msg.timestamp,
        },
      }));
      return;
    }

    if (msg.type === 'final_pending') {
      setInterimByChannel((prev) =>
        prev[msg.channel]?.id === msg.entryId ? { ...prev, [msg.channel]: null } : prev
      );
      setEntries((prev) => {
        const existingIdx = prev.findIndex((e) => e.id === msg.entryId);
        if (existingIdx !== -1) {
          const current = prev[existingIdx];
          if (current.status === 'final') return prev;
          return prev.map((e, i) =>
            i === existingIdx
              ? {
                  ...e,
                  detectedLanguage: msg.detectedLanguage,
                  foreignText: msg.foreignText ?? e.foreignText,
                  spanish: msg.spanish ?? e.spanish,
                }
              : e
          );
        }
        return [
          ...prev,
          {
            id: msg.entryId,
            source: msg.channel,
            pair: msg.pair,
            status: 'translating',
            rawText: msg.rawText,
            detectedLanguage: msg.detectedLanguage,
            foreignText: msg.foreignText ?? '',
            spanish: msg.spanish ?? '',
            timestamp: msg.timestamp,
          },
        ];
      });
      return;
    }

    if (msg.type === 'final') {
      if (
        !msg.translationFailed &&
        !msg.foreignText.startsWith('— (') &&
        !msg.spanish.startsWith('— (')
      ) {
        setNotice(null);
        setNoticeRetryAfter(undefined);
      }
      setInterimByChannel((prev) =>
        prev[msg.channel]?.id === msg.entryId ? { ...prev, [msg.channel]: null } : prev
      );
      setEntries((prev) => {
        const exists = prev.some((e) => e.id === msg.entryId);
        const finalizedEntry: TranscriptEntry = {
          id: msg.entryId,
          source: msg.channel,
          pair: msg.pair,
          status: 'final',
          rawText: msg.rawText,
          detectedLanguage: msg.detectedLanguage,
          foreignText: msg.foreignText,
          spanish: msg.spanish,
          timestamp: msg.timestamp,
          translationFailed: msg.translationFailed,
        };
        if (exists) {
          return prev.map((e) => (e.id === msg.entryId ? finalizedEntry : e));
        }
        return [...prev, finalizedEntry];
      });
    }
  }, []);

  const ensureSocket = useCallback((): Promise<WebSocket> => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      return Promise.resolve(wsRef.current);
    }
    if (wsConnectingPromiseRef.current) {
      return wsConnectingPromiseRef.current;
    }

    const promise = new Promise<WebSocket>((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/translate`);

      ws.onopen = () => {
        wsRef.current = ws;
        wsConnectingPromiseRef.current = null;
        const token = getAuthToken();
        if (token) {
          ws.send(JSON.stringify({ type: 'auth', token } satisfies ClientWsMessage));
        }
        ws.send(
          JSON.stringify({
            type: 'config',
            pair: pairRef.current,
            direction: directionRef.current,
            engine: engineRef.current,
            asrEngine: asrEngineRef.current,
            useLiveContext: useLiveContextRef.current,
            glossary: glossaryRef.current,
          } satisfies ClientWsMessage)
        );
        const recentTurns: LiveContextTurn[] = entriesRef.current
          .filter((e) => e.status === 'final' && e.foreignText.trim() && e.spanish.trim())
          .slice(-14)
          .map((e) => ({
            source: e.source,
            detectedLanguage: e.detectedLanguage ?? getPairMeta(e.pair).langA,
            foreignText: e.foreignText,
            spanish: e.spanish,
          }));
        if (recentTurns.length > 0) {
          ws.send(
            JSON.stringify({
              type: 'sync_context',
              turns: recentTurns,
            } satisfies ClientWsMessage)
          );
        }
        resolve(ws);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as ServerWsMessage;
          handleServerMessage(parsed);
        } catch {
          // Ignore malformed payloads
        }
      };

      ws.onerror = () => {
        wsConnectingPromiseRef.current = null;
        reject(new Error('No se pudo conectar con el servidor de traducción en tiempo real.'));
      };

      ws.onclose = (event) => {
        wsRef.current = null;
        wsConnectingPromiseRef.current = null;

        if (unmountedRef.current || event.code === 4001) return;

        const activeServerChannels = (['screen', 'mic'] as AudioChannel[]).filter(
          (ch) =>
            channelActiveRef.current[ch] &&
            !krispSessionsRef.current[ch] &&
            !(ch === 'mic' && browserSpeechRef.current)
        );

        if (activeServerChannels.length > 0 || authenticatedRef.current) {
          if (reconnectTimerRef.current) {
            clearTimeout(reconnectTimerRef.current);
          }
          const delayMs = activeServerChannels.length > 0 ? 750 : 2500;
          reconnectTimerRef.current = setTimeout(() => {
            reconnectTimerRef.current = null;
            if (unmountedRef.current || !authenticatedRef.current) return;
            const stillActive = (['screen', 'mic'] as AudioChannel[]).filter(
              (ch) =>
                channelActiveRef.current[ch] &&
                !krispSessionsRef.current[ch] &&
                !(ch === 'mic' && browserSpeechRef.current)
            );
            void ensureSocket()
              .then((reconnectedWs) => {
                stillActive.forEach((ch) => {
                  reconnectedWs.send(
                    JSON.stringify({
                      type: 'start_channel',
                      channel: ch,
                    } satisfies ClientWsMessage)
                  );
                });
              })
              .catch(() => {
                // Retry silently if still authenticated
              });
          }, delayMs);
        }
      };
    });

    wsConnectingPromiseRef.current = promise;
    return promise;
  }, [handleServerMessage]);

  // Keep an authenticated live WebSocket open so Admin engine & permission changes apply in real time
  useEffect(() => {
    if (authenticated) {
      void ensureSocket().catch(() => {
        // Silent fallback: /api/auth/me polling will still sync
      });
      return;
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
  }, [authenticated, ensureSocket]);

  const stopBrowserSpeech = useCallback(() => {
    const existing = browserSpeechRef.current;
    browserSpeechRef.current = null;
    browserSpeechEntryIdRef.current = '';
    if (existing) {
      existing.stop();
    }
  }, []);

  const stopKrispSession = useCallback(async (channel: AudioChannel) => {
    const existing = krispSessionsRef.current[channel];
    krispSessionsRef.current[channel] = null;
    krispPendingKeyRef.current[channel] = '';
    if (existing) {
      await existing.stop();
    }
  }, []);

  const startServerChannel = useCallback(
    async (channel: AudioChannel) => {
      const ws = await ensureSocket();
      if (!channelActiveRef.current[channel]) return;
      ws.send(
        JSON.stringify({
          type: 'config',
          pair: pairRef.current,
          direction: directionRef.current,
          engine: engineRef.current,
          asrEngine: asrEngineRef.current,
          useLiveContext: useLiveContextRef.current,
          glossary: glossaryRef.current,
        } satisfies ClientWsMessage)
      );
      ws.send(
        JSON.stringify({
          type: 'start_channel',
          channel,
        } satisfies ClientWsMessage)
      );
    },
    [ensureSocket]
  );

  const connectBrowserSpeechMic = useCallback(async () => {
    stopBrowserSpeech();
    if (!channelActiveRef.current.mic) return;

    if (!isBrowserSpeechSupported()) {
      setNotice(
        'Este navegador no admite reconocimiento nativo de voz. Usando Gemini Live Transcribe.'
      );
      await startServerChannel('mic');
      return;
    }

    const formatNow = () =>
      new Date().toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });

    const getActiveEntryId = () => {
      if (!browserSpeechEntryIdRef.current) {
        browserSpeechEntryIdRef.current = `webasr-mic-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 6)}`;
      }
      return browserSpeechEntryIdRef.current;
    };

    const session = startBrowserSpeechSession({
      pair: pairRef.current,
      direction: directionRef.current,
      onReady: () => {
        if (!channelActiveRef.current.mic) return;
        setNotice(null);
        setChannels((prev) => ({
          ...prev,
          mic: {
            ...prev.mic,
            status: 'listening',
            error: null,
          },
        }));
      },
      onInterim: (text) => {
        if (!channelActiveRef.current.mic) return;
        const entryId = getActiveEntryId();
        const activePair = pairRef.current;
        const activeDir = directionRef.current;
        const pairMeta = getPairMeta(activePair);
        const isSideB = isBToADirection(activePair, activeDir);
        const defaultLang: DetectedLanguage = isSideB ? pairMeta.langB : pairMeta.langA;
        setInterimByChannel((prev) => ({
          ...prev,
          mic: {
            id: entryId,
            source: 'mic',
            pair: activePair,
            status: 'interim',
            rawText: text,
            detectedLanguage: defaultLang,
            foreignText: isSideB ? '' : text,
            spanish: isSideB ? text : '',
            timestamp: prev.mic?.id === entryId ? prev.mic.timestamp : formatNow(),
          },
        }));
      },
      onFinal: (text) => {
        if (!channelActiveRef.current.mic) return;
        const entryId = getActiveEntryId();
        browserSpeechEntryIdRef.current = '';
        const timestamp = formatNow();
        const activePair = pairRef.current;
        const activeDir = directionRef.current;
        const activeEngine = engineRef.current;
        const activeGlossary = glossaryRef.current;
        const pairMeta = getPairMeta(activePair);
        const isSideB = isBToADirection(activePair, activeDir);

        setInterimByChannel((prev) => (prev.mic?.id === entryId ? { ...prev, mic: null } : prev));
        setEntries((prev) => [
          ...prev,
          {
            id: entryId,
            source: 'mic',
            pair: activePair,
            status: 'translating',
            rawText: text,
            detectedLanguage: isSideB ? pairMeta.langB : pairMeta.langA,
            foreignText: isSideB ? '' : text,
            spanish: isSideB ? text : '',
            timestamp,
          },
        ]);

        const recentTurns: LiveContextTurn[] = entriesRef.current
          .filter(
            (e) =>
              !e.translationFailed &&
              e.status === 'final' &&
              e.foreignText.trim() &&
              e.spanish.trim()
          )
          .slice(-8)
          .map((e) => ({
            source: e.source,
            detectedLanguage: e.detectedLanguage ?? getPairMeta(e.pair).langA,
            foreignText: e.foreignText,
            spanish: e.spanish,
          }));

        void authFetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            pair: activePair,
            direction: activeDir,
            engine: activeEngine,
            glossary: activeGlossary,
            contextTurns: useLiveContextRef.current ? recentTurns : [],
          }),
        })
          .then(async (res) => {
            const data = await res.json();
            if (!res.ok) {
              setNotice(data?.error || 'No se pudo completar la traducción.');
              setNoticeRetryAfter(
                typeof data?.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined
              );
              setEntries((prev) =>
                prev.map((e) =>
                  e.id === entryId
                    ? {
                        ...e,
                        status: 'final',
                        foreignText: e.foreignText || text,
                        spanish: e.spanish || text,
                        translationFailed: true,
                      }
                    : e
                )
              );
              return;
            }
            const det: DetectedLanguage = data.detectedLanguage ?? pairMeta.langA;
            const fText: string = data.foreignText ?? text;
            const esText: string = data.spanish ?? text;
            setEntries((prev) =>
              prev.map((e) =>
                e.id === entryId
                  ? {
                      ...e,
                      status: 'final',
                      detectedLanguage: det,
                      foreignText: fText,
                      spanish: esText,
                      translationFailed: false,
                    }
                  : e
              )
            );
            if (useLiveContextRef.current) {
              void ensureSocket()
                .then((ws) => {
                  ws.send(
                    JSON.stringify({
                      type: 'record_turn',
                      turn: {
                        source: 'mic',
                        detectedLanguage: det,
                        foreignText: fText,
                        spanish: esText,
                      },
                    } satisfies ClientWsMessage)
                  );
                })
                .catch(() => {
                  // Ignore background context sync failure
                });
            }
          })
          .catch((err) => {
            setNotice(err instanceof Error ? err.message : 'Error de red al traducir.');
            setEntries((prev) =>
              prev.map((e) =>
                e.id === entryId
                  ? {
                      ...e,
                      status: 'final',
                      foreignText: e.foreignText || text,
                      spanish: e.spanish || text,
                      translationFailed: true,
                    }
                  : e
              )
            );
          });
      },
      onError: (message) => {
        if (!channelActiveRef.current.mic) return;
        setNotice(message);
        stopBrowserSpeech();
        void startServerChannel('mic');
      },
    });

    if (!session) {
      setNotice('No se pudo iniciar Chrome Speech. Usando Gemini Live Transcribe.');
      await startServerChannel('mic');
      return;
    }

    browserSpeechRef.current = session;
  }, [ensureSocket, startServerChannel, stopBrowserSpeech]);

  const connectKrispOrFallback = useCallback(
    async (channel: AudioChannel) => {
      await stopKrispSession(channel);
      if (!channelActiveRef.current[channel]) return;

      const tokenRes = await fetchKrispSessionToken();
      if (!channelActiveRef.current[channel]) return;

      if (!tokenRes.sessionKey) {
        if (tokenRes.error) {
          setNotice(tokenRes.error);
        }
        await startServerChannel(channel);
        return;
      }

      const formatNow = () =>
        new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        });

      const getEntryKey = (utteranceId?: string): string => {
        if (utteranceId && utteranceId.trim()) {
          const key = `krisp-${channel}-${utteranceId.trim()}`;
          krispPendingKeyRef.current[channel] = key;
          return key;
        }
        if (!krispPendingKeyRef.current[channel]) {
          krispPendingKeyRef.current[channel] = `krisp-${channel}-${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 6)}`;
        }
        return krispPendingKeyRef.current[channel];
      };

      try {
        const session = await startKrispChannelSession({
          channel,
          pair: pairRef.current,
          direction: directionRef.current,
          glossary: glossaryRef.current,
          sessionKey: tokenRes.sessionKey,
          onTranscript: (event, sourceLang) => {
            if (!channelActiveRef.current[channel]) return;
            const text = event.text.trim();
            if (!text) return;
            const entryId = getEntryKey(event.utteranceId);
            const activePair = pairRef.current;
            const pairMeta = getPairMeta(activePair);
            const existing = krispUtteranceTextRef.current.get(entryId);
            const timestamp = existing?.timestamp ?? formatNow();
            const translatedText = existing?.translatedText ?? '';
            const alreadyCommitted =
              Boolean(existing?.committed) ||
              entriesRef.current.some((entry) => entry.id === entryId);
            const willCommit = event.final || alreadyCommitted;
            krispUtteranceTextRef.current.set(entryId, {
              sourceText: text,
              translatedText,
              sourceLang,
              timestamp,
              committed: willCommit,
            });

            const isSideB = sourceLang === pairMeta.langB;
            const foreignText = isSideB ? translatedText : text;
            const spanish = isSideB ? text : translatedText;

            if (!willCommit) {
              setInterimByChannel((prev) => ({
                ...prev,
                [channel]: {
                  id: entryId,
                  source: channel,
                  pair: activePair,
                  status: 'interim',
                  rawText: text,
                  detectedLanguage: sourceLang,
                  foreignText,
                  spanish,
                  timestamp,
                },
              }));
              return;
            }

            if (event.final && !event.utteranceId) {
              krispPendingKeyRef.current[channel] = '';
            }

            setInterimByChannel((prev) =>
              prev[channel]?.id === entryId ? { ...prev, [channel]: null } : prev
            );

            setEntries((prev) => {
              const hasTranslation = Boolean(translatedText.trim());
              const nextEntry: TranscriptEntry = {
                id: entryId,
                source: channel,
                pair: activePair,
                status: hasTranslation ? 'final' : 'translating',
                rawText: text,
                detectedLanguage: sourceLang,
                foreignText,
                spanish,
                timestamp,
              };
              const idx = prev.findIndex((e) => e.id === entryId);
              if (idx !== -1) {
                return prev.map((e, i) => (i === idx ? nextEntry : e));
              }
              return [...prev, nextEntry];
            });
          },
          onTranslate: (event, sourceLang) => {
            if (!channelActiveRef.current[channel]) return;
            const translated = event.text.trim();
            if (!translated) return;
            const entryId = getEntryKey(event.utteranceId);
            const activePair = pairRef.current;
            const pairMeta = getPairMeta(activePair);
            const existing = krispUtteranceTextRef.current.get(entryId);
            const timestamp = existing?.timestamp ?? formatNow();
            const sourceText = existing?.sourceText ?? '';
            krispUtteranceTextRef.current.set(entryId, {
              sourceText,
              translatedText: translated,
              sourceLang,
              timestamp,
              committed: true,
            });
            if (krispUtteranceTextRef.current.size > 120) {
              const oldest = krispUtteranceTextRef.current.keys().next().value;
              if (oldest) krispUtteranceTextRef.current.delete(oldest);
            }

            const isSideB = sourceLang === pairMeta.langB;
            const foreignText = isSideB ? translated : sourceText;
            const spanish = isSideB ? sourceText : translated;

            setInterimByChannel((prev) =>
              prev[channel]?.id === entryId ? { ...prev, [channel]: null } : prev
            );

            setEntries((prev) => {
              const finalizedEntry: TranscriptEntry = {
                id: entryId,
                source: channel,
                pair: activePair,
                status: 'final',
                rawText: sourceText || translated,
                detectedLanguage: sourceLang,
                foreignText,
                spanish,
                timestamp,
              };
              const idx = prev.findIndex((e) => e.id === entryId);
              if (idx !== -1) {
                return prev.map((e, i) => (i === idx ? finalizedEntry : e));
              }
              return [...prev, finalizedEntry];
            });

            if (useLiveContextRef.current && (foreignText.trim() || spanish.trim())) {
              void ensureSocket()
                .then((ws) => {
                  ws.send(
                    JSON.stringify({
                      type: 'record_turn',
                      turn: {
                        source: channel,
                        detectedLanguage: sourceLang,
                        foreignText,
                        spanish,
                      },
                    } satisfies ClientWsMessage)
                  );
                })
                .catch(() => {
                  // Ignore background context sync failures
                });
            }
          },
          onError: (message) => {
            if (!channelActiveRef.current[channel]) return;
            setNotice(message);
            void stopKrispSession(channel).then(() => {
              if (channelActiveRef.current[channel]) {
                void startServerChannel(channel);
              }
            });
          },
          onDisconnected: () => {
            if (!channelActiveRef.current[channel]) return;
            if (krispSessionsRef.current[channel]) {
              krispSessionsRef.current[channel] = null;
              setNotice('Krisp Voice se desconectó; continuando con Google Translate.');
              void startServerChannel(channel);
            }
          },
        });

        if (!channelActiveRef.current[channel] || engineRef.current !== 'krisp') {
          await session.stop();
          return;
        }

        krispSessionsRef.current[channel] = session;
        setNotice(null);
        setChannels((prev) => ({
          ...prev,
          [channel]: {
            ...prev[channel],
            status: 'listening',
            error: null,
          },
        }));
      } catch (err) {
        console.warn('[Krisp VT] connect failed, falling back to Google Translate:', err);
        if (!channelActiveRef.current[channel]) return;
        setNotice(
          'No se pudo iniciar la sesión con Krisp Voice. Mientras tanto se usa Google Translate.'
        );
        await startServerChannel(channel);
      }
    },
    [ensureSocket, startServerChannel, stopKrispSession]
  );

  // Seamless live switch when changing engine (to/from Krisp), asrEngine (to/from browser-speech), or pair/direction
  const prevEngineRef = useRef<TranslationEngine>(engine);
  const prevAsrEngineRef = useRef<TranscriptionEngine>(asrEngine);
  const prevKrispLangSigRef = useRef<string>(`${pair}:${direction}`);

  useEffect(() => {
    const prevEngine = prevEngineRef.current;
    const prevAsrEngine = prevAsrEngineRef.current;
    const nextLangSig = `${pair}:${direction}`;
    const langChanged = prevKrispLangSigRef.current !== nextLangSig;
    prevEngineRef.current = engine;
    prevAsrEngineRef.current = asrEngine;
    prevKrispLangSigRef.current = nextLangSig;

    const activeChannels = (['screen', 'mic'] as AudioChannel[]).filter(
      (ch) => channelActiveRef.current[ch]
    );
    if (activeChannels.length === 0) return;

    if (engine === 'krisp' && (prevEngine !== 'krisp' || langChanged)) {
      stopBrowserSpeech();
      activeChannels.forEach((ch) => {
        sendWs({ type: 'stop_channel', channel: ch });
        setChannels((prev) => ({
          ...prev,
          [ch]: { ...prev[ch], status: 'connecting', error: null },
        }));
        void connectKrispOrFallback(ch);
      });
      return;
    }

    if (prevEngine === 'krisp' && engine !== 'krisp') {
      activeChannels.forEach((ch) => {
        if (krispSessionsRef.current[ch]) {
          setChannels((prev) => ({
            ...prev,
            [ch]: { ...prev[ch], status: 'connecting', error: null },
          }));
          void stopKrispSession(ch).then(() => {
            if (!channelActiveRef.current[ch]) return;
            if (ch === 'mic' && asrEngineRef.current === 'browser-speech') {
              void connectBrowserSpeechMic();
            } else {
              void startServerChannel(ch);
            }
          });
        }
      });
      return;
    }

    // Live switch to/from Browser Speech API on mic
    if (channelActiveRef.current.mic && engine !== 'krisp') {
      if (asrEngine === 'browser-speech' && (prevAsrEngine !== 'browser-speech' || langChanged)) {
        sendWs({ type: 'stop_channel', channel: 'mic' });
        setChannels((prev) => ({
          ...prev,
          mic: { ...prev.mic, status: 'connecting', error: null },
        }));
        void connectBrowserSpeechMic();
      } else if (prevAsrEngine === 'browser-speech' && asrEngine !== 'browser-speech') {
        stopBrowserSpeech();
        setChannels((prev) => ({
          ...prev,
          mic: { ...prev.mic, status: 'connecting', error: null },
        }));
        void startServerChannel('mic');
      }
    }
  }, [
    engine,
    asrEngine,
    pair,
    direction,
    connectBrowserSpeechMic,
    connectKrispOrFallback,
    sendWs,
    startServerChannel,
    stopBrowserSpeech,
    stopKrispSession,
  ]);

  const stopChannel = useCallback(
    (channel: AudioChannel) => {
      channelActiveRef.current[channel] = false;
      const capture = capturesRef.current[channel];
      if (capture) {
        capture.stop();
        capturesRef.current[channel] = null;
      }
      if (channel === 'mic') {
        stopBrowserSpeech();
      }
      void stopKrispSession(channel);
      sendWs({ type: 'stop_channel', channel });
      setInterimByChannel((prev) => ({
        ...prev,
        [channel]: null,
      }));
      setChannels((prev) => ({
        ...prev,
        [channel]: {
          ...prev[channel],
          status: 'idle',
          level: 0,
          error: null,
        },
      }));
    },
    [sendWs, stopBrowserSpeech, stopKrispSession]
  );

  const startChannel = useCallback(
    async (channel: AudioChannel) => {
      if (channelActiveRef.current[channel]) {
        return;
      }

      setChannels((prev) => ({
        ...prev,
        [channel]: {
          ...prev[channel],
          status: 'connecting',
          error: null,
        },
      }));

      try {
        const capture = await startAudioCapture({
          channel,
          deviceId: channel === 'mic' && selectedMicId ? selectedMicId : undefined,
          onPcmFloat32: (pcm16k) => {
            if (!channelActiveRef.current[channel]) return;
            const krispSession = krispSessionsRef.current[channel];
            if (krispSession) {
              krispSession.sendAudio(pcm16k);
            }
          },
          onPcmChunk: (base64Pcm) => {
            if (!channelActiveRef.current[channel]) return;
            if (krispSessionsRef.current[channel]) return;
            if (channel === 'mic' && browserSpeechRef.current) return;
            const ws = wsRef.current;
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'audio',
                  channel,
                  data: base64Pcm,
                } satisfies ClientWsMessage)
              );
            }
          },
          onLevel: (level) => {
            setChannels((prev) => {
              if (Math.abs(prev[channel].level - level) < 2) return prev;
              return {
                ...prev,
                [channel]: { ...prev[channel], level },
              };
            });
          },
          onEnded: () => {
            if (channelActiveRef.current[channel]) {
              channelActiveRef.current[channel] = false;
              capturesRef.current[channel] = null;
              if (channel === 'mic') {
                stopBrowserSpeech();
              }
              void stopKrispSession(channel);
              sendWs({ type: 'stop_channel', channel });
              setChannels((prev) => ({
                ...prev,
                [channel]: {
                  ...prev[channel],
                  status: 'idle',
                  level: 0,
                },
              }));
            }
          },
        });

        capturesRef.current[channel] = capture;
        channelActiveRef.current[channel] = true;

        if (channel === 'mic') {
          void refreshMicDevices();
        }

        setChannels((prev) => ({
          ...prev,
          [channel]: {
            ...prev[channel],
            deviceLabel: capture.label,
            error: null,
          },
        }));

        if (engineRef.current === 'krisp') {
          await connectKrispOrFallback(channel);
        } else if (channel === 'mic' && asrEngineRef.current === 'browser-speech') {
          await connectBrowserSpeechMic();
        } else {
          await startServerChannel(channel);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'No se pudo iniciar la captura de audio.';
        capturesRef.current[channel]?.stop();
        capturesRef.current[channel] = null;
        if (channel === 'mic') {
          stopBrowserSpeech();
        }
        void stopKrispSession(channel);
        channelActiveRef.current[channel] = false;
        setChannels((prev) => ({
          ...prev,
          [channel]: {
            ...prev[channel],
            status: 'error',
            level: 0,
            error: message,
          },
        }));
      }
    },
    [
      connectBrowserSpeechMic,
      connectKrispOrFallback,
      refreshMicDevices,
      selectedMicId,
      sendWs,
      startServerChannel,
      stopBrowserSpeech,
      stopKrispSession,
    ]
  );

  const toggleChannel = useCallback(
    async (channel: AudioChannel) => {
      if (
        channelActiveRef.current[channel] ||
        channels[channel].status === 'listening' ||
        channels[channel].status === 'connecting'
      ) {
        stopChannel(channel);
      } else {
        await startChannel(channel);
      }
    },
    [channels, startChannel, stopChannel]
  );

  const stopAll = useCallback(() => {
    stopChannel('screen');
    stopChannel('mic');
  }, [stopChannel]);

  const clearContext = useCallback(() => {
    setLiveContext(EMPTY_LIVE_CONTEXT);
    sendWs({ type: 'clear_context' });
  }, [sendWs]);

  const clearTranscript = useCallback(() => {
    setEntries([]);
    setInterimByChannel({ screen: null, mic: null });
    setLiveContext(EMPTY_LIVE_CONTEXT);
    sendWs({ type: 'clear_context' });
    if (!isAnyListening) {
      setElapsedSeconds(0);
    }
  }, [isAnyListening, sendWs]);

  const dismissChannelError = useCallback((channel: AudioChannel) => {
    setChannels((prev) => ({
      ...prev,
      [channel]: {
        ...prev[channel],
        status: prev[channel].status === 'error' ? 'idle' : prev[channel].status,
        error: null,
        errorRetryAfter: undefined,
      },
    }));
  }, []);

  const dismissNotice = useCallback(() => {
    setNotice(null);
    setNoticeRetryAfter(undefined);
  }, []);

  const retryNotice = useCallback(async () => {
    const failedEntries = entriesRef.current.filter((e) => e.translationFailed && e.rawText.trim());
    if (failedEntries.length === 0) {
      // If no pending failed entries, retry any active channels or dismiss notice
      setNotice(null);
      setNoticeRetryAfter(undefined);
      const activeChannels = (['screen', 'mic'] as AudioChannel[]).filter(
        (ch) => channelActiveRef.current[ch]
      );
      if (activeChannels.length > 0 && engineRef.current === 'krisp') {
        activeChannels.forEach((ch) => void connectKrispOrFallback(ch));
      }
      return;
    }

    setRetryingNotice(true);
    let anyFailed = false;
    let lastErrorMessage: string | null = null;
    let lastRetryAfter: number | undefined;

    const recentTurns: LiveContextTurn[] = entriesRef.current
      .filter((e) => !e.translationFailed && e.status === 'final' && e.foreignText.trim() && e.spanish.trim())
      .slice(-8)
      .map((e) => ({
        source: e.source,
        detectedLanguage: e.detectedLanguage ?? getPairMeta(e.pair).langA,
        foreignText: e.foreignText,
        spanish: e.spanish,
      }));

    for (const entry of failedEntries) {
      try {
        const res = await authFetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: entry.rawText,
            pair: entry.pair,
            direction: directionRef.current,
            engine: engineRef.current,
            glossary: glossaryRef.current,
            contextTurns: useLiveContextRef.current ? recentTurns : [],
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          anyFailed = true;
          lastErrorMessage = data?.error || 'No se pudo completar la traducción.';
          if (typeof data?.retryAfterSeconds === 'number') {
            lastRetryAfter = data.retryAfterSeconds;
          }
          continue;
        }
        setEntries((prev) =>
          prev.map((e) =>
            e.id === entry.id
              ? {
                  ...e,
                  detectedLanguage: data.detectedLanguage ?? e.detectedLanguage,
                  foreignText: data.foreignText ?? e.foreignText,
                  spanish: data.spanish ?? e.spanish,
                  translationFailed: false,
                }
              : e
          )
        );
      } catch (err) {
        anyFailed = true;
        lastErrorMessage =
          err instanceof Error ? err.message : 'Error al reintentar la traducción.';
      }
    }

    setRetryingNotice(false);
    if (!anyFailed) {
      setNotice(null);
      setNoticeRetryAfter(undefined);
    } else if (lastErrorMessage) {
      setNotice(lastErrorMessage);
      setNoticeRetryAfter(lastRetryAfter);
    }
  }, [connectKrispOrFallback]);

  const translateColumn = useCallback(async (side: 'foreign' | 'es' | 'all') => {
    const committedIds = new Set(entriesRef.current.map((e) => e.id));
    const liveItems: TranscriptEntry[] = [];
    (['screen', 'mic'] as AudioChannel[]).forEach((ch) => {
      const live = interimByChannelRef.current[ch];
      if (
        live &&
        !committedIds.has(live.id) &&
        (live.rawText.trim() || live.foreignText.trim() || live.spanish.trim())
      ) {
        liveItems.push(live);
      }
    });

    const allRows = [...liveItems, ...entriesRef.current];
    if (allRows.length === 0) return;

    const batchItems: Array<{
      id: string;
      text: string;
      pair: LanguagePair;
      direction: TranslationDirection;
      updateTargetOnly: 'foreign' | 'es' | 'both';
    }> = [];

    for (const entry of allRows) {
      const foreignText = entry.foreignText.trim();
      const spanishText = entry.spanish.trim();
      const rawText = entry.rawText.trim();
      const entryPair = entry.pair;
      const entryMeta = getPairMeta(entryPair);
      const toSideBDir: TranslationDirection = entryMeta.aToB;
      const toSideADir: TranslationDirection = entryMeta.bToA;
      const isDetectedSideB = entry.detectedLanguage === entryMeta.langB;

      if (side === 'all') {
        const spokenIsSideB = isDetectedSideB || (!foreignText && Boolean(spanishText));
        const sourceText = spokenIsSideB ? spanishText || rawText : foreignText || rawText;
        if (sourceText) {
          batchItems.push({
            id: entry.id,
            text: sourceText,
            pair: entryPair,
            direction: spokenIsSideB ? toSideADir : toSideBDir,
            updateTargetOnly: spokenIsSideB ? 'foreign' : 'es',
          });
        }
      } else if (side === 'es') {
        if (
          foreignText &&
          (!spanishText ||
            spanishText === foreignText ||
            !isDetectedSideB ||
            entry.translationFailed)
        ) {
          batchItems.push({
            id: entry.id,
            text: foreignText,
            pair: entryPair,
            direction: toSideBDir,
            updateTargetOnly: 'es',
          });
        } else if (rawText || spanishText) {
          batchItems.push({
            id: entry.id,
            text: rawText || spanishText,
            pair: entryPair,
            direction: 'auto',
            updateTargetOnly: 'both',
          });
        }
      } else {
        if (
          spanishText &&
          (!foreignText ||
            foreignText === spanishText ||
            isDetectedSideB ||
            entry.translationFailed)
        ) {
          batchItems.push({
            id: entry.id,
            text: spanishText,
            pair: entryPair,
            direction: toSideADir,
            updateTargetOnly: 'foreign',
          });
        } else if (foreignText || rawText) {
          batchItems.push({
            id: entry.id,
            text: foreignText || rawText,
            pair: entryPair,
            direction: 'auto',
            updateTargetOnly: 'both',
          });
        }
      }
    }

    if (batchItems.length === 0) return;

    setTranslatingColumn(side);
    try {
      const recentTurns: LiveContextTurn[] = entriesRef.current
        .filter(
          (e) =>
            !e.translationFailed &&
            e.status === 'final' &&
            e.foreignText.trim() &&
            e.spanish.trim()
        )
        .slice(-8)
        .map((e) => ({
          source: e.source,
          detectedLanguage: e.detectedLanguage ?? getPairMeta(e.pair).langA,
          foreignText: e.foreignText,
          spanish: e.spanish,
        }));

      const res = await authFetch('/api/translate/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: batchItems.map(({ id, text, pair: p, direction: d }) => ({
            id,
            text,
            pair: p,
            direction: d,
          })),
          engine: engineRef.current,
          glossary: glossaryRef.current,
          contextTurns: useLiveContextRef.current ? recentTurns : [],
        }),
      });

      const data = (await res.json()) as {
        results?: Array<{
          id: string;
          detectedLanguage: DetectedLanguage;
          foreignText: string;
          spanish: string;
        }>;
        fallbackNotice?: string;
        error?: string;
        retryAfterSeconds?: number;
      };

      if (!res.ok) {
        setNotice(data?.error || 'No se pudo traducir el cuadro completo.');
        setNoticeRetryAfter(
          typeof data?.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined
        );
        return;
      }

      const modeById = new Map(batchItems.map((it) => [it.id, it.updateTargetOnly]));
      const resultById = new Map((data.results ?? []).map((r) => [r.id, r]));

      const applyUpdate = (e: TranscriptEntry): TranscriptEntry => {
        const hit = resultById.get(e.id);
        if (!hit) return e;
        const mode = modeById.get(e.id) ?? 'both';
        return {
          ...e,
          status: e.status === 'translating' ? 'final' : e.status,
          detectedLanguage: hit.detectedLanguage ?? e.detectedLanguage,
          foreignText:
            mode === 'es' ? (e.foreignText.trim() ? e.foreignText : hit.foreignText) : hit.foreignText,
          spanish:
            mode === 'foreign' ? (e.spanish.trim() ? e.spanish : hit.spanish) : hit.spanish,
          translationFailed: false,
        };
      };

      setEntries((prev) => prev.map(applyUpdate));
      setInterimByChannel((prev) => ({
        screen: prev.screen ? applyUpdate(prev.screen) : null,
        mic: prev.mic ? applyUpdate(prev.mic) : null,
      }));

      if (data.fallbackNotice) {
        setNotice(data.fallbackNotice);
        setNoticeRetryAfter(undefined);
      } else {
        setNotice(null);
        setNoticeRetryAfter(undefined);
      }
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Error al traducir el cuadro completo.'
      );
      setNoticeRetryAfter(undefined);
    } finally {
      setTranslatingColumn(null);
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      capturesRef.current.screen?.stop();
      capturesRef.current.mic?.stop();
      browserSpeechRef.current?.stop();
      void krispSessionsRef.current.screen?.stop();
      void krispSessionsRef.current.mic?.stop();
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  return {
    channels,
    entries,
    interimByChannel,
    elapsedSeconds,
    isAnyListening,
    micDevices,
    selectedMicId,
    setSelectedMicId,
    notice,
    noticeRetryAfter,
    retryingNotice,
    translatingColumn,
    hasKrispKey,
    setNotice,
    dismissNotice,
    retryNotice,
    translateColumn,
    liveContext,
    clearContext,
    startChannel,
    stopChannel,
    toggleChannel,
    stopAll,
    clearTranscript,
    dismissChannelError,
  };
}
