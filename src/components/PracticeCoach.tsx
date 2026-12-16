import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  SkipForward,
  Square,
  Volume2,
} from 'lucide-react';
import { usePracticeAgent } from '../hooks/usePracticeAgent';
import { useI18n } from '../lib/i18n';
import { LANGUAGE_PAIR_OPTIONS, getLangMeta, getPairMeta } from '../lib/languagePairs';
import { PRESET_CATEGORIES, PRESET_SCENARIOS } from '../lib/practiceScenarios';
import { loadHidePracticePresets, saveHidePracticePresets } from '../lib/storage';
import { RetryAlert } from './RetryAlert';
import type {
  DetectedLanguage,
  LanguagePair,
  PracticeDirection,
  PracticeLevel,
  PracticeSessionConfig,
  PracticeVoiceName,
  VocabItem,
} from '../types';

interface PracticeCoachProps {
  activePair: LanguagePair;
  onChangePair: (pair: LanguagePair) => void;
  selectedMicId?: string;
  onBeforeStartMic?: () => void;
  onSaveVocab: (item: Omit<VocabItem, 'id'>) => void;
}

interface BrowserSpeechRecognitionEvent {
  results: {
    [index: number]: {
      [index: number]: { transcript: string };
    };
    length: number;
  };
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const VOICE_OPTIONS: Array<{ id: PracticeVoiceName; label: string }> = [
  { id: 'Zephyr', label: 'Zephyr' },
  { id: 'Kore', label: 'Kore' },
  { id: 'Puck', label: 'Puck' },
  { id: 'Charon', label: 'Charon' },
];

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function PracticeCoach({
  activePair,
  onChangePair,
  selectedMicId,
  onBeforeStartMic,
  onSaveVocab,
}: PracticeCoachProps) {
  const { locale, t, pairLabel } = useI18n();
  const [selectedPresetId, setSelectedPresetId] = useState<string>(PRESET_SCENARIOS[0].id);
  const [customTopic, setCustomTopic] = useState('');
  const [hidePresets, setHidePresets] = useState<boolean>(() => loadHidePracticePresets());
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [isDictatingTopic, setIsDictatingTopic] = useState(false);
  const [direction, setDirection] = useState<PracticeDirection>('alternating');
  const [level, setLevel] = useState<PracticeLevel>('intermediate');
  const [voiceName, setVoiceName] = useState<PracticeVoiceName>('Zephyr');
  const [savedVocabWords, setSavedVocabWords] = useState<Set<string>>(() => new Set());
  const [showReviewTranscript, setShowReviewTranscript] = useState(false);

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const dictationRef = useRef<BrowserSpeechRecognition | null>(null);

  const supportsTopicDictation = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  const agent = usePracticeAgent({
    selectedMicId,
    onBeforeStartMic,
  });

  const activePairMeta = getPairMeta(activePair);
  const langACode = getLangMeta(activePairMeta.langA).short;
  const langBCode = getLangMeta(activePairMeta.langB).short;

  const selectedPreset = useMemo(
    () => PRESET_SCENARIOS.find((p) => p.id === selectedPresetId) ?? PRESET_SCENARIOS[0],
    [selectedPresetId]
  );

  const filteredPresets = useMemo(
    () =>
      selectedCategory === 'Todos'
        ? PRESET_SCENARIOS
        : PRESET_SCENARIOS.filter((p) => p.category === selectedCategory),
    [selectedCategory]
  );

  useEffect(() => {
    return () => {
      try {
        dictationRef.current?.stop();
      } catch {
        // ignore cleanup errors
      }
      dictationRef.current = null;
    };
  }, []);

  const handleToggleHidePresets = () => {
    setHidePresets((prev) => {
      const next = !prev;
      saveHidePracticePresets(next);
      return next;
    });
  };

  const handleToggleDictateTopic = () => {
    if (isDictatingTopic) {
      try {
        dictationRef.current?.stop();
      } catch {
        // ignore
      }
      dictationRef.current = null;
      setIsDictatingTopic(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    try {
      const recognition = new Ctor();
      recognition.lang =
        locale === 'en' ? 'en-US' : locale === 'pt' ? 'pt-BR' : locale === 'it' ? 'it-IT' : 'es-ES';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      recognition.onresult = (event) => {
        let spoken = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const chunk = event.results[i]?.[0]?.transcript;
          if (chunk) spoken += `${spoken ? ' ' : ''}${chunk.trim()}`;
        }
        if (spoken.trim()) {
          setCustomTopic(spoken.trim());
        }
      };
      recognition.onerror = () => {
        setIsDictatingTopic(false);
        dictationRef.current = null;
      };
      recognition.onend = () => {
        setIsDictatingTopic(false);
        dictationRef.current = null;
      };

      dictationRef.current = recognition;
      setIsDictatingTopic(true);
      recognition.start();
    } catch {
      setIsDictatingTopic(false);
      dictationRef.current = null;
    }
  };

  // Keep latest spoken turn visible during active session
  useEffect(() => {
    if (agent.status === 'active') {
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [agent.turns, agent.status]);

  const buildConfig = (): PracticeSessionConfig => {
    const trimmedCustom = customTopic.trim();
    if (trimmedCustom) {
      return {
        pair: activePair,
        direction,
        mode: 'scenario',
        scenarioTitle: trimmedCustom,
        scenarioPrompt: `Interactive consecutive interpreting practice focused on: ${trimmedCustom}. Speak realistic short segments one at a time, give brief feedback after each interpretation, and advance naturally.`,
        level,
        voiceName,
        totalTurns: 6,
        appLocale: locale,
      };
    }

    if (hidePresets) {
      return {
        pair: activePair,
        direction,
        mode: 'scenario',
        scenarioTitle: t('practice.whatScenario'),
        scenarioPrompt:
          'First greet the interpreter briefly and ask what scenario or topic they want to practice today. As soon as they tell you the scenario, immediately roleplay that exact scenario in short realistic consecutive interpreting turns, giving brief feedback after each interpretation.',
        level,
        voiceName,
        totalTurns: 6,
        appLocale: locale,
      };
    }

    return {
      pair: activePair,
      direction,
      mode: selectedPreset.mode,
      scenarioTitle: selectedPreset.title,
      scenarioPrompt: selectedPreset.prompt,
      level,
      voiceName,
      totalTurns: selectedPreset.defaultTurns,
      appLocale: locale,
    };
  };

  const handleStartPractice = () => {
    if (isDictatingTopic) {
      try {
        dictationRef.current?.stop();
      } catch {
        // ignore
      }
      setIsDictatingTopic(false);
    }
    setSavedVocabWords(new Set());
    setShowReviewTranscript(false);
    void agent.startSession(buildConfig());
  };

  const handleRestartSameScenario = () => {
    setSavedVocabWords(new Set());
    setShowReviewTranscript(false);
    const cfg: PracticeSessionConfig = {
      ...(agent.activeConfig ?? buildConfig()),
      appLocale: locale,
    };
    void agent.startSession(cfg);
  };

  const handleSaveSuggestedWord = (item: {
    word: string;
    language: DetectedLanguage;
    pronunciation: string;
    meaning: string;
    example: string;
  }) => {
    const key = item.word.toLowerCase();
    if (savedVocabWords.has(key)) return;
    onSaveVocab(item);
    setSavedVocabWords((prev) => new Set(prev).add(key));
  };

  const isLiveOrConnecting = agent.status === 'connecting' || agent.status === 'active';
  const isEvaluating = agent.status === 'evaluating';
  const hasFeedbackScreen = !isLiveOrConnecting && !isEvaluating && Boolean(agent.feedback || agent.feedbackError);

  const userTurnsCount = useMemo(
    () => agent.turns.filter((t) => t.role === 'user' && t.text.trim().length > 0).length,
    [agent.turns]
  );

  // 1. EVALUATING / GENERATING FEEDBACK STATE
  if (isEvaluating) {
    return (
      <div className="mt-6 rounded-xl border border-zinc-200 bg-white px-6 py-16 text-center dark:border-[#23272F] dark:bg-[#13161B]">
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-blue-700 dark:text-blue-400" aria-hidden="true" />
        <h2 className="mt-4 font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
          {t('practice.preparingFeedback')}
        </h2>
        <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
          {t('practice.preparingFeedbackDesc')}
        </p>
      </div>
    );
  }

  // 2. FINAL FEEDBACK REPORT STATE
  if (hasFeedbackScreen) {
    return (
      <div className="mt-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-4 dark:border-[#23272F]">
          <div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('practice.finalFeedback')} · {agent.activeConfig?.scenarioTitle || t('practice.title')} ·{' '}
              <span className="font-mono tabular-nums">{formatDuration(agent.elapsedSeconds)}</span>
            </p>
            <h2 className="mt-1 font-display text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-100">
              {t('practice.summaryTitle')}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleRestartSameScenario}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 dark:border-[#2A303C] dark:bg-[#13161B] dark:text-zinc-200 dark:hover:bg-[#1C212A]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('practice.repeatScenario')}</span>
            </button>
            <button
              type="button"
              onClick={agent.clearFeedback}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <span>{t('practice.newPractice')}</span>
            </button>
          </div>
        </div>

        {agent.feedbackError && (
          <RetryAlert
            message={agent.feedbackError}
            retryAfterSeconds={agent.feedbackRetryAfter}
            onRetry={agent.retryFeedback}
            retrying={agent.status === 'evaluating'}
            retryLabel={t('practice.repeat')}
            tone="amber"
          />
        )}

        {agent.feedback && (
          <div className="space-y-6">
            {/* Summary + Strengths */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-[#23272F] dark:bg-[#13161B] lg:col-span-7">
                <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('practice.briefEval')}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {agent.feedback.summary}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-[#23272F] dark:bg-[#13161B] lg:col-span-5">
                <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {t('practice.strengths')}
                </h3>
                {agent.feedback.strengths.length > 0 ? (
                  <ul className="mt-2.5 space-y-2 text-sm text-zinc-700 dark:text-zinc-300">
                    {agent.feedback.strengths.map((s, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2.5 text-xs text-zinc-500 dark:text-zinc-400">
                    {t('practice.strengthsEmpty')}
                  </p>
                )}
              </div>
            </div>

            {/* Key Corrections / Polish */}
            {agent.feedback.improvements.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-[#23272F] dark:bg-[#13161B]">
                <div className="border-b border-zinc-200 px-5 py-3.5 dark:border-[#23272F]">
                  <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {t('practice.improvements')}
                  </h3>
                </div>
                <ul className="divide-y divide-zinc-200/80 dark:divide-[#23272F]">
                  {agent.feedback.improvements.map((item, idx) => (
                    <li key={idx} className="px-5 py-4">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">
                            {t('practice.yourPhrase')}
                          </p>
                          <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">
                            {item.original}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-blue-700 dark:text-blue-400">
                            {t('practice.betterOption')}
                          </p>
                          <p className="mt-1 text-sm font-medium text-zinc-950 dark:text-zinc-100">
                            {item.better}
                          </p>
                        </div>
                      </div>
                      <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">{item.tip}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Suggested Vocabulary to Save */}
            {agent.feedback.suggestedVocab.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-[#23272F] dark:bg-[#13161B]">
                <div className="border-b border-zinc-200 px-5 py-3.5 dark:border-[#23272F]">
                  <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {t('practice.usefulTerms')}
                  </h3>
                </div>
                <ul className="divide-y divide-zinc-200/80 dark:divide-[#23272F]">
                  {agent.feedback.suggestedVocab.map((term, idx) => {
                    const saved = savedVocabWords.has(term.word.toLowerCase());
                    return (
                      <li
                        key={`${term.word}-${idx}`}
                        className="flex flex-wrap items-start justify-between gap-4 px-5 py-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                              {term.word}
                            </span>
                            <span className="font-mono text-xs text-blue-700 dark:text-blue-400">
                              {term.pronunciation}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                            {term.meaning}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSaveSuggestedWord(term)}
                          disabled={saved}
                          className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                            saved
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400'
                              : 'border-zinc-200 bg-[#FAFAFA] text-zinc-800 hover:border-blue-300 hover:text-blue-700 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-200 dark:hover:border-blue-700 dark:hover:text-blue-400'
                          }`}
                        >
                          {saved ? (
                            <>
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{t('practice.saved')}</span>
                            </>
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{t('practice.saveToVocab')}</span>
                            </>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Collapsible Session Transcript */}
        {agent.turns.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-[#23272F] dark:bg-[#13161B]">
            <button
              type="button"
              onClick={() => setShowReviewTranscript((prev) => !prev)}
              className="flex w-full items-center justify-between px-5 py-3.5 text-left text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-[#181C23]"
            >
              <span>{t('practice.sessionTranscript', { count: agent.turns.length })}</span>
              {showReviewTranscript ? (
                <ChevronUp className="h-4 w-4 text-zinc-400" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-zinc-400" aria-hidden="true" />
              )}
            </button>
            {showReviewTranscript && (
              <div className="divide-y divide-zinc-200/80 border-t border-zinc-200 dark:divide-[#23272F] dark:border-[#23272F]">
                {agent.turns.map((turn) => (
                  <div key={turn.id} className="px-5 py-3">
                    <div className="flex items-center gap-2 text-xs text-zinc-400 dark:text-zinc-500">
                      <span
                        className={
                          turn.role === 'agent'
                            ? 'font-medium text-blue-700 dark:text-blue-400'
                            : 'font-medium text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        {turn.role === 'agent' ? t('practice.aiAgent') : t('practice.you')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{turn.timestamp}</span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                      {turn.text}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // 3. LIVE VOICE SESSION STATE
  if (isLiveOrConnecting) {
    const activeStatusLabel =
      agent.status === 'connecting'
        ? t('practice.connectingAgent')
        : agent.isAiSpeaking
          ? t('practice.agentSpeaking')
          : agent.isMuted
            ? t('practice.micMuted')
            : t('practice.yourTurn');

    return (
      <div className="mt-6 flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-[#23272F] dark:bg-[#13161B]">
        {/* Session Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-[#23272F]">
          <div className="min-w-0">
            <h2 className="truncate font-display text-base font-semibold text-zinc-950 dark:text-zinc-100">
              {agent.activeConfig?.scenarioTitle || t('practice.title')}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {pairLabel(agent.activeConfig?.pair ?? activePair)}
              <span aria-hidden="true"> · </span>
              <span>{t('practice.voiceLabel', { voice: agent.activeConfig?.voiceName ?? '' })}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">{formatDuration(agent.elapsedSeconds)}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">
                {t('practice.responsesCount', {
                  done: userTurnsCount,
                  total: agent.activeConfig?.totalTurns ?? 6,
                })}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-2 text-xs font-medium ${
                agent.status === 'connecting'
                  ? 'text-zinc-500 dark:text-zinc-400'
                  : agent.isAiSpeaking
                    ? 'text-blue-700 dark:text-blue-400'
                    : agent.isMuted
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {agent.status === 'connecting' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : agent.isAiSpeaking ? (
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : agent.isMuted ? (
                <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{activeStatusLabel}</span>
            </span>
          </div>
        </div>

        {/* Live Dialogue Transcript */}
        <div className="transcript-scroll h-[380px] overflow-y-auto px-5 py-4 sm:h-[420px]">
          {agent.turns.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <Loader2 className="h-5 w-5 animate-spin text-zinc-400" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-zinc-800 dark:text-zinc-200">
                {t('practice.agentStarting')}
              </p>
              <p className="mt-1 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
                {t('practice.agentStartingDesc')}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {agent.turns.map((turn) => {
                const isAgent = turn.role === 'agent';
                return (
                  <div
                    key={turn.id}
                    className={`flex flex-col ${isAgent ? 'items-start' : 'items-end'}`}
                  >
                    <div className="mb-1 flex items-center gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                      <span
                        className={
                          isAgent
                            ? 'font-medium text-blue-700 dark:text-blue-400'
                            : 'font-medium text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        {isAgent ? t('practice.aiAgent') : t('practice.yourInterpretation')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{turn.timestamp}</span>
                    </div>
                    <div
                      className={`max-w-[85%] rounded-xl border px-4 py-3 text-sm leading-relaxed ${
                        isAgent
                          ? 'border-zinc-200 bg-[#FAFAFA] text-zinc-900 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100'
                          : 'border-blue-200/80 bg-blue-50/70 text-zinc-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-zinc-100'
                      }`}
                    >
                      {turn.text}
                    </div>
                  </div>
                );
              })}
              <div ref={feedEndRef} />
            </div>
          )}
        </div>

        {/* Voice Control Dock */}
        <div className="border-t border-zinc-200 bg-[#FAFAFA] px-5 py-4 dark:border-[#23272F] dark:bg-[#0F1217]">
          {/* Real microphone input meter */}
          <div className="mb-3.5 flex items-center gap-3">
            <span className="shrink-0 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              {t('practice.micLevel')}
            </span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-[#23272F]">
              <div
                className="h-full rounded-full bg-emerald-600 transition-[width] duration-100 dark:bg-emerald-500"
                style={{ width: `${agent.micLevel}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => agent.setAutoPauseMic(!agent.autoPauseMic)}
              aria-pressed={agent.autoPauseMic}
              className={`inline-flex min-h-[28px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                agent.autoPauseMic
                  ? 'border-zinc-300 bg-white text-zinc-800 dark:border-[#2F3746] dark:bg-[#181C23] dark:text-zinc-200'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Headphones className="h-3 w-3" aria-hidden="true" />
              <span>{agent.autoPauseMic ? t('practice.autoPauseYes') : t('practice.handsFree')}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {agent.isAiSpeaking ? (
                <button
                  type="button"
                  onClick={agent.interruptAndSpeak}
                  className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  <span>{t('practice.speakNow')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={agent.toggleMute}
                  className={`inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
                    agent.isMuted
                      ? 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                      : 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white'
                  }`}
                >
                  {agent.isMuted ? (
                    <>
                      <MicOff className="h-4 w-4" aria-hidden="true" />
                      <span>{t('practice.unmuteMic')}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4" aria-hidden="true" />
                      <span>{t('practice.muteMic')}</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={agent.requestRepeat}
                disabled={agent.status !== 'active'}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-45 dark:border-[#2A303C] dark:bg-[#13161B] dark:text-zinc-200 dark:hover:bg-[#1C212A]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('practice.repeat')}</span>
              </button>

              <button
                type="button"
                onClick={agent.requestNextPhrase}
                disabled={agent.status !== 'active'}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-45 dark:border-[#2A303C] dark:bg-[#13161B] dark:text-zinc-200 dark:hover:bg-[#1C212A]"
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('practice.nextPhrase')}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void agent.stopAndGetFeedback()}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('practice.finishAndFeedback')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 4. SETUP / SCENARIO PICKER STATE
  return (
    <div className="mt-6 space-y-6">
      {agent.error && (
        <RetryAlert
          message={agent.error}
          retryAfterSeconds={agent.errorRetryAfter}
          onRetry={agent.activeConfig ? agent.retryLastSession : undefined}
          onDismiss={agent.dismissError}
          retryLabel={t('practice.repeat')}
          tone="red"
        />
      )}

      {/* Compact Voice & Pair Configuration Bar */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-[#23272F] dark:bg-[#13161B]">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-3">
            <label
              htmlFor="practice-language-pair"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              {t('practice.availableLanguages')}
            </label>
            <div className="relative">
              <select
                id="practice-language-pair"
                value={activePair}
                onChange={(e) => onChangePair(e.target.value as LanguagePair)}
                className="h-[38px] w-full appearance-none rounded-lg border border-zinc-200 bg-[#FAFAFA] pl-3 pr-8 text-xs font-medium text-zinc-900 focus-visible:border-blue-600 focus-visible:outline-none dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100"
              >
                {LANGUAGE_PAIR_OPTIONS.map((opt) => (
                  <option
                    key={opt.id}
                    value={opt.id}
                    className="bg-white text-zinc-900 dark:bg-[#13161B] dark:text-zinc-100"
                  >
                    {pairLabel(opt.id)}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500 dark:text-zinc-400"
                aria-hidden="true"
              />
            </div>
          </div>

          <div className="md:col-span-4">
            <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {t('practice.direction')}
            </span>
            <div
              role="group"
              aria-label={t('practice.direction')}
              className="inline-flex w-full items-center rounded-lg bg-zinc-100 p-0.5 dark:bg-[#0B0D10]"
            >
              {(
                [
                  { id: 'alternating', label: t('practice.alternating') },
                  { id: 'foreign-to-es', label: `${langACode} → ${langBCode}` },
                  { id: 'es-to-foreign', label: `${langBCode} → ${langACode}` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDirection(opt.id)}
                  aria-pressed={direction === opt.id}
                  className={`min-h-[34px] flex-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                    direction === opt.id
                      ? 'bg-white text-zinc-950 shadow-xs dark:bg-[#1E232D] dark:text-white'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-3">
            <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {t('practice.level')}
            </span>
            <div
              role="group"
              aria-label={t('practice.level')}
              className="inline-flex w-full items-center rounded-lg bg-zinc-100 p-0.5 dark:bg-[#0B0D10]"
            >
              {(
                [
                  { id: 'basic', label: t('practice.levelBasic') },
                  { id: 'intermediate', label: t('practice.levelMedium') },
                  { id: 'advanced', label: t('practice.levelAdvanced') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLevel(opt.id)}
                  aria-pressed={level === opt.id}
                  className={`min-h-[34px] flex-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                    level === opt.id
                      ? 'bg-white text-zinc-950 shadow-xs dark:bg-[#1E232D] dark:text-white'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="practice-voice"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              {t('practice.agentVoice')}
            </label>
            <select
              id="practice-voice"
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value as PracticeVoiceName)}
              className="h-[38px] w-full rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 text-xs font-medium text-zinc-900 focus-visible:border-blue-600 focus-visible:outline-none dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Custom Scenario Input + Dictation + Primary CTA */}
        <div className="mt-4 flex flex-col gap-3 border-t border-zinc-200 pt-4 dark:border-[#23272F] sm:flex-row sm:items-end">
          <div className="flex-1">
            <label
              htmlFor="custom-practice-topic"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              {t('practice.whatScenario')}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="custom-practice-topic"
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder={t('practice.scenarioPlaceholder')}
                className="w-full rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
              {supportsTopicDictation && (
                <button
                  type="button"
                  onClick={handleToggleDictateTopic}
                  aria-pressed={isDictatingTopic}
                  title={t('practice.dictate')}
                  className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    isDictatingTopic
                      ? 'border-red-500 bg-red-50 text-red-700 dark:border-red-500/80 dark:bg-red-950/40 dark:text-red-300'
                      : 'border-zinc-200 bg-[#FAFAFA] text-zinc-700 hover:bg-zinc-100 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-300 dark:hover:bg-[#1C212A]'
                  }`}
                >
                  {isDictatingTopic ? (
                    <>
                      <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('transcript.listening')}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('practice.dictate')}</span>
                    </>
                  )}
                </button>
              )}
            </div>
            {hidePresets && !customTopic.trim() && (
              <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                {t('practice.voiceAskHint')}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleStartPractice}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:ring-offset-[#13161B]"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            <span>{t('practice.startVoice')}</span>
          </button>
        </div>
      </div>

      {/* Preset Scenarios Section with Hide / Show Toggle */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t('practice.presetHeading')} ({PRESET_SCENARIOS.length})
            </h2>
          </div>

          <button
            type="button"
            onClick={handleToggleHidePresets}
            aria-expanded={!hidePresets}
            className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-[#2A303C] dark:bg-[#13161B] dark:text-zinc-300 dark:hover:bg-[#1C212A]"
          >
            {hidePresets ? (
              <>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('practice.showPresets', { count: PRESET_SCENARIOS.length })}</span>
              </>
            ) : (
              <>
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('practice.hidePresets')}</span>
              </>
            )}
          </button>
        </div>

        {hidePresets ? (
          <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/60 px-4 py-3.5 text-xs text-zinc-500 dark:border-[#23272F] dark:bg-[#101318] dark:text-zinc-400">
            Los escenarios predeterminados están ocultos. Escribe o dicta el escenario que quieras practicar arriba, o presiona{' '}
            <button
              type="button"
              onClick={handleToggleHidePresets}
              className="font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-400"
            >
              Mostrar escenarios
            </button>{' '}
            cuando necesites ideas.
          </div>
        ) : (
          <>
            {/* Category Filter Bar */}
            <div
              role="group"
              aria-label="Filtrar escenarios por categoría"
              className="mb-3.5 flex flex-wrap items-center gap-1.5"
            >
              {PRESET_CATEGORIES.map((category) => {
                const active = selectedCategory === category;
                const count =
                  category === 'Todos'
                    ? PRESET_SCENARIOS.length
                    : PRESET_SCENARIOS.filter((p) => p.category === category).length;
                const label = category === 'Todos' ? t('practice.allCategories') : category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setSelectedCategory(category)}
                    aria-pressed={active}
                    className={`min-h-[30px] whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/35 dark:text-blue-300'
                        : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 dark:border-[#23272F] dark:bg-[#13161B] dark:text-zinc-400 dark:hover:border-[#323947] dark:hover:text-zinc-200'
                    }`}
                  >
                    {label}{' '}
                    <span className="font-mono text-[11px] opacity-75 tabular-nums">({count})</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
              {filteredPresets.map((preset) => {
                const isSelected = !customTopic.trim() && selectedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setSelectedPresetId(preset.id);
                      setCustomTopic('');
                    }}
                    aria-pressed={isSelected}
                    className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/40 dark:border-blue-500 dark:bg-blue-950/25'
                        : 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50/60 dark:border-[#23272F] dark:bg-[#13161B] dark:hover:border-[#323947] dark:hover:bg-[#181C23]'
                    }`}
                  >
                    <div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {preset.category}
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">{preset.defaultTurns} turnos</span>
                      </p>
                      <h3 className="mt-1 font-display text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                        {preset.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {preset.preview}
                      </p>
                    </div>

                    <div className="mt-3 text-xs font-medium text-blue-700 dark:text-blue-400">
                      {isSelected ? 'Seleccionado' : 'Elegir escenario'}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
