import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { ArrowDown, ArrowUp, Check, Copy, Languages, Loader2, Mic, Monitor } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import type {
  AudioChannel,
  ColumnOrder,
  DetectedLanguage,
  DisplayMode,
  LanguagePair,
  SourceFilter,
  TranscriptEntry,
} from '../types';

interface ParallelTranscriptProps {
  entries: TranscriptEntry[];
  interimByChannel: Record<AudioChannel, TranscriptEntry | null>;
  pair: LanguagePair;
  columnOrder: ColumnOrder;
  sourceFilter: SourceFilter;
  displayMode: DisplayMode;
  fontSize: number;
  focusBlurEnabled: boolean;
  isAnyListening: boolean;
  translatingColumn: 'foreign' | 'es' | null;
  onTranslateColumn: (side: 'foreign' | 'es') => void;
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
  side: 'foreign' | 'es';
  langCode: DetectedLanguage;
  title: string;
  subtitle: string;
  rows: TranscriptEntry[];
  displayMode: DisplayMode;
  fontSize: number;
  focusBlurEnabled: boolean;
  hoveredId: string | null;
  onHoverId: (id: string | null) => void;
  copiedKey: string | null;
  onCopy: (entry: TranscriptEntry, side: 'foreign' | 'es') => void;
  onCopyAll: (side: 'foreign' | 'es', fullText: string) => void;
  isTranslatingColumn: boolean;
  onTranslateColumn: (side: 'foreign' | 'es') => void;
  isAnyListening: boolean;
}

