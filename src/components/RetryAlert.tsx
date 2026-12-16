import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, RotateCcw, X } from 'lucide-react';

export function isRateLimitMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('límite') ||
    lower.includes('limite') ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('en unos segundos') ||
    lower.includes('cuota') ||
    lower.includes('quota')
  );
}

interface RetryAlertProps {
  message: string;
  prefix?: string;
  onRetry?: () => void | Promise<void>;
  retrying?: boolean;
  retryAfterSeconds?: number;
  onDismiss?: () => void;
  retryLabel?: string;
  tone?: 'amber' | 'red';
  className?: string;
}

export function RetryAlert({
  message,
  prefix,
  onRetry,
  retrying = false,
  retryAfterSeconds,
  onDismiss,
  retryLabel = 'Reintentar',
  tone = 'amber',
  className = '',
}: RetryAlertProps) {
  const isRateLimit = isRateLimitMessage(message);
  const initialSeconds =
    typeof retryAfterSeconds === 'number' && retryAfterSeconds > 0
      ? Math.min(30, Math.max(3, Math.round(retryAfterSeconds)))
      : isRateLimit
        ? 8
        : 0;

  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);
  const [armedRetry, setArmedRetry] = useState(false);

  // Reset countdown whenever the error message changes
  useEffect(() => {
    setSecondsLeft(initialSeconds);
    setArmedRetry(false);
  }, [message, initialSeconds]);

  // Tick down cooldown seconds
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [secondsLeft > 0]);

  // Fire armed retry automatically the instant the cooldown hits 0
  useEffect(() => {
    if (armedRetry && secondsLeft === 0 && onRetry && !retrying) {
      setArmedRetry(false);
      void onRetry();
    }
  }, [armedRetry, secondsLeft, onRetry, retrying]);

  const handleClickRetry = () => {
    if (!onRetry || retrying) return;
    if (secondsLeft > 0) {
      setArmedRetry(true);
    } else {
      void onRetry();
    }
  };

  const handleForceNow = () => {
    if (!onRetry || retrying) return;
    setArmedRetry(false);
    setSecondsLeft(0);
    void onRetry();
  };

  const containerTone =
    tone === 'red'
      ? 'border-red-200 bg-red-50/80 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200'
      : 'border-amber-300/80 bg-amber-50/85 text-amber-950 dark:border-amber-700/50 dark:bg-amber-950/35 dark:text-amber-200';

  const iconTone =
    tone === 'red'
      ? 'text-red-600 dark:text-red-400'
      : 'text-amber-600 dark:text-amber-400';

  const buttonTone =
    tone === 'red'
      ? 'border-red-300 bg-white text-red-800 hover:bg-red-50 dark:border-red-800/70 dark:bg-[#161A22] dark:text-red-200 dark:hover:bg-red-950/60'
      : 'border-amber-300 bg-white text-amber-950 hover:bg-amber-100/70 dark:border-amber-700/60 dark:bg-[#161A22] dark:text-amber-100 dark:hover:bg-amber-950/60';

  return (
    <div
      role="alert"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs ${containerTone} ${className}`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${iconTone}`} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="leading-relaxed">
            {prefix && <span className="font-semibold">{prefix}</span>}
            {message}
          </p>
          {isRateLimit && (
            <p className="mt-0.5 font-mono text-[11px] tabular-nums opacity-80">
              {retrying
                ? 'Obteniendo respuesta…'
                : armedRetry && secondsLeft > 0
                  ? `Esperando recarga (${secondsLeft}s) para reintentar automáticamente…`
                  : secondsLeft > 0
                    ? `Recargando créditos en ${secondsLeft}s…`
                    : 'Créditos listos · Ya puedes reintentar'}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {onRetry && (
          <>
            <button
              type="button"
              onClick={handleClickRetry}
              disabled={retrying || (armedRetry && secondsLeft > 0)}
              className={`inline-flex min-h-[32px] items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-default disabled:opacity-80 ${buttonTone}`}
            >
              {retrying || (armedRetry && secondsLeft > 0) ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {retrying
                  ? 'Reintentando…'
                  : armedRetry && secondsLeft > 0
                    ? `Reintentando en ${secondsLeft}s`
                    : retryLabel}
              </span>
            </button>
            {armedRetry && secondsLeft > 0 && !retrying && (
              <button
                type="button"
                onClick={handleForceNow}
                className="whitespace-nowrap text-[11px] font-medium underline underline-offset-2 opacity-80 hover:opacity-100"
              >
                Ahora
              </button>
            )}
          </>
        )}

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Cerrar aviso"
            className="shrink-0 rounded p-1 opacity-75 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
