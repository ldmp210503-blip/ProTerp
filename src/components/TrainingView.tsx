import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import type {
  AudioChannel,
  ChannelConnectionState,
  DetectedLanguage,
  LanguagePair,
  PracticeScenario,
  TranscriptEntry,
  VocabItem,
} from '../types';
import { authFetch } from '../lib/authClient';
import { useI18n } from '../lib/i18n';
import { LANGUAGE_PAIR_OPTIONS, getLangMeta, getPairMeta } from '../lib/languagePairs';
import { PracticeCoach } from './PracticeCoach';
import { RetryAlert } from './RetryAlert';

interface TrainingViewProps {
  vocab: VocabItem[];
  onAddVocab: (item: Omit<VocabItem, 'id'>) => void;
  onUpdateVocab: (id: string, updates: Partial<Omit<VocabItem, 'id'>>) => void;
  onDeleteVocab: (id: string) => void;
  scenarios: PracticeScenario[];
  onAddScenario: (scenario: Omit<PracticeScenario, 'id' | 'createdAt'>) => PracticeScenario;
  onDeleteScenario: (id: string) => void;
  activePair: LanguagePair;
  onChangePair: (pair: LanguagePair) => void;
  channels: Record<AudioChannel, { status: ChannelConnectionState; level: number; error: string | null }>;
  onToggleChannel: (channel: AudioChannel) => void;
  onStopTranslatorMic: () => void;
  selectedMicId?: string;
  liveEntries: TranscriptEntry[];
  interimByChannel: Record<AudioChannel, TranscriptEntry | null>;
}

type TrainingSubTab = 'coach' | 'vocab' | 'scenarios';
type VocabFilter = 'all' | DetectedLanguage;

