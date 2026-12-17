import { useCallback, useEffect, useRef, useState } from 'react';
import { startAudioCapture, type AudioCaptureHandle } from '../lib/audioCapture';
import { authFetch, getAuthToken, triggerUnauthorized } from '../lib/authClient';
import { PcmStreamPlayer } from '../lib/pcmPlayer';
import type {
  AppLocale,
  PracticeClientWsMessage,
  PracticeFeedbackReport,
  PracticeServerWsMessage,
  PracticeSessionConfig,
  PracticeTurn,
} from '../types';

export type PracticeSessionStatus = 'idle' | 'connecting' | 'active' | 'evaluating';

function formatTime(): string {
  return new Date().toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function appendChunkSmart(existing: string, incoming: string): string {
  if (!incoming) return existing;
  if (!existing) return incoming.trimStart();
  const startsWithPunctOrSpace = /^[\s.,!?;:)\]]/.test(incoming);
  const endsWithSpace = /\s$/.test(existing);
  const needsPunctSpace =
    /[.!?,:;)]$/.test(existing) &&
    /^[A-Za-zÁÉÍÓÚÜáéíóúüÑñÀÂÃÊÔÕÇàâãêôõç0-9]/.test(incoming);
  return !endsWithSpace && !startsWithPunctOrSpace && needsPunctSpace
    ? `${existing} ${incoming}`
    : `${existing}${incoming}`;
}

interface UsePracticeAgentOptions {
  selectedMicId?: string;
  onBeforeStartMic?: () => void;
}

