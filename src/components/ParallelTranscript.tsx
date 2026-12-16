import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Check,
  Copy,
  Languages,
  Loader2,
  Mic,
  Monitor,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useI18n } from '../lib/i18n';
import { getLangMeta, getPairMeta } from '../lib/languagePairs';
import type {
  AudioChannel,
  ColumnOrder,
  DetectedLanguage,
  DisplayMode,
  LanguagePair,
  LayoutMode,
  SourceFilter,
  TranscriptEntry,
} from '../types';

type ColumnRole = 'foreign' | 'es' | 'original' | 'translation';

interface ParallelTranscriptProps {
  entries: TranscriptEntry[];
  interimByChannel: Record<AudioChannel, TranscriptEntry | null>;
  pair: LanguagePair;
  layoutMode: LayoutMode;
  columnOrder: ColumnOrder;
  onSwapColumns: () => void;
  sourceFilter: SourceFilter;
  displayMode: DisplayMode;
  fontSize: number;
  focusBlurEnabled: boolean;
  isAnyListening: boolean;
  translatingColumn: 'foreign' | 'es' | 'all' | null;
  onTranslateColumn: (side: 'foreign' | 'es' | 'all') => void;
  onStartScreen: () => void;
  onStartMic: () => void;
}

interface ColumnScrollState {
  canScroll: boolean;
  atTop: boolean;
  atBottom: boolean;
  exceedsFocusZone: boolean;
  viewportHeight: number;
}

interface LanguageColumnProps {
  side: 'left' | 'right';
  role: ColumnRole;
  langACode: DetectedLanguage;
  langBCode: DetectedLanguage;
  layoutMode: LayoutMode;
  title: string;
  subtitle: string;
  rows: TranscriptEntry[];
  displayMode: DisplayMode;
  fontSize: number;
  focusBlurEnabled: boolean;
  hoveredId: string | null;
  onHoverId: (id: string | null) => void;
  copiedKey: string | null;
  onCopy: (entry: TranscriptEntry, role: ColumnRole, text: string) => void;
  onCopyAll: (role: ColumnRole, fullText: string) => void;
  isTranslatingColumn: boolean;
  onTranslateColumn: (side: 'foreign' | 'es' | 'all') => void;
  isAnyListening: boolean;
  onSwapColumnsMobile?: () => void;
  swapLabel?: string;
}

function resolveSpokenLang(
  entry: TranscriptEntry,
  langACode: DetectedLanguage,
  langBCode: DetectedLanguage
): DetectedLanguage {
  const entryMeta = entry.pair ? getPairMeta(entry.pair) : null;
  const aCode = entryMeta ? entryMeta.langA : langACode;
  const bCode = entryMeta ? entryMeta.langB : langBCode;
  if (entry.detectedLanguage === bCode) return bCode;
  if (entry.detectedLanguage === aCode) return aCode;
  if (entry.spanish.trim() && !entry.foreignText.trim()) {
    return bCode;
  }
  return aCode;
}

function formatLangShort(lang: DetectedLanguage): string {
  return getLangMeta(lang).short;
}