function extractYouTubeVideoId(rawUrl: string): string | null {
  const input = rawUrl.trim();
  if (!input) return null;
  // Allow bare 11-char video ID too
  if (/^[A-Za-z0-9_-]{11}$/.test(input)) {
    return input;
  }
  try {
    const normalized = input.startsWith('http://') || input.startsWith('https://')
      ? input
      : `https://${input}`;
    const url = new URL(normalized);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const vParam = url.searchParams.get('v');
      if (vParam && /^[A-Za-z0-9_-]{11}$/.test(vParam)) {
        return vParam;
      }
      const segments = url.pathname.split('/').filter(Boolean);
      const markerIdx = segments.findIndex((s) => ['embed', 'shorts', 'live', 'v'].includes(s));
      if (markerIdx !== -1 && segments[markerIdx + 1]) {
        const candidate = segments[markerIdx + 1];
        return /^[A-Za-z0-9_-]{11}$/.test(candidate) ? candidate : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function getLangCodeLabel(lang: DetectedLanguage): string {
  return getLangMeta(lang).short;
}

export function TrainingView({
  vocab,
  onAddVocab,
  onUpdateVocab,
  onDeleteVocab,
  scenarios,
  onAddScenario,
  onDeleteScenario,
  activePair,
  onChangePair,
  channels,
  onToggleChannel,
  onStopTranslatorMic,
  selectedMicId,
  liveEntries,
  interimByChannel,
}: TrainingViewProps) {
  const { locale, t, langName, pairLabel } = useI18n();
  const [subTab, setSubTab] = useState<TrainingSubTab>('coach');

  // Vocabulary form state
  const [wordInput, setWordInput] = useState('');
  const [langInput, setLangInput] = useState<DetectedLanguage>(
    () => getPairMeta(activePair).langA
  );
  const [pronunciationInput, setPronunciationInput] = useState('');
  const [meaningInput, setMeaningInput] = useState('');
  const [exampleInput, setExampleInput] = useState('');
  const [editingVocabId, setEditingVocabId] = useState<string | null>(null);
  const [vocabFormError, setVocabFormError] = useState<string | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  // Vocabulary filter & playback state
  const [vocabFilter, setVocabFilter] = useState<VocabFilter>('all');
  const [vocabSearch, setVocabSearch] = useState('');
  const [slowPlayback, setSlowPlayback] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);

  // Scenarios state
  const [youtubeUrlInput, setYoutubeUrlInput] = useState('');
  const [scenarioTitleInput, setScenarioTitleInput] = useState('');
  const [scenarioPairInput, setScenarioPairInput] = useState<LanguagePair>(activePair);
  const [scenarioError, setScenarioError] = useState<string | null>(null);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);

  // Quick-save word while practicing a scenario
  const [quickWord, setQuickWord] = useState('');
  const [quickSaving, setQuickSaving] = useState(false);

  const activeScenario = useMemo(
    () => scenarios.find((s) => s.id === activeScenarioId) ?? null,
    [scenarios, activeScenarioId]
  );

  const filteredVocab = useMemo(() => {
    const q = vocabSearch.trim().toLowerCase();
    return vocab.filter((item) => {
      if (vocabFilter !== 'all' && item.language !== vocabFilter) return false;
      if (!q) return true;
      return (
        item.word.toLowerCase().includes(q) ||
        item.pronunciation.toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q) ||
        item.example.toLowerCase().includes(q)
      );
    });
  }, [vocab, vocabFilter, vocabSearch]);

  const recentPracticeRows = useMemo(() => {
    const committedIds = new Set(liveEntries.map((entry) => entry.id));
    const live: TranscriptEntry[] = [];
    (['screen', 'mic'] as AudioChannel[]).forEach((ch) => {
      const item = interimByChannel[ch];
      if (item && item.rawText.trim() && !committedIds.has(item.id)) live.push(item);
    });
    const seenIds = new Set<string>();
    return [...live, ...[...liveEntries].reverse()]
      .filter((item) => {
        if (seenIds.has(item.id)) return false;
        seenIds.add(item.id);
        return true;
      })
      .slice(0, 12);
  }, [liveEntries, interimByChannel]);

  const resetVocabForm = () => {
    setWordInput('');
    setPronunciationInput('');
    setMeaningInput('');
    setExampleInput('');
    setEditingVocabId(null);
    setVocabFormError(null);
  };

  const [lookupRetryAfter, setLookupRetryAfter] = useState<number | undefined>(undefined);
  const [vocabLookupFailed, setVocabLookupFailed] = useState(false);

  const handleLookupWord = async () => {
    const cleaned = wordInput.trim();
    if (!cleaned) {
      setVocabLookupFailed(false);
      setVocabFormError('Escribe primero la palabra para autocompletar su pronunciación y significado.');
      return;
    }
    setLookupLoading(true);
    setVocabFormError(null);
    setLookupRetryAfter(undefined);
    setVocabLookupFailed(false);
    try {
      const res = await authFetch('/api/vocab/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word: cleaned, language: langInput, appLocale: locale }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLookupRetryAfter(
          typeof data?.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined
        );
        setVocabLookupFailed(true);
        throw new Error(data?.error || 'No se pudo consultar la palabra.');
      }
      if (data.pronunciation) setPronunciationInput(data.pronunciation);
      if (data.meaning) setMeaningInput(data.meaning);
      if (data.example) setExampleInput(data.example);
    } catch (err) {
      setVocabLookupFailed(true);
      setVocabFormError(
        err instanceof Error ? err.message : 'No se pudo autocompletar la palabra.'
      );
    } finally {
      setLookupLoading(false);
    }
  };

  const handleVocabSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanedWord = wordInput.trim();
    const cleanedMeaning = meaningInput.trim();
    if (!cleanedWord) {
      setVocabFormError('Escribe la palabra o expresión.');
      return;
    }
    if (!cleanedMeaning) {
      setVocabFormError('Escribe el significado o pulsa «Autocompletar».');
      return;
    }

    const payload = {
      word: cleanedWord,
      language: langInput,
      pronunciation: pronunciationInput.trim(),
      meaning: cleanedMeaning,
      example: exampleInput.trim(),
    };

    if (editingVocabId) {
      onUpdateVocab(editingVocabId, payload);
    } else {
      onAddVocab(payload);
    }
    resetVocabForm();
  };

  const startEditVocab = (item: VocabItem) => {
    setEditingVocabId(item.id);
    setWordInput(item.word);
    setLangInput(item.language);
    setPronunciationInput(item.pronunciation);
    setMeaningInput(item.meaning);
    setExampleInput(item.example);
    setVocabFormError(null);
  };

  const speakFallbackBrowser = (text: string, language: DetectedLanguage) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = getLangMeta(language).bcp47;
    utter.rate = slowPlayback ? 0.72 : 0.96;
    utter.onend = () => setPlayingId(null);
    utter.onerror = () => setPlayingId(null);
    window.speechSynthesis.speak(utter);
  };

  const handleListenWord = async (item: VocabItem) => {
    setTtsError(null);
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current = null;
    }

    const cacheKey = `${item.language}:${item.word.trim().toLowerCase()}`;
    setPlayingId(item.id);

    const playDataUrl = (dataUrl: string) => {
      const audio = new Audio(dataUrl);
      audio.playbackRate = slowPlayback ? 0.75 : 1.0;
      currentAudioRef.current = audio;
      audio.onended = () => {
        setPlayingId((curr) => (curr === item.id ? null : curr));
      };
      audio.onerror = () => {
        setPlayingId((curr) => (curr === item.id ? null : curr));
      };
      void audio.play().catch(() => {
        speakFallbackBrowser(item.word, item.language);
      });
    };

    const cached = audioCacheRef.current.get(cacheKey);
    if (cached) {
      playDataUrl(cached);
      return;
    }

    try {
      const res = await authFetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: item.word, language: item.language }),
      });
      const data = await res.json();
      if (!res.ok || !data?.audioBase64) {
        throw new Error(data?.error || 'TTS no disponible');
      }
      const dataUrl = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
      audioCacheRef.current.set(cacheKey, dataUrl);
      playDataUrl(dataUrl);
    } catch {
      // Seamless fallback to browser speech synthesis so the button always works
      if ('speechSynthesis' in window) {
        speakFallbackBrowser(item.word, item.language);
      } else {
        setTtsError('No se pudo reproducir el audio en este momento.');
        setPlayingId(null);
      }
    }
  };

  const handleAddScenarioSubmit = (e: FormEvent) => {
    e.preventDefault();
    const videoId = extractYouTubeVideoId(youtubeUrlInput);
    if (!videoId) {
      setScenarioError(
        'Pega un enlace válido de YouTube (por ejemplo, https://www.youtube.com/watch?v=... o https://youtu.be/...).'
      );
      return;
    }
    const cleanTitle =
      scenarioTitleInput.trim() ||
      `Escenario ${scenarios.length + 1} (${getPairMeta(scenarioPairInput).shortLabel})`;

    const created = onAddScenario({
      title: cleanTitle,
      youtubeUrl: youtubeUrlInput.trim(),
      videoId,
      pair: scenarioPairInput,
      notes: '',
    });

    setYoutubeUrlInput('');
    setScenarioTitleInput('');
    setScenarioError(null);
    onChangePair(created.pair);
    setActiveScenarioId(created.id);
  };

  const handleOpenScenario = (scenario: PracticeScenario) => {
    onChangePair(scenario.pair);
    setActiveScenarioId(scenario.id);
  };

  const handleQuickSaveWord = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = quickWord.trim();
    if (!cleaned || !activeScenario) return;
    const targetLang: DetectedLanguage = getPairMeta(activeScenario.pair).langA;
    setQuickSaving(true);
    try {
      const res = await authFetch('/api/vocab/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word: cleaned, language: targetLang, appLocale: locale }),
      });
      const data = await res.json();
      onAddVocab({
        word: cleaned,
        language: targetLang,
        pronunciation: res.ok && data.pronunciation ? data.pronunciation : '',
        meaning: res.ok && data.meaning ? data.meaning : 'Guardada desde escenario de práctica',
        example: res.ok && data.example ? data.example : '',
      });
      setQuickWord('');
    } catch {
      onAddVocab({
        word: cleaned,
        language: targetLang,
        pronunciation: '',
        meaning: 'Guardada desde escenario de práctica',
        example: '',
      });
      setQuickWord('');
    } finally {
      setQuickSaving(false);
    }
  };

  const screenActive = channels.screen.status === 'listening';
  const micActive = channels.mic.status === 'listening';

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1160px] px-4 py-7 sm:px-6 sm:py-9">
        {/* Training Header + Sub-tabs */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-[#23272F]">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              {t('practice.title')}
            </h1>
            <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
              {t('practice.subtitle')}
            </p>
          </div>

          <div
            role="tablist"
            aria-label={t('practice.title')}
            className="inline-flex items-center rounded-lg bg-zinc-100 p-0.5 dark:bg-[#13161B]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'coach'}
              onClick={() => setSubTab('coach')}
              className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                subTab === 'coach'
                  ? 'bg-white text-zinc-950 shadow-xs dark:bg-[#1E232D] dark:text-white'
                  : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {t('practice.tabCoach')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'vocab'}
              onClick={() => setSubTab('vocab')}
              className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                subTab === 'vocab'
                  ? 'bg-white text-zinc-950 shadow-xs dark:bg-[#1E232D] dark:text-white'
                  : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {t('practice.tabVocab', { count: vocab.length })}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'scenarios'}
              onClick={() => setSubTab('scenarios')}
              className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                subTab === 'scenarios'
                  ? 'bg-white text-zinc-950 shadow-xs dark:bg-[#1E232D] dark:text-white'
                  : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {t('practice.tabVideos', { count: scenarios.length })}
            </button>
          </div>
        </div>

        {/* SUB-TAB 1: AI VOICE INTERPRETER COACH */}
        {subTab === 'coach' && (
          <PracticeCoach
            activePair={activePair}
            onChangePair={onChangePair}
            selectedMicId={selectedMicId}
            onBeforeStartMic={onStopTranslatorMic}
            onSaveVocab={onAddVocab}
          />
        )}

        {/* SUB-TAB 2: VOCABULARY LIST */}
        {subTab === 'vocab' && (
          <div className="mt-6">
            {/* Add / Edit Vocabulary Form */}
            <form
              onSubmit={handleVocabSubmit}
              className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-[#23272F] dark:bg-[#13161B]"
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="md:col-span-5">
                  <label
                    htmlFor="vocab-word"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Palabra o expresión
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="vocab-word"
                      type="text"
                      value={wordInput}
                      onChange={(e) => {
                        setWordInput(e.target.value);
                        if (vocabFormError) setVocabFormError(null);
                      }}
                      placeholder="Ej. Thorough, Acompanhamento…"
                      className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                    <button
                      type="button"
                      onClick={() => void handleLookupWord()}
                      disabled={lookupLoading || !wordInput.trim()}
                      title="Generar pronunciación escrita, significado y ejemplo automáticamente"
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:border-blue-300 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-300 dark:hover:border-blue-700 dark:hover:text-blue-400"
                    >
                      {lookupLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Autocompletar</span>
                    </button>
                  </div>
                </div>

                <div className="md:col-span-3">
                  <label
                    htmlFor="vocab-lang"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Idioma
                  </label>
                  <select
                    id="vocab-lang"
                    value={langInput}
                    onChange={(e) => setLangInput(e.target.value as DetectedLanguage)}
                    className="w-full rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 py-2 text-sm text-zinc-900 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100"
                  >
                    <option value="en">{langName('en')} (EN)</option>
                    <option value="pt">{langName('pt')} (PT)</option>
                    <option value="it">{langName('it')} (IT)</option>
                    <option value="es">{langName('es')} (ES)</option>
                  </select>
                </div>

                <div className="md:col-span-4">
                  <label
                    htmlFor="vocab-pron"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Pronunciación escrita
                  </label>
                  <input
                    id="vocab-pron"
                    type="text"
                    value={pronunciationInput}
                    onChange={(e) => setPronunciationInput(e.target.value)}
                    placeholder="Ej. /ˈθɜːr.oʊ/ · ZÉ-rou"
                    className="w-full rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 py-2 font-mono text-xs text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>

                <div className="md:col-span-6">
                  <label
                    htmlFor="vocab-meaning"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Significado
                  </label>
                  <input
                    id="vocab-meaning"
                    type="text"
                    value={meaningInput}
                    onChange={(e) => {
                      setMeaningInput(e.target.value);
                      if (vocabFormError) setVocabFormError(null);
                    }}
                    placeholder="Definición o traducción al español"
                    className="w-full rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>

                <div className="md:col-span-6">
                  <label
                    htmlFor="vocab-example"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Ejemplo de uso (opcional)
                  </label>
                  <input
                    id="vocab-example"
                    type="text"
                    value={exampleInput}
                    onChange={(e) => setExampleInput(e.target.value)}
                    placeholder="Frase corta usando la palabra"
                    className="w-full rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>
              </div>

              {vocabFormError && (
                vocabLookupFailed ? (
                  <RetryAlert
                    message={vocabFormError}
                    retryAfterSeconds={lookupRetryAfter}
                    onRetry={handleLookupWord}
                    retrying={lookupLoading}
                    onDismiss={() => {
                      setVocabFormError(null);
                      setVocabLookupFailed(false);
                    }}
                    tone="amber"
                    className="mt-3"
                  />
                ) : (
                  <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">
                    {vocabFormError}
                  </p>
                )
              )}

              <div className="mt-4 flex items-center justify-end gap-2.5">
                {editingVocabId && (
                  <button
                    type="button"
                    onClick={resetVocabForm}
                    className="min-h-[38px] rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-[#2A303C] dark:text-zinc-300 dark:hover:bg-[#1A1E26]"
                  >
                    Cancelar
                  </button>
                )}
                <button
                  type="submit"
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:ring-offset-[#13161B]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{editingVocabId ? 'Guardar cambios' : 'Agregar palabra'}</span>
                </button>
              </div>
            </form>

            {/* Filter, Speed & Search Controls */}
            <div className="mt-7 flex flex-wrap items-center justify-between gap-3 pb-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div
                  role="group"
                  aria-label="Filtrar vocabulario por idioma"
                  className="inline-flex items-center rounded-lg bg-zinc-100 p-0.5 dark:bg-[#13161B]"
                >
                  {(
                    [
                      { id: 'all', label: t('practice.allCategories') },
                      { id: 'en', label: langName('en') },
                      { id: 'pt', label: langName('pt') },
                      { id: 'it', label: langName('it') },
                      { id: 'es', label: langName('es') },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setVocabFilter(opt.id)}
                      aria-pressed={vocabFilter === opt.id}
                      className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        vocabFilter === opt.id
                          ? 'bg-white text-zinc-950 shadow-xs dark:bg-[#1E232D] dark:text-white'
                          : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Playback Speed Switch */}
                <div
                  role="group"
                  aria-label="Velocidad de pronunciación"
                  className="inline-flex items-center rounded-lg bg-zinc-100 p-0.5 dark:bg-[#13161B]"
                >
                  <button
                    type="button"
                    onClick={() => setSlowPlayback(false)}
                    aria-pressed={!slowPlayback}
                    className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      !slowPlayback
                        ? 'bg-white text-zinc-950 shadow-xs dark:bg-[#1E232D] dark:text-white'
                        : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                    }`}
                  >
                    Audio 1x
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlowPlayback(true)}
                    aria-pressed={slowPlayback}
                    className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      slowPlayback
                        ? 'bg-white text-zinc-950 shadow-xs dark:bg-[#1E232D] dark:text-white'
                        : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                    }`}
                  >
                    Lento 0.75x
                  </button>
                </div>
              </div>

              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={vocabSearch}
                  onChange={(e) => setVocabSearch(e.target.value)}
                  placeholder="Buscar palabra o significado…"
                  aria-label="Buscar vocabulario"
                  className="w-full rounded-lg border border-zinc-200 bg-white py-1.5 pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-[#23272F] dark:bg-[#13161B] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>
            </div>

            {ttsError && (
              <p role="alert" className="mb-3 text-xs text-amber-700 dark:text-amber-400">
                {ttsError}
              </p>
            )}

            {/* Vocabulary Items List */}
            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-[#23272F] dark:bg-[#13161B]">
              {filteredVocab.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    {vocab.length === 0
                      ? 'Tu lista de vocabulario está vacía'
                      : 'No hay palabras que coincidan con el filtro'}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    Agrega palabras en inglés, portugués, italiano o español arriba y usa «Autocompletar» para
                    obtener pronunciación y significado al instante.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-zinc-200/80 dark:divide-[#23272F]">
                  {filteredVocab.map((item) => {
                    const isPlaying = playingId === item.id;
                    return (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-zinc-50/70 dark:hover:bg-[#181C23]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-100">
                              {item.word}
                            </span>
                            <span className="font-mono text-xs text-zinc-400 dark:text-zinc-500">
                              {getLangCodeLabel(item.language)} · {langName(item.language)}
                            </span>
                          </div>

                          {item.pronunciation && (
                            <p className="mt-1 font-mono text-xs text-blue-700 dark:text-blue-400">
                              {item.pronunciation}
                            </p>
                          )}

                          <p className="mt-1.5 text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                            {item.meaning}
                          </p>

                          {item.example && (
                            <p className="mt-1 text-xs italic text-zinc-500 dark:text-zinc-400">
                              “{item.example}”
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => void handleListenWord(item)}
                            className={`inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                              isPlaying
                                ? 'border-blue-600 bg-blue-700 text-white dark:border-blue-500 dark:bg-blue-600'
                                : 'border-zinc-200 bg-[#FAFAFA] text-zinc-800 hover:border-zinc-300 hover:bg-zinc-100 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-[#1A1E26]'
                            }`}
                          >
                            {isPlaying ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>{isPlaying ? 'Reproduciendo…' : 'Escuchar'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => startEditVocab(item)}
                            aria-label={`Editar ${item.word}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-[#23272F] dark:hover:text-zinc-100"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteVocab(item.id)}
                            aria-label={`Eliminar ${item.word}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-zinc-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* SUB-TAB 2: YOUTUBE PRACTICE SCENARIOS */}
        {subTab === 'scenarios' && (
          <div className="mt-6">
            {activeScenario ? (
              /* Active Scenario Practice Studio */
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveScenarioId(null)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-[#23272F] dark:bg-[#13161B] dark:text-zinc-200 dark:hover:bg-[#1C212A]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Escenarios</span>
                    </button>
                    <div>
                      <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
                        {activeScenario.title}
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {pairLabel(activeScenario.pair)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleChannel('screen')}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        screenActive
                          ? 'bg-blue-700 text-white hover:bg-blue-800 dark:bg-blue-600'
                          : 'border border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-[#2A303C] dark:bg-[#13161B] dark:text-zinc-200'
                      }`}
                    >
                      {screenActive ? (
                        <MonitorOff className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{screenActive ? 'Pantalla activa' : 'Escuchar pestaña'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleChannel('mic')}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        micActive
                          ? 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950'
                          : 'border border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-[#2A303C] dark:bg-[#13161B] dark:text-zinc-200'
                      }`}
                    >
                      {micActive ? (
                        <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{micActive ? 'Micrófono activo' : 'Practicar con mic'}</span>
                    </button>
                  </div>
                </div>

                {/* Video + Live Practice Output Split */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-black dark:border-[#23272F]">
                      <div className="aspect-video w-full">
                        <iframe
                          src={`https://www.youtube.com/embed/${activeScenario.videoId}?rel=0`}
                          title={activeScenario.title}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className="h-full w-full border-0"
                        />
                      </div>
                    </div>

                    {/* Quick save heard vocabulary directly from video practice */}
                    <form
                      onSubmit={handleQuickSaveWord}
                      className="mt-4 flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-4 dark:border-[#23272F] dark:bg-[#13161B] sm:flex-row"
                    >
                      <input
                        type="text"
                        value={quickWord}
                        onChange={(e) => setQuickWord(e.target.value)}
                        placeholder="¿Escuchaste una palabra nueva? Guárdala directo a Vocabulario…"
                        className="flex-1 rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100"
                      />
                      <button
                        type="submit"
                        disabled={quickSaving || !quickWord.trim()}
                        className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
                      >
                        {quickSaving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>Guardar palabra</span>
                      </button>
                    </form>
                  </div>

                  {/* Live Interpretation Feed for this Scenario */}
                  <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-[#23272F] dark:bg-[#13161B] lg:col-span-5">
                    <div className="border-b border-zinc-200 px-4 py-3 dark:border-[#23272F]">
                      <h3 className="font-display text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                        Transcripción y traducción de práctica
                      </h3>
                      <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        Activa «Escuchar pestaña» (marcando compartir audio) o «Practicar con mic»
                        para ver tu interpretación en vivo.
                      </p>
                    </div>
                    <div className="transcript-scroll max-h-[420px] flex-1 divide-y divide-zinc-200/80 overflow-y-auto dark:divide-[#23272F]">
                      {recentPracticeRows.length === 0 ? (
                        <div className="px-4 py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
                          Reproduce el video y activa una fuente de audio arriba para ver la
                          traducción simultánea aquí.
                        </div>
                      ) : (
                        recentPracticeRows.map((entry) => (
                          <div
                            key={entry.id}
                            className={`px-4 py-3 ${
                              entry.status === 'interim'
                                ? 'bg-blue-50/50 dark:bg-blue-950/20'
                                : ''
                            }`}
                          >
                            <div className="mb-1 flex items-center gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                              <span
                                className={
                                  entry.source === 'screen'
                                    ? 'font-medium text-blue-700 dark:text-blue-400'
                                    : 'font-medium text-emerald-700 dark:text-emerald-400'
                                }
                              >
                                {entry.source === 'screen' ? 'Video' : 'Tu voz'}
                              </span>
                              <span>·</span>
                              <span className="font-mono tabular-nums">{entry.timestamp}</span>
                            </div>
                            <p className="text-xs font-medium leading-relaxed text-zinc-900 dark:text-zinc-100">
                              {entry.foreignText || entry.rawText}
                            </p>
                            {entry.spanish && (
                              <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                                {entry.spanish}
                              </p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* Scenario Creator (Just Paste a YouTube Link) + Saved List */
              <div>
                <form
                  onSubmit={handleAddScenarioSubmit}
                  className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-[#23272F] dark:bg-[#13161B]"
                >
                  <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Nuevo escenario desde YouTube
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    Solo pega el enlace de un video de YouTube para agregarlo a tu biblioteca de
                    práctica.
                  </p>

                  <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
                    <div className="md:col-span-6">
                      <label
                        htmlFor="scenario-url"
                        className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Link de YouTube
                      </label>
                      <input
                        id="scenario-url"
                        type="text"
                        value={youtubeUrlInput}
                        onChange={(e) => {
                          setYoutubeUrlInput(e.target.value);
                          if (scenarioError) setScenarioError(null);
                        }}
                        placeholder="https://www.youtube.com/watch?v=..."
                        className="w-full rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                      />
                    </div>

                    <div className="md:col-span-4">
                      <label
                        htmlFor="scenario-title"
                        className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Nombre (opcional)
                      </label>
                      <input
                        id="scenario-title"
                        type="text"
                        value={scenarioTitleInput}
                        onChange={(e) => setScenarioTitleInput(e.target.value)}
                        placeholder="Ej. Consulta médica, Entrevista…"
                        className="w-full rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label
                        htmlFor="scenario-pair"
                        className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        {t('practice.availableLanguages')}
                      </label>
                      <select
                        id="scenario-pair"
                        value={scenarioPairInput}
                        onChange={(e) => setScenarioPairInput(e.target.value as LanguagePair)}
                        className="w-full rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 py-2 text-sm text-zinc-900 focus-visible:border-blue-600 focus-visible:outline-none dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-100"
                      >
                        {LANGUAGE_PAIR_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {pairLabel(opt.id)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {scenarioError && (
                    <p role="alert" className="mt-2.5 text-xs text-red-600 dark:text-red-400">
                      {scenarioError}
                    </p>
                  )}

                  <div className="mt-4 flex justify-end">
                    <button
                      type="submit"
                      className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Agregar y abrir escenario</span>
                    </button>
                  </div>
                </form>

                {/* Saved Scenarios List */}
                <div className="mt-7 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-[#23272F] dark:bg-[#13161B]">
                  {scenarios.length === 0 ? (
                    <div className="px-6 py-12 text-center">
                      <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                        Aún no has guardado escenarios de YouTube
                      </p>
                      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                        Pega arriba el enlace de cualquiera de tus videos de práctica para abrirlo
                        con traducción simultánea y guardado rápido de vocabulario.
                      </p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-zinc-200/80 dark:divide-[#23272F]">
                      {scenarios.map((scenario) => (
                        <li
                          key={scenario.id}
                          className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-zinc-50/70 dark:hover:bg-[#181C23]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                                {scenario.title}
                              </span>
                              <span className="font-mono text-xs text-zinc-400 dark:text-zinc-500">
                                {getPairMeta(scenario.pair).shortLabel}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                              {scenario.youtubeUrl}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenScenario(scenario)}
                              className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                            >
                              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                              <span>Practicar</span>
                            </button>

                            <a
                              href={scenario.youtubeUrl}
                              target="_blank"
                              rel="noreferrer"
                              aria-label="Abrir en YouTube"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-[#23272F] dark:hover:text-zinc-100"
                            >
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>

                            <button
                              type="button"
                              onClick={() => onDeleteScenario(scenario.id)}
                              aria-label={`Eliminar escenario ${scenario.title}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-zinc-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
