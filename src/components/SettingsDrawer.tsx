import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  AudioLines,
  Check,
  ChevronDown,
  Languages,
  Mic,
  Minus,
  Palette,
  Plus,
  X,
} from 'lucide-react';
import { THEME_PRESETS } from '../lib/themes';
import { BrandLogo } from './BrandLogo';
import type {
  ColumnOrder,
  DisplayMode,
  LanguagePair,
  SourceFilter,
  ThemeMode,
  TranscriptionEngine,
  TranslationDirection,
  TranslationEngine,
} from '../types';

interface EngineOption {
  id: TranslationEngine;
  label: string;
  tag: string;
  description: string;
  recommended?: boolean;
  requiresKrisp?: boolean;
}

export const ENGINE_OPTIONS: ReadonlyArray<EngineOption> = [
  {
    id: 'google-translate',
    label: 'Google Translate Express',
    tag: 'Recomendado · Más veloz',
    description: 'Traducción instantánea de Google en tiempo real (~50 ms)',
    recommended: true,
  },
  {
    id: 'google-gtx',
    label: 'Google Translate Clásico',
    tag: 'Rápido',
    description: 'Motor neuronal de Google por segmentos completos',
  },
  {
    id: 'gemini-lite',
    label: 'Google Gemini Flash Lite',
    tag: 'Rápido + contexto',
    description: 'IA de Google con contexto en vivo y glosario técnico',
  },
  {
    id: 'gemini-flash',
    label: 'Google Gemini 4 Flash',
    tag: 'Más preciso',
    description: 'Máxima precisión profesional y terminología compleja',
  },
  {
    id: 'mymemory',
    label: 'MyMemory Neural',
    tag: 'Alternativo',
    description: 'Motor público de traducción EN↔ES y PT↔ES',
  },
  {
    id: 'krisp',
    label: 'Krisp Voice',
    tag: 'Voz directa',
    description: 'Traducción de voz en tiempo real de Krisp',
    requiresKrisp: true,
  },
];

interface TranscriptionOption {
  id: TranscriptionEngine;
  label: string;
  tag: string;
  description: string;
  recommended?: boolean;
}

export const TRANSCRIPTION_OPTIONS: ReadonlyArray<TranscriptionOption> = [
  {
    id: 'gemini-live-asr',
    label: 'Google Gemini Live Transcribe',
    tag: 'Recomendado · Más veloz',
    description: 'Transcripción en vivo en tiempo real para pantalla y micrófono',
    recommended: true,
  },
  {
    id: 'gemini-precision-asr',
    label: 'Google Gemini Audio Precisión',
    tag: 'Más preciso',
    description: 'Analiza cada frase completa con mayor exactitud y puntuación',
  },
  {
    id: 'gemini-live-translate',
    label: 'Google Gemini Live Directo',
    tag: 'Directo · Voz a texto',
    description: 'Transcribe y traduce en un solo paso nativo de Google',
  },
  {
    id: 'browser-speech',
    label: 'Chrome Speech (Navegador)',
    tag: 'Ultra veloz · Micrófono',
    description: 'Reconocimiento instantáneo del navegador (usa Gemini Live en pantalla)',
  },
];

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  pair: LanguagePair;
  onChangePair: (pair: LanguagePair) => void;
  direction: TranslationDirection;
  onChangeDirection: (dir: TranslationDirection) => void;
  columnOrder: ColumnOrder;
  onSwapColumns: () => void;
  engine: TranslationEngine;
  onChangeEngine: (engine: TranslationEngine) => void;
  asrEngine: TranscriptionEngine;
  onChangeAsrEngine: (engine: TranscriptionEngine) => void;
  canChangeAsrEngine: boolean;
  hasKrispKey: boolean;
  micDevices: MediaDeviceInfo[];
  selectedMicId: string;
  onSelectMicId: (id: string) => void;
  micActive: boolean;
  sourceFilter: SourceFilter;
  onChangeSourceFilter: (filter: SourceFilter) => void;
  displayMode: DisplayMode;
  onChangeDisplayMode: (mode: DisplayMode) => void;
  fontSize: number;
  onDecreaseFontSize: () => void;
  onIncreaseFontSize: () => void;
  focusBlurEnabled: boolean;
  onToggleFocusBlur: () => void;
  useLiveContext: boolean;
  onToggleLiveContext: () => void;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
}

