import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  GripHorizontal,
  LocateFixed,
  MessageSquareText,
  RotateCcw,
} from 'lucide-react';
import type { LiveConversationContext } from '../types';

interface LiveContextSheetProps {
  context: LiveConversationContext;
  isAnyListening: boolean;
  onClearContext: () => void;
}

interface SheetOffset {
  x: number;
  y: number;
}

const MINIMIZED_STORAGE_KEY = 'lucasproterp:contextSheetMinimized';

function loadMinimizedPref(): boolean {
  try {
    return localStorage.getItem(MINIMIZED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function LiveContextSheet({
  context,
  isAnyListening,
  onClearContext,
}: LiveContextSheetProps) {
  const [minimized, setMinimized] = useState<boolean>(() => loadMinimizedPref());
  const [offset, setOffset] = useState<SheetOffset>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const sheetRef = useRef<HTMLElement | null>(null);
  const dragStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(MINIMIZED_STORAGE_KEY, String(minimized));
    } catch {
      // Ignore storage errors
    }
  }, [minimized]);

  const clampOffset = useCallback((nextX: number, nextY: number): SheetOffset => {
    const el = sheetRef.current;
    const width = el?.offsetWidth ?? 520;
    const height = el?.offsetHeight ?? 96;
    const margin = 12;

    // Default anchor is bottom-4 (16px from bottom) centered horizontally
    const maxX = Math.max(0, window.innerWidth / 2 - width / 2 - margin);
    const minX = -maxX;
    const maxY = 4; // Can nudge down slightly toward bottom edge
    const minY = -Math.max(0, window.innerHeight - height - 28);

    return {
      x: Math.min(maxX, Math.max(minX, Math.round(nextX))),
      y: Math.min(maxY, Math.max(minY, Math.round(nextY))),
    };
  }, []);

  useEffect(() => {
    const handleResize = () => {
      setOffset((prev) => clampOffset(prev.x, prev.y));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [clampOffset]);

  // Re-clamp when toggling minimized/expanded so the sheet never clips out of bounds
  useEffect(() => {
    setOffset((prev) => clampOffset(prev.x, prev.y));
  }, [minimized, context.turnCount, context.summary, clampOffset]);

  const handleDragStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Ignore drag initiation on interactive buttons inside the header
    if ((e.target as HTMLElement).closest('button')) {
      return;
    }
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: offset.x,
      startY: offset.y,
    };
    setIsDragging(true);
  };

  const handleDragMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.pointerX;
    const dy = e.clientY - dragStartRef.current.pointerY;
    setOffset(clampOffset(dragStartRef.current.startX + dx, dragStartRef.current.startY + dy));
  };

  const handleDragEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStartRef.current = null;
    setIsDragging(false);
  };

  const isMoved = Math.abs(offset.x) > 4 || Math.abs(offset.y) > 4;

  const resetPosition = () => {
    setOffset({ x: 0, y: 0 });
  };

  const turnLabel =
    context.turnCount === 1 ? '1 frase' : `${context.turnCount} frases`;

  return (
    <aside
      ref={sheetRef}
      aria-label="Hoja de contexto en vivo"
      style={{
        transform: `translate3d(calc(-50% + ${offset.x}px), ${offset.y}px, 0)`,
      }}
      className={`fixed bottom-4 left-1/2 z-30 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]/95 shadow-lg shadow-zinc-900/8 backdrop-blur-md transition-[width,box-shadow] duration-150 dark:shadow-black/40 ${
        minimized
          ? 'w-auto max-w-[calc(100vw-24px)]'
          : 'w-[min(640px,calc(100vw-24px))]'
      } ${isDragging ? 'ring-2 ring-blue-600/35 dark:ring-blue-500/40' : ''}`}
    >
      {/* Draggable Header Bar */}
      <div
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragEnd}
        onDoubleClick={resetPosition}
        title="Arrastra para mover la hoja de contexto (doble clic para centrar abajo)"
        className={`flex touch-none select-none items-center justify-between gap-3 px-3.5 py-2 ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${
          !minimized ? 'border-b border-[var(--app-border)]' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <GripHorizontal
            className="h-4 w-4 shrink-0 text-zinc-400 dark:text-zinc-500"
            aria-hidden="true"
          />
          <MessageSquareText
            className="h-3.5 w-3.5 shrink-0 text-blue-700 dark:text-blue-400"
            aria-hidden="true"
          />
          <span className="shrink-0 font-semibold text-zinc-900 dark:text-zinc-100">
            Contexto en vivo
          </span>
          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
            ·
          </span>
          <span className="truncate font-medium text-zinc-600 dark:text-zinc-300">
            {context.topic || (context.turnCount > 0 ? turnLabel : isAnyListening ? 'Escuchando…' : 'Activo')}
          </span>
          {!minimized && context.topic && context.turnCount > 0 && (
            <>
              <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                ·
              </span>
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                {turnLabel}
              </span>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isMoved && (
            <button
              type="button"
              onClick={resetPosition}
              title="Volver a centrar abajo"
              aria-label="Volver a centrar abajo"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-500 dark:hover:bg-[#1E232D] dark:hover:text-zinc-100"
            >
              <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          {!minimized && context.turnCount > 0 && (
            <button
              type="button"
              onClick={onClearContext}
              title="Reiniciar memoria de contexto al cambiar de llamada"
              className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-400 dark:hover:bg-[#1E232D] dark:hover:text-zinc-100"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span className="hidden sm:inline">Reiniciar</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMinimized((prev) => !prev)}
            aria-expanded={!minimized}
            aria-label={minimized ? 'Expandir hoja de contexto' : 'Minimizar hoja de contexto'}
            title={minimized ? 'Expandir contexto en vivo' : 'Minimizar contexto en vivo'}
            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-300 dark:hover:bg-[#1E232D] dark:hover:text-white"
          >
            {minimized ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Abrir</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Minimizar</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Expandable Sheet Body */}
      {!minimized && (
        <div className="space-y-1.5 px-4 py-2.5 text-xs">
          {context.turnCount === 0 ? (
            <p className="leading-relaxed text-zinc-500 dark:text-zinc-400">
              {isAnyListening
                ? 'Escuchando la transcripción en vivo para captar tema, roles y términos clave automáticamente.'
                : 'Activa Pantalla o Micrófono. Esta hoja irá resumiendo el tema y los términos clave en vivo.'}
            </p>
          ) : (
            <>
              <p className="leading-relaxed text-zinc-700 dark:text-zinc-200">
                {context.summary ||
                  'Recopilando contexto de la conversación en vivo para mantener coherencia en términos y pronombres…'}
              </p>
              {context.keyTerms.length > 0 && (
                <p className="text-zinc-500 dark:text-zinc-400">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    Términos clave
                  </span>
                  <span aria-hidden="true" className="mx-1.5 text-zinc-300 dark:text-zinc-700">
                    ·
                  </span>
                  <span>{context.keyTerms.join(', ')}</span>
                </p>
              )}
            </>
          )}
        </div>
      )}
    </aside>
  );
}