function LanguageColumn({
  side,
  role,
  langACode,
  langBCode,
  layoutMode,
  title,
  subtitle,
  rows,
  displayMode,
  fontSize,
  focusBlurEnabled,
  hoveredId,
  onHoverId,
  copiedKey,
  onCopy,
  onCopyAll,
  isTranslatingColumn,
  onTranslateColumn,
  isAnyListening,
  onSwapColumnsMobile,
  swapLabel,
}: LanguageColumnProps) {
  const { t, langName } = useI18n();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [pointerInBlurZone, setPointerInBlurZone] = useState(false);

  const lineHeight = 1.72;
  const eightLinesPx = Math.round(fontSize * lineHeight * 8 + 54);

  const [scrollState, setScrollState] = useState<ColumnScrollState>({
    canScroll: false,
    atTop: true,
    atBottom: true,
    exceedsFocusZone: false,
    viewportHeight: 600,
  });

  // Always preserve at least the top 50% of the reading area AND at least 8 full lines of clear text
  const computeSharpZonePx = useCallback(
    (viewportHeight: number) => {
      const halfViewport = Math.round(viewportHeight * 0.5);
      const maxBeforeBottom = Math.max(halfViewport, viewportHeight - 100);
      return Math.min(Math.max(eightLinesPx, halfViewport), maxBeforeBottom);
    },
    [eightLinesPx]
  );

  const sharpZonePx = computeSharpZonePx(scrollState.viewportHeight);

  const measureScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const viewportHeight = el.clientHeight || 600;
    const activeSharpZone = computeSharpZonePx(viewportHeight);
    const maxScroll = el.scrollHeight - el.clientHeight;
    const canScroll = maxScroll > 20;
    const atTop = el.scrollTop <= 20;
    const atBottom = maxScroll - el.scrollTop <= 20;
    const exceedsFocusZone = el.scrollHeight > activeSharpZone + 18;
    setScrollState((prev) =>
      prev.canScroll === canScroll &&
      prev.atTop === atTop &&
      prev.atBottom === atBottom &&
      prev.exceedsFocusZone === exceedsFocusZone &&
      prev.viewportHeight === viewportHeight
        ? prev
        : { canScroll, atTop, atBottom, exceedsFocusZone, viewportHeight }
    );
  }, [computeSharpZonePx]);

  useEffect(() => {
    measureScroll();
  }, [rows, displayMode, layoutMode, fontSize, measureScroll]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measureScroll());
    observer.observe(el);
    return () => observer.disconnect();
  }, [measureScroll]);

  const handleViewportMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const inLower = y > sharpZonePx;
    if (inLower !== pointerInBlurZone) {
      setPointerInBlurZone(inLower);
    }
  };

  const handleViewportMouseLeave = () => {
    if (pointerInBlurZone) {
      setPointerInBlurZone(false);
    }
  };

  const scrollToTop = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  const getColumnCell = useCallback(
    (entry: TranscriptEntry) => {
      const entryMeta = entry.pair ? getPairMeta(entry.pair) : null;
      const aCode = entryMeta ? entryMeta.langA : langACode;
      const bCode = entryMeta ? entryMeta.langB : langBCode;
      const spokenLang = resolveSpokenLang(entry, aCode, bCode);
      const isBSpoken = spokenLang === bCode;
      const targetLang: DetectedLanguage = isBSpoken ? aCode : bCode;

      if (role === 'original') {
        const primary = isBSpoken ? entry.spanish : entry.foreignText;
        const text = (primary && primary.trim()) || entry.rawText.trim();
        if (text) {
          return {
            text,
            isPending: false,
            displayLang: spokenLang,
            isSideB: isBSpoken,
            isOriginalSide: true,
          };
        }
        return {
          text: entry.status === 'interim' ? t('transcript.listening') : t('transcript.processing'),
          isPending: true,
          displayLang: spokenLang,
          isSideB: isBSpoken,
          isOriginalSide: true,
        };
      }

      if (role === 'translation') {
        const translated = isBSpoken ? entry.foreignText : entry.spanish;
        if (translated && translated.trim()) {
          return {
            text: translated.trim(),
            isPending: false,
            displayLang: targetLang,
            isSideB: !isBSpoken,
            isOriginalSide: false,
          };
        }
        return {
          text:
            entry.status === 'interim'
              ? t('transcript.translating')
              : t('transcript.processingTranslation'),
          isPending: true,
          displayLang: targetLang,
          isSideB: !isBSpoken,
          isOriginalSide: false,
        };
      }

      // Dual-language mode: fixed language per column ('foreign' = langA, 'es' = langB)
      const fixedLang: DetectedLanguage = role === 'foreign' ? aCode : bCode;
      const text = role === 'foreign' ? entry.foreignText : entry.spanish;
      if (text && text.trim()) {
        return {
          text: text.trim(),
          isPending: false,
          displayLang: fixedLang,
          isSideB: role === 'es',
          isOriginalSide: spokenLang === fixedLang,
        };
      }
      if (entry.detectedLanguage === fixedLang && entry.rawText.trim()) {
        return {
          text: entry.rawText.trim(),
          isPending: false,
          displayLang: fixedLang,
          isSideB: role === 'es',
          isOriginalSide: true,
        };
      }
      return {
        text:
          entry.status === 'interim'
            ? t('transcript.translating')
            : t('transcript.processingTranslation'),
        isPending: true,
        displayLang: fixedLang,
        isSideB: role === 'es',
        isOriginalSide: spokenLang === fixedLang,
      };
    },
    [role, langACode, langBCode, t]
  );

  const allText = useMemo(() => {
    return rows
      .map((entry) => getColumnCell(entry))
      .filter((part) => !part.isPending && part.text)
      .map((part) => part.text)
      .join('\n\n');
  }, [rows, getColumnCell]);

  const allCopied = copiedKey === `all:${role}`;
  const translateTarget: 'foreign' | 'es' | 'all' =
    role === 'foreign' || role === 'es' ? role : 'all';

  // Blur older lines below the sharp reading zone ONLY when enabled, anchored at top, and not hovering to read back
  const showFocusBlur =
    focusBlurEnabled && scrollState.atTop && scrollState.exceedsFocusZone && !pointerInBlurZone;

  const isOriginalTranslationMode = layoutMode === 'original-translation';

  return (
    <section
      aria-label={`Columna ${title}`}
      className="relative flex min-h-[260px] min-w-0 flex-1 flex-col overflow-hidden md:min-h-0"
    >
      {/* Column Sticky Header with Independent Top/Bottom Scroll + Copy All */}
      <div
        className={`flex min-h-[48px] shrink-0 items-center justify-between gap-3 border-b border-[var(--app-border)] bg-[var(--app-bg)] px-4 py-2 sm:px-6 ${
          side === 'left' ? 'md:pr-9' : 'md:pl-9'
        }`}
      >
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="font-display shrink-0 text-xs font-semibold tracking-wide text-zinc-800 dark:text-zinc-200">
            {title}
          </h2>
          <span className="truncate text-xs text-zinc-400 dark:text-zinc-500">{subtitle}</span>
          {rows.length > 0 && (
            <>
              <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                ·
              </span>
              <span className="font-mono text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
                {rows.length}
              </span>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onSwapColumnsMobile && (
            <button
              type="button"
              onClick={onSwapColumnsMobile}
              title={swapLabel}
              aria-label={swapLabel}
              className="inline-flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[var(--app-border-strong)] bg-[var(--app-surface)] px-2 py-1 text-xs font-medium text-zinc-600 transition-colors hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-300 dark:hover:text-white md:hidden"
            >
              <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
              <span>{t('transcript.swapSide')}</span>
            </button>
          )}
          {rows.length > 0 && !isOriginalTranslationMode && (
            <button
              type="button"
              onClick={() => onTranslateColumn(translateTarget)}
              disabled={isTranslatingColumn}
              title={t('transcript.translateAll')}
              className="inline-flex min-h-[28px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-blue-200/80 bg-blue-50/70 px-2.5 py-1 text-xs font-medium text-blue-800 transition-colors duration-150 hover:bg-blue-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-wait disabled:opacity-70 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
            >
              {isTranslatingColumn ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  <span>{t('transcript.translating')}</span>
                </>
              ) : (
                <>
                  <Languages className="h-3 w-3" aria-hidden="true" />
                  <span>{t('transcript.translateAll')}</span>
                </>
              )}
            </button>
          )}

          {allText && (
            <button
              type="button"
              onClick={() => onCopyAll(role, allText)}
              title={t('transcript.copy')}
              className="inline-flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-zinc-500 transition-colors duration-150 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-400 dark:hover:text-white"
            >
              {allCopied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-700 dark:text-emerald-400">{t('transcript.copied')}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('transcript.copy')}</span>
                </>
              )}
            </button>
          )}

          {scrollState.canScroll && (
            <>
              <button
                type="button"
                onClick={scrollToTop}
                disabled={scrollState.atTop}
                title={t('transcript.top')}
                className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-default disabled:opacity-40 ${
                  !scrollState.atTop
                    ? 'bg-blue-700 text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <ArrowUp className="h-3 w-3" aria-hidden="true" />
                <span>{t('transcript.top')}</span>
              </button>
              <button
                type="button"
                onClick={scrollToBottom}
                disabled={scrollState.atBottom}
                title={t('transcript.bottom')}
                className="inline-flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:border-zinc-300 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-default disabled:opacity-40 dark:border-[#2A303C] dark:bg-[#13161B] dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:text-white"
              >
                <ArrowDown className="h-3 w-3" aria-hidden="true" />
                <span>{t('transcript.bottom')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Scroll Viewport Wrapper with Smooth Focus Blur Veil */}
      <div
        onMouseMove={handleViewportMouseMove}
        onMouseLeave={handleViewportMouseLeave}
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div
          ref={scrollRef}
          onScroll={measureScroll}
          className="transcript-scroll min-h-0 flex-1 overflow-y-auto"
        >
          {displayMode === 'continuous' ? (
            /* Continuous Long Editorial Text Stream */
            <div className="px-5 py-5 sm:px-7 sm:py-6">
              <div className="space-y-3">
                {rows.map((entry, idx) => {
                  const { text, isPending, displayLang, isSideB } = getColumnCell(entry);
                  const isLive = entry.status === 'interim';
                  const isScreen = entry.source === 'screen';
                  const spokenLang = resolveSpokenLang(entry, langACode, langBCode);
                  const prevEntry = idx > 0 ? rows[idx - 1] : null;
                  const prevSpokenLang = prevEntry
                    ? resolveSpokenLang(prevEntry, langACode, langBCode)
                    : null;
                  const langChanged = Boolean(prevEntry && prevSpokenLang !== spokenLang);
                  const sourceChanged = Boolean(prevEntry && prevEntry.source !== entry.source);
                  const turnChanged = langChanged || sourceChanged;
                  const showDividerLine = isOriginalTranslationMode && turnChanged;
                  const showSourceLead =
                    !prevEntry ||
                    sourceChanged ||
                    (isOriginalTranslationMode && langChanged) ||
                    isLive;
                  const isMatchedHover = hoveredId === entry.id;

                  return (
                    <div key={entry.id}>
                      {/* Clean horizontal divider whenever voice or language changes in Original / Translation mode */}
                      {showDividerLine && (
                        <div
                          role="separator"
                          aria-label="Cambio de voz o idioma"
                          className="my-3.5 h-px w-full bg-[var(--app-border-strong)]"
                        />
                      )}

                      <div
                        onMouseEnter={() => onHoverId(entry.id)}
                        onMouseLeave={() => onHoverId(null)}
                        className={`rounded-lg transition-colors duration-150 ${
                          isLive
                            ? 'bg-blue-50/55 px-3.5 py-3 dark:bg-blue-950/25'
                            : isMatchedHover
                              ? '-mx-2 bg-zinc-100/70 px-2 py-1 dark:bg-[#151921]'
                              : ''
                        }`}
                      >
                        {showSourceLead && (
                          <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                            <span
                              className={`inline-flex items-center gap-1 font-medium ${
                                isScreen
                                  ? 'text-blue-700 dark:text-blue-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {isScreen ? (
                                <Monitor className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <Mic className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>{isScreen ? t('audio.screen') : t('audio.mic')}</span>
                            </span>
                            {isOriginalTranslationMode && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`font-mono text-[10px] font-semibold uppercase ${
                                    isSideB
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-blue-700 dark:text-blue-400'
                                  }`}
                                >
                                  {formatLangShort(displayLang)}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <time className="font-mono tabular-nums">{entry.timestamp}</time>
                            {isLive && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-blue-700 dark:text-blue-400">
                                  {t('transcript.live')}
                                </span>
                              </>
                            )}
                          </div>
                        )}
                        <p
                          style={{ fontSize: `${fontSize}px`, lineHeight }}
                          className={`break-words ${
                            isPending
                              ? 'italic text-zinc-400 dark:text-zinc-500'
                              : isLive
                                ? 'text-zinc-900 dark:text-zinc-100'
                                : 'text-zinc-800 dark:text-zinc-200'
                          }`}
                        >
                          {text}
                          {isLive && !isPending && (
                            <span
                              aria-hidden="true"
                              className="ml-1 inline-block h-[1em] w-[2px] translate-y-[2px] bg-blue-600/80 dark:bg-blue-400/80"
                            />
                          )}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Distinct Statement Blocks View */
            <div className="space-y-3 p-4 sm:p-5">
              {rows.map((entry, idx) => {
                const { text, isPending, displayLang, isSideB, isOriginalSide } =
                  getColumnCell(entry);
                const isLive = entry.status === 'interim';
                const isTranslating = entry.status === 'translating';
                const isScreen = entry.source === 'screen';
                const spokenLang = resolveSpokenLang(entry, langACode, langBCode);
                const prevEntry = idx > 0 ? rows[idx - 1] : null;
                const prevSpokenLang = prevEntry
                  ? resolveSpokenLang(prevEntry, langACode, langBCode)
                  : null;
                const turnChanged =
                  isOriginalTranslationMode &&
                  Boolean(
                    prevEntry && (prevSpokenLang !== spokenLang || prevEntry.source !== entry.source)
                  );
                const isMatchedHover = hoveredId === entry.id;
                const copyKey = `${entry.id}:${role}`;
                const isCopied = copiedKey === copyKey;

                const langAccentClass = isOriginalTranslationMode
                  ? isSideB
                    ? 'border-l-[3px] border-l-emerald-500 dark:border-l-emerald-400'
                    : 'border-l-[3px] border-l-blue-600 dark:border-l-blue-400'
                  : '';

                return (
                  <div key={entry.id}>
                    {turnChanged && (
                      <div
                        role="separator"
                        aria-label="Cambio de voz o idioma"
                        className="mb-3 h-px w-full bg-[var(--app-border-strong)]"
                      />
                    )}

                    <article
                      onMouseEnter={() => onHoverId(entry.id)}
                      onMouseLeave={() => onHoverId(null)}
                      className={`group rounded-xl border px-4 py-3.5 transition-colors duration-150 ${langAccentClass} ${
                        isLive
                          ? 'border-blue-300/70 bg-blue-50/50 dark:border-blue-800/60 dark:bg-blue-950/20'
                          : isMatchedHover
                            ? 'border-[var(--app-border-strong)] bg-[var(--app-surface-hover)]'
                            : 'border-[var(--app-border)] bg-[var(--app-surface)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <div className="flex flex-wrap items-center gap-2 text-zinc-500 dark:text-zinc-400">
                          <span
                            className={`inline-flex items-center gap-1.5 font-medium ${
                              isScreen
                                ? 'text-blue-700 dark:text-blue-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {isScreen ? (
                              <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>{isScreen ? t('audio.screen') : t('audio.mic')}</span>
                          </span>
                          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                            ·
                          </span>
                          <time className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                            {entry.timestamp}
                          </time>
                          {isOriginalTranslationMode ? (
                            <>
                              <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                                ·
                              </span>
                              <span
                                className={`font-mono text-[11px] font-semibold ${
                                  isSideB
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-blue-700 dark:text-blue-400'
                                }`}
                              >
                                {langName(displayLang)}
                              </span>
                            </>
                          ) : (
                            entry.detectedLanguage && (
                              <>
                                <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                                  ·
                                </span>
                                <span className="text-zinc-400 dark:text-zinc-500">
                                  {isOriginalSide ? t('transcript.original') : t('transcript.translation')}
                                </span>
                              </>
                            )
                          )}
                          {isLive && (
                            <>
                              <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                                ·
                              </span>
                              <span className="font-medium text-blue-700 dark:text-blue-400">
                                {t('transcript.live')}
                              </span>
                            </>
                          )}
                          {isTranslating && (
                            <>
                              <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                                ·
                              </span>
                              <span className="text-zinc-400 dark:text-zinc-500">
                                {t('transcript.translating')}
                              </span>
                            </>
                          )}
                        </div>

                        {!isLive && !isPending && (
                          <button
                            type="button"
                            onClick={() => onCopy(entry, role, text)}
                            className="inline-flex shrink-0 items-center gap-1 text-xs text-zinc-400 opacity-0 transition-opacity duration-150 hover:text-zinc-900 focus-visible:opacity-100 focus-visible:outline-none group-hover:opacity-100 dark:text-zinc-500 dark:hover:text-zinc-100"
                          >
                            {isCopied ? (
                              <>
                                <Check
                                  className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                                  aria-hidden="true"
                                />
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  {t('transcript.copied')}
                                </span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{t('transcript.copy')}</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      <p
                        style={{ fontSize: `${fontSize}px`, lineHeight }}
                        className={`mt-2 break-words ${
                          isPending
                            ? 'italic text-zinc-400 dark:text-zinc-500'
                            : isLive
                              ? 'text-zinc-800 dark:text-zinc-200'
                              : 'text-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        {text}
                        {isLive && !isPending && (
                          <span
                            aria-hidden="true"
                            className="ml-1 inline-block h-[1em] w-[2px] translate-y-[2px] bg-blue-600/80 dark:bg-blue-400/80"
                          />
                        )}
                      </p>
                    </article>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Soft Focus Blur Veil */}
        <div
          aria-hidden="true"
          style={{
            top: `${sharpZonePx}px`,
            backgroundColor: 'var(--app-veil)',
            maskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.92) 34px, black 78px)',
            WebkitMaskImage:
              'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.92) 34px, black 78px)',
          }}
          className={`pointer-events-none absolute inset-x-0 bottom-0 backdrop-blur-[4px] transition-opacity duration-200 ${
            showFocusBlur ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Floating Quick-Return Button when Scrolled Down While Listening */}
        {scrollState.canScroll && !scrollState.atTop && isAnyListening && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center">
            <button
              type="button"
              onClick={scrollToTop}
              className="pointer-events-auto inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-1.5 text-xs font-medium text-zinc-800 shadow-sm transition-colors hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-100"
            >
              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('transcript.backToTop')}</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export function ParallelTranscript({
  entries,
  interimByChannel,
  pair,
  layoutMode,
  columnOrder,
  onSwapColumns,
  sourceFilter,
  displayMode,
  fontSize,
  focusBlurEnabled,
  isAnyListening,
  translatingColumn,
  onTranslateColumn,
  onStartScreen,
  onStartMic,
}: ParallelTranscriptProps) {
  const { t, langName, pairLabel } = useI18n();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const pairMeta = getPairMeta(pair);
  const langAMeta = getLangMeta(pairMeta.langA);
  const langBMeta = getLangMeta(pairMeta.langB);
  const langACode = pairMeta.langA;
  const langBCode = pairMeta.langB;
  const langALabel = langName(langACode);
  const langBLabel = langName(langBCode);
  const localizedPair = pairLabel(pair);
  const pairShort = pairMeta.slashLabel;

  const orderedRows = useMemo(() => {
    const committedIds = new Set(entries.map((entry) => entry.id));
    const liveItems: TranscriptEntry[] = [];
    (['screen', 'mic'] as AudioChannel[]).forEach((ch) => {
      const live = interimByChannel[ch];
      if (live && live.rawText.trim() && !committedIds.has(live.id)) {
        liveItems.push(live);
      }
    });

    const newestFirstHistory = [...entries].reverse();
    const seenIds = new Set<string>();
    const combined = [...liveItems, ...newestFirstHistory].filter((item) => {
      if (seenIds.has(item.id)) return false;
      seenIds.add(item.id);
      return true;
    });

    if (sourceFilter === 'all') {
      return combined;
    }
    return combined.filter((item) => item.source === sourceFilter);
  }, [entries, interimByChannel, sourceFilter]);

  const isOriginalTranslation = layoutMode === 'original-translation';

  const leftRole: ColumnRole = isOriginalTranslation
    ? columnOrder === 'foreign-es'
      ? 'original'
      : 'translation'
    : columnOrder === 'foreign-es'
      ? 'foreign'
      : 'es';

  const rightRole: ColumnRole = isOriginalTranslation
    ? columnOrder === 'foreign-es'
      ? 'translation'
      : 'original'
    : columnOrder === 'foreign-es'
      ? 'es'
      : 'foreign';

  const getHeaderMeta = (role: ColumnRole) => {
    if (role === 'original') {
      return {
        title: t('transcript.original'),
        subtitle: t('transcript.andLangs', { a: langALabel, b: langBLabel, pair: pairShort }),
      };
    }
    if (role === 'translation') {
      return {
        title: t('transcript.translation'),
        subtitle: t('transcript.autoSubtitle', { pair: pairShort }),
      };
    }
    if (role === 'foreign') {
      return { title: langAMeta.nativeName, subtitle: langALabel };
    }
    return { title: langBMeta.nativeName, subtitle: langBLabel };
  };

  const leftMeta = getHeaderMeta(leftRole);
  const rightMeta = getHeaderMeta(rightRole);

  const handleCopy = async (entry: TranscriptEntry, role: ColumnRole, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      const key = `${entry.id}:${role}`;
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleCopyAll = async (role: ColumnRole, fullText: string) => {
    if (!fullText) return;
    try {
      await navigator.clipboard.writeText(fullText);
      const key = `all:${role}`;
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  const swapLabel = isOriginalTranslation
    ? t('transcript.swapOrigTransTitle')
    : t('transcript.swapDualTitle', { pair: localizedPair });

  if (orderedRows.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-[var(--app-border)] bg-[var(--app-bg)]">
          <div className="relative mx-auto grid max-w-[1280px] grid-cols-1 md:grid-cols-2 md:divide-x md:divide-[var(--app-border)]">
            <div className="flex min-h-[48px] items-center justify-between gap-2 px-4 py-2 sm:px-6 md:pr-9">
              <div className="flex min-w-0 items-baseline gap-2">
                <h2 className="font-display shrink-0 text-xs font-semibold tracking-wide text-zinc-700 dark:text-zinc-300">
                  {leftMeta.title}
                </h2>
                <span className="truncate text-xs text-zinc-400 dark:text-zinc-500">
                  {leftMeta.subtitle}
                </span>
              </div>
              <button
                type="button"
                onClick={onSwapColumns}
                title={swapLabel}
                aria-label={swapLabel}
                className="inline-flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[var(--app-border-strong)] bg-[var(--app-surface)] px-2 py-1 text-xs font-medium text-zinc-600 transition-colors hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-300 dark:hover:text-white md:hidden"
              >
                <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                <span>{t('transcript.swapSide')}</span>
              </button>
            </div>
            <div className="hidden min-h-[48px] items-center justify-between gap-2 px-4 py-2 sm:px-6 md:flex md:pl-9">
              <h2 className="font-display shrink-0 text-xs font-semibold tracking-wide text-zinc-700 dark:text-zinc-300">
                {rightMeta.title}
              </h2>
              <span className="truncate text-xs text-zinc-400 dark:text-zinc-500">
                {rightMeta.subtitle}
              </span>
            </div>

            {/* Centered Swap Button between Left & Right Columns */}
            <button
              type="button"
              onClick={onSwapColumns}
              title={swapLabel}
              aria-label={swapLabel}
              className="absolute left-1/2 top-1/2 z-20 hidden h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--app-border-strong)] bg-[var(--app-surface)] text-zinc-600 shadow-xs transition-all duration-150 hover:border-blue-500 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-300 dark:hover:border-blue-400 dark:hover:bg-blue-950/60 dark:hover:text-blue-300 md:inline-flex"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
          <div className="max-w-lg">
            <div className="mb-5 flex justify-center">
              <BrandLogo variant="mark" className="h-16 w-16 opacity-90" alt="" />
            </div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 [text-wrap:balance] dark:text-zinc-100 sm:text-3xl">
              {isAnyListening
                ? t('transcript.emptyListeningTitle')
                : t('transcript.emptyIdleTitle')}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {isOriginalTranslation
                ? t('transcript.emptyOrigTransDesc', { pair: pairShort })
                : isAnyListening
                  ? t('transcript.emptyDualListeningDesc', { pair: localizedPair })
                  : t('transcript.emptyDualIdleDesc', { pair: localizedPair })}
            </p>

            {!isAnyListening && (
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onStartScreen}
                  className="inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:ring-offset-[#0B0D10]"
                >
                  <Monitor className="h-4 w-4" aria-hidden="true" />
                  <span>{t('transcript.startScreen')}</span>
                </button>
                <button
                  type="button"
                  onClick={onStartMic}
                  className="inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-800 transition-colors duration-150 hover:border-zinc-400 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:border-[#2A303C] dark:bg-[#13161B] dark:text-zinc-100 dark:hover:border-zinc-600 dark:hover:bg-[#1A1E26] dark:focus-visible:ring-offset-[#0B0D10]"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  <span>{t('transcript.startMic')}</span>
                </button>
              </div>
            )}

            <p className="mt-6 text-xs text-zinc-400 dark:text-zinc-500">
              {t('transcript.shareAudioHint')}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative mx-auto grid min-h-0 w-full max-w-[1280px] flex-1 grid-cols-1 divide-y divide-[var(--app-border)] overflow-hidden md:grid-cols-2 md:divide-x md:divide-y-0">
      {/* Centered Swap Button between Left & Right Columns */}
      <button
        type="button"
        onClick={onSwapColumns}
        title={swapLabel}
        aria-label={swapLabel}
        className="absolute left-1/2 top-6 z-20 hidden h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--app-border-strong)] bg-[var(--app-surface)] text-zinc-600 shadow-xs transition-all duration-150 hover:border-blue-500 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-300 dark:hover:border-blue-400 dark:hover:bg-blue-950/60 dark:hover:text-blue-300 md:inline-flex"
      >
        <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <LanguageColumn
        side="left"
        role={leftRole}
        langACode={langACode}
        langBCode={langBCode}
        layoutMode={layoutMode}
        title={leftMeta.title}
        subtitle={leftMeta.subtitle}
        rows={orderedRows}
        displayMode={displayMode}
        fontSize={fontSize}
        focusBlurEnabled={focusBlurEnabled}
        hoveredId={hoveredId}
        onHoverId={setHoveredId}
        copiedKey={copiedKey}
        onCopy={(entry, role, text) => void handleCopy(entry, role, text)}
        onCopyAll={(role, fullText) => void handleCopyAll(role, fullText)}
        isTranslatingColumn={
          translatingColumn === 'all' || translatingColumn === leftRole
        }
        onTranslateColumn={onTranslateColumn}
        isAnyListening={isAnyListening}
        onSwapColumnsMobile={onSwapColumns}
        swapLabel={swapLabel}
      />
      <LanguageColumn
        side="right"
        role={rightRole}
        langACode={langACode}
        langBCode={langBCode}
        layoutMode={layoutMode}
        title={rightMeta.title}
        subtitle={rightMeta.subtitle}
        rows={orderedRows}
        displayMode={displayMode}
        fontSize={fontSize}
        focusBlurEnabled={focusBlurEnabled}
        hoveredId={hoveredId}
        onHoverId={setHoveredId}
        copiedKey={copiedKey}
        onCopy={(entry, role, text) => void handleCopy(entry, role, text)}
        onCopyAll={(role, fullText) => void handleCopyAll(role, fullText)}
        isTranslatingColumn={
          translatingColumn === 'all' || translatingColumn === rightRole
        }
        onTranslateColumn={onTranslateColumn}
        isAnyListening={isAnyListening}
      />
    </div>
  );
}