export function SettingsDrawer({
  open,
  onClose,
  pair,
  onChangePair,
  direction,
  onChangeDirection,
  columnOrder,
  onSwapColumns,
  engine,
  onChangeEngine,
  asrEngine,
  onChangeAsrEngine,
  canChangeAsrEngine,
  hasKrispKey,
  micDevices,
  selectedMicId,
  onSelectMicId,
  micActive,
  sourceFilter,
  onChangeSourceFilter,
  displayMode,
  onChangeDisplayMode,
  fontSize,
  onDecreaseFontSize,
  onIncreaseFontSize,
  focusBlurEnabled,
  onToggleFocusBlur,
  useLiveContext,
  onToggleLiveContext,
  theme,
  onChangeTheme,
}: SettingsDrawerProps) {
  const [engineMenuOpen, setEngineMenuOpen] = useState(false);
  const [asrMenuOpen, setAsrMenuOpen] = useState(false);
  const engineDropdownRef = useRef<HTMLDivElement | null>(null);
  const asrDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setEngineMenuOpen(false);
      setAsrMenuOpen(false);
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (engineMenuOpen || asrMenuOpen) {
          setEngineMenuOpen(false);
          setAsrMenuOpen(false);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, engineMenuOpen, asrMenuOpen, onClose]);

  useEffect(() => {
    if (!engineMenuOpen && !asrMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        engineMenuOpen &&
        engineDropdownRef.current &&
        !engineDropdownRef.current.contains(target)
      ) {
        setEngineMenuOpen(false);
      }
      if (asrMenuOpen && asrDropdownRef.current && !asrDropdownRef.current.contains(target)) {
        setAsrMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [engineMenuOpen, asrMenuOpen]);

  if (!open) return null;

  const visibleEngineOptions = ENGINE_OPTIONS.filter(
    (opt) => !opt.requiresKrisp || hasKrispKey
  );
  const activeEngineOption =
    visibleEngineOptions.find((opt) => opt.id === engine) ?? visibleEngineOptions[0];
  const activeAsrOption =
    TRANSCRIPTION_OPTIONS.find((opt) => opt.id === asrEngine) ?? TRANSCRIPTION_OPTIONS[0];

  const directionOptions: { id: TranslationDirection; label: string }[] =
    pair === 'pt-es'
      ? [
          { id: 'auto', label: 'Auto PT ↔ ES' },
          { id: 'pt-es', label: 'PT → ES' },
          { id: 'es-pt', label: 'ES → PT' },
        ]
      : [
          { id: 'auto', label: 'Auto EN ↔ ES' },
          { id: 'en-es', label: 'EN → ES' },
          { id: 'es-en', label: 'ES → EN' },
        ];

  const foreignName = pair === 'pt-es' ? 'Portugués' : 'Inglés';
  const columnOrderLabel =
    columnOrder === 'foreign-es'
      ? `${foreignName} / Español`
      : `Español / ${foreignName}`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-drawer-title"
      id="translator-settings-drawer"
    >
      {/* Backdrop — leaves left half visibly readable while adjusting */}
      <div
        className="fixed inset-0 bg-zinc-950/30 backdrop-blur-[1px] transition-opacity dark:bg-black/55"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Half-Screen Slide-Over Panel */}
      <aside className="relative z-10 flex h-dvh w-full flex-col border-l border-[var(--app-border)] bg-[var(--app-surface)] shadow-2xl shadow-zinc-950/15 dark:shadow-black/60 sm:w-1/2 sm:min-w-[440px] sm:max-w-[740px]">
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between border-b border-[var(--app-border)] px-6 py-4">
          <div className="flex items-center gap-3">
            <BrandLogo variant="mark" className="h-7 w-7 shrink-0" alt="" />
            <div>
              <h2
                id="settings-drawer-title"
                className="text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50"
              >
                Ajustes del traductor
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Idiomas, motores, audio, lectura, contexto y tema visual
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ajustes"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--app-border)] text-zinc-600 transition-colors hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)] hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-400 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="divide-y divide-[var(--app-border)]">
            {/* 1. Languages & Direction */}
            <section className="pb-6">
              <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-zinc-500 dark:text-zinc-400">
                Lenguajes disponibles
              </h3>

              <div className="mt-4 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Par de idiomas
                  </label>
                  <div
                    role="group"
                    aria-label="Par de idiomas"
                    className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-[#0B0D10]"
                  >
                    {(
                      [
                        { id: 'en-es', label: 'Inglés ↔ Español (EN ↔ ES)' },
                        { id: 'pt-es', label: 'Portugués ↔ Español (PT ↔ ES)' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangePair(opt.id)}
                        aria-pressed={pair === opt.id}
                        className={`min-h-[38px] rounded-md px-3 py-2 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          pair === opt.id
                            ? 'bg-blue-700 text-white dark:bg-blue-600'
                            : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Dirección de traducción
                  </label>
                  <div
                    role="group"
                    aria-label="Dirección de traducción"
                    className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-[#0B0D10]"
                  >
                    {directionOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeDirection(opt.id)}
                        aria-pressed={direction === opt.id}
                        className={`min-h-[36px] whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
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

                <div className="flex items-center justify-between gap-4 pt-1">
                  <div>
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      Orden de columnas
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Actual: {columnOrderLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onSwapColumns}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-[#1A1E26]"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Invertir columnas</span>
                  </button>
                </div>
              </div>
            </section>

            {/* 2. Translation & Transcription Engine Dropdowns */}
            <section className="py-6">
              <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-zinc-500 dark:text-zinc-400">
                Motores activos
              </h3>

              <div className="mt-4 space-y-5">
                {/* Translation Engine */}
                <div>
                  <label className="block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Motor de traducción
                  </label>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    Elige entre respuesta instantánea o máxima precisión contextual.
                  </p>

                  <div ref={engineDropdownRef} className="relative mt-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAsrMenuOpen(false);
                        setEngineMenuOpen((prev) => !prev);
                      }}
                      aria-haspopup="listbox"
                      aria-expanded={engineMenuOpen}
                      aria-label={`Motor de traducción: ${activeEngineOption.label}`}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        engineMenuOpen
                          ? 'border-blue-500 bg-blue-50/60 dark:border-blue-500/70 dark:bg-blue-950/35'
                          : 'border-[var(--app-border)] bg-[var(--app-bg)] hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Languages
                          className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                            <span className="text-sm font-semibold text-zinc-950 dark:text-white">
                              {activeEngineOption.label}
                            </span>
                            <span
                              className={`text-xs font-medium ${
                                activeEngineOption.recommended
                                  ? 'text-blue-700 dark:text-blue-400'
                                  : 'text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              · {activeEngineOption.tag}
                            </span>
                          </div>
                          <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                            {activeEngineOption.description}
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform duration-150 dark:text-zinc-400 ${
                          engineMenuOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    {engineMenuOpen && (
                      <div
                        role="listbox"
                        aria-label="Seleccionar motor de traducción"
                        className="absolute left-0 right-0 top-full z-30 mt-1.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-1.5 shadow-lg shadow-zinc-950/10 dark:shadow-black/50"
                      >
                        <div className="flex flex-col gap-0.5">
                          {visibleEngineOptions.map((opt) => {
                            const isSelected = activeEngineOption.id === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                onClick={() => {
                                  onChangeEngine(opt.id);
                                  setEngineMenuOpen(false);
                                }}
                                className={`flex w-full items-start justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                                  isSelected
                                    ? 'bg-blue-50/90 text-zinc-950 dark:bg-blue-950/50 dark:text-white'
                                    : 'text-zinc-700 hover:bg-zinc-100/90 dark:text-zinc-200 dark:hover:bg-[#1F2430]'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                                    <span className="text-sm font-semibold">{opt.label}</span>
                                    <span
                                      className={`text-xs font-medium ${
                                        opt.recommended
                                          ? 'text-blue-700 dark:text-blue-400'
                                          : 'text-zinc-500 dark:text-zinc-400'
                                      }`}
                                    >
                                      · {opt.tag}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                                    {opt.description}
                                  </p>
                                </div>
                                <span
                                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center ${
                                    isSelected
                                      ? 'text-blue-700 dark:text-blue-400'
                                      : 'text-transparent'
                                  }`}
                                  aria-hidden="true"
                                >
                                  <Check className="h-4 w-4" />
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Transcription Engine — restricted to Admin or permitted users */}
                {canChangeAsrEngine ? (
                  <div>
                    <label className="block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      Motor de transcripción
                    </label>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      Controla cómo se convierte la voz de Pantalla y Micrófono en texto.
                    </p>

                    <div ref={asrDropdownRef} className="relative mt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEngineMenuOpen(false);
                          setAsrMenuOpen((prev) => !prev);
                        }}
                        aria-haspopup="listbox"
                        aria-expanded={asrMenuOpen}
                        aria-label={`Motor de transcripción: ${activeAsrOption.label}`}
                        className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          asrMenuOpen
                            ? 'border-blue-500 bg-blue-50/60 dark:border-blue-500/70 dark:bg-blue-950/35'
                            : 'border-[var(--app-border)] bg-[var(--app-bg)] hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <AudioLines
                            className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                              <span className="text-sm font-semibold text-zinc-950 dark:text-white">
                                {activeAsrOption.label}
                              </span>
                              <span
                                className={`text-xs font-medium ${
                                  activeAsrOption.recommended
                                    ? 'text-blue-700 dark:text-blue-400'
                                    : 'text-zinc-500 dark:text-zinc-400'
                                }`}
                              >
                                · {activeAsrOption.tag}
                              </span>
                            </div>
                            <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                              {activeAsrOption.description}
                            </p>
                          </div>
                        </div>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform duration-150 dark:text-zinc-400 ${
                            asrMenuOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      {asrMenuOpen && (
                        <div
                          role="listbox"
                          aria-label="Seleccionar motor de transcripción"
                          className="absolute left-0 right-0 top-full z-30 mt-1.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-1.5 shadow-lg shadow-zinc-950/10 dark:shadow-black/50"
                        >
                          <div className="flex flex-col gap-0.5">
                            {TRANSCRIPTION_OPTIONS.map((opt) => {
                              const isSelected = activeAsrOption.id === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  onClick={() => {
                                    onChangeAsrEngine(opt.id);
                                    setAsrMenuOpen(false);
                                  }}
                                  className={`flex w-full items-start justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                                    isSelected
                                      ? 'bg-blue-50/90 text-zinc-950 dark:bg-blue-950/50 dark:text-white'
                                      : 'text-zinc-700 hover:bg-zinc-100/90 dark:text-zinc-200 dark:hover:bg-[#1F2430]'
                                  }`}
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                                      <span className="text-sm font-semibold">{opt.label}</span>
                                      <span
                                        className={`text-xs font-medium ${
                                          opt.recommended
                                            ? 'text-blue-700 dark:text-blue-400'
                                            : 'text-zinc-500 dark:text-zinc-400'
                                        }`}
                                      >
                                        · {opt.tag}
                                      </span>
                                    </div>
                                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                                      {opt.description}
                                    </p>
                                  </div>
                                  <span
                                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center ${
                                      isSelected
                                        ? 'text-blue-700 dark:text-blue-400'
                                        : 'text-transparent'
                                    }`}
                                    aria-hidden="true"
                                  >
                                    <Check className="h-4 w-4" />
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3.5 py-2.5">
                    <div className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      <AudioLines className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                      <span>Motor de transcripción gestionado por el administrador</span>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* 3. Audio & Source Controls */}
            <section className="py-6">
              <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-zinc-500 dark:text-zinc-400">
                Audio y fuentes
              </h3>

              <div className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="settings-mic-select"
                    className="flex items-center gap-1.5 text-sm font-medium text-zinc-900 dark:text-zinc-100"
                  >
                    <Mic className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                    <span>Micrófono predeterminado</span>
                  </label>
                  <select
                    id="settings-mic-select"
                    value={selectedMicId}
                    onChange={(e) => onSelectMicId(e.target.value)}
                    disabled={micActive}
                    className="mt-2 min-h-[40px] w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-not-allowed disabled:opacity-60 dark:text-zinc-200"
                  >
                    <option value="">Micrófono predeterminado del sistema</option>
                    {micDevices.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `Micrófono ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                  {micActive && (
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      Detén el micrófono activo para cambiar el dispositivo de entrada.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Filtrar transcripción por fuente
                  </label>
                  <div
                    role="group"
                    aria-label="Filtrar por fuente de audio"
                    className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-[#0B0D10]"
                  >
                    {(
                      [
                        { id: 'all', label: 'Todas' },
                        { id: 'screen', label: 'Pantalla' },
                        { id: 'mic', label: 'Micrófono' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeSourceFilter(opt.id)}
                        aria-pressed={sourceFilter === opt.id}
                        className={`min-h-[36px] whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          sourceFilter === opt.id
                            ? 'bg-white text-zinc-950 shadow-xs dark:bg-[#1E232D] dark:text-white'
                            : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* 4. Reading, Font Size, Blur & Live Context */}
            <section className="pt-6">
              <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-zinc-500 dark:text-zinc-400">
                Lectura y contexto en vivo
              </h3>

              <div className="mt-4 space-y-5">
                {/* Reading Format */}
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      Formato de lectura
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Texto seguido continuo o separado por bloques.
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label="Formato de lectura"
                    className="inline-flex shrink-0 items-center rounded-lg bg-zinc-100 p-0.5 dark:bg-[#0B0D10]"
                  >
                    {(
                      [
                        { id: 'continuous', label: 'Continuo' },
                        { id: 'blocks', label: 'Bloques' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeDisplayMode(opt.id)}
                        aria-pressed={displayMode === opt.id}
                        className={`min-h-[34px] whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          displayMode === opt.id
                            ? 'bg-white text-zinc-950 shadow-xs dark:bg-[#1E232D] dark:text-white'
                            : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Font Size Stepper */}
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      Tamaño de letra
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Escala el texto traducido sin alterar la estructura.
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label="Tamaño de letra"
                    className="inline-flex shrink-0 items-center rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)]"
                  >
                    <button
                      type="button"
                      onClick={onDecreaseFontSize}
                      disabled={fontSize <= 14}
                      aria-label="Reducir tamaño de letra"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-l-lg text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 disabled:cursor-default disabled:opacity-35 dark:text-zinc-400 dark:hover:bg-[#1A1E26] dark:hover:text-white"
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <span className="min-w-[54px] text-center font-mono text-xs font-medium tabular-nums text-zinc-800 dark:text-zinc-200">
                      {fontSize} px
                    </span>
                    <button
                      type="button"
                      onClick={onIncreaseFontSize}
                      disabled={fontSize >= 26}
                      aria-label="Aumentar tamaño de letra"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-r-lg text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 disabled:cursor-default disabled:opacity-35 dark:text-zinc-400 dark:hover:bg-[#1A1E26] dark:hover:text-white"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Focus Blur Toggle */}
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      Efecto borroso del historial
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Atenúa líneas anteriores y deja espacio de lectura claro.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={focusBlurEnabled}
                    onClick={onToggleFocusBlur}
                    className="inline-flex shrink-0 items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 rounded-lg dark:focus-visible:ring-offset-[#13161B]"
                  >
                    <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      {focusBlurEnabled ? 'Sí' : 'No'}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-150 ${
                        focusBlurEnabled
                          ? 'bg-blue-700 dark:bg-blue-600'
                          : 'bg-zinc-300 dark:bg-zinc-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform duration-150 ${
                          focusBlurEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </span>
                  </button>
                </div>

                {/* Live Conversation Context Toggle */}
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      Contexto en vivo
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Usa la conversación actual y muestra la hoja inferior de contexto.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={useLiveContext}
                    onClick={onToggleLiveContext}
                    className="inline-flex shrink-0 items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 rounded-lg dark:focus-visible:ring-offset-[#13161B]"
                  >
                    <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      {useLiveContext ? 'Sí' : 'No'}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-150 ${
                        useLiveContext
                          ? 'bg-blue-700 dark:bg-blue-600'
                          : 'bg-zinc-300 dark:bg-zinc-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform duration-150 ${
                          useLiveContext ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>
            </section>
            {/* 5. Theme Visual Picker */}
            <section className="pt-6">
              <div className="flex items-center gap-2">
                <Palette className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-zinc-500 dark:text-zinc-400">
                  Tema visual
                </h3>
              </div>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Personaliza la apariencia completa del traductor, los menús y los reportes.
              </p>

              <div
                role="radiogroup"
                aria-label="Seleccionar tema visual"
                className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {THEME_PRESETS.map((preset) => {
                  const isSelected = theme === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => onChangeTheme(preset.id)}
                      className={`group flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                          : 'border-[var(--app-border)] bg-[var(--app-bg)] hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {/* Mini Theme Preview Swatch */}
                        <span
                          aria-hidden="true"
                          className="relative flex h-9 w-11 shrink-0 overflow-hidden rounded-lg border border-black/15 shadow-xs dark:border-white/15"
                          style={{ backgroundColor: preset.swatches.canvas }}
                        >
                          <span
                            className="h-full w-1/2"
                            style={{ backgroundColor: preset.swatches.surface }}
                          />
                          <span
                            className="absolute bottom-1 right-1 h-3.5 w-3.5 rounded-full ring-2 ring-black/15 dark:ring-white/20"
                            style={{ backgroundColor: preset.swatches.accent }}
                          />
                          <span
                            className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: preset.swatches.secondary }}
                          />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                            {preset.name}
                          </div>
                          <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                            {preset.subtitle}
                          </div>
                        </div>
                      </div>
                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          isSelected
                            ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500 dark:text-zinc-950'
                            : 'border-[var(--app-border-strong)] text-transparent'
                        }`}
                      >
                        <Check className="h-3 w-3 stroke-[2.5]" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </div>

        {/* Footer */}
        <footer className="flex shrink-0 items-center justify-between border-t border-[var(--app-border)] px-6 py-3.5">
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Los cambios se guardan y aplican al instante.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[38px] items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:ring-offset-[#13161B]"
          >
            Listo
          </button>
        </footer>
      </aside>
    </div>
  );
}
