import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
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
import { RetryAlert } from './RetryAlert';
import type {
  LanguagePair,
  PracticeDirection,
  PracticeLevel,
  PracticeModeKind,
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

interface PresetScenario {
  id: string;
  category: string;
  title: string;
  preview: string;
  mode: PracticeModeKind;
  prompt: string;
  defaultTurns: number;
}

const PRESET_SCENARIOS: PresetScenario[] = [
  {
    id: 'gastro-dr-dan',
    category: 'Médico',
    title: 'Gastroenterología · Dr. Dan',
    preview:
      '«Hello, I’m Dr. Dan, I’ll be helping you in gastroenterology today…» — consulta, síntomas y seguimiento.',
    mode: 'scenario',
    prompt:
      'Roleplay a realistic gastroenterology consultation. Start as Dr. Dan introducing yourself ("Hello, I am Dr. Dan, I will be helping you in gastroenterology today" or equivalent in the chosen language). Cover chief complaint (stomach pain/reflux), symptom duration, diet/medications, endoscopy explanation, and follow-up plan.',
    defaultTurns: 6,
  },
  {
    id: 'er-triage',
    category: 'Médico',
    title: 'Urgencias · Triage',
    preview: 'Evaluación inicial: nivel de dolor, alergias, medicamentos actuales y signos de alerta.',
    mode: 'scenario',
    prompt:
      'Roleplay an emergency room triage intake between a triage nurse and a patient with acute symptoms. Cover pain scale, onset time, known allergies, current prescriptions, and next steps.',
    defaultTurns: 6,
  },
  {
    id: 'pharmacy-rx',
    category: 'Farmacia',
    title: 'Farmacia y Dosificación',
    preview: 'Indicaciones de receta, horarios de toma, efectos secundarios y precauciones.',
    mode: 'scenario',
    prompt:
      'Roleplay a pharmacist counseling a patient picking up a new antibiotic and stomach protector. Cover dosage schedule, taking with food, common side effects, and when to call the doctor.',
    defaultTurns: 6,
  },
  {
    id: 'insurance-support',
    category: 'Servicios',
    title: 'Seguro Médico · Cobertura',
    preview: 'Verificación de póliza, copago, deducible y autorización previa para un estudio.',
    mode: 'scenario',
    prompt:
      'Roleplay a health insurance member services call about prior authorization for an ultrasound, copay amount, in-network clinic options, and claim reference number.',
    defaultTurns: 6,
  },
  {
    id: 'legal-intake',
    category: 'Legal',
    title: 'Entrevista Legal / Inmigración',
    preview: 'Verificación de identidad, fechas de entrada, documentos y aclaraciones formales.',
    mode: 'scenario',
    prompt:
      'Roleplay a formal legal intake interview with accurate register. Cover identity confirmation, address history, hearing date notice, supporting documents, and oath reminder.',
    defaultTurns: 6,
  },
  {
    id: 'rapid-drills',
    category: 'Agilidad',
    title: 'Frases Sueltas · Entrenamiento Rápido',
    preview: 'Oraciones cortas e independientes para practicar retención, precisión y rapidez.',
    mode: 'drills',
    prompt:
      'Deliver varied standalone consecutive interpreting sentences mixing healthcare, customer service, and everyday professional situations, increasing slightly in precision.',
    defaultTurns: 8,
  },
];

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
  const [selectedPresetId, setSelectedPresetId] = useState<string>(PRESET_SCENARIOS[0].id);
  const [customTopic, setCustomTopic] = useState('');
  const [direction, setDirection] = useState<PracticeDirection>('alternating');
  const [level, setLevel] = useState<PracticeLevel>('intermediate');
  const [voiceName, setVoiceName] = useState<PracticeVoiceName>('Zephyr');
  const [savedVocabWords, setSavedVocabWords] = useState<Set<string>>(() => new Set());
  const [showReviewTranscript, setShowReviewTranscript] = useState(false);

  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const agent = usePracticeAgent({
    selectedMicId,
    onBeforeStartMic,
  });

  const foreignCode = activePair === 'pt-es' ? 'PT' : 'EN';

  const selectedPreset = useMemo(
    () => PRESET_SCENARIOS.find((p) => p.id === selectedPresetId) ?? PRESET_SCENARIOS[0],
    [selectedPresetId]
  );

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
    };
  };

  const handleStartPractice = () => {
    setSavedVocabWords(new Set());
    setShowReviewTranscript(false);
    void agent.startSession(buildConfig());
  };

  const handleRestartSameScenario = () => {
    setSavedVocabWords(new Set());
    setShowReviewTranscript(false);
    const cfg = agent.activeConfig ?? buildConfig();
    void agent.startSession(cfg);
  };

  const handleSaveSuggestedWord = (item: {
    word: string;
    language: 'en' | 'pt' | 'es';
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
          Preparando tu feedback final…
        </h2>
        <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
          Revisando precisión, terminología y oportunidades de mejora de tu sesión.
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
              Feedback final · {agent.activeConfig?.scenarioTitle || 'Sesión de práctica'} ·{' '}
              <span className="font-mono tabular-nums">{formatDuration(agent.elapsedSeconds)}</span>
            </p>
            <h2 className="mt-1 font-display text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-100">
              Resumen de tu interpretación
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleRestartSameScenario}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 dark:border-[#2A303C] dark:bg-[#13161B] dark:text-zinc-200 dark:hover:bg-[#1C212A]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Repetir escenario</span>
            </button>
            <button
              type="button"
              onClick={agent.clearFeedback}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <span>Nueva práctica</span>
            </button>
          </div>
        </div>

        {agent.feedbackError && (
          <RetryAlert
            message={agent.feedbackError}
            retryAfterSeconds={agent.feedbackRetryAfter}
            onRetry={agent.retryFeedback}
            retrying={agent.status === 'evaluating'}
            retryLabel="Reintentar feedback"
            tone="amber"
          />
        )}

        {agent.feedback && (
          <div className="space-y-6">
            {/* Summary + Strengths */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-[#23272F] dark:bg-[#13161B] lg:col-span-7">
                <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Evaluación breve
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {agent.feedback.summary}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-[#23272F] dark:bg-[#13161B] lg:col-span-5">
                <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Lo que hiciste bien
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
                    Completa al menos 2 turnos de voz para recibir observaciones detalladas.
                  </p>
                )}
              </div>
            </div>

            {/* Key Corrections / Polish */}
            {agent.feedback.improvements.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-[#23272F] dark:bg-[#13161B]">
                <div className="border-b border-zinc-200 px-5 py-3.5 dark:border-[#23272F]">
                  <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Ajustes recomendados
                  </h3>
                </div>
                <ul className="divide-y divide-zinc-200/80 dark:divide-[#23272F]">
                  {agent.feedback.improvements.map((item, idx) => (
                    <li key={idx} className="px-5 py-4">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">Tu frase</p>
                          <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">
                            {item.original}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-blue-700 dark:text-blue-400">Opción más precisa</p>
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
                    Términos útiles de esta sesión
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
                              <span>Guardada</span>
                            </>
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Guardar en vocabulario</span>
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
              <span>Transcripción de la sesión ({agent.turns.length} intervenciones)</span>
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
                        {turn.role === 'agent' ? 'Agente IA' : 'Tú'}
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
        ? 'Conectando con agente de voz…'
        : agent.isAiSpeaking
          ? 'Agente hablando…'
          : agent.isMuted
            ? 'Micrófono silenciado'
            : 'Tu turno · Escuchando tu interpretación';

    return (
      <div className="mt-6 flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-[#23272F] dark:bg-[#13161B]">
        {/* Session Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-[#23272F]">
          <div className="min-w-0">
            <h2 className="truncate font-display text-base font-semibold text-zinc-950 dark:text-zinc-100">
              {agent.activeConfig?.scenarioTitle || 'Sesión de práctica'}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {agent.activeConfig?.pair === 'pt-es' ? 'Portugués ↔ Español' : 'Inglés ↔ Español'}
              <span aria-hidden="true"> · </span>
              <span>Voz {agent.activeConfig?.voiceName}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">{formatDuration(agent.elapsedSeconds)}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">
                {userTurnsCount}/{agent.activeConfig?.totalTurns ?? 6} respuestas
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
                El agente está iniciando el escenario…
              </p>
              <p className="mt-1 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
                Escucha la primera frase y luego interprétala en voz alta. El agente te dará un
                breve feedback y pasará a la siguiente parte.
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
                        {isAgent ? 'Agente IA' : 'Tu interpretación'}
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
              Nivel mic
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
              title="Evita que el micrófono capte la voz del agente cuando usas altavoces sin audífonos"
              className={`inline-flex min-h-[28px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                agent.autoPauseMic
                  ? 'border-zinc-300 bg-white text-zinc-800 dark:border-[#2F3746] dark:bg-[#181C23] dark:text-zinc-200'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Headphones className="h-3 w-3" aria-hidden="true" />
              <span>{agent.autoPauseMic ? 'Auto-pausa mic: Sí' : 'Manos libres (audífonos)'}</span>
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
                  <span>Hablar ahora</span>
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
                      <span>Activar micrófono</span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4" aria-hidden="true" />
                      <span>Silenciar mic</span>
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
                <span>Repetir</span>
              </button>

              <button
                type="button"
                onClick={agent.requestNextPhrase}
                disabled={agent.status !== 'active'}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-45 dark:border-[#2A303C] dark:bg-[#13161B] dark:text-zinc-200 dark:hover:bg-[#1C212A]"
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Siguiente frase</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void agent.stopAndGetFeedback()}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Terminar y ver feedback</span>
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
          retryLabel="Reintentar sesión"
          tone="red"
        />
      )}

      {/* Compact Voice & Pair Configuration Bar */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-[#23272F] dark:bg-[#13161B]">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-3">
            <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Idiomas
            </span>
            <div
              role="group"
              aria-label="Par de idiomas para practicar"
              className="inline-flex w-full items-center rounded-lg bg-zinc-100 p-0.5 dark:bg-[#0B0D10]"
            >
              {(
                [
                  { id: 'en-es', label: 'EN ↔ ES' },
                  { id: 'pt-es', label: 'PT ↔ ES' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangePair(opt.id)}
                  aria-pressed={activePair === opt.id}
                  className={`min-h-[34px] flex-1 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    activePair === opt.id
                      ? 'bg-white text-zinc-950 shadow-xs dark:bg-[#1E232D] dark:text-white'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-4">
            <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Dirección
            </span>
            <div
              role="group"
              aria-label="Dirección de interpretación"
              className="inline-flex w-full items-center rounded-lg bg-zinc-100 p-0.5 dark:bg-[#0B0D10]"
            >
              {(
                [
                  { id: 'alternating', label: 'Alterno' },
                  { id: 'foreign-to-es', label: `${foreignCode} → ES` },
                  { id: 'es-to-foreign', label: `ES → ${foreignCode}` },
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
              Nivel
            </span>
            <div
              role="group"
              aria-label="Nivel de dificultad"
              className="inline-flex w-full items-center rounded-lg bg-zinc-100 p-0.5 dark:bg-[#0B0D10]"
            >
              {(
                [
                  { id: 'basic', label: 'Básico' },
                  { id: 'intermediate', label: 'Medio' },
                  { id: 'advanced', label: 'Avanzado' },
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
              Voz del agente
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

        {/* Custom Scenario Input + Primary CTA */}
        <div className="mt-4 flex flex-col gap-3 border-t border-zinc-200 pt-4 dark:border-[#23272F] sm:flex-row sm:items-end">
          <div className="flex-1">
            <label
              htmlFor="custom-practice-topic"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Tema o escenario personalizado (opcional)
            </label>
            <input
              id="custom-practice-topic"
              type="text"
              value={customTopic}
              onChange={(e) => setCustomTopic(e.target.value)}
              placeholder="Ej. Consulta de pediatría, entrevista bancaria, reclamo de vuelo…"
              className="w-full rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
          </div>

          <button
            type="button"
            onClick={handleStartPractice}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:ring-offset-[#13161B]"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            <span>Iniciar práctica por voz</span>
          </button>
        </div>
      </div>

      {/* Preset Scenarios Grid */}
      <div>
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Escenarios y frases listos para practicar
          </h2>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            El agente habla una frase, escucha tu interpretación, da feedback breve y continúa
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
          {PRESET_SCENARIOS.map((preset) => {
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
      </div>
    </div>
  );
}
