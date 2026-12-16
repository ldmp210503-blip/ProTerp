import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Clock,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/authClient';
import { useI18n } from '../lib/i18n';
import { getLangMeta, getPairMeta } from '../lib/languagePairs';
import type {
  AppUser,
  DetectedLanguage,
  GlossaryTerm,
  LanguagePair,
  TranslationDirection,
  TranslationEngine,
} from '../types';
import { RetryAlert } from './RetryAlert';

interface GlossaryViewProps {
  currentUser: AppUser;
  terms: GlossaryTerm[];
  loading: boolean;
  actionError: string | null;
  onDismissActionError: () => void;
  pair: LanguagePair;
  direction: TranslationDirection;
  engine: TranslationEngine;
  onAddTerm: (term: {
    term: string;
    translation: string;
    keepOriginal: boolean;
    notes: string;
  }) => Promise<boolean>;
  onUpdateTerm: (
    id: string,
    updates: Partial<{
      term: string;
      translation: string;
      keepOriginal: boolean;
      notes: string;
      enabled: boolean;
    }>
  ) => Promise<boolean>;
  onApproveTerm: (id: string) => Promise<boolean>;
  onDeleteTerm: (id: string) => Promise<boolean>;
  onRefresh: () => Promise<void>;
}

interface TestResult {
  detectedLanguage: DetectedLanguage;
  foreignText: string;
  spanish: string;
}