function LanguageColumn({
  side,
  langCode,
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
}: LanguageColumnProps) {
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
  // (capped slightly above the bottom on short viewports so the lower veil still softly frames older lines)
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
  }, [rows, displayMode, fontSize, measureScroll]);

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

  const getColumnText = useCallback(
    (entry: TranscriptEntry) => {
      const text = side === 'foreign' ? entry.foreignText : entry.spanish;
      if (text && text.trim()) {
        return { text: text.trim(), isPending: false };
      }
      if (entry.detectedLanguage === langCode && entry.rawText.trim()) {
        return { text: entry.rawText.trim(), isPending: false };
      }
      return {
        text: entry.status === 'interim' ? 'Traduciendo…' : 'Procesando traducción…',
        isPending: true,
      };
    },
    [side, langCode]
  );

  const allText = useMemo(() => {
    return rows
      .map((entry) => getColumnText(entry))
      .filter((part) => !part.isPending && part.text)
      .map((part) => part.text)
      .join('\n\n');
  }, [rows, getColumnText]);

  const allCopied = copiedKey === `all:${side}`;

  // Blur older lines below the sharp reading zone ONLY when enabled, anchored at top, and not hovering to read back
  const showFocusBlur =
    focusBlurEnabled && scrollState.atTop && scrollState.exceedsFocusZone && !pointerInBlurZone;

  return (
    <section
      aria-label={`Columna ${title}`}
      className="relative flex min-h-[260px] min-w-0 flex-1 flex-col overflow-hidden md:min-h-0"
    >
      {/* Column Sticky Header with Independent Top/Bottom Scroll + Copy All */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--app-border)] bg-[var(--app-bg)] px-4 py-2.5 sm:px-6">
        <div className="flex items-baseline gap-2 min-w-0">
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
          {rows.length > 0 && (
            <button
              type="button"
              onClick={() => onTranslateColumn(side)}
              disabled={isTranslatingColumn}
              title={`Traducir todo el cuadro de ${title}`}
              className="inline-flex min-h-[28px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-blue-200/80 bg-blue-50/70 px-2.5 py-1 text-xs font-medium text-blue-800 transition-colors duration-150 hover:bg-blue-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-wait disabled:opacity-70 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
            >
              {isTranslatingColumn ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  <span>Traduciendo…</span>
                </>
              ) : (
                <>
                  <Languages className="h-3 w-3" aria-hidden="true" />
                  <span>Traducir todo</span>
                </>
              )}
            </button>
          )}

          {allText && (
            <button
              type="button"
              onClick={() => onCopyAll(side, allText)}
              title={`Copiar todo el texto en ${title}`}
              className="inline-flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-zinc-500 transition-colors duration-150 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-400 dark:hover:text-white"
            >
              {allCopied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-700 dark:text-emerald-400">Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  <span className="hidden sm:inline">Copiar</span>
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
                title={`Ir arriba (en vivo) en ${title}`}
                className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-default disabled:opacity-40 ${
                  !scrollState.atTop
                    ? 'bg-blue-700 text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <ArrowUp className="h-3 w-3" aria-hidden="true" />
                <span>Arriba</span>
              </button>
              <button
                type="button"
                onClick={scrollToBottom}
                disabled={scrollState.atBottom}
                title={`Bajar al historial anterior en ${title}`}
                className="inline-flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:border-zinc-300 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-default disabled:opacity-40 dark:border-[#2A303C] dark:bg-[#13161B] dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:text-white"
              >
                <ArrowDown className="h-3 w-3" aria-hidden="true" />
                <span>Abajo</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Scroll Viewport Wrapper with Smooth 4-Line Focus Blur Veil */}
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
              <div className="space-y-4">
                {rows.map((entry, idx) => {
                  const { text, isPending } = getColumnText(entry);
                  const isLive = entry.status === 'interim';
                  const isScreen = entry.source === 'screen';
                  const prevEntry = idx > 0 ? rows[idx - 1] : null;
                  const showSourceLead = !prevEntry || prevEntry.source !== entry.source || isLive;
                  const isMatchedHover = hoveredId === entry.id;

                  return (
                    <div
                      key={entry.id}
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
                        <div className="mb-1 flex items-center gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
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
                            <span>{isScreen ? 'Pantalla' : 'Micrófono'}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <time className="font-mono tabular-nums">{entry.timestamp}</time>
                          {isLive && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-blue-700 dark:text-blue-400">
                                En vivo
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
                  );
                })}
              </div>
            </div>
          ) : (
            /* Distinct Statement Blocks View */
            <div className="space-y-3 p-4 sm:p-5">
              {rows.map((entry) => {
                const { text, isPending } = getColumnText(entry);
                const isLive = entry.status === 'interim';
                const isTranslating = entry.status === 'translating';
                const isScreen = entry.source === 'screen';
                const isMatchedHover = hoveredId === entry.id;
                const copyKey = `${entry.id}:${side}`;
                const isCopied = copiedKey === copyKey;
                const isOriginalSide = entry.detectedLanguage === langCode;

                return (
                  <article
                    key={entry.id}
                    onMouseEnter={() => onHoverId(entry.id)}
                    onMouseLeave={() => onHoverId(null)}
                    className={`group rounded-xl border px-4 py-3.5 transition-colors duration-150 ${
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
                          <span>{isScreen ? 'Pantalla' : 'Micrófono'}</span>
                        </span>
                        <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                          ·
                        </span>
                        <time className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                          {entry.timestamp}
                        </time>
                        {entry.detectedLanguage && (
                          <>
                            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                              ·
                            </span>
                            <span className="text-zinc-400 dark:text-zinc-500">
                              {isOriginalSide ? 'Original' : 'Traducción'}
                            </span>
                          </>
                        )}
                        {isLive && (
                          <>
                            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                              ·
                            </span>
                            <span className="font-medium text-blue-700 dark:text-blue-400">
                              En vivo
                            </span>
                          </>
                        )}
                        {isTranslating && (
                          <>
                            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                              ·
                            </span>
                            <span className="text-zinc-400 dark:text-zinc-500">Traduciendo…</span>
                          </>
                        )}
                      </div>

                      {!isLive && !isPending && (
                        <button
                          type="button"
                          onClick={() => onCopy(entry, side)}
                          className="inline-flex shrink-0 items-center gap-1 text-xs text-zinc-400 opacity-0 transition-opacity duration-150 hover:text-zinc-900 focus-visible:opacity-100 focus-visible:outline-none group-hover:opacity-100 dark:text-zinc-500 dark:hover:text-zinc-100"
                        >
                          {isCopied ? (
                            <>
                              <Check
                                className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                                aria-hidden="true"
                              />
                              <span className="text-emerald-700 dark:text-emerald-400">Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Copiar</span>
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
                );
              })}
            </div>
          )}
        </div>

        {/* Soft 4-Line Focus Blur Veil: keeps top ~4 lines crystal clear, blurs older lines below; clears instantly on scroll or hover */}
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
              <span>Volver arriba (en vivo)</span>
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
  columnOrder,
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
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const foreignLangCode: DetectedLanguage = pair === 'pt-es' ? 'pt' : 'en';
  const foreignTitle = pair === 'pt-es' ? 'Português' : 'English';
  const foreignSubtitle = pair === 'pt-es' ? 'Portugués' : 'Inglés';

  const orderedRows = useMemo(() => {
    const liveItems: TranscriptEntry[] = [];
    (['screen', 'mic'] as AudioChannel[]).forEach((ch) => {
      const live = interimByChannel[ch];
      if (live && live.rawText.trim()) {
        liveItems.push(live);
      }
    });

    const newestFirstHistory = [...entries].reverse();
    const combined = [...liveItems, ...newestFirstHistory];

    if (sourceFilter === 'all') {
      return combined;
    }
    return combined.filter((item) => item.source === sourceFilter);
  }, [entries, interimByChannel, sourceFilter]);

  const leftSide: 'foreign' | 'es' = columnOrder === 'foreign-es' ? 'foreign' : 'es';
  const rightSide: 'foreign' | 'es' = columnOrder === 'foreign-es' ? 'es' : 'foreign';

  const leftLangCode: DetectedLanguage = leftSide === 'foreign' ? foreignLangCode : 'es';
  const rightLangCode: DetectedLanguage = rightSide === 'foreign' ? foreignLangCode : 'es';

  const leftTitle = leftSide === 'foreign' ? foreignTitle : 'Español';
  const leftSubtitle = leftSide === 'foreign' ? foreignSubtitle : 'Español';
  const rightTitle = rightSide === 'foreign' ? foreignTitle : 'Español';
  const rightSubtitle = rightSide === 'foreign' ? foreignSubtitle : 'Español';

  const handleCopy = async (entry: TranscriptEntry, side: 'foreign' | 'es') => {
    const text =
      side === 'foreign' ? entry.foreignText || entry.rawText : entry.spanish || entry.rawText;
    try {
      await navigator.clipboard.writeText(text);
      const key = `${entry.id}:${side}`;
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleCopyAll = async (side: 'foreign' | 'es', fullText: string) => {
    if (!fullText) return;
    try {
      await navigator.clipboard.writeText(fullText);
      const key = `all:${side}`;
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  if (orderedRows.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-[var(--app-border)] bg-[var(--app-bg)]">
          <div className="mx-auto grid max-w-[1280px] grid-cols-1 md:grid-cols-2 md:divide-x md:divide-[var(--app-border)]">
            <div className="flex items-center justify-between px-4 py-2.5 sm:px-6">
              <h2 className="font-display text-xs font-semibold tracking-wide text-zinc-700 dark:text-zinc-300">
                {leftTitle}
              </h2>
              <span className="text-xs text-zinc-400 dark:text-zinc-500">{leftSubtitle}</span>
            </div>
            <div className="hidden items-center justify-between px-4 py-2.5 sm:px-6 md:flex">
              <h2 className="font-display text-xs font-semibold tracking-wide text-zinc-700 dark:text-zinc-300">
                {rightTitle}
              </h2>
              <span className="text-xs text-zinc-400 dark:text-zinc-500">{rightSubtitle}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
          <div className="max-w-lg">
            <div className="mb-5 flex justify-center">
              <BrandLogo variant="mark" className="h-16 w-16 opacity-90" alt="" />
            </div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 [text-wrap:balance] dark:text-zinc-100 sm:text-3xl">
              {isAnyListening
                ? 'Escuchando en tiempo real'
                : 'Traduce tu pantalla y tu micrófono en paralelo'}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {isAnyListening
                ? `Escuchando ${foreignSubtitle} ↔ Español. La mitad superior (al menos 8 líneas) se mantiene nítida arriba y el historial inferior puede difuminarse con el botón «Borroso» para evitar distracciones.`
                : `Activa el audio de tu pantalla, tu micrófono o ambos a la vez en ${foreignSubtitle} ↔ Español. Puedes ajustar el tamaño de letra, activar o desactivar el borroso y abrir Practice Mode.`}
            </p>

            {!isAnyListening && (
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onStartScreen}
                  className="inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:ring-offset-[#0B0D10]"
                >
                  <Monitor className="h-4 w-4" aria-hidden="true" />
                  <span>Escuchar pantalla</span>
                </button>
                <button
                  type="button"
                  onClick={onStartMic}
                  className="inline-flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-lg border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-800 transition-colors duration-150 hover:border-zinc-400 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:border-[#2A303C] dark:bg-[#13161B] dark:text-zinc-100 dark:hover:border-zinc-600 dark:hover:bg-[#1A1E26] dark:focus-visible:ring-offset-[#0B0D10]"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  <span>Escuchar micrófono</span>
                </button>
              </div>
            )}

            <p className="mt-6 text-xs text-zinc-400 dark:text-zinc-500">
              Al compartir pantalla o pestaña, marca «Compartir audio» en el diálogo del navegador.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto grid min-h-0 w-full max-w-[1280px] flex-1 grid-cols-1 divide-y divide-[var(--app-border)] overflow-hidden md:grid-cols-2 md:divide-x md:divide-y-0">
      <LanguageColumn
        side={leftSide}
        langCode={leftLangCode}
        title={leftTitle}
        subtitle={leftSubtitle}
        rows={orderedRows}
        displayMode={displayMode}
        fontSize={fontSize}
        focusBlurEnabled={focusBlurEnabled}
        hoveredId={hoveredId}
        onHoverId={setHoveredId}
        copiedKey={copiedKey}
        onCopy={(entry, side) => void handleCopy(entry, side)}
        onCopyAll={(side, fullText) => void handleCopyAll(side, fullText)}
        isTranslatingColumn={translatingColumn === leftSide}
        onTranslateColumn={onTranslateColumn}
        isAnyListening={isAnyListening}
      />
      <LanguageColumn
        side={rightSide}
        langCode={rightLangCode}
        title={rightTitle}
        subtitle={rightSubtitle}
        rows={orderedRows}
        displayMode={displayMode}
        fontSize={fontSize}
        focusBlurEnabled={focusBlurEnabled}
        hoveredId={hoveredId}
        onHoverId={setHoveredId}
        copiedKey={copiedKey}
        onCopy={(entry, side) => void handleCopy(entry, side)}
        onCopyAll={(side, fullText) => void handleCopyAll(side, fullText)}
        isTranslatingColumn={translatingColumn === rightSide}
        onTranslateColumn={onTranslateColumn}
        isAnyListening={isAnyListening}
      />
    </div>
  );
}