export function usePracticeAgent({ selectedMicId, onBeforeStartMic }: UsePracticeAgentOptions) {
  const [status, setStatus] = useState<PracticeSessionStatus>('idle');
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [autoPauseMic, setAutoPauseMic] = useState(true);
  const [micLevel, setMicLevel] = useState(0);
  const [turns, setTurns] = useState<PracticeTurn[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [errorRetryAfter, setErrorRetryAfter] = useState<number | undefined>(undefined);
  const [activeConfig, setActiveConfig] = useState<PracticeSessionConfig | null>(null);
  const [feedback, setFeedback] = useState<PracticeFeedbackReport | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackRetryAfter, setFeedbackRetryAfter] = useState<number | undefined>(undefined);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const captureRef = useRef<AudioCaptureHandle | null>(null);
  const playerRef = useRef<PcmStreamPlayer | null>(null);
  const isMutedRef = useRef(false);
  const autoPauseMicRef = useRef(true);
  const isAiSpeakingRef = useRef(false);
  const turnsRef = useRef<PracticeTurn[]>([]);
  const activeConfigRef = useRef<PracticeSessionConfig | null>(null);
  const lastFeedbackPayloadRef = useRef<{
    pair: PracticeSessionConfig['pair'];
    scenarioTitle: string;
    appLocale?: AppLocale;
    transcript: Array<{ role: 'agent' | 'user'; text: string }>;
  } | null>(null);
  const intentionalCloseRef = useRef(false);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    autoPauseMicRef.current = autoPauseMic;
  }, [autoPauseMic]);

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    activeConfigRef.current = activeConfig;
  }, [activeConfig]);

  useEffect(() => {
    if (status !== 'active') return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  const sendWs = useCallback((msg: PracticeClientWsMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const appendTurnTranscript = useCallback((role: 'agent' | 'user', chunk: string) => {
    if (!chunk) return;
    setTurns((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && !last.isFinal) {
        const updated: PracticeTurn = {
          ...last,
          text: appendChunkSmart(last.text, chunk),
        };
        return [...prev.slice(0, -1), updated];
      }
      // Finalize previous opposite-role turn when speaker switches
      const finalizedPrev = prev.map((t) => (t.isFinal ? t : { ...t, isFinal: true }));
      const nextTurn: PracticeTurn = {
        id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role,
        text: chunk.trimStart(),
        timestamp: formatTime(),
        isFinal: false,
      };
      return [...finalizedPrev, nextTurn];
    });
  }, []);

  const finalizeOpenTurns = useCallback(() => {
    setTurns((prev) => prev.map((t) => (t.isFinal ? t : { ...t, isFinal: true })));
  }, []);

  const teardownMediaAndSocket = useCallback(() => {
    intentionalCloseRef.current = true;
    if (captureRef.current) {
      captureRef.current.stop();
      captureRef.current = null;
    }
    if (playerRef.current) {
      playerRef.current.interrupt();
    }
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'stop' } satisfies PracticeClientWsMessage));
        }
        ws.close();
      } catch {
        // Ignore close errors
      }
    }
    isAiSpeakingRef.current = false;
    setIsAiSpeaking(false);
    setMicLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      teardownMediaAndSocket();
      if (playerRef.current) {
        playerRef.current.dispose();
        playerRef.current = null;
      }
    };
  }, [teardownMediaAndSocket]);

  const startSession = useCallback(
    async (config: PracticeSessionConfig) => {
      teardownMediaAndSocket();
      onBeforeStartMic?.();

      setError(null);
      setErrorRetryAfter(undefined);
      setFeedback(null);
      setFeedbackError(null);
      setFeedbackRetryAfter(undefined);
      setTurns([]);
      setElapsedSeconds(0);
      setIsMuted(false);
      isMutedRef.current = false;
      setActiveConfig(config);
      activeConfigRef.current = config;
      setStatus('connecting');
      intentionalCloseRef.current = false;

      if (!playerRef.current) {
        playerRef.current = new PcmStreamPlayer((speaking) => {
          isAiSpeakingRef.current = speaking;
          setIsAiSpeaking(speaking);
        });
      }
      // Unlock 24kHz AudioContext directly inside user click gesture
      playerRef.current.unlock();

      let capture: AudioCaptureHandle;
      try {
        capture = await startAudioCapture({
          channel: 'mic',
          deviceId: selectedMicId || undefined,
          onPcmChunk: (base64Pcm16k) => {
            if (isMutedRef.current) return;
            if (autoPauseMicRef.current && isAiSpeakingRef.current) return;
            const ws = wsRef.current;
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'audio', data: base64Pcm16k } satisfies PracticeClientWsMessage));
            }
          },
          onLevel: (level) => {
            if (isMutedRef.current || (autoPauseMicRef.current && isAiSpeakingRef.current)) {
              setMicLevel(0);
            } else {
              setMicLevel(level);
            }
          },
          onEnded: () => {
            if (!intentionalCloseRef.current) {
              setError('El micrófono se desconectó durante la práctica.');
              teardownMediaAndSocket();
              setStatus('idle');
            }
          },
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo activar el micrófono.');
        setStatus('idle');
        return;
      }

      captureRef.current = capture;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/practice`);
      wsRef.current = ws;

      ws.onopen = () => {
        const token = getAuthToken();
        if (token) {
          ws.send(JSON.stringify({ type: 'auth', token } satisfies PracticeClientWsMessage));
        }
        ws.send(JSON.stringify({ type: 'start', config } satisfies PracticeClientWsMessage));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as PracticeServerWsMessage;
          if (msg.type === 'ready') {
            setStatus('active');
          } else if (msg.type === 'audio') {
            playerRef.current?.enqueue(msg.data);
          } else if (msg.type === 'input_transcript') {
            appendTurnTranscript('user', msg.text);
          } else if (msg.type === 'output_transcript') {
            appendTurnTranscript('agent', msg.text);
          } else if (msg.type === 'interrupted') {
            playerRef.current?.interrupt();
          } else if (msg.type === 'turn_complete') {
            finalizeOpenTurns();
          } else if (msg.type === 'error') {
            setError(msg.message);
            setErrorRetryAfter(msg.retryAfterSeconds);
            teardownMediaAndSocket();
            setStatus('idle');
          } else if (msg.type === 'closed') {
            if (!intentionalCloseRef.current) {
              teardownMediaAndSocket();
              setStatus('idle');
            }
          } else if (msg.type === 'session_revoked') {
            teardownMediaAndSocket();
            setStatus('idle');
            triggerUnauthorized(msg.reason === 'signed_in_elsewhere' ? 'replaced' : 'expired');
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        if (!intentionalCloseRef.current) {
          setError('No se pudo conectar con el agente de voz. Intenta nuevamente.');
          teardownMediaAndSocket();
          setStatus('idle');
        }
      };

      ws.onclose = () => {
        if (!intentionalCloseRef.current) {
          teardownMediaAndSocket();
          setStatus('idle');
        }
      };
    },
    [
      appendTurnTranscript,
      finalizeOpenTurns,
      onBeforeStartMic,
      selectedMicId,
      teardownMediaAndSocket,
    ]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const interruptAndSpeak = useCallback(() => {
    playerRef.current?.interrupt();
    isAiSpeakingRef.current = false;
    setIsAiSpeaking(false);
    setIsMuted(false);
    isMutedRef.current = false;
  }, []);

  const requestRepeat = useCallback(() => {
    playerRef.current?.interrupt();
    sendWs({
      type: 'prompt',
      text: 'Please repeat the last practice phrase clearly at a slightly slower pace, then wait silently for my interpretation.',
    });
  }, [sendWs]);

  const requestNextPhrase = useCallback(() => {
    playerRef.current?.interrupt();
    sendWs({
      type: 'prompt',
      text: 'Skip ahead and speak the next practice phrase in the scenario now, then wait silently for my interpretation.',
    });
  }, [sendWs]);

  const fetchFeedbackReport = useCallback(
    async (payload: {
      pair: PracticeSessionConfig['pair'];
      scenarioTitle: string;
      appLocale?: AppLocale;
      transcript: Array<{ role: 'agent' | 'user'; text: string }>;
    }) => {
      lastFeedbackPayloadRef.current = payload;
      setStatus('evaluating');
      setFeedbackError(null);
      setFeedbackRetryAfter(undefined);
      try {
        const res = await authFetch('/api/practice/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as PracticeFeedbackReport & {
          error?: string;
          retryAfterSeconds?: number;
        };
        if (!res.ok) {
          setFeedbackRetryAfter(
            typeof data?.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined
          );
          throw new Error(data?.error || 'No se pudo generar el feedback final.');
        }
        setFeedback(data as PracticeFeedbackReport);
      } catch (err) {
        setFeedbackError(
          err instanceof Error ? err.message : 'No se pudo generar el resumen de feedback.'
        );
      } finally {
        setStatus('idle');
      }
    },
    []
  );

  const stopAndGetFeedback = useCallback(async () => {
    const configSnapshot = activeConfigRef.current;
    const transcriptSnapshot = turnsRef.current
      .map((t) => ({ role: t.role, text: t.text.trim() }))
      .filter((t) => t.text.length > 0);

    teardownMediaAndSocket();
    finalizeOpenTurns();

    if (!configSnapshot || transcriptSnapshot.length === 0) {
      setStatus('idle');
      return;
    }

    // Brief settle so the live voice socket closes cleanly before requesting concise feedback
    setStatus('evaluating');
    await new Promise((resolve) => window.setTimeout(resolve, 250));

    await fetchFeedbackReport({
      pair: configSnapshot.pair,
      scenarioTitle: configSnapshot.scenarioTitle,
      appLocale: configSnapshot.appLocale,
      transcript: transcriptSnapshot,
    });
  }, [fetchFeedbackReport, finalizeOpenTurns, teardownMediaAndSocket]);

  const retryFeedback = useCallback(async () => {
    const payload = lastFeedbackPayloadRef.current;
    if (payload) {
      await fetchFeedbackReport(payload);
      return;
    }
    const configSnapshot = activeConfigRef.current;
    const transcriptSnapshot = turnsRef.current
      .map((t) => ({ role: t.role, text: t.text.trim() }))
      .filter((t) => t.text.length > 0);
    if (configSnapshot && transcriptSnapshot.length > 0) {
      await fetchFeedbackReport({
        pair: configSnapshot.pair,
        scenarioTitle: configSnapshot.scenarioTitle,
        appLocale: configSnapshot.appLocale,
        transcript: transcriptSnapshot,
      });
    }
  }, [fetchFeedbackReport]);

  const retryLastSession = useCallback(async () => {
    const cfg = activeConfigRef.current;
    if (cfg) {
      await startSession(cfg);
    }
  }, [startSession]);

  const cancelSession = useCallback(() => {
    teardownMediaAndSocket();
    setStatus('idle');
    setFeedback(null);
    setFeedbackError(null);
    setFeedbackRetryAfter(undefined);
    setError(null);
    setErrorRetryAfter(undefined);
    setTurns([]);
  }, [teardownMediaAndSocket]);

  const clearFeedback = useCallback(() => {
    setFeedback(null);
    setFeedbackError(null);
    setFeedbackRetryAfter(undefined);
    lastFeedbackPayloadRef.current = null;
    setTurns([]);
  }, []);

  const dismissError = useCallback(() => {
    setError(null);
    setErrorRetryAfter(undefined);
  }, []);

  return {
    status,
    isAiSpeaking,
    isMuted,
    autoPauseMic,
    setAutoPauseMic,
    micLevel,
    turns,
    error,
    errorRetryAfter,
    activeConfig,
    feedback,
    feedbackError,
    feedbackRetryAfter,
    elapsedSeconds,
    startSession,
    retryLastSession,
    dismissError,
    toggleMute,
    interruptAndSpeak,
    requestRepeat,
    requestNextPhrase,
    stopAndGetFeedback,
    retryFeedback,
    cancelSession,
    clearFeedback,
  };
}
