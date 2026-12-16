import {
  Loader2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Settings,
  Square,
  Trash2,
} from 'lucide-react';
import { RetryAlert, isRateLimitMessage } from './RetryAlert';
import type {
  AudioChannel,
  ChannelConnectionState,
  LanguagePair,
} from '../types';

interface ChannelControlInfo {
  status: ChannelConnectionState;
  level: number;
  deviceLabel: string;
  error: string | null;
  errorRetryAfter?: number;
}

interface AudioControlBarProps {
  channels: Record<AudioChannel, ChannelControlInfo>;
  elapsedSeconds: number;
  isAnyListening: boolean;
  hasEntries: boolean;
  pair: LanguagePair;
  onChangePair: (pair: LanguagePair) => void;
  settingsOpen: boolean;
  onOpenSettings: () => void;
  onToggleChannel: (channel: AudioChannel) => void;
  onStopAll: () => void;
  onClearTranscript: () => void;
  onDismissError: (channel: AudioChannel) => void;
  notice: string | null;
  noticeRetryAfter?: number;
  retryingNotice?: boolean;
  onRetryNotice?: () => void | Promise<void>;
  onDismissNotice: () => void;
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function AudioControlBar({
  channels,
  elapsedSeconds,
  isAnyListening,
  hasEntries,
  pair,
  onChangePair,
  settingsOpen,
  onOpenSettings,
  onToggleChannel,
  onStopAll,
  onClearTranscript,
  onDismissError,
  notice,
  noticeRetryAfter,
  retryingNotice,
  onRetryNotice,
  onDismissNotice,
}: AudioControlBarProps) {
  const screenActive = channels.screen.status === 'listening';
  const screenConnecting = channels.screen.status === 'connecting';
  const micActive = channels.mic.status === 'listening';
  const micConnecting = channels.mic.status === 'connecting';

  const activeErrors = (['screen', 'mic'] as AudioChannel[])
    .map((ch) => ({
      channel: ch,
      error: channels[ch].error,
      retryAfterSeconds: channels[ch].errorRetryAfter,
    }))
    .filter(
      (item): item is { channel: AudioChannel; error: string; retryAfterSeconds: number | undefined } =>
        Boolean(item.error)
    );

  return (
    <section
      aria-label="Controles de escucha y traducción"
      className="border-b border-[var(--app-border)] bg-[var(--app-surface)]"
    >
      <div className="mx-auto max-w-[1280px] px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5">
          {/* Primary Simultaneous Audio Sources */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Screen Audio Toggle */}
            <button
              type="button"
              onClick={() => onToggleChannel('screen')}
              aria-pressed={screenActive}
              className={`relative inline-flex min-h-[38px] shrink-0 items-center gap-2 overflow-hidden whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 sm:text-sm ${
                screenActive
                  ? 'bg-blue-700 text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500'
                  : 'border border-[var(--app-border)] bg-[var(--app-bg)] text-zinc-800 hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)] dark:text-zinc-200'
              }`}
            >
              {screenConnecting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : screenActive ? (
                <MonitorOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Monitor className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {screenConnecting
                  ? 'Conectando…'
                  : screenActive
                    ? 'Pantalla activa'
                    : 'Pantalla'}
              </span>
              {screenActive && (
                <span
                  aria-hidden="true"
                  className="ml-0.5 h-1.5 w-1.5 rounded-full bg-emerald-300"
                />
              )}
              {screenActive && (
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-white/20">
                  <span
                    className="block h-full origin-left bg-emerald-300 transition-transform duration-75"
                    style={{ transform: `scaleX(${Math.max(0.04, channels.screen.level / 100)})` }}
                  />
                </span>
              )}
            </button>

            {/* Microphone Audio Toggle */}
            <button
              type="button"
              onClick={() => onToggleChannel('mic')}
              aria-pressed={micActive}
              className={`relative inline-flex min-h-[38px] shrink-0 items-center gap-2 overflow-hidden whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 sm:text-sm ${
                micActive
                  ? 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white'
                  : 'border border-[var(--app-border)] bg-[var(--app-bg)] text-zinc-800 hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)] dark:text-zinc-200'
              }`}
            >
              {micConnecting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : micActive ? (
                <MicOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {micConnecting
                  ? 'Conectando…'
                  : micActive
                    ? 'Micrófono activo'
                    : 'Micrófono'}
              </span>
              {micActive && (
                <span
                  aria-hidden="true"
                  className="ml-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500"
                />
              )}
              {micActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-emerald-500/20"
                >
                  <span
                    className="block h-full origin-left bg-emerald-500 transition-transform duration-75"
                    style={{ transform: `scaleX(${Math.max(0.04, channels.mic.level / 100)})` }}
                  />
                </span>
              )}
            </button>

            {isAnyListening && (
              <div className="flex items-center gap-2.5 pl-1">
                <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                  {formatDuration(elapsedSeconds)}
                </span>
                <button
                  type="button"
                  onClick={onStopAll}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span>Detener</span>
                </button>
              </div>
            )}
          </div>

          {/* Visible Language Pair Switch + Clear + Settings Gear */}
          <div className="flex items-center gap-2">
            {/* Active Language Pair Switch (kept visible on main bar so users always see Inglés ↔ Español vs Portugués ↔ Español) */}
            <div
              role="group"
              aria-label="Par de idiomas"
              className="inline-flex items-center rounded-lg bg-[var(--app-surface-alt)] p-0.5"
            >
              {(
                [
                  { id: 'en-es', short: 'EN ↔ ES', full: 'Inglés ↔ Español' },
                  { id: 'pt-es', short: 'PT ↔ ES', full: 'Portugués ↔ Español' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangePair(opt.id)}
                  aria-pressed={pair === opt.id}
                  className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-md px-3 py-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    pair === opt.id
                      ? 'bg-blue-700 text-white dark:bg-blue-600'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  <span className="hidden sm:inline">{opt.full}</span>
                  <span className="sm:hidden">{opt.short}</span>
                </button>
              ))}
            </div>

            {/* Clear Transcript */}
            {hasEntries && (
              <button
                type="button"
                onClick={onClearTranscript}
                title="Limpiar transcripción actual"
                aria-label="Limpiar transcripción actual"
                className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-lg border border-[var(--app-border)] px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-red-200 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:text-zinc-400 dark:hover:border-red-900/60 dark:hover:text-red-400"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            {/* Settings Gear Button -> Opens Half-Screen Settings Drawer */}
            <button
              type="button"
              onClick={onOpenSettings}
              aria-expanded={settingsOpen}
              aria-controls="translator-settings-drawer"
              aria-label="Abrir ajustes"
              title="Abrir ajustes"
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:text-sm ${
                settingsOpen
                  ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200'
                  : 'border-[var(--app-border)] bg-[var(--app-bg)] text-zinc-800 hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)] dark:text-zinc-200'
              }`}
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
              <span>Ajustes</span>
            </button>
          </div>
        </div>

        {/* Inline Recoverable Alerts with Cooldown & Retry */}
        {(activeErrors.length > 0 || notice) && (
          <div className="mt-3 flex flex-col gap-2">
            {notice && (
              <RetryAlert
                message={notice}
                retryAfterSeconds={noticeRetryAfter}
                onRetry={
                  onRetryNotice &&
                  (isRateLimitMessage(notice) || Boolean(noticeRetryAfter))
                    ? onRetryNotice
                    : undefined
                }
                retrying={retryingNotice}
                onDismiss={onDismissNotice}
                tone="amber"
              />
            )}
            {activeErrors.map(({ channel, error, retryAfterSeconds }) => (
              <RetryAlert
                key={channel}
                prefix={channel === 'screen' ? 'Audio de pantalla: ' : 'Micrófono: '}
                message={error}
                retryAfterSeconds={retryAfterSeconds}
                onRetry={() => onToggleChannel(channel)}
                onDismiss={() => onDismissError(channel)}
                tone="amber"
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
