import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  AudioLines,
  Check,
  ChevronDown,
  Globe,
  Languages,
  Mic,
  Minus,
  Palette,
  Plus,
  X,
} from 'lucide-react';
import {
  LANGUAGE_PAIR_OPTIONS,
  getDirectionOptionsForPair,
  getPairMeta,
} from '../lib/languagePairs';
import { APP_LOCALE_OPTIONS, useI18n } from '../lib/i18n';
import { THEME_PRESETS } from '../lib/themes';
import { AdminEngineGuide } from './AdminEngineGuide';
import { BrandLogo } from './BrandLogo';
import type {
  ColumnOrder,
  DisplayMode,
  LanguagePair,
  LayoutMode,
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
    tag: 'Recomendado · 0 créditos Gemini',
    description: 'Traducción instantánea de Google (~50–120 ms) sin gastar cuota de Gemini',
    recommended: true,
  },
  {
    id: 'google-gtx',
    label: 'Google Translate Clásico',
    tag: '0 créditos Gemini · Por bloque',
    description: 'Motor neuronal clásico de Google por oraciones completas (~120–250 ms)',
  },
  {
    id: 'gemini-lite',
    label: 'Google Gemini Flash Lite',
    tag: 'Consumo bajo · IA + contexto',
    description: 'Vista previa gratis + 1 llamada IA por frase con contexto y glosario (~92–95%)',
  },
  {
    id: 'gemini-flash',
    label: 'Google Gemini 4 Flash',
    tag: 'Más preciso · Mayor consumo',
    description: 'Máxima precisión profesional (~95–97%), mayor gasto de cuota Gemini',
  },
  {
    id: 'mymemory',
    label: 'MyMemory Neural',
    tag: '0 créditos Gemini · Tope diario',
    description: 'Motor público multilingüe EN/ES/PT/IT (~800–1,000 palabras/día)',
  },
  {
    id: 'krisp',
    label: 'Krisp Voice',
    tag: 'Cuota externa Krisp',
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
    tag: 'Recomendado · Bajo consumo · Fluido',
    description: '1 sola sesión continua para subtítulos sin saturar llamadas por minuto (~92–95%)',
    recommended: true,
  },
  {
    id: 'gemini-precision-asr',
    label: 'Google Gemini Audio Precisión',
    tag: 'Mejor voz/números · Alto RPM',
    description:
      'Máxima exactitud en fechas (21/05/2003) y números (~95–97%); respalda con Live si llena cuota',
  },
  {
    id: 'browser-speech',
    label: 'Chrome Speech (Navegador)',
    tag: '0 créditos en Mic · Ultra veloz',
    description: 'Dictado gratis de Chrome en micrófono (usa Gemini Live en pantalla)',
  },
  {
    id: 'gemini-live-translate',
    label: 'Google Gemini Live Directo',
    tag: 'Directo · Consumo moderado/alto',
    description: 'Transcribe y traduce en un solo paso nativo de Google',
  },
];

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  isAdmin: boolean;
  pair: LanguagePair;
  onChangePair: (pair: LanguagePair) => void;
  direction: TranslationDirection;
  onChangeDirection: (dir: TranslationDirection) => void;
  layoutMode: LayoutMode;
  canUseOriginalTranslationMode: boolean;
  onChangeLayoutMode: (mode: LayoutMode) => void;
  columnOrder: ColumnOrder;
  onSwapColumns: () => void;
  engine: TranslationEngine;
  onChangeEngine: (engine: TranslationEngine) => void;
  canChangeTranslationEngine: boolean;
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
  isAdmin,
  pair,
  onChangePair,
  direction,
  onChangeDirection,
  layoutMode,
  canUseOriginalTranslationMode,
  onChangeLayoutMode,
  columnOrder,
  onSwapColumns,
  engine,
  onChangeEngine,
  canChangeTranslationEngine,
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
  const { locale, setLocale, t, langName, pairLabel } = useI18n();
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

  const pairMeta = getPairMeta(pair);
  const langALabel = langName(pairMeta.langA);
  const langBLabel = langName(pairMeta.langB);
  const directionOptions = getDirectionOptionsForPair(pair);
  const pairShort = pairMeta.slashLabel;
  const columnOrderLabel =
    layoutMode === 'original-translation'
      ? columnOrder === 'foreign-es'
        ? `${t('transcript.original')} (${pairShort}) / ${t('transcript.translation')}`
        : `${t('transcript.translation')} / ${t('transcript.original')} (${pairShort})`
      : columnOrder === 'foreign-es'
        ? `${langALabel} / ${langBLabel}`
        : `${langBLabel} / ${langALabel}`;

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
                {t('settings.title')}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {t('settings.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('settings.close')}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--app-border)] text-zinc-600 transition-colors hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)] hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-400 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="divide-y divide-[var(--app-border)]">
            {/* 0. App Interface & Practice AI Feedback Language */}
            <section className="pb-6">
              <div className="flex items-center gap-2">
                <Globe className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-zinc-500 dark:text-zinc-400">
                  {t('settings.sectionAppLanguage')}
                </h3>
              </div>
              <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                {t('settings.appLanguageDesc')}
              </p>

              <div
                role="radiogroup"
                aria-label={t('settings.sectionAppLanguage')}
                className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4"
              >
                {APP_LOCALE_OPTIONS.map((opt) => {
                  const selected = locale === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setLocale(opt.id)}
                      className={`flex min-h-[40px] items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        selected
                          ? 'border-blue-600 bg-blue-50/75 text-blue-800 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                          : 'border-[var(--app-border)] bg-[var(--app-bg)] text-zinc-800 hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)] dark:text-zinc-200'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      <span className="font-mono text-[10px] opacity-70">{opt.short}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 1. Languages & Direction */}
            <section className="py-6">
              <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-zinc-500 dark:text-zinc-400">
                {t('settings.sectionLanguages')}
              </h3>

              <div className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="settings-language-pair"
                    className="block text-sm font-medium text-zinc-900 dark:text-zinc-100"
                  >
                    {t('settings.availableLanguages')}
                  </label>
                  <div className="relative mt-2">
                    <Languages
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600 dark:text-blue-400"
                      aria-hidden="true"
                    />
                    <select
                      id="settings-language-pair"
                      value={pair}
                      onChange={(e) => onChangePair(e.target.value as LanguagePair)}
                      className="min-h-[42px] w-full appearance-none rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] py-2 pl-9 pr-9 text-sm font-medium text-zinc-900 transition-colors hover:border-[var(--app-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-100"
                    >
                      {LANGUAGE_PAIR_OPTIONS.map((opt) => (
                        <option
                          key={opt.id}
                          value={opt.id}
                          className="bg-white text-zinc-900 dark:bg-[#13161B] dark:text-zinc-100"
                        >
                          {pairLabel(opt.id)} ({opt.shortLabel})
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500 dark:text-zinc-400"
                      aria-hidden="true"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {t('settings.direction')}
                  </label>
                  <div
                    role="group"
                    aria-label={t('settings.direction')}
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

                {/* Column Layout Mode: Doble columna · Doble lenguaje vs Original · Traducción */}
                <div className="pt-1">
                  <label className="block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {t('settings.columnMode')}
                  </label>
                  {canUseOriginalTranslationMode ? (
                    <div
                      role="radiogroup"
                      aria-label={t('settings.columnMode')}
                      className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2"
                    >
                      {(
                        [
                          {
                            id: 'dual-language',
                            title: t('settings.dualColumnTitle'),
                            desc: t('settings.dualColumnDesc', { a: langALabel, b: langBLabel }),
                          },
                          {
                            id: 'original-translation',
                            title: t('settings.origTransTitle', { pair: pairShort }),
                            desc: t('settings.origTransDesc'),
                          },
                        ] as const
                      ).map((opt) => {
                        const selected = layoutMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => onChangeLayoutMode(opt.id)}
                            className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                              selected
                                ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/35'
                                : 'border-[var(--app-border)] bg-[var(--app-bg)] hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)]'
                            }`}
                          >
                            <div className="text-xs font-semibold text-zinc-950 dark:text-white">
                              {opt.title}
                            </div>
                            <p className="mt-0.5 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                              {opt.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3.5 py-2.5">
                      <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                        {t('settings.dualColumnTitle')}
                      </span>
                      <span className="shrink-0 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {t('settings.origTransAdminControlled')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 pt-1">
                  <div>
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {t('settings.columnOrder')}
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('settings.current', { value: columnOrderLabel })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onSwapColumns}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-[#2A303C] dark:bg-[#0B0D10] dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-[#1A1E26]"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('settings.invertColumns')}</span>
                  </button>
                </div>
              </div>
            </section>

            {/* 2. Translation & Transcription Engine Dropdowns */}
            <section className="py-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-zinc-500 dark:text-zinc-400">
                  {t('settings.activeEngines')}
                </h3>
                {isAdmin && (
                  <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                    {t('settings.syncedAllUsers')}
                  </span>
                )}
              </div>

              <div className="mt-4 space-y-5">
                {/* Translation Engine — independently gated */}
                {canChangeTranslationEngine ? (
                  <div>
                    <label className="block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {t('settings.translationEngine')}
                    </label>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {isAdmin
                        ? t('settings.translationEngineAdminDesc')
                        : t('settings.translationEngineUserDesc')}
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
                ) : (
                  <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                        <Languages className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                        <span className="truncate">
                          {t('settings.translationEngine')}: {activeEngineOption.label}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {t('settings.adminControlled')}
                      </span>
                    </div>
                  </div>
                )}

                {/* Transcription Engine — independently gated */}
                {canChangeAsrEngine ? (
                  <div>
                    <label className="block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {t('settings.transcriptionEngine')}
                    </label>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {isAdmin
                        ? t('settings.translationEngineAdminDesc')
                        : t('settings.transcriptionEngineUserDesc')}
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
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                        <AudioLines className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                        <span className="truncate">
                          {t('settings.transcriptionEngine')}: {activeAsrOption.label}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {t('settings.adminControlled')}
                      </span>
                    </div>
                  </div>
                )}

                {/* Admin-only Detailed Engine, Credits & Accuracy Guide */}
                {isAdmin && (
                  <AdminEngineGuide
                    activeAsr={asrEngine}
                    activeTranslation={engine}
                    hasKrispKey={hasKrispKey}
                    onSelectAsr={onChangeAsrEngine}
                    onSelectTranslation={onChangeEngine}
                    collapsible
                    defaultOpen={false}
                  />
                )}
              </div>
            </section>

            {/* 3. Audio & Source Controls */}
            <section className="py-6">
              <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-zinc-500 dark:text-zinc-400">
                {t('settings.audioAndSources')}
              </h3>

              <div className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="settings-mic-select"
                    className="flex items-center gap-1.5 text-sm font-medium text-zinc-900 dark:text-zinc-100"
                  >
                    <Mic className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                    <span>{t('settings.defaultMic')}</span>
                  </label>
                  <select
                    id="settings-mic-select"
                    value={selectedMicId}
                    onChange={(e) => onSelectMicId(e.target.value)}
                    disabled={micActive}
                    className="mt-2 min-h-[40px] w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-not-allowed disabled:opacity-60 dark:text-zinc-200"
                  >
                    <option value="">{t('settings.systemDefaultMic')}</option>
                    {micDevices.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `${t('audio.mic')} ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                  {micActive && (
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      {t('settings.stopMicToChange')}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {t('settings.filterBySource')}
                  </label>
                  <div
                    role="group"
                    aria-label={t('settings.filterBySource')}
                    className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-[#0B0D10]"
                  >
                    {(
                      [
                        { id: 'all', label: t('settings.all') },
                        { id: 'screen', label: t('audio.screen') },
                        { id: 'mic', label: t('audio.mic') },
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
            <section className="py-6">
              <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-zinc-500 dark:text-zinc-400">
                {t('settings.readingAndContext')}
              </h3>

              <div className="mt-4 space-y-5">
                {/* Reading Format */}
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {t('settings.readingFormat')}
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('settings.readingFormatDesc')}
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label={t('settings.readingFormat')}
                    className="inline-flex shrink-0 items-center rounded-lg bg-zinc-100 p-0.5 dark:bg-[#0B0D10]"
                  >
                    {(
                      [
                        { id: 'continuous', label: t('settings.continuous') },
                        { id: 'blocks', label: t('settings.blocks') },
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
                      {t('settings.fontSize')}
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('settings.fontSizeDesc')}
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label={t('settings.fontSize')}
                    className="inline-flex shrink-0 items-center rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)]"
                  >
                    <button
                      type="button"
                      onClick={onDecreaseFontSize}
                      disabled={fontSize <= 14}
                      aria-label="-"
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
                      aria-label="+"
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
                      {t('settings.focusBlur')}
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('settings.focusBlurDesc')}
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
                      {focusBlurEnabled ? t('settings.yes') : t('settings.no')}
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
                      {t('settings.liveContext')}
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t('settings.liveContextDesc')}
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
                      {useLiveContext ? t('settings.yes') : t('settings.no')}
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
                  {t('settings.visualTheme')}
                </h3>
              </div>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                {t('settings.visualThemeDesc')}
              </p>

              <div
                role="radiogroup"
                aria-label={t('settings.visualTheme')}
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
        <footer className="flex shrink-0 items-center justify-end border-t border-[var(--app-border)] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[38px] items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:ring-offset-[#13161B]"
          >
            {t('settings.done')}
          </button>
        </footer>
      </aside>
    </div>
  );
}
