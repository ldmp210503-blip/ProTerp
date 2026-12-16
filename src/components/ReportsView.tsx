import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Languages,
  Mic,
  Monitor,
  RotateCcw,
} from 'lucide-react';
import { createEmptyDailyReport } from '../lib/storage';
import { useI18n } from '../lib/i18n';
import { getLocalDateKey } from '../hooks/useUsageReports';
import type { DailyUsageReport } from '../types';

type ReportRange = 'daily' | 'weekly' | 'monthly';
type ChartMetric = 'words' | 'time';

interface ReportsViewProps {
  reportsByDate: Record<string, DailyUsageReport>;
  todayKey: string;
  isScreenListening: boolean;
  isMicListening: boolean;
  onResetAll: () => void;
  onGoToTranslator: () => void;
}

interface DonutSlice {
  id: string;
  label: string;
  value: number;
  color: string;
  formattedValue: string;
}

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat('es-ES').format(Math.max(0, Math.round(n)));
}

function formatShortDate(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) return 'Hoy';
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
  }).format(date);
}

function formatLongDate(dateKey: string, todayKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const date = new Date(y, m - 1, d);
  const formatted = new Intl.DateTimeFormat('es-ES', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }).format(date);
  return dateKey === todayKey ? `Hoy · ${formatted}` : formatted;
}

function buildRecentDateKeys(todayKey: string, daysCount: number): string[] {
  const [y, m, d] = todayKey.split('-').map(Number);
  const base = new Date(y, m - 1, d);
  const keys: string[] = [];
  for (let i = daysCount - 1; i >= 0; i--) {
    const dt = new Date(base);
    dt.setDate(base.getDate() - i);
    keys.push(getLocalDateKey(dt));
  }
  return keys;
}

