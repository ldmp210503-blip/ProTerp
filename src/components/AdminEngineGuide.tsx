import { useState } from 'react';
import {
  AudioLines,
  Check,
  ChevronDown,
  ChevronUp,
  Gauge,
  Info,
  Languages,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  evaluateCombinedCreditRisk,
  getTranscriptionSpec,
  getTranslationSpec,
  TRANSCRIPTION_ENGINE_SPECS,
  TRANSLATION_ENGINE_SPECS,
  type CreditTier,
} from '../lib/engineMetadata';
import type { TranscriptionEngine, TranslationEngine } from '../types';

interface AdminEngineGuideProps {
  activeAsr: TranscriptionEngine;
  activeTranslation: TranslationEngine;
  hasKrispKey?: boolean;
  onSelectAsr?: (engine: TranscriptionEngine) => void;
  onSelectTranslation?: (engine: TranslationEngine) => void;
  /** When true, renders collapsible (ideal inside SettingsDrawer); when false, renders open card (ideal in AdminView) */
  collapsible?: boolean;
  defaultOpen?: boolean;
  saving?: boolean;
}

function getTierBadgeClasses(tier: CreditTier): string {
  switch (tier) {
    case 'zero':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300';
    case 'low':
      return 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300';
    case 'medium':
      return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300';
    case 'high':
      return 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300';
  }
}

