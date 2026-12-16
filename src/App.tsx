import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminView } from './components/AdminView';
import { AudioControlBar } from './components/AudioControlBar';
import { GlossaryView } from './components/GlossaryView';
import { LiveContextSheet } from './components/LiveContextSheet';
import { LoginView } from './components/LoginView';
import { ParallelTranscript } from './components/ParallelTranscript';
import { ReportsView } from './components/ReportsView';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TopBar, type AppView } from './components/TopBar';
import { TrainingView } from './components/TrainingView';
import { useLiveTranslator } from './hooks/useLiveTranslator';
import { useUsageReports } from './hooks/useUsageReports';
import { authFetch, setAuthToken, setUnauthorizedHandler } from './lib/authClient';
import { isDarkTheme } from './lib/themes';
import {
  loadColumnOrder,
  loadDisplayMode,
  loadFocusBlur,
  loadFontSize,
  loadLanguagePair,
  loadLiveContext,
  loadScenarios,
  loadTheme,
  loadTranscriptionEngine,
  loadTranslationEngine,
  loadVocab,
  saveColumnOrder,
  saveDisplayMode,
  saveFocusBlur,
  saveFontSize,
  saveLanguagePair,
  saveLiveContext,
  saveScenarios,
  saveTheme,
  saveTranscriptionEngine,
  saveTranslationEngine,
  saveVocab,
} from './lib/storage';
import type {
  AppUser,
  ColumnOrder,
  DisplayMode,
  GlossaryTerm,
  LanguagePair,
  PracticeScenario,
  SourceFilter,
  ThemeMode,
  TranscriptionEngine,
  TranslationDirection,
  TranslationEngine,
  VocabItem,
} from './types';