function DonutChartCard({
  title,
  subtitle,
  centerValue,
  centerLabel,
  slices,
  emptyLabel,
}: {
  title: string;
  subtitle: string;
  centerValue: string;
  centerLabel: string;
  slices: DonutSlice[];
  emptyLabel: string;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const total = slices.reduce((sum, s) => sum + s.value, 0);

  const radius = 58;
  const strokeWidth = 17;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const segments = slices.map((slice) => {
    const fraction = total > 0 ? slice.value / total : 0;
    const length = fraction * circumference;
    const dashOffset = -cumulativeOffset;
    cumulativeOffset += length;
    return {
      ...slice,
      fraction,
      percent: total > 0 ? Math.round(fraction * 100) : 0,
      length,
      dashOffset,
    };
  });

  const activeSlice = segments.find((s) => s.id === hoveredId) ?? null;

  return (
    <section className="flex flex-col justify-between rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5">
      <div>
        <h2 className="font-display text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          {title}
        </h2>
        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{subtitle}</p>
      </div>

      <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row sm:items-center">
        {/* SVG Donut Ring */}
        <div className="relative h-40 w-40 shrink-0">
          <svg
            viewBox="0 0 160 160"
            className="h-full w-full -rotate-90"
            role="img"
            aria-label={`${title}: ${centerValue} ${centerLabel}`}
          >
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke="var(--chart-track)"
              strokeWidth={strokeWidth}
            />
            {total > 0 &&
              segments.map((seg) => {
                if (seg.length <= 0.1) return null;
                const isHovered = hoveredId === seg.id;
                const isDimmed = hoveredId !== null && !isHovered;
                return (
                  <circle
                    key={seg.id}
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isHovered ? strokeWidth + 3 : strokeWidth}
                    strokeDasharray={`${seg.length} ${circumference}`}
                    strokeDashoffset={seg.dashOffset}
                    strokeLinecap="butt"
                    opacity={isDimmed ? 0.35 : 1}
                    className="cursor-pointer transition-all duration-200"
                    onMouseEnter={() => setHoveredId(seg.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  />
                );
              })}
          </svg>

          {/* Center Metric */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
            <span className="font-mono text-xl font-semibold tracking-tight tabular-nums text-zinc-950 dark:text-white">
              {activeSlice ? `${activeSlice.percent}%` : total > 0 ? centerValue : '0'}
            </span>
            <span className="mt-0.5 max-w-[92px] truncate text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              {activeSlice ? activeSlice.label : total > 0 ? centerLabel : emptyLabel}
            </span>
          </div>
        </div>

        {/* Crisp Side Legend */}
        <div className="flex w-full min-w-0 flex-1 flex-col gap-2">
          {segments.map((seg) => {
            const isHovered = hoveredId === seg.id;
            return (
              <div
                key={seg.id}
                onMouseEnter={() => setHoveredId(seg.id)}
                onMouseLeave={() => setHoveredId(null)}
                className={`flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 transition-colors ${
                  isHovered ? 'bg-[var(--app-surface-hover)]' : ''
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="truncate text-xs font-medium text-zinc-700 dark:text-zinc-200">
                    {seg.label}
                  </span>
                </div>
                <div className="flex shrink-0 items-baseline gap-2 font-mono text-xs tabular-nums">
                  <span className="font-semibold text-zinc-950 dark:text-zinc-50">
                    {seg.formattedValue}
                  </span>
                  <span className="w-9 text-right text-[11px] text-zinc-400 dark:text-zinc-500">
                    {seg.percent}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function ReportsView({
  reportsByDate,
  todayKey,
  isScreenListening,
  isMicListening,
  onResetAll,
  onGoToTranslator,
}: ReportsViewProps) {
  const { t, langName } = useI18n();
  const [range, setRange] = useState<ReportRange>('daily');
  const [chartMetric, setChartMetric] = useState<ChartMetric>('words');
  const [inspectedDate, setInspectedDate] = useState<string | null>(null);
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Ordered daily reports for the chosen range (Diario = 1d, Semanal = 7d, Mensual = 30d)
  const rangeReports = useMemo<DailyUsageReport[]>(() => {
    if (inspectedDate) {
      return [reportsByDate[inspectedDate] ?? createEmptyDailyReport(inspectedDate)];
    }
    if (range === 'daily') {
      return [reportsByDate[todayKey] ?? createEmptyDailyReport(todayKey)];
    }
    const days = range === 'weekly' ? 7 : 30;
    return buildRecentDateKeys(todayKey, days).map(
      (key) => reportsByDate[key] ?? createEmptyDailyReport(key)
    );
  }, [reportsByDate, todayKey, range, inspectedDate]);

  // All recorded days (newest first) for the interactive table
  const tableRows = useMemo<DailyUsageReport[]>(() => {
    const keys = Array.from(new Set([...Object.keys(reportsByDate), todayKey]))
      .sort()
      .reverse();
    return keys
      .map((key) => reportsByDate[key] ?? createEmptyDailyReport(key))
      .filter(
        (r) =>
          r.date === todayKey ||
          r.appSeconds > 0 ||
          r.screenSeconds > 0 ||
          r.micSeconds > 0 ||
          r.translatedWords > 0 ||
          r.untranslatedWords > 0
      );
  }, [reportsByDate, todayKey]);

  // Aggregated summary across rangeReports
  const totals = useMemo(() => {
    const hourlySeconds = new Array<number>(24).fill(0);
    const hourlyWords = new Array<number>(24).fill(0);
    let appSeconds = 0;
    let screenSeconds = 0;
    let micSeconds = 0;
    let translatedWords = 0;
    let untranslatedWords = 0;
    let segmentsCount = 0;
    let screenWords = 0;
    let micWords = 0;
    let en = 0;
    let pt = 0;
    let es = 0;
    let it = 0;
    let activeDays = 0;

    for (const day of rangeReports) {
      appSeconds += day.appSeconds;
      screenSeconds += day.screenSeconds;
      micSeconds += day.micSeconds;
      translatedWords += day.translatedWords;
      untranslatedWords += day.untranslatedWords;
      segmentsCount += day.segmentsCount;
      screenWords += day.screenWords;
      micWords += day.micWords;
      en += day.langWords.en;
      pt += day.langWords.pt;
      es += day.langWords.es;
      it += day.langWords.it ?? 0;

      if (
        day.appSeconds > 0 ||
        day.screenSeconds > 0 ||
        day.micSeconds > 0 ||
        day.translatedWords > 0 ||
        day.untranslatedWords > 0
      ) {
        activeDays += 1;
      }

      for (let h = 0; h < 24; h++) {
        hourlySeconds[h] += day.hourlySeconds[h] ?? 0;
        hourlyWords[h] += day.hourlyWords[h] ?? 0;
      }
    }

    const totalWords = translatedWords + untranslatedWords;
    const accuracyPct =
      totalWords > 0 ? Math.round((translatedWords / totalWords) * 1000) / 10 : 0;

    // Non-listening app time (browsing glossary, practice mode, reading reports)
    const activeAudioEstimate = Math.max(screenSeconds, micSeconds);
    const passiveAppSeconds = Math.max(0, appSeconds - activeAudioEstimate);

    const totalListenMinutes = (screenSeconds + micSeconds) / 60;
    const wordsPerMinute =
      totalListenMinutes >= 0.25 ? Math.round(totalWords / totalListenMinutes) : 0;

    let peakHour = -1;
    let peakScore = 0;
    for (let h = 0; h < 24; h++) {
      const score = hourlyWords[h] * 2 + hourlySeconds[h];
      if (score > peakScore) {
        peakScore = score;
        peakHour = h;
      }
    }

    return {
      appSeconds,
      screenSeconds,
      micSeconds,
      passiveAppSeconds,
      translatedWords,
      untranslatedWords,
      totalWords,
      accuracyPct,
      segmentsCount,
      screenWords,
      micWords,
      langWords: { en, pt, es, it },
      hourlySeconds,
      hourlyWords,
      activeDays,
      wordsPerMinute,
      peakHour,
    };
  }, [rangeReports]);

  const isSingleDayView = range === 'daily' || Boolean(inspectedDate);

  // Build bar chart series (hourly for Diario, 7 days for Semanal, 30 days for Mensual)
  const chartBars = useMemo(() => {
    if (isSingleDayView) {
      const day = rangeReports[0] ?? createEmptyDailyReport(todayKey);
      return Array.from({ length: 24 }, (_, hour) => {
        const label = `${String(hour).padStart(2, '0')}h`;
        const words = day.hourlyWords[hour] ?? 0;
        const seconds = day.hourlySeconds[hour] ?? 0;
        return {
          key: `h-${hour}`,
          label,
          shortLabel: hour % 3 === 0 ? `${String(hour).padStart(2, '0')}h` : '',
          primary: chartMetric === 'words' ? words : seconds,
          secondary: 0,
          total: chartMetric === 'words' ? words : seconds,
          tooltipTitle: `${formatLongDate(day.date, todayKey)} · ${String(hour).padStart(2, '0')}:00–${String(hour).padStart(2, '0')}:59`,
          detailPrimary:
            chartMetric === 'words'
              ? `${formatNumber(words)} palabras`
              : `Escucha: ${formatDuration(seconds)}`,
          detailSecondary:
            chartMetric === 'words'
              ? `Escucha: ${formatDuration(seconds)}`
              : `${formatNumber(words)} palabras`,
        };
      });
    }

    const isMonthly = range === 'monthly';
    return rangeReports.map((day, idx) => {
      const primary =
        chartMetric === 'words' ? day.translatedWords : day.screenSeconds;
      const secondary =
        chartMetric === 'words' ? day.untranslatedWords : day.micSeconds;
      const showLabel = !isMonthly || idx === 0 || idx === rangeReports.length - 1 || idx % 5 === 0;
      return {
        key: day.date,
        label: formatShortDate(day.date, todayKey),
        shortLabel: showLabel ? formatShortDate(day.date, todayKey) : '',
        primary,
        secondary,
        total: primary + secondary,
        tooltipTitle: formatLongDate(day.date, todayKey),
        detailPrimary:
          chartMetric === 'words'
            ? `Traducidas: ${formatNumber(day.translatedWords)}`
            : `Pantalla: ${formatDuration(day.screenSeconds)}`,
        detailSecondary:
          chartMetric === 'words'
            ? `No traducidas: ${formatNumber(day.untranslatedWords)}`
            : `Micrófono: ${formatDuration(day.micSeconds)}`,
      };
    });
  }, [isSingleDayView, range, rangeReports, chartMetric, todayKey]);

  const maxBarValue = useMemo(
    () => Math.max(1, ...chartBars.map((b) => b.total)),
    [chartBars]
  );

  const hoveredBar =
    hoveredBarIdx !== null && chartBars[hoveredBarIdx]
      ? chartBars[hoveredBarIdx]
      : null;

  const wordsDonutSlices: DonutSlice[] = [
    {
      id: 'translated',
      label: 'Traducidas',
      value: totals.translatedWords,
      color: 'var(--chart-primary)',
      formattedValue: formatNumber(totals.translatedWords),
    },
    {
      id: 'untranslated',
      label: 'No traducidas',
      value: totals.untranslatedWords,
      color: 'var(--chart-warn)',
      formattedValue: formatNumber(totals.untranslatedWords),
    },
  ];

  const timeDonutSlices: DonutSlice[] = [
    {
      id: 'screen',
      label: 'Escucha pantalla',
      value: totals.screenSeconds,
      color: 'var(--chart-primary)',
      formattedValue: formatDuration(totals.screenSeconds),
    },
    {
      id: 'mic',
      label: 'Escucha micrófono',
      value: totals.micSeconds,
      color: 'var(--chart-secondary)',
      formattedValue: formatDuration(totals.micSeconds),
    },
    {
      id: 'app',
      label: 'App sin audio',
      value: totals.passiveAppSeconds,
      color: 'var(--chart-tertiary)',
      formattedValue: formatDuration(totals.passiveAppSeconds),
    },
  ];

  const langTotal =
    totals.langWords.en + totals.langWords.es + totals.langWords.pt + totals.langWords.it;
  const langRows = [
    {
      id: 'en',
      label: `${langName('en')} (EN)`,
      value: totals.langWords.en,
      color: 'var(--chart-primary)',
    },
    {
      id: 'es',
      label: `${langName('es')} (ES)`,
      value: totals.langWords.es,
      color: 'var(--chart-secondary)',
    },
    {
      id: 'pt',
      label: `${langName('pt')} (PT)`,
      value: totals.langWords.pt,
      color: 'var(--chart-tertiary)',
    },
    {
      id: 'it',
      label: `${langName('it')} (IT)`,
      value: totals.langWords.it,
      color: '#8b5cf6',
    },
  ];

  const sourceWordsTotal = totals.screenWords + totals.micWords;
  const screenWordsPct =
    sourceWordsTotal > 0 ? Math.round((totals.screenWords / sourceWordsTotal) * 100) : 0;
  const micWordsPct = sourceWordsTotal > 0 ? 100 - screenWordsPct : 0;

  const handleExportCsv = () => {
    const header = [
      'Fecha',
      'Uso app (seg)',
      'Escucha pantalla (seg)',
      'Escucha microfono (seg)',
      'Palabras traducidas',
      'Palabras no traducidas',
      'Efectividad (%)',
      'Frases',
      'Palabras EN',
      'Palabras ES',
      'Palabras PT',
      'Palabras IT',
    ];
    const lines = [header.join(',')];
    for (const row of tableRows) {
      const sumWords = row.translatedWords + row.untranslatedWords;
      const eff = sumWords > 0 ? ((row.translatedWords / sumWords) * 100).toFixed(1) : '0.0';
      lines.push(
        [
          row.date,
          row.appSeconds,
          row.screenSeconds,
          row.micSeconds,
          row.translatedWords,
          row.untranslatedWords,
          eff,
          row.segmentsCount,
          row.langWords.en,
          row.langWords.es,
          row.langWords.pt,
          row.langWords.it ?? 0,
        ].join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lucasproterp-reporte-${todayKey}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--app-bg)]">
      <div className="mx-auto max-w-[1280px] space-y-6 px-4 py-6 sm:px-6">
        {/* Top Section Header & Range Controls */}
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                {t('reports.title')}
              </h1>
              {(isScreenListening || isMicListening) && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                  {t('reports.recordingLive')}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              {inspectedDate
                ? `${formatLongDate(inspectedDate, todayKey)}`
                : t('reports.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {inspectedDate && (
              <button
                type="button"
                onClick={() => {
                  setInspectedDate(null);
                  setHoveredBarIdx(null);
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-500/40 bg-blue-50/70 px-3 py-1.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100/80 dark:bg-blue-950/40 dark:text-blue-300"
              >
                <span>←</span>
              </button>
            )}

            {/* Range Segmented Control: Diario · Semanal · Mensual */}
            <div
              role="group"
              aria-label={t('reports.title')}
              className="inline-flex items-center rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-0.5"
            >
              {(
                [
                  { id: 'daily', label: t('reports.daily') },
                  { id: 'weekly', label: t('reports.weekly') },
                  { id: 'monthly', label: t('reports.monthly') },
                ] as const
              ).map((opt) => {
                const isActive = !inspectedDate && range === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setInspectedDate(null);
                      setHoveredBarIdx(null);
                      setRange(opt.id);
                    }}
                    aria-pressed={isActive}
                    className={`min-h-[32px] whitespace-nowrap rounded-md px-3.5 py-1 text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-700 text-white dark:bg-blue-600'
                        : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-[var(--app-border-strong)] hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-200 dark:hover:text-white"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('reports.exportCsv')}</span>
            </button>

            {confirmReset ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1 text-xs dark:border-red-900/60 dark:bg-red-950/40">
                <span className="font-medium text-red-700 dark:text-red-300">{t('reports.reset')}?</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetAll();
                    setInspectedDate(null);
                    setConfirmReset(false);
                  }}
                  className="rounded bg-red-600 px-2 py-0.5 font-semibold text-white hover:bg-red-700"
                >
                  {t('settings.yes')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded px-1.5 py-0.5 text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
                >
                  {t('settings.no')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                title={t('reports.reset')}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-red-300 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:text-zinc-400 dark:hover:border-red-900/60 dark:hover:text-red-400"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t('reports.reset')}</span>
              </button>
            )}
          </div>
        </header>

        {/* Empty Activity Helper Banner (Only when no words recorded yet in range) */}
        {totals.totalWords === 0 && totals.screenSeconds === 0 && totals.micSeconds === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-5 py-4">
            <div className="flex items-start gap-3">
              <BarChart3
                className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {t('reports.title')}
                </p>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {t('reports.subtitle')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onGoToTranslator}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <span>{t('reports.goToTranslator')}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* 4-Column KPI Summary Strip */}
        <section
          aria-label="Indicadores principales"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {/* KPI 1: App Time */}
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>Tiempo de uso en app</span>
              <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-zinc-950 dark:text-white">
              {formatDuration(totals.appSeconds)}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="font-mono tabular-nums">
                {totals.activeDays} {totals.activeDays === 1 ? 'día activo' : 'días activos'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Mic: {formatDuration(totals.micSeconds)}
              </span>
            </div>
          </div>

          {/* KPI 2: Screen Listening Time */}
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>Escucha a la pantalla</span>
              <Monitor className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-zinc-950 dark:text-white">
              {formatDuration(totals.screenSeconds)}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="font-mono tabular-nums">
                {formatNumber(totals.screenWords)} palabras
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {totals.appSeconds > 0
                  ? `${Math.min(100, Math.round((totals.screenSeconds / totals.appSeconds) * 100))}% del uso`
                  : '0% del uso'}
              </span>
            </div>
          </div>

          {/* KPI 3: Translated Words */}
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>Palabras traducidas</span>
              <CheckCircle2
                className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-zinc-950 dark:text-white">
              {formatNumber(totals.translatedWords)}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="font-mono font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                {totals.totalWords > 0 ? `${totals.accuracyPct}%` : '—'} efectividad
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatNumber(totals.segmentsCount)} frases
              </span>
            </div>
          </div>

          {/* KPI 4: Untranslated Words */}
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>Palabras no traducidas</span>
              <AlertTriangle
                className="h-4 w-4 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-zinc-950 dark:text-white">
              {formatNumber(totals.untranslatedWords)}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="font-mono tabular-nums">
                {totals.totalWords > 0
                  ? `${Math.round((totals.untranslatedWords / totals.totalWords) * 1000) / 10}% del total`
                  : '0% del total'}
              </span>
              {totals.wordsPerMinute > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{totals.wordsPerMinute} ppm</span>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Row 1: Two Interactive Donut Charts */}
        <section
          aria-label="Gráficos de dona"
          className="grid grid-cols-1 gap-4 lg:grid-cols-2"
        >
          <DonutChartCard
            title="Efectividad de traducción"
            subtitle="Proporción entre palabras traducidas y no traducidas"
            centerValue={`${Math.round(totals.accuracyPct)}%`}
            centerLabel="Traducidas"
            slices={wordsDonutSlices}
            emptyLabel="Sin palabras"
          />

          <DonutChartCard
            title="Distribución del tiempo"
            subtitle="Escucha a la pantalla, micrófono y uso general de la app"
            centerValue={formatDuration(totals.appSeconds)}
            centerLabel="Uso total"
            slices={timeDonutSlices}
            emptyLabel="Sin tiempo"
          />
        </section>

        {/* Row 2: Activity Bar Chart + Languages & Sources Panel */}
        <section
          aria-label="Tendencia de actividad y desglose por idioma"
          className="grid grid-cols-1 gap-4 lg:grid-cols-12"
        >
          {/* Bar Chart (7 cols) */}
          <div className="flex flex-col justify-between rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5 lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {isSingleDayView
                    ? 'Actividad diaria por hora'
                    : range === 'weekly'
                      ? 'Evolución semanal (7 días)'
                      : 'Evolución mensual (30 días)'}
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {hoveredBar ? (
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">
                      {hoveredBar.tooltipTitle} · {hoveredBar.detailPrimary} ·{' '}
                      {hoveredBar.detailSecondary}
                    </span>
                  ) : isSingleDayView ? (
                    'Pasa el cursor sobre cada franja horaria para ver el detalle'
                  ) : (
                    'Pasa el cursor sobre cada día para comparar actividad'
                  )}
                </p>
              </div>

              <div
                role="group"
                aria-label="Métrica del gráfico"
                className="inline-flex shrink-0 items-center rounded-lg bg-[var(--app-surface-alt)] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setChartMetric('words')}
                  aria-pressed={chartMetric === 'words'}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    chartMetric === 'words'
                      ? 'bg-[var(--app-surface)] text-zinc-950 shadow-xs dark:text-white'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  Palabras
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetric('time')}
                  aria-pressed={chartMetric === 'time'}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    chartMetric === 'time'
                      ? 'bg-[var(--app-surface)] text-zinc-950 shadow-xs dark:text-white'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  Tiempo
                </button>
              </div>
            </div>

            {/* Responsive Bar Plot */}
            <div className="mt-5">
              <div
                className="grid h-44 items-end gap-1.5 border-b border-[var(--app-border)] pb-2"
                style={{
                  gridTemplateColumns: `repeat(${chartBars.length}, minmax(0, 1fr))`,
                }}
              >
                {chartBars.map((bar, idx) => {
                  const totalPct = bar.total > 0 ? Math.max(6, (bar.total / maxBarValue) * 100) : 0;
                  const secondaryPct =
                    bar.total > 0 ? (bar.secondary / bar.total) * 100 : 0;
                  const primaryPct = 100 - secondaryPct;
                  const isHovered = hoveredBarIdx === idx;

                  return (
                    <div
                      key={bar.key}
                      onMouseEnter={() => setHoveredBarIdx(idx)}
                      onMouseLeave={() => setHoveredBarIdx(null)}
                      className="group flex h-full cursor-pointer flex-col items-center justify-end"
                    >
                      <div
                        className={`flex w-full max-w-[34px] flex-col-reverse overflow-hidden rounded-t-md transition-all duration-150 ${
                          isHovered ? 'brightness-110 ring-2 ring-blue-500/40' : ''
                        }`}
                        style={{
                          height: totalPct > 0 ? `${totalPct}%` : '4px',
                          backgroundColor:
                            totalPct > 0 ? 'transparent' : 'var(--chart-track)',
                          opacity: totalPct > 0 ? 1 : 0.45,
                        }}
                      >
                        {totalPct > 0 && (
                          <>
                            <div
                              style={{
                                height: `${primaryPct}%`,
                                backgroundColor: 'var(--chart-primary)',
                              }}
                            />
                            {bar.secondary > 0 && (
                              <div
                                style={{
                                  height: `${secondaryPct}%`,
                                  backgroundColor:
                                    chartMetric === 'words'
                                      ? 'var(--chart-warn)'
                                      : 'var(--chart-secondary)',
                                }}
                              />
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* X-Axis Labels */}
              <div
                className="mt-2 grid gap-1.5"
                style={{
                  gridTemplateColumns: `repeat(${chartBars.length}, minmax(0, 1fr))`,
                }}
              >
                {chartBars.map((bar) => (
                  <span
                    key={`lbl-${bar.key}`}
                    className="truncate text-center font-mono text-[10px] tabular-nums text-zinc-400 dark:text-zinc-500"
                  >
                    {bar.shortLabel}
                  </span>
                ))}
              </div>

              {/* Chart Legend */}
              <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-zinc-500 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-xs"
                    style={{ backgroundColor: 'var(--chart-primary)' }}
                  />
                  <span>
                    {chartMetric === 'words'
                      ? isSingleDayView
                        ? 'Palabras procesadas'
                        : 'Traducidas'
                      : isSingleDayView
                        ? 'Escucha activa'
                        : 'Pantalla'}
                  </span>
                </span>
                {!isSingleDayView && (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 rounded-xs"
                      style={{
                        backgroundColor:
                          chartMetric === 'words'
                            ? 'var(--chart-warn)'
                            : 'var(--chart-secondary)',
                      }}
                    />
                    <span>{chartMetric === 'words' ? 'No traducidas' : 'Micrófono'}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Languages & Source Breakdown (5 cols) */}
          <div className="flex flex-col justify-between gap-5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5 lg:col-span-5">
            {/* Languages */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {t('reports.detectedLanguages')}
                </h2>
                <Languages className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              </div>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {t('reports.wordsByLanguage')}
              </p>

              <div className="mt-4 space-y-3">
                {langRows.map((item) => {
                  const pct = langTotal > 0 ? Math.round((item.value / langTotal) * 100) : 0;
                  return (
                    <div key={item.id}>
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-zinc-700 dark:text-zinc-200">
                          {item.label}
                        </span>
                        <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                          <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {formatNumber(item.value)}
                          </strong>{' '}
                          · {pct}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--chart-track)]">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: item.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Source Split: Screen vs Mic Words */}
            <div className="border-t border-[var(--app-border)] pt-4">
              <div className="flex items-center justify-between text-xs font-medium text-zinc-700 dark:text-zinc-200">
                <span>Origen de las palabras</span>
                <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                  {formatNumber(sourceWordsTotal)} total
                </span>
              </div>
              <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--chart-track)]">
                {sourceWordsTotal > 0 && (
                  <>
                    <div
                      style={{
                        width: `${screenWordsPct}%`,
                        backgroundColor: 'var(--chart-primary)',
                      }}
                    />
                    <div
                      style={{
                        width: `${micWordsPct}%`,
                        backgroundColor: 'var(--chart-secondary)',
                      }}
                    />
                  </>
                )}
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                  <Monitor className="h-3.5 w-3.5" style={{ color: 'var(--chart-primary)' }} />
                  <span>Pantalla</span>
                  <span className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                    {formatNumber(totals.screenWords)}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                  <Mic className="h-3.5 w-3.5" style={{ color: 'var(--chart-secondary)' }} />
                  <span>Micrófono</span>
                  <span className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                    {formatNumber(totals.micWords)}
                  </span>
                </span>
              </div>

              {/* Peak Hour & Speed */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--app-border)] pt-3 text-xs text-zinc-500 dark:text-zinc-400">
                <span>
                  Hora pico:{' '}
                  <strong className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                    {totals.peakHour >= 0
                      ? `${String(totals.peakHour).padStart(2, '0')}:00`
                      : '—'}
                  </strong>
                </span>
                <span>
                  Ritmo:{' '}
                  <strong className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                    {totals.wordsPerMinute > 0 ? `${totals.wordsPerMinute} pal/min` : '—'}
                  </strong>
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Row 3: Daily Usage Table */}
        <section
          aria-label="Cuadro de registro diario"
          className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] px-5 py-3.5">
            <div>
              <h2 className="font-display text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                {t('reports.dailyLog')}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Haz clic en cualquier día para inspeccionar su distribución por hora y donas.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
              {tableRows.length} {tableRows.length === 1 ? 'día' : 'días'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--app-border)] bg-[var(--app-bg)] text-[11px] font-semibold uppercase tracking-[0.05em] text-zinc-500 dark:text-zinc-400">
                  <th className="px-5 py-2.5">Fecha</th>
                  <th className="px-4 py-2.5 text-right">Uso app</th>
                  <th className="px-4 py-2.5 text-right">Pantalla</th>
                  <th className="px-4 py-2.5 text-right">Micrófono</th>
                  <th className="px-4 py-2.5 text-right">Traducidas</th>
                  <th className="px-4 py-2.5 text-right">No traducidas</th>
                  <th className="px-5 py-2.5 text-right">Efectividad</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--app-border)]">
                {tableRows.map((row) => {
                  const rowTotalWords = row.translatedWords + row.untranslatedWords;
                  const rowEff =
                    rowTotalWords > 0
                      ? Math.round((row.translatedWords / rowTotalWords) * 1000) / 10
                      : null;
                  const isSelected = inspectedDate === row.date;

                  return (
                    <tr
                      key={row.date}
                      onClick={() => {
                        setHoveredBarIdx(null);
                        setInspectedDate((curr) => (curr === row.date ? null : row.date));
                      }}
                      className={`h-10 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/75 dark:bg-blue-950/35'
                          : 'hover:bg-[var(--app-surface-hover)]'
                      }`}
                    >
                      <td className="whitespace-nowrap px-5 py-2.5 font-medium text-zinc-900 dark:text-zinc-100">
                        {formatLongDate(row.date, todayKey)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                        {formatDuration(row.appSeconds)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                        {formatDuration(row.screenSeconds)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                        {formatDuration(row.micSeconds)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-zinc-950 dark:text-white">
                        {formatNumber(row.translatedWords)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {formatNumber(row.untranslatedWords)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-right font-mono font-medium tabular-nums">
                        {rowEff !== null ? (
                          <span
                            className={
                              rowEff >= 90
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : rowEff >= 70
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-red-600 dark:text-red-400'
                            }
                          >
                            {rowEff}%
                          </span>
                        ) : (
                          <span className="text-zinc-400 dark:text-zinc-500">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