export function GlossaryView({
  currentUser,
  terms,
  loading,
  actionError,
  onDismissActionError,
  pair,
  direction,
  engine,
  onAddTerm,
  onUpdateTerm,
  onApproveTerm,
  onDeleteTerm,
  onRefresh,
}: GlossaryViewProps) {
  const { t } = useI18n();
  const isAdmin = currentUser.role === 'admin';

  const [termInput, setTermInput] = useState('');
  const [keepOriginal, setKeepOriginal] = useState(true);
  const [translationInput, setTranslationInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');

  // Quick glossary verification tester
  const [testPhrase, setTestPhrase] = useState('');
  const [testLoading, setTestLoading] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [testRetryAfter, setTestRetryAfter] = useState<number | undefined>(undefined);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  const pendingTerms = useMemo(
    () => terms.filter((t) => t.status === 'pending'),
    [terms]
  );

  const approvedTerms = useMemo(
    () => terms.filter((t) => t.status === 'approved'),
    [terms]
  );

  const filteredApproved = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return approvedTerms;
    return approvedTerms.filter(
      (item) =>
        item.term.toLowerCase().includes(q) ||
        item.translation.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q) ||
        item.createdBy.toLowerCase().includes(q)
    );
  }, [approvedTerms, searchQuery]);

  const activeApprovedCount = useMemo(
    () => approvedTerms.filter((t) => t.enabled).length,
    [approvedTerms]
  );

  const resetForm = () => {
    setTermInput('');
    setKeepOriginal(true);
    setTranslationInput('');
    setNotesInput('');
    setEditingId(null);
    setFormError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    onDismissActionError();

    const trimmedTerm = termInput.trim();
    if (!trimmedTerm) {
      setFormError('Escribe el término técnico o nombre propio.');
      return;
    }
    if (!keepOriginal && !translationInput.trim()) {
      setFormError('Indica la traducción preferida o marca «Mantener sin traducir».');
      return;
    }

    const payload = {
      term: trimmedTerm,
      keepOriginal,
      translation: keepOriginal ? '' : translationInput.trim(),
      notes: notesInput.trim(),
    };

    setSubmitting(true);
    try {
      let ok = false;
      if (editingId && isAdmin) {
        ok = await onUpdateTerm(editingId, payload);
        if (ok) {
          setFormSuccess(`Se actualizaron los cambios de «${trimmedTerm}» para todos.`);
          resetForm();
        }
      } else {
        ok = await onAddTerm(payload);
        if (ok) {
          setFormSuccess(
            isAdmin
              ? `«${trimmedTerm}» quedó aprobado y activo para todos los usuarios.`
              : `«${trimmedTerm}» se envió al administrador para su aprobación.`
          );
          resetForm();
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (item: GlossaryTerm) => {
    if (!isAdmin) return;
    setEditingId(item.id);
    setTermInput(item.term);
    setKeepOriginal(item.keepOriginal);
    setTranslationInput(item.translation);
    setNotesInput(item.notes);
    setFormError(null);
    setFormSuccess(null);
  };

  const handleApprove = async (id: string) => {
    setBusyId(id);
    setFormSuccess(null);
    try {
      await onApproveTerm(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleEnabled = async (item: GlossaryTerm) => {
    if (!isAdmin) return;
    setBusyId(item.id);
    try {
      await onUpdateTerm(item.id, { enabled: !item.enabled });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteTerm(id);
    } finally {
      setBusyId(null);
    }
  };

  const runTestTranslation = async (phrase: string) => {
    const cleaned = phrase.trim();
    if (!cleaned) return;
    setTestLoading(true);
    setTestError(null);
    setTestRetryAfter(undefined);
    try {
      const res = await authFetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleaned,
          pair,
          direction,
          engine,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTestRetryAfter(
          typeof data?.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined
        );
        throw new Error(data?.error || 'No se pudo completar la prueba.');
      }
      setTestResult(data as TestResult);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Error al probar el glosario.');
      setTestResult(null);
    } finally {
      setTestLoading(false);
    }
  };

  const handleRunTest = async (e: FormEvent) => {
    e.preventDefault();
    await runTestTranslation(testPhrase);
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1040px] px-4 py-8 sm:px-6 sm:py-10">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--app-border)] pb-6">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              {t('glossary.title')}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Las palabras registradas se comparten para todos los usuarios.{' '}
              {isAdmin
                ? 'Como administrador, tus términos se aprueban al instante y puedes revisar las propuestas del equipo.'
                : 'Las palabras que propongas quedarán pendientes hasta que el administrador las apruebe.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-[var(--app-border-strong)] hover:text-zinc-950 disabled:opacity-50 dark:text-zinc-300 dark:hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Actualizar</span>
          </button>
        </div>

        {/* Add / Propose Term Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-6 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5"
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-4">
              <label
                htmlFor="glossary-term"
                className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Término o nombre
              </label>
              <input
                id="glossary-term"
                type="text"
                value={termInput}
                onChange={(e) => {
                  setTermInput(e.target.value);
                  if (formError) setFormError(null);
                  if (formSuccess) setFormSuccess(null);
                }}
                placeholder="Ej. Kubernetes, Dra. Elena Ruiz"
                className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>

            <div className="md:col-span-4">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="glossary-translation"
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Equivalencia deseada
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <input
                    type="checkbox"
                    checked={keepOriginal}
                    onChange={(e) => {
                      setKeepOriginal(e.target.checked);
                      if (formError) setFormError(null);
                    }}
                    className="h-3.5 w-3.5 rounded border-zinc-300 accent-blue-700 dark:border-zinc-600"
                  />
                  <span>Mantener sin traducir</span>
                </label>
              </div>
              <input
                id="glossary-translation"
                type="text"
                disabled={keepOriginal}
                value={keepOriginal ? '' : translationInput}
                onChange={(e) => {
                  setTranslationInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder={
                  keepOriginal ? 'Se conserva tal cual en ambos idiomas' : 'Ej. Parte interesada'
                }
                className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 disabled:cursor-not-allowed disabled:opacity-60 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>

            <div className="md:col-span-4">
              <label
                htmlFor="glossary-notes"
                className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Contexto opcional
              </label>
              <input
                id="glossary-notes"
                type="text"
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="Ej. Arquitectura cloud, cliente"
                className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>
          </div>

          {(formError || actionError) && (
            <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">
              {formError || actionError}
            </p>
          )}
          {formSuccess && (
            <p className="mt-3 text-xs text-emerald-700 dark:text-emerald-400">{formSuccess}</p>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {isAdmin
                ? 'Los términos agregados por el administrador se activan inmediatamente para todo el equipo.'
                : 'Requiere aprobación del administrador antes de aplicarse en la traducción en vivo.'}
            </span>
            <div className="flex items-center gap-2.5">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[38px] rounded-lg border border-[var(--app-border)] px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--app-surface-hover)] dark:text-zinc-300"
                >
                  Cancelar
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500 dark:focus-visible:ring-offset-[#13161B]"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {editingId
                    ? 'Guardar cambios'
                    : isAdmin
                      ? 'Guardar y aprobar'
                      : 'Enviar para aprobación'}
                </span>
              </button>
            </div>
          </div>
        </form>

        {/* Pending Approval Queue (Admin sees all pending; users see their own pending proposals) */}
        {pendingTerms.length > 0 && (
          <div className="mt-8">
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {isAdmin ? 'Pendientes de aprobación' : 'Tus propuestas pendientes'}
                </h2>
                <span className="font-mono text-xs tabular-nums text-amber-700 dark:text-amber-400">
                  · {pendingTerms.length}
                </span>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-amber-300/70 bg-[var(--app-surface)] dark:border-amber-800/60">
              <ul className="divide-y divide-[var(--app-border)]">
                {pendingTerms.map((item) => {
                  const isBusy = busyId === item.id;
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            {item.term}
                          </span>
                          <span aria-hidden="true" className="text-xs text-zinc-300 dark:text-zinc-600">
                            →
                          </span>
                          <span className="text-sm text-zinc-700 dark:text-zinc-300">
                            {item.keepOriginal || !item.translation
                              ? 'Mantener sin traducir'
                              : item.translation}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                          Propuesto por <strong className="font-mono">{item.createdBy}</strong>
                          {item.notes ? ` · ${item.notes}` : ''}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {isAdmin ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleApprove(item.id)}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>Aprobar</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(item.id)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/30"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Rechazar</span>
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                              En revisión
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(item.id)}
                              aria-label={`Cancelar propuesta ${item.term}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-zinc-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}

        {/* Approved Shared Glossary List & Search */}
        <div className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
            <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="font-mono tabular-nums">
                {approvedTerms.length}{' '}
                {approvedTerms.length === 1 ? 'término aprobado' : 'términos aprobados'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {activeApprovedCount} {activeApprovedCount === 1 ? 'activo' : 'activos'}
              </span>
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar en el glosario…"
                aria-label="Buscar en el glosario"
                className="w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] py-1.5 pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]">
            {filteredApproved.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  {approvedTerms.length === 0
                    ? 'Aún no hay términos aprobados en el glosario compartido'
                    : 'No hay coincidencias para esa búsqueda'}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  {approvedTerms.length === 0
                    ? 'Agrega nombres propios, siglas o vocabulario técnico arriba.'
                    : 'Prueba con otra palabra clave o limpia el filtro.'}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--app-border)]">
                {filteredApproved.map((item) => {
                  const isBusy = busyId === item.id;
                  return (
                    <li
                      key={item.id}
                      className={`flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[var(--app-surface-hover)] ${
                        !item.enabled ? 'opacity-55' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            {item.term}
                          </span>
                          <span aria-hidden="true" className="text-xs text-zinc-300 dark:text-zinc-600">
                            →
                          </span>
                          <span className="text-sm text-zinc-700 dark:text-zinc-300">
                            {item.keepOriginal || !item.translation
                              ? 'Mantener sin traducir'
                              : item.translation}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                          {item.notes ? `${item.notes} · ` : ''}
                          Por <span className="font-mono">{item.createdBy}</span>
                          {item.approvedBy && item.approvedBy !== item.createdBy
                            ? ` · Aprobado por ${item.approvedBy}`
                            : ''}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {isAdmin ? (
                          <>
                            <label className="inline-flex cursor-pointer items-center gap-1.5 pr-1 text-xs text-zinc-500 dark:text-zinc-400">
                              <input
                                type="checkbox"
                                checked={item.enabled}
                                disabled={isBusy}
                                onChange={() => void handleToggleEnabled(item)}
                                aria-label={`Activar término ${item.term}`}
                                className="h-4 w-4 rounded border-zinc-300 accent-blue-700 dark:border-zinc-600"
                              />
                              <span>{item.enabled ? 'Activo' : 'Pausado'}</span>
                            </label>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => startEdit(item)}
                              aria-label={`Editar ${item.term}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-zinc-400 dark:hover:bg-[#23272F] dark:hover:text-zinc-100"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(item.id)}
                              aria-label={`Eliminar ${item.term}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:text-zinc-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-zinc-500 dark:text-zinc-400">
                            {item.enabled ? 'Activo' : 'Pausado'}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Quick Glossary Live Verification */}
        <div className="mt-8 border-t border-[var(--app-border)] pt-6">
          <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t('glossary.testTitle')}
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Escribe una frase para comprobar cómo se aplican los términos aprobados del glosario.
          </p>
          <form onSubmit={(e) => void handleRunTest(e)} className="mt-3 flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={testPhrase}
              onChange={(e) => setTestPhrase(e.target.value)}
              placeholder="Ej. Can you confirm your appointment before we deploy to Kubernetes?"
              className="flex-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:border-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            <button
              type="submit"
              disabled={testLoading || !testPhrase.trim()}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-[var(--app-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50 dark:text-zinc-100"
            >
              {testLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>{testLoading ? t('transcript.translating') : t('glossary.testButton')}</span>
            </button>
          </form>

          {testError && (
            <RetryAlert
              message={testError}
              retryAfterSeconds={testRetryAfter}
              onRetry={() => void runTestTranslation(testPhrase)}
              retrying={testLoading}
              onDismiss={() => setTestError(null)}
              tone="amber"
              className="mt-3"
            />
          )}

          {testResult && (() => {
            const pairMeta = getPairMeta(pair);
            const langAMeta = getLangMeta(pairMeta.langA);
            const langBMeta = getLangMeta(pairMeta.langB);
            return (
              <div className="mt-4 grid grid-cols-1 divide-y divide-[var(--app-border)] rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] md:grid-cols-2 md:divide-x md:divide-y-0">
                <div className="p-4">
                  <div className="text-xs text-zinc-400 dark:text-zinc-500">
                    {langAMeta.nativeName}{' '}
                    {testResult.detectedLanguage === pairMeta.langA
                      ? `· ${t('transcript.original')}`
                      : `· ${t('transcript.translation')}`}
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-900 dark:text-zinc-100">
                    {testResult.foreignText}
                  </p>
                </div>
                <div className="p-4">
                  <div className="text-xs text-zinc-400 dark:text-zinc-500">
                    {langBMeta.nativeName}{' '}
                    {testResult.detectedLanguage === pairMeta.langB
                      ? `· ${t('transcript.original')}`
                      : `· ${t('transcript.translation')}`}
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-900 dark:text-zinc-100">
                    {testResult.spanish}
                  </p>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
