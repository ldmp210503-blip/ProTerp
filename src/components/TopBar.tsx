import { LogOut, Moon, Sun } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { getThemeDefinition } from '../lib/themes';
import type { AppUser, ThemeMode } from '../types';
import { BrandLogo } from './BrandLogo';
import { UserAvatar } from './UserAvatar';

export type AppView = 'translator' | 'glossary' | 'training' | 'reports' | 'admin';

interface TopBarProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  activeGlossaryCount: number;
  pendingGlossaryCount: number;
  vocabCount: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  currentUser: AppUser;
  onOpenAccount: () => void;
  onLogout: () => void;
}

export function TopBar({
  activeView,
  onChangeView,
  activeGlossaryCount,
  pendingGlossaryCount,
  vocabCount,
  theme,
  onToggleTheme,
  currentUser,
  onOpenAccount,
  onLogout,
}: TopBarProps) {
  const { t } = useI18n();
  const activeTheme = getThemeDefinition(theme);
  const isAdmin = currentUser.role === 'admin';
  const canUsePractice = isAdmin || currentUser.canUsePractice;
  const unreadNotificationCount = (currentUser.notifications ?? []).filter((n) => !n.read).length;

  return (
    <header
      className="sticky top-0 z-30 border-b border-[var(--app-border)] backdrop-blur-sm"
      style={{ backgroundColor: 'var(--app-bg-glass)' }}
    >
      <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-3 px-4 sm:gap-5 sm:px-6">
        {/* Zone 1: Brand icon mark + site name */}
        <button
          type="button"
          onClick={() => onChangeView('translator')}
          title="Pro Terp"
          aria-label="Pro Terp — Ir al traductor"
          className="flex shrink-0 items-center gap-2.5 rounded-lg py-1 pr-1.5 transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
        >
          <BrandLogo variant="mark" className="h-7 w-7 shrink-0" alt="" />
          <span className="font-display whitespace-nowrap text-[17px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Pro Terp
          </span>
        </button>

        {/* Zone 2: Clean single-line text navigation */}
        <nav
          aria-label="Navegación principal"
          className="flex h-full items-center gap-3.5 sm:gap-5"
        >
          <button
            type="button"
            onClick={() => onChangeView('translator')}
            aria-current={activeView === 'translator' ? 'page' : undefined}
            className={`relative flex h-full shrink-0 items-center whitespace-nowrap text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              activeView === 'translator'
                ? 'text-zinc-950 dark:text-white'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            {t('nav.translator')}
            {activeView === 'translator' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] bg-blue-700 dark:bg-blue-400"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => onChangeView('glossary')}
            aria-current={activeView === 'glossary' ? 'page' : undefined}
            className={`relative flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              activeView === 'glossary'
                ? 'text-zinc-950 dark:text-white'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <span>{t('nav.glossary')}</span>
            {isAdmin && pendingGlossaryCount > 0 ? (
              <span
                className="font-mono text-xs font-semibold tabular-nums text-amber-600 dark:text-amber-400"
              >
                · {pendingGlossaryCount}
              </span>
            ) : activeGlossaryCount > 0 ? (
              <span className="font-mono text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
                · {activeGlossaryCount}
              </span>
            ) : null}
            {activeView === 'glossary' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] bg-blue-700 dark:bg-blue-400"
              />
            )}
          </button>

          {canUsePractice && (
            <button
              type="button"
              onClick={() => onChangeView('training')}
              aria-current={activeView === 'training' ? 'page' : undefined}
              className={`relative flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeView === 'training'
                  ? 'text-zinc-950 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <span>{t('nav.practice')}</span>
              {vocabCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
                  · {vocabCount}
                </span>
              )}
              {activeView === 'training' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-blue-700 dark:bg-blue-400"
                />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => onChangeView('reports')}
            aria-current={activeView === 'reports' ? 'page' : undefined}
            className={`relative flex h-full shrink-0 items-center whitespace-nowrap text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              activeView === 'reports'
                ? 'text-zinc-950 dark:text-white'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            {t('nav.reports')}
            {activeView === 'reports' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] bg-blue-700 dark:bg-blue-400"
              />
            )}
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => onChangeView('admin')}
              aria-current={activeView === 'admin' ? 'page' : undefined}
              className={`relative flex h-full shrink-0 items-center whitespace-nowrap text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeView === 'admin'
                  ? 'text-zinc-950 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              {t('nav.accounts')}
              {activeView === 'admin' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-blue-700 dark:bg-blue-400"
                />
              )}
            </button>
          )}
        </nav>

        {/* Zone 3: Theme Switch + Account Identity & Logout */}
        <div className="flex shrink-0 items-center gap-3">
          <button
            type="button"
            onClick={onToggleTheme}
            title={t('nav.themeTitle', { theme: activeTheme.name })}
            aria-label={t('nav.themeTitle', { theme: activeTheme.name })}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:border-[var(--app-border-strong)] hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-300 dark:hover:text-white"
          >
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full ring-1 ring-black/15 dark:ring-white/20"
              style={{ backgroundColor: activeTheme.swatches.accent }}
            />
            {activeTheme.isDark ? (
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden lg:inline">{activeTheme.name}</span>
          </button>

          <span
            aria-hidden="true"
            className="hidden h-5 w-px bg-[var(--app-border)] md:block"
          />

          <button
            type="button"
            onClick={onOpenAccount}
            title={`${isAdmin ? t('nav.adminRole') : t('nav.userRole')}: ${currentUser.username}`}
            aria-label={`${currentUser.username}${unreadNotificationCount > 0 ? ` (${unreadNotificationCount})` : ''}`}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-2 rounded-lg border border-transparent px-1.5 py-1 transition-colors hover:border-[var(--app-border)] hover:bg-[var(--app-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <UserAvatar
              username={currentUser.username}
              displayName={currentUser.displayName}
              avatarDataUrl={currentUser.avatarDataUrl}
              size="sm"
              unreadCount={unreadNotificationCount}
            />
            <span className="hidden font-display text-[13px] font-semibold tracking-[0.06em] text-zinc-800 dark:text-zinc-100 md:inline">
              {currentUser.username}
            </span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            title={t('nav.logoutTitle')}
            aria-label={t('nav.logoutTitle')}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-red-300 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:text-zinc-400 dark:hover:border-red-800 dark:hover:text-red-400"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{t('nav.logout')}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