export function AdminEngineGuide({
  activeAsr,
  activeTranslation,
  hasKrispKey = false,
  onSelectAsr,
  onSelectTranslation,
  collapsible = false,
  defaultOpen = true,
  saving = false,
}: AdminEngineGuideProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [tab, setTab] = useState<'asr' | 'translation'>('asr');

  const activeAsrSpec = getTranscriptionSpec(activeAsr);
  const activeTranslationSpec = getTranslationSpec(activeTranslation);
  const risk = evaluateCombinedCreditRisk(activeAsr, activeTranslation);

  const visibleTranslationSpecs = TRANSLATION_ENGINE_SPECS.filter(
    (s) => !s.requiresKrisp || hasKrispKey
  );

  const applyPreset = (asr: TranscriptionEngine, tr: TranslationEngine) => {
    if (onSelectAsr && asr !== activeAsr) onSelectAsr(asr);
    if (onSelectTranslation && tr !== activeTranslation) onSelectTranslation(tr);
  };

  const riskBorderClass =
    risk.level === 'optimal'
      ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/50 dark:bg-emerald-950/20'
      : risk.level === 'balanced'
        ? 'border-blue-200 bg-blue-50/60 dark:border-blue-900/50 dark:bg-blue-950/20'
        : 'border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/25';

  const riskTitleClass =
    risk.level === 'optimal'
      ? 'text-emerald-800 dark:text-emerald-300'
      : risk.level === 'balanced'
        ? 'text-blue-800 dark:text-blue-300'
        : 'text-amber-800 dark:text-amber-300';

  const body = (
    <div className="space-y-4">
      {/* Live Active Combination Summary */}
      <div className={`rounded-xl border p-3.5 ${riskBorderClass}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className={`text-xs font-semibold ${riskTitleClass}`}>{risk.title}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
              {risk.summary}
            </p>
          </div>
          {saving && (
            <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
              Sincronizando…
            </span>
          )}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <AudioLines className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                Transcripción activa
              </span>
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getTierBadgeClasses(
                  activeAsrSpec.creditTier
                )}`}
              >
                {activeAsrSpec.creditBadge}
              </span>
            </div>
            <p className="mt-1 text-xs font-semibold text-zinc-950 dark:text-zinc-100">
              {activeAsrSpec.label}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              Velocidad: {activeAsrSpec.speed} · Precisión: {activeAsrSpec.accuracyScore}
            </p>
          </div>

          <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <Languages className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                Traducción activa
              </span>
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getTierBadgeClasses(
                  activeTranslationSpec.creditTier
                )}`}
              >
                {activeTranslationSpec.creditBadge}
              </span>
            </div>
            <p className="mt-1 text-xs font-semibold text-zinc-950 dark:text-zinc-100">
              {activeTranslationSpec.label}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              Velocidad: {activeTranslationSpec.speed} · Precisión: {activeTranslationSpec.accuracyScore}
            </p>
          </div>
        </div>

        {/* One-Click Recommended Combos for Admin */}
        {(onSelectAsr || onSelectTranslation) && (
          <div className="mt-3 border-t border-[var(--app-border)] pt-3">
            <p className="mb-2 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
              Combinaciones recomendadas (aplican en tiempo real a todos los usuarios):
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => applyPreset('gemini-live-asr', 'google-translate')}
                className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  activeAsr === 'gemini-live-asr' && activeTranslation === 'google-translate'
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-[var(--app-border-strong)] bg-[var(--app-surface)] text-zinc-800 hover:bg-[var(--app-surface-hover)] dark:text-zinc-200'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Anti-créditos agotados (Live + Google Express)</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => applyPreset('browser-speech', 'google-translate')}
                className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  activeAsr === 'browser-speech' && activeTranslation === 'google-translate'
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-[var(--app-border-strong)] bg-[var(--app-surface)] text-zinc-800 hover:bg-[var(--app-surface-hover)] dark:text-zinc-200'
                }`}
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ahorro extremo Mic (Chrome + Google Express)</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => applyPreset('gemini-precision-asr', 'gemini-lite')}
                className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  activeAsr === 'gemini-precision-asr' && activeTranslation === 'gemini-lite'
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-[var(--app-border-strong)] bg-[var(--app-surface)] text-zinc-800 hover:bg-[var(--app-surface-hover)] dark:text-zinc-200'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Máxima precisión números + contexto</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Tabs: Transcription vs Translation Detailed Cards */}
      <div
        role="tablist"
        aria-label="Comparativa detallada de motores"
        className="grid grid-cols-2 gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-[#0B0D10]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'asr'}
          onClick={() => setTab('asr')}
          className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            tab === 'asr'
              ? 'bg-white text-zinc-950 shadow-xs dark:bg-[#1E232D] dark:text-white'
              : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
          }`}
        >
          <AudioLines className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Transcripción / Subtítulos ({TRANSCRIPTION_ENGINE_SPECS.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'translation'}
          onClick={() => setTab('translation')}
          className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
            tab === 'translation'
              ? 'bg-white text-zinc-950 shadow-xs dark:bg-[#1E232D] dark:text-white'
              : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
          }`}
        >
          <Languages className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Traducción ({visibleTranslationSpecs.length})</span>
        </button>
      </div>

      {/* Detailed Engine Specs List */}
      <div className="space-y-3">
        {(tab === 'asr' ? TRANSCRIPTION_ENGINE_SPECS : visibleTranslationSpecs).map((spec) => {
          const isCurrent =
            tab === 'asr' ? spec.id === activeAsr : spec.id === activeTranslation;

          return (
            <article
              key={spec.id}
              className={`rounded-xl border p-3.5 transition-colors ${
                isCurrent
                  ? 'border-blue-500/80 bg-blue-50/40 dark:border-blue-500/70 dark:bg-blue-950/20'
                  : 'border-[var(--app-border)] bg-[var(--app-bg)]'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                      {spec.label}
                    </h4>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getTierBadgeClasses(
                        spec.creditTier
                      )}`}
                    >
                      {spec.creditBadge}
                    </span>
                    {isCurrent && (
                      <span className="inline-flex items-center gap-1 rounded bg-blue-700 px-1.5 py-0.5 text-[10px] font-semibold text-white dark:bg-blue-600">
                        <Check className="h-3 w-3" aria-hidden="true" />
                        En uso ahora
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    {spec.badge}
                  </p>
                </div>

                {!isCurrent &&
                  ((tab === 'asr' && onSelectAsr) ||
                    (tab === 'translation' && onSelectTranslation)) && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        if (tab === 'asr' && onSelectAsr) {
                          onSelectAsr(spec.id as TranscriptionEngine);
                        } else if (tab === 'translation' && onSelectTranslation) {
                          onSelectTranslation(spec.id as TranslationEngine);
                        }
                      }}
                      className="inline-flex min-h-[30px] shrink-0 items-center rounded-md border border-[var(--app-border-strong)] bg-[var(--app-surface)] px-2.5 py-1 text-xs font-medium text-zinc-800 transition-colors hover:border-blue-500 hover:text-blue-700 dark:text-zinc-200 dark:hover:border-blue-400 dark:hover:text-blue-300"
                    >
                      Activar para todos
                    </button>
                  )}
              </div>

              {/* 4 Core Research Metrics */}
              <div className="mt-3 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5">
                  <div className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                    Consumo de créditos / palabra
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {spec.creditsPerWord}
                  </p>
                </div>

                <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5">
                  <div className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                    Palabras / frases antes de agotar cuota
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {spec.capacityBeforeLimit}
                  </p>
                </div>

                <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                    <span>Velocidad</span>
                    <span className="font-mono text-[10px] text-blue-700 dark:text-blue-400">
                      {spec.speedRating}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {spec.speed}
                  </p>
                </div>

                <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                    <span>Precisión (benchmarks)</span>
                    <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                      {spec.accuracyScore}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {spec.accuracyDetails}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2 border-t border-[var(--app-border)] pt-2 text-[11px] text-zinc-600 dark:text-zinc-400">
                <span>
                  <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                    Ideal para:
                  </strong>{' '}
                  {spec.bestFor}
                </span>
              </div>
            </article>
          );
        })}
      </div>

      {/* Reference note on Gemini quotas */}
      <div className="flex items-start gap-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        <p>
          Referencia técnica: en Gemini, 1 token equivale a ~0.75 palabras (~1.33 tokens por palabra)
          y el audio consume ~25–32 tokens por segundo. En el plan gratuito los límites más estrictos
          son las llamadas por minuto (RPM, ~5–15/min) y por día (RPD, ~1,500/día por proyecto). Si
          necesitas usar Audio Precisión o Gemini 4 Flash de forma intensiva sin topes, puedes
          vincular una clave con facturación en Google AI Studio.
        </p>
      </div>
    </div>
  );

  if (!collapsible) {
    return (
      <section className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                Motores activos, consumo de créditos y precisión (Solo Admin)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Compara créditos por palabra, capacidad antes de agotar cuota, velocidad y precisión real.
              </p>
            </div>
          </div>
        </div>
        {body}
      </section>
    );
  }

  return (
    <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)]">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors hover:bg-[var(--app-surface-hover)]"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Gauge className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-100">
              Guía de motores, créditos y precisión (Solo Admin)
            </div>
            <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              {activeAsrSpec.label} ({activeAsrSpec.creditBadge}) · {activeTranslationSpec.label} ({activeTranslationSpec.creditBadge})
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="border-t border-[var(--app-border)] p-3.5">{body}</div>
      )}
    </div>
  );
}
