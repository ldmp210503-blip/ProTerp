import {
  ChevronDown,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Settings,
  Square,
  Trash2,
} from 'lucide-react';
import { LANGUAGE_PAIR_OPTIONS } from '../lib/languagePairs';
import { useI18n } from '../lib/i18n';
import { RetryAlert, isRateLimitMessage } from './RetryAlert';
import type {
  AudioChannel,
  ChannelConnectionState,
  LanguagePair,
  LayoutMode,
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
  layoutMode: LayoutMode;
  canUseOriginalTranslationMode: boolean;
  onChangeLayoutMode: (mode: LayoutMode) => void;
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
  layoutMode,
  canUseOriginalTranslationMode,
  onChangeLayoutMode,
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
  const { t, pairLabel } = useI18n();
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
                  ? t('audio.connecting')
                  : screenActive
                    ? t('audio.screenActive')
                    : t('audio.screen')}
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
                  ? t('audio.connecting')
                  : micActive
                    ? t('audio.micActive')
                    : t('audio.mic')}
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
                  <span>{t('audio.stop')}</span>
                </button>
              </div>
            )}
          </div>

          {/* Visible Language Pair Switch + Layout Mode Switch + Clear + Settings Gear */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Active Layout Mode Switch (shown in real time when enabled by Admin) */}
            {canUseOriginalTranslationMode && (
              <div
                role="group"
                aria-label="Modo de columnas"
                className="inline-flex items-center rounded-lg bg-[var(--app-surface-alt)] p-0.5"
              >
                {(
                  [
                    {
                      id: 'dual-language',
                      label: t('audio.dualLanguage'),
                      title: t('audio.dualLanguageTitle'),
                    },
                    {
                      id: 'original-translation',
                      label: t('audio.origTrans'),
                      title: t('audio.origTransTitle'),
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.title}
                    onClick={() => onChangeLayoutMode(opt.id)}
                    aria-pressed={layoutMode === opt.id}
                    className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      layoutMode === opt.id
                        ? 'bg-[var(--app-surface)] text-zinc-950 shadow-xs dark:text-white'
                        : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {/* Active Language Pair Dropdown (all 5 bidirectional pairs) */}
            <div className="relative inline-flex items-center">
              <Languages
                className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-blue-700 dark:text-blue-400"
                aria-hidden="true"
              />
              <select
                aria-label={t('audio.availableLanguages')}
                title={t('audio.availableLanguages')}
                value={pair}
                onChange={(e) => onChangePair(e.target.value as LanguagePair)}
                className="min-h-[38px] appearance-none rounded-lg border border-blue-200/90 bg-blue-50/75 py-1.5 pl-8 pr-8 text-xs font-semibold text-blue-900 transition-colors duration-150 hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-100 dark:hover:border-blue-700"
              >
                {LANGUAGE_PAIR_OPTIONS.map((opt) => (
                  <option
                    key={opt.id}
                    value={opt.id}
                    className="bg-white text-zinc-900 dark:bg-[#13161B] dark:text-zinc-100"
                  >
                    {pairLabel(opt.id)}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-blue-700 dark:text-blue-400"
                aria-hidden="true"
              />
            </div>

            {/* Clear Transcript */}
            {hasEntries && (
              <button
                type="button"
                onClick={onClearTranscript}
                title={t('audio.clearTranscript')}
                aria-label={t('audio.clearTranscript')}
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
              aria-label={t('audio.openSettings')}
              title={t('audio.openSettings')}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:text-sm ${
                settingsOpen
                  ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200'
                  : 'border-[var(--app-border)] bg-[var(--app-bg)] text-zinc-800 hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)] dark:text-zinc-200'
              }`}
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
              <span>{t('audio.settings')}</span>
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
                prefix={channel === 'screen' ? t('audio.screenErrorPrefix') : t('audio.micErrorPrefix')}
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