export default function App() {
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [activeView, setActiveView] = useState<AppView>('translator');
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [pair, setPair] = useState<LanguagePair>(() => loadLanguagePair());
  const [columnOrder, setColumnOrder] = useState<ColumnOrder>(() => loadColumnOrder());
  const [displayMode, setDisplayMode] = useState<DisplayMode>(() => loadDisplayMode());
  const [fontSize, setFontSize] = useState<number>(() => loadFontSize());
  const [focusBlurEnabled, setFocusBlurEnabled] = useState<boolean>(() => loadFocusBlur());
  const [useLiveContext, setUseLiveContext] = useState<boolean>(() => loadLiveContext());
  const [engine, setEngine] = useState<TranslationEngine>(() => loadTranslationEngine());
  const [asrEngine, setAsrEngine] = useState<TranscriptionEngine>(() => loadTranscriptionEngine());
  const [direction, setDirection] = useState<TranslationDirection>('auto');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');

  // Shared server-backed glossary with approval workflow
  const [glossary, setGlossary] = useState<GlossaryTerm[]>([]);
  const [pendingGlossaryCount, setPendingGlossaryCount] = useState<number>(0);
  const [glossaryLoading, setGlossaryLoading] = useState(false);
  const [glossaryError, setGlossaryError] = useState<string | null>(null);

  const [vocab, setVocab] = useState<VocabItem[]>(() => loadVocab());
  const [scenarios, setScenarios] = useState<PracticeScenario[]>(() => loadScenarios());
  const [settingsOpen, setSettingsOpen] = useState(false);

  const isAdmin = currentUser?.role === 'admin';
  const canUsePractice = Boolean(isAdmin || currentUser?.canUsePractice);
  const canChangeAsrEngine = Boolean(isAdmin || currentUser?.canChangeAsrEngine);
  const effectiveAsrEngine: TranscriptionEngine = canChangeAsrEngine
    ? asrEngine
    : 'gemini-live-asr';

  // Keep active theme applied even on LoginView
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    if (isDarkTheme(theme)) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveLanguagePair(pair);
  }, [pair]);

  useEffect(() => {
    saveColumnOrder(columnOrder);
  }, [columnOrder]);

  useEffect(() => {
    saveDisplayMode(displayMode);
  }, [displayMode]);

  useEffect(() => {
    saveFontSize(fontSize);
  }, [fontSize]);

  useEffect(() => {
    saveFocusBlur(focusBlurEnabled);
  }, [focusBlurEnabled]);

  useEffect(() => {
    saveLiveContext(useLiveContext);
  }, [useLiveContext]);

  useEffect(() => {
    saveTranslationEngine(engine);
  }, [engine]);

  useEffect(() => {
    saveTranscriptionEngine(asrEngine);
  }, [asrEngine]);

  useEffect(() => {
    saveVocab(vocab);
  }, [vocab]);

  useEffect(() => {
    saveScenarios(scenarios);
  }, [scenarios]);

  const approvedEnabledGlossary = useMemo(
    () => glossary.filter((item) => item.status === 'approved' && item.enabled),
    [glossary]
  );

  const fetchSharedGlossary = useCallback(async () => {
    if (!currentUser) return;
    setGlossaryLoading(true);
    try {
      const res = await authFetch('/api/glossary');
      if (!res.ok) return;
      const data = (await res.json()) as {
        terms?: GlossaryTerm[];
        pendingCount?: number;
      };
      if (Array.isArray(data.terms)) {
        setGlossary(data.terms);
      }
      if (typeof data.pendingCount === 'number') {
        setPendingGlossaryCount(data.pendingCount);
      }
    } catch {
      // Keep last synced glossary on transient error
    } finally {
      setGlossaryLoading(false);
    }
  }, [currentUser]);

  const refreshSessionAndGlossary = useCallback(async () => {
    if (!currentUser) return;
    try {
      const res = await authFetch('/api/auth/me');
      if (res.ok) {
        const data = (await res.json()) as { user?: AppUser };
        if (data.user) {
          setCurrentUser(data.user);
        }
      }
    } catch {
      // Ignore transient network errors
    }
    await fetchSharedGlossary();
  }, [currentUser, fetchSharedGlossary]);

  // Initial load + periodic background refresh for permissions & shared glossary approvals
  useEffect(() => {
    if (!currentUser) return;
    void fetchSharedGlossary();

    const interval = window.setInterval(() => {
      void refreshSessionAndGlossary();
    }, 25_000);

    const onFocus = () => {
      void refreshSessionAndGlossary();
    };
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [currentUser?.id, fetchSharedGlossary, refreshSessionAndGlossary]);

  // Enforce view-level RBAC whenever permissions change
  useEffect(() => {
    if (!currentUser) return;
    if (activeView === 'admin' && !isAdmin) {
      setActiveView('translator');
    } else if (activeView === 'training' && !canUsePractice) {
      setActiveView('translator');
    }
  }, [activeView, canUsePractice, currentUser, isAdmin]);

  const handleChangePair = useCallback((nextPair: LanguagePair) => {
    setPair(nextPair);
    setDirection((prev) => {
      if (prev === 'auto') return 'auto';
      if (nextPair === 'pt-es') {
        return prev === 'en-es' ? 'pt-es' : prev === 'es-en' ? 'es-pt' : prev;
      }
      return prev === 'pt-es' ? 'en-es' : prev === 'es-pt' ? 'es-en' : prev;
    });
  }, []);

  const translator = useLiveTranslator({
    pair,
    direction,
    engine,
    asrEngine: effectiveAsrEngine,
    useLiveContext,
    glossary: approvedEnabledGlossary,
  });

  const isScreenListening = translator.channels.screen.status === 'listening';
  const isMicListening = translator.channels.mic.status === 'listening';

  const usageReports = useUsageReports({
    userId: currentUser?.id ?? null,
    entries: translator.entries,
    isScreenListening,
    isMicListening,
  });

  const flushUsageReports = usageReports.flushNow;
  useEffect(() => {
    if (activeView === 'reports' || activeView === 'admin') {
      flushUsageReports();
    }
    if (activeView === 'glossary' && currentUser) {
      void fetchSharedGlossary();
    }
  }, [activeView, currentUser, fetchSharedGlossary, flushUsageReports]);

  // Handle global 401 session expiry cleanly
  useEffect(() => {
    setUnauthorizedHandler(() => {
      translator.stopAll();
      setSettingsOpen(false);
      setCurrentUser(null);
      setActiveView('translator');
      setGlossary([]);
      setPendingGlossaryCount(0);
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [translator]);

  // Auto-switch away from Krisp if KRISP_API_KEY is not configured
  useEffect(() => {
    if (engine === 'krisp' && translator.hasKrispKey === false) {
      setEngine('google-translate');
    }
  }, [engine, translator.hasKrispKey]);

  const handleAuthenticated = useCallback((token: string, user: AppUser) => {
    setAuthToken(token);
    setCurrentUser(user);
    setActiveView('translator');
    setGlossaryError(null);
  }, []);

  const handleLogout = useCallback(() => {
    usageReports.flushNow();
    translator.stopAll();
    translator.clearTranscript();
    setSettingsOpen(false);
    void authFetch('/api/auth/logout', { method: 'POST' }).catch(() => {
      // Best-effort logout revocation
    });
    setAuthToken(null);
    setCurrentUser(null);
    setActiveView('translator');
    setGlossary([]);
    setPendingGlossaryCount(0);
  }, [translator, usageReports]);

  const handleChangeEngine = useCallback(
    (nextEngine: TranslationEngine) => {
      setEngine(nextEngine);
      translator.dismissNotice();
    },
    [translator]
  );

  const handleChangeAsrEngine = useCallback(
    (nextAsrEngine: TranscriptionEngine) => {
      if (!canChangeAsrEngine) return;
      setAsrEngine(nextAsrEngine);
      translator.dismissNotice();
    },
    [canChangeAsrEngine, translator]
  );

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (isDarkTheme(prev) ? 'light' : 'dark'));
  }, []);

  const swapColumns = useCallback(() => {
    setColumnOrder((prev) => (prev === 'foreign-es' ? 'es-foreign' : 'foreign-es'));
  }, []);

  const decreaseFontSize = useCallback(() => {
    setFontSize((prev) => Math.max(14, prev - 2));
  }, []);

  const increaseFontSize = useCallback(() => {
    setFontSize((prev) => Math.min(26, prev + 2));
  }, []);

  const toggleFocusBlur = useCallback(() => {
    setFocusBlurEnabled((prev) => !prev);
  }, []);

  const toggleLiveContext = useCallback(() => {
    setUseLiveContext((prev) => !prev);
  }, []);

  // Shared Glossary CRUD via server API
  const handleAddTerm = useCallback(
    async (term: {
      term: string;
      translation: string;
      keepOriginal: boolean;
      notes: string;
    }): Promise<boolean> => {
      setGlossaryError(null);
      try {
        const res = await authFetch('/api/glossary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(term),
        });
        const data = (await res.json().catch(() => ({}))) as {
          terms?: GlossaryTerm[];
          pendingCount?: number;
          error?: string;
        };
        if (!res.ok) {
          setGlossaryError(data.error || 'No se pudo registrar el término.');
          return false;
        }
        if (Array.isArray(data.terms)) setGlossary(data.terms);
        if (typeof data.pendingCount === 'number') setPendingGlossaryCount(data.pendingCount);
        return true;
      } catch {
        setGlossaryError('Error de conexión al guardar el término.');
        return false;
      }
    },
    []
  );

  const handleUpdateTerm = useCallback(
    async (
      id: string,
      updates: Partial<{
        term: string;
        translation: string;
        keepOriginal: boolean;
        notes: string;
        enabled: boolean;
      }>
    ): Promise<boolean> => {
      setGlossaryError(null);
      try {
        const res = await authFetch(`/api/glossary/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updates),
        });
        const data = (await res.json().catch(() => ({}))) as {
          terms?: GlossaryTerm[];
          pendingCount?: number;
          error?: string;
        };
        if (!res.ok) {
          setGlossaryError(data.error || 'No se pudo actualizar el término.');
          return false;
        }
        if (Array.isArray(data.terms)) setGlossary(data.terms);
        if (typeof data.pendingCount === 'number') setPendingGlossaryCount(data.pendingCount);
        return true;
      } catch {
        setGlossaryError('Error de conexión al actualizar el término.');
        return false;
      }
    },
    []
  );

  const handleApproveTerm = useCallback(async (id: string): Promise<boolean> => {
    setGlossaryError(null);
    try {
      const res = await authFetch(`/api/glossary/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
      });
      const data = (await res.json().catch(() => ({}))) as {
        terms?: GlossaryTerm[];
        pendingCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setGlossaryError(data.error || 'No se pudo aprobar el término.');
        return false;
      }
      if (Array.isArray(data.terms)) setGlossary(data.terms);
      if (typeof data.pendingCount === 'number') setPendingGlossaryCount(data.pendingCount);
      return true;
    } catch {
      setGlossaryError('Error de conexión al aprobar el término.');
      return false;
    }
  }, []);

  const handleDeleteTerm = useCallback(async (id: string): Promise<boolean> => {
    setGlossaryError(null);
    try {
      const res = await authFetch(`/api/glossary/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => ({}))) as {
        terms?: GlossaryTerm[];
        pendingCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setGlossaryError(data.error || 'No se pudo eliminar el término.');
        return false;
      }
      if (Array.isArray(data.terms)) setGlossary(data.terms);
      if (typeof data.pendingCount === 'number') setPendingGlossaryCount(data.pendingCount);
      return true;
    } catch {
      setGlossaryError('Error de conexión al eliminar el término.');
      return false;
    }
  }, []);

  const handleAddVocab = useCallback((item: Omit<VocabItem, 'id'>) => {
    const created: VocabItem = {
      ...item,
      id: `vocab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setVocab((prev) => [created, ...prev]);
  }, []);

  const handleUpdateVocab = useCallback(
    (id: string, updates: Partial<Omit<VocabItem, 'id'>>) => {
      setVocab((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
      );
    },
    []
  );

  const handleDeleteVocab = useCallback((id: string) => {
    setVocab((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleAddScenario = useCallback(
    (scenario: Omit<PracticeScenario, 'id' | 'createdAt'>): PracticeScenario => {
      const created: PracticeScenario = {
        ...scenario,
        id: `scenario-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      setScenarios((prev) => [created, ...prev]);
      return created;
    },
    []
  );

  const handleDeleteScenario = useCallback((id: string) => {
    setScenarios((prev) => prev.filter((item) => item.id !== id));
  }, []);

  if (!currentUser) {
    return <LoginView onAuthenticated={handleAuthenticated} />;
  }

  const hasAnyEntries =
    translator.entries.length > 0 ||
    Boolean(translator.interimByChannel.screen) ||
    Boolean(translator.interimByChannel.mic);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[var(--app-bg)] text-[#18181B] transition-colors duration-150 dark:text-[#F4F4F5]">
      <TopBar
        activeView={activeView}
        onChangeView={setActiveView}
        activeGlossaryCount={approvedEnabledGlossary.length}
        pendingGlossaryCount={pendingGlossaryCount}
        vocabCount={vocab.length}
        theme={theme}
        onToggleTheme={toggleTheme}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      {(activeView === 'translator' || translator.isAnyListening) && (
        <AudioControlBar
          channels={translator.channels}
          elapsedSeconds={translator.elapsedSeconds}
          isAnyListening={translator.isAnyListening}
          hasEntries={hasAnyEntries}
          pair={pair}
          onChangePair={handleChangePair}
          settingsOpen={settingsOpen}
          onOpenSettings={() => setSettingsOpen(true)}
          onToggleChannel={(ch) => void translator.toggleChannel(ch)}
          onStopAll={translator.stopAll}
          onClearTranscript={translator.clearTranscript}
          onDismissError={translator.dismissChannelError}
          notice={translator.notice}
          noticeRetryAfter={translator.noticeRetryAfter}
          retryingNotice={translator.retryingNotice}
          onRetryNotice={translator.retryNotice}
          onDismissNotice={translator.dismissNotice}
        />
      )}

      <main className="flex min-h-0 flex-1 flex-col">
        {activeView === 'translator' ? (
          <ParallelTranscript
            entries={translator.entries}
            interimByChannel={translator.interimByChannel}
            pair={pair}
            columnOrder={columnOrder}
            sourceFilter={sourceFilter}
            displayMode={displayMode}
            fontSize={fontSize}
            focusBlurEnabled={focusBlurEnabled}
            isAnyListening={translator.isAnyListening}
            translatingColumn={translator.translatingColumn}
            onTranslateColumn={(side) => void translator.translateColumn(side)}
            onStartScreen={() => void translator.startChannel('screen')}
            onStartMic={() => void translator.startChannel('mic')}
          />
        ) : activeView === 'glossary' ? (
          <GlossaryView
            currentUser={currentUser}
            terms={glossary}
            loading={glossaryLoading}
            actionError={glossaryError}
            onDismissActionError={() => setGlossaryError(null)}
            pair={pair}
            direction={direction}
            engine={engine}
            onAddTerm={handleAddTerm}
            onUpdateTerm={handleUpdateTerm}
            onApproveTerm={handleApproveTerm}
            onDeleteTerm={handleDeleteTerm}
            onRefresh={fetchSharedGlossary}
          />
        ) : activeView === 'reports' ? (
          <ReportsView
            reportsByDate={usageReports.reportsByDate}
            todayKey={usageReports.todayKey}
            isScreenListening={isScreenListening}
            isMicListening={isMicListening}
            onResetAll={usageReports.resetAllReports}
            onGoToTranslator={() => setActiveView('translator')}
          />
        ) : activeView === 'admin' && isAdmin ? (
          <AdminView
            currentUser={currentUser}
            todayKey={usageReports.todayKey}
          />
        ) : canUsePractice ? (
          <TrainingView
            vocab={vocab}
            onAddVocab={handleAddVocab}
            onUpdateVocab={handleUpdateVocab}
            onDeleteVocab={handleDeleteVocab}
            scenarios={scenarios}
            onAddScenario={handleAddScenario}
            onDeleteScenario={handleDeleteScenario}
            activePair={pair}
            onChangePair={handleChangePair}
            channels={translator.channels}
            onToggleChannel={(ch) => void translator.toggleChannel(ch)}
            onStopTranslatorMic={() => translator.stopChannel('mic')}
            selectedMicId={translator.selectedMicId}
            liveEntries={translator.entries}
            interimByChannel={translator.interimByChannel}
          />
        ) : null}
      </main>

      {activeView === 'translator' && useLiveContext && (
        <LiveContextSheet
          context={translator.liveContext}
          isAnyListening={translator.isAnyListening}
          onClearContext={translator.clearContext}
        />
      )}

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        pair={pair}
        onChangePair={handleChangePair}
        direction={direction}
        onChangeDirection={setDirection}
        columnOrder={columnOrder}
        onSwapColumns={swapColumns}
        engine={engine}
        onChangeEngine={handleChangeEngine}
        asrEngine={effectiveAsrEngine}
        onChangeAsrEngine={handleChangeAsrEngine}
        canChangeAsrEngine={canChangeAsrEngine}
        hasKrispKey={Boolean(translator.hasKrispKey)}
        micDevices={translator.micDevices}
        selectedMicId={translator.selectedMicId}
        onSelectMicId={translator.setSelectedMicId}
        micActive={
          translator.channels.mic.status === 'listening' ||
          translator.channels.mic.status === 'connecting'
        }
        sourceFilter={sourceFilter}
        onChangeSourceFilter={setSourceFilter}
        displayMode={displayMode}
        onChangeDisplayMode={setDisplayMode}
        fontSize={fontSize}
        onDecreaseFontSize={decreaseFontSize}
        onIncreaseFontSize={increaseFontSize}
        focusBlurEnabled={focusBlurEnabled}
        onToggleFocusBlur={toggleFocusBlur}
        useLiveContext={useLiveContext}
        onToggleLiveContext={toggleLiveContext}
        theme={theme}
        onChangeTheme={setTheme}
      />
    </div>
  );
}
