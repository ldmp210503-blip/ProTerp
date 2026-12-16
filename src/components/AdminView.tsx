import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  KeyRound,
  Loader2,
  Monitor,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { getLocalDateKey } from '../hooks/useUsageReports';
import { authFetch } from '../lib/authClient';
import {
  pullAccountsFromFirestore,
  pushAccountsToFirestore,
  signInAdminFirebase,
  signOutAdminFirebase,
} from '../lib/firestoreSync';
import { AdminEngineGuide } from './AdminEngineGuide';
import { UserAvatar } from './UserAvatar';
import type {
  AdminUserSummary,
  AppUser,
  DailyUsageReport,
  TranscriptionEngine,
  TranslationEngine,
} from '../types';

type UsageRange = 'daily' | 'weekly' | 'monthly';

interface AdminViewProps {
  currentUser: AppUser;
  todayKey: string;
  activeAsrEngine: TranscriptionEngine;
  activeTranslationEngine: TranslationEngine;
  hasKrispKey: boolean;
  onlineUserIds?: string[] | null;
  onChangeAsrEngine: (engine: TranscriptionEngine) => void;
  onChangeTranslationEngine: (engine: TranslationEngine) => void;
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

function formatMinutesLabel(totalSeconds: number): string {
  const mins = Math.round((Math.max(0, totalSeconds) / 60) * 10) / 10;
  return `${mins.toLocaleString('es-ES')} min`;
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat('es-ES').format(Math.max(0, Math.round(n)));
}

function buildRecentDateSet(todayKey: string, days: number): Set<string> {
  const [y, m, d] = todayKey.split('-').map(Number);
  const base = new Date(y, m - 1, d);
  const set = new Set<string>();
  for (let i = 0; i < days; i++) {
    const dt = new Date(base);
    dt.setDate(base.getDate() - i);
    set.add(getLocalDateKey(dt));
  }
  return set;
}

function summarizeUserReports(
  dailyReports: Record<string, DailyUsageReport>,
  allowedDates: Set<string>
) {
  let appSeconds = 0;
  let screenSeconds = 0;
  let micSeconds = 0;
  let translatedWords = 0;
  let untranslatedWords = 0;
  const rows: DailyUsageReport[] = [];

  for (const [dateKey, rep] of Object.entries(dailyReports)) {
    if (!allowedDates.has(dateKey)) continue;
    appSeconds += rep.appSeconds || 0;
    screenSeconds += rep.screenSeconds || 0;
    micSeconds += rep.micSeconds || 0;
    translatedWords += rep.translatedWords || 0;
    untranslatedWords += rep.untranslatedWords || 0;
    rows.push(rep);
  }

  rows.sort((a, b) => b.date.localeCompare(a.date));
  const totalWords = translatedWords + untranslatedWords;
  const accuracy = totalWords > 0 ? Math.round((translatedWords / totalWords) * 1000) / 10 : null;

  return {
    appSeconds,
    screenSeconds,
    micSeconds,
    translatedWords,
    untranslatedWords,
    accuracy,
    rows,
  };
}

function generateReadablePassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function AdminView({
  currentUser,
  todayKey,
  activeAsrEngine,
  activeTranslationEngine,
  hasKrispKey,
  onlineUserIds,
  onChangeAsrEngine,
  onChangeTranslationEngine,
}: AdminViewProps) {
  const [items, setItems] = useState<AdminUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<UsageRange>('daily');
  const [error, setError] = useState<string | null>(null);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  // Create user form
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newCanPractice, setNewCanPractice] = useState(false);
  const [newCanAsr, setNewCanAsr] = useState(false);
  const [newCanTranslation, setNewCanTranslation] = useState(false);
  const [newCanOriginalTranslation, setNewCanOriginalTranslation] = useState(false);
  const [creating, setCreating] = useState(false);

  // One-time credential banner shown right after admin creates or resets a password
  const [issuedCreds, setIssuedCreds] = useState<{ username: string; password: string } | null>(
    null
  );
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Per-row password editor & delete confirmation
  const [editingPassId, setEditingPassId] = useState<string | null>(null);
  const [editingPassValue, setEditingPassValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);

  // Firebase Admin Cloud Sync state
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMessage, setCloudMessage] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
    });
    return unsub;
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/users');
      const data = (await res.json().catch(() => ({}))) as {
        users?: AdminUserSummary[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'No se pudo cargar la lista de cuentas.');
        return;
      }
      setItems(Array.isArray(data.users) ? data.users : []);
    } catch {
      setError('No se pudo conectar con el servidor.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  // Keep admin's own profile photo/name in sync immediately when edited
  useEffect(() => {
    setItems((prev) =>
      prev.map((item) =>
        item.user.id === currentUser.id
          ? {
              ...item,
              user: {
                ...item.user,
                displayName: currentUser.displayName,
                avatarDataUrl: currentUser.avatarDataUrl,
              },
            }
          : item
      )
    );
  }, [currentUser.id, currentUser.displayName, currentUser.avatarDataUrl]);

  const allowedDates = useMemo(() => {
    const days = range === 'daily' ? 1 : range === 'weekly' ? 7 : 30;
    return buildRecentDateSet(todayKey, days);
  }, [todayKey, range]);

  const onlineSet = useMemo(
    () => (Array.isArray(onlineUserIds) ? new Set(onlineUserIds) : null),
    [onlineUserIds]
  );

  const enrichedUsers = useMemo(() => {
    return items.map((entry) => {
      const liveOnline = !entry.user.active
        ? false
        : onlineSet
          ? onlineSet.has(entry.user.id)
          : Boolean(entry.isOnline);
      return {
        ...entry,
        isOnline: liveOnline,
        summary: summarizeUserReports(entry.dailyReports, allowedDates),
      };
    });
  }, [items, allowedDates, onlineSet]);

  const teamTotals = useMemo(() => {
    let onlineAccounts = 0;
    let totalAppSeconds = 0;
    let totalScreenSeconds = 0;
    let totalMicSeconds = 0;
    let totalTranslated = 0;
    let totalUntranslated = 0;

    for (const item of enrichedUsers) {
      if (item.isOnline) onlineAccounts += 1;
      totalAppSeconds += item.summary.appSeconds;
      totalScreenSeconds += item.summary.screenSeconds;
      totalMicSeconds += item.summary.micSeconds;
      totalTranslated += item.summary.translatedWords;
      totalUntranslated += item.summary.untranslatedWords;
    }

    return {
      totalAccounts: enrichedUsers.length,
      onlineAccounts,
      totalAppSeconds,
      totalScreenSeconds,
      totalMicSeconds,
      totalTranslated,
      totalUntranslated,
    };
  }, [enrichedUsers]);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanUser = newUsername.trim().toUpperCase();
    const cleanPass = newPassword.trim();
    if (!cleanUser || !cleanPass) {
      setError('Ingresa nombre de usuario y contraseña para crear la cuenta.');
      return;
    }

    setCreating(true);
    try {
      const res = await authFetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanUser,
          password: cleanPass,
          canUsePractice: newCanPractice,
          canChangeAsrEngine: newCanAsr,
          canChangeTranslationEngine: newCanTranslation,
          canUseOriginalTranslationMode: newCanOriginalTranslation,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: AppUser;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setError(data.error || 'No se pudo crear la cuenta.');
        return;
      }

      setIssuedCreds({ username: data.user.username, password: cleanPass });
      setCopiedCreds(false);
      setNewUsername('');
      setNewPassword('');
      setNewCanPractice(false);
      setNewCanAsr(false);
      setNewCanTranslation(false);
      setNewCanOriginalTranslation(false);
      await loadUsers();
    } catch {
      setError('Error de red al crear la cuenta.');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateUser = async (
    accountId: string,
    updates: {
      canUsePractice?: boolean;
      canChangeAsrEngine?: boolean;
      canChangeTranslationEngine?: boolean;
      canUseOriginalTranslationMode?: boolean;
      active?: boolean;
      password?: string;
    },
    actionScope: string,
    usernameForBanner?: string
  ) => {
    const key = `${accountId}:${actionScope}`;
    setBusyActionKey(key);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/users/${encodeURIComponent(accountId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: AppUser;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setError(data.error || 'No se pudo actualizar la cuenta.');
        return;
      }

      if (updates.password && usernameForBanner) {
        setIssuedCreds({ username: usernameForBanner, password: updates.password });
        setCopiedCreds(false);
        setEditingPassId(null);
        setEditingPassValue('');
      }

      setItems((prev) =>
        prev.map((item) =>
          item.user.id === accountId ? { ...item, user: data.user! } : item
        )
      );
    } catch {
      setError('No se pudo guardar el cambio.');
    } finally {
      setBusyActionKey((curr) => (curr === key ? null : curr));
    }
  };

  const handleDeleteUser = async (accountId: string) => {
    const key = `${accountId}:delete`;
    setBusyActionKey(key);
    setError(null);
    try {
      const res = await authFetch(`/api/admin/users/${encodeURIComponent(accountId)}`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'No se pudo eliminar la cuenta.');
        return;
      }
      setConfirmDeleteId(null);
      setItems((prev) => prev.filter((item) => item.user.id !== accountId));
    } catch {
      setError('Error de red al eliminar la cuenta.');
    } finally {
      setBusyActionKey((curr) => (curr === key ? null : curr));
    }
  };

  const handleCopyCredentials = async () => {
    if (!issuedCreds) return;
    const text = `Usuario: ${issuedCreds.username}\nContraseña: ${issuedCreds.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      setTimeout(() => setCopiedCreds(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleConnectFirebase = async () => {
    setCloudBusy(true);
    setCloudMessage(null);
    setError(null);
    try {
      const fbUser = await signInAdminFirebase();
      setFirebaseUser(fbUser);
      setCloudMessage(`Firebase conectado (${fbUser.email ?? 'Admin'}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo conectar Firebase.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handlePushCloud = async () => {
    if (!firebaseUser) return;
    setCloudBusy(true);
    setCloudMessage(null);
    setError(null);
    try {
      const res = await pushAccountsToFirestore(firebaseUser);
      setCloudMessage(
        `Respaldo en Firebase completado: ${res.syncedAccounts} cuentas y ${res.syncedDays} registros diarios.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al respaldar en Firebase.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handlePullCloud = async () => {
    if (!firebaseUser) return;
    setCloudBusy(true);
    setCloudMessage(null);
    setError(null);
    try {
      const res = await pullAccountsFromFirestore(firebaseUser);
      setCloudMessage(
        `Restauración completada: ${res.importedAccounts} cuentas y ${res.importedDays} días sincronizados.`
      );
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al restaurar desde Firebase.');
    } finally {
      setCloudBusy(false);
    }
  };

  if (currentUser.role !== 'admin') {
    return null;
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--app-bg)]">
      <div className="mx-auto max-w-[1280px] space-y-6 px-4 py-6 sm:px-6">
        {/* Header */}
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                Cuentas y permisos
              </h1>
            </div>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Panel exclusivo de administrador ({currentUser.username}) · genera credenciales, autoriza Practice Mode y revisa los minutos de cada usuario.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Period filter for user minutes */}
            <div
              role="group"
              aria-label="Periodo de minutos"
              className="inline-flex items-center rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-0.5"
            >
              {(
                [
                  { id: 'daily', label: 'Diario' },
                  { id: 'weekly', label: 'Semanal' },
                  { id: 'monthly', label: 'Mensual' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  aria-pressed={range === opt.id}
                  className={`min-h-[32px] whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    range === opt.id
                      ? 'bg-blue-700 text-white dark:bg-blue-600'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void loadUsers()}
              disabled={loading}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-[var(--app-border-strong)] hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-white"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Actualizar</span>
            </button>
          </div>
        </header>

        {/* Error & Cloud Status Alerts */}
        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Cerrar alerta"
              className="rounded p-1 hover:bg-red-100 dark:hover:bg-red-900/50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* One-time generated credentials banner */}
        {issuedCreds && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50/80 px-4 py-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/35">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-emerald-900 dark:text-emerald-200">
              <span className="font-semibold">Credenciales listas para compartir:</span>
              <span className="font-mono">
                Usuario: <strong>{issuedCreds.username}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                Contraseña: <strong>{issuedCreds.password}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyCredentials()}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {copiedCreds ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setIssuedCreds(null)}
                aria-label="Ocultar credenciales"
                className="rounded p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/40"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Team KPI Summary */}
        <section
          aria-label="Resumen global de usuarios"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>Cuentas activas</span>
              <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
              {teamTotals.onlineAccounts} / {teamTotals.totalAccounts}
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  teamTotals.onlineAccounts > 0
                    ? 'bg-emerald-500'
                    : 'bg-zinc-300 dark:bg-zinc-600'
                }`}
              />
              <span>En uso ahora (tiempo real)</span>
            </p>
          </div>

          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>Minutos totales en app</span>
              <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
              {formatMinutesLabel(teamTotals.totalAppSeconds)}
            </div>
            <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              {formatDuration(teamTotals.totalAppSeconds)} acumulados
            </p>
          </div>

          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>Escucha de pantalla</span>
              <Monitor className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
              {formatMinutesLabel(teamTotals.totalScreenSeconds)}
            </div>
            <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              Micrófono: {formatMinutesLabel(teamTotals.totalMicSeconds)}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>Palabras traducidas</span>
              <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
              {formatNumber(teamTotals.totalTranslated)}
            </div>
            <p className="mt-1 font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              Sin traducir: {formatNumber(teamTotals.totalUntranslated)}
            </p>
          </div>
        </section>

        {/* Create New User Form */}
        <section
          aria-label="Generar nueva cuenta"
          className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5"
        >
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              Generar nueva cuenta de usuario
            </h2>
          </div>

          <form onSubmit={handleCreateUser} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <label
                  htmlFor="admin-new-username"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Nombre de usuario
                </label>
                <input
                  id="admin-new-username"
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Ej. SOFIA"
                  maxLength={32}
                  required
                  className="mt-1.5 min-h-[38px] w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 text-sm uppercase text-zinc-950 placeholder:normal-case placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-white"
                />
              </div>

              <div className="sm:col-span-5">
                <label
                  htmlFor="admin-new-password"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Contraseña
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="admin-new-password"
                    type="text"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    maxLength={128}
                    required
                    className="min-h-[38px] w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 font-mono text-sm text-zinc-950 placeholder:font-sans placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setNewPassword(generateReadablePassword())}
                    className="inline-flex min-h-[38px] shrink-0 items-center rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 text-xs font-medium text-zinc-700 transition-colors hover:border-[var(--app-border-strong)] hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-white"
                  >
                    Generar
                  </button>
                </div>
              </div>

              <div className="flex items-end sm:col-span-3">
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  {creating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Crear cuenta</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-zinc-600 dark:text-zinc-300">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={newCanPractice}
                  onChange={(e) => setNewCanPractice(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 accent-blue-600"
                />
                <span>Permitir Modo Práctica</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={newCanAsr}
                  onChange={(e) => setNewCanAsr(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 accent-blue-600"
                />
                <span>Permitir cambiar motor de transcripción</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={newCanTranslation}
                  onChange={(e) => setNewCanTranslation(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 accent-blue-600"
                />
                <span>Permitir cambiar motor de traducción</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={newCanOriginalTranslation}
                  onChange={(e) => setNewCanOriginalTranslation(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 accent-blue-600"
                />
                <span>Permitir modo Original / Traducción</span>
              </label>
            </div>
          </form>
        </section>

        {/* Users Directory & Minutes Table */}
        <section
          aria-label="Lista de cuentas y minutos de uso"
          className="overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--app-border)] px-5 py-3.5">
            <div>
              <h2 className="font-display text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                Usuarios y minutos registrados
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Haz clic en un usuario para desplegar su historial por día. Los permisos se aplican en tiempo real.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
              {enrichedUsers.length} {enrichedUsers.length === 1 ? 'cuenta' : 'cuentas'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--app-border)] bg-[var(--app-bg)] text-[11px] font-semibold uppercase tracking-[0.05em] text-zinc-500 dark:text-zinc-400">
                  <th className="px-5 py-2.5">Usuario</th>
                  <th className="px-3 py-2.5 text-right">Uso app</th>
                  <th className="px-3 py-2.5 text-right">Pantalla</th>
                  <th className="px-3 py-2.5 text-right">Micrófono</th>
                  <th className="px-3 py-2.5 text-right">Palabras</th>
                  <th className="px-3 py-2.5 text-center">Modo Práctica</th>
                  <th className="px-3 py-2.5 text-center">Motor transcripción</th>
                  <th className="px-3 py-2.5 text-center">Motor traducción</th>
                  <th className="px-3 py-2.5 text-center">Original / Trad.</th>
                  <th className="px-5 py-2.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--app-border)]">
                {enrichedUsers.map(({ user, isOnline, summary }) => {
                  const isAdminAccount = user.role === 'admin';
                  const isExpanded = expandedUserId === user.id;
                  const isPracticeBusy = busyActionKey === `${user.id}:practice`;
                  const isAsrBusy = busyActionKey === `${user.id}:asr`;
                  const isTranslationBusy = busyActionKey === `${user.id}:translation`;
                  const isOrigTransBusy = busyActionKey === `${user.id}:origtrans`;
                  const isAccountActionBusy =
                    busyActionKey === `${user.id}:active` ||
                    busyActionKey === `${user.id}:password` ||
                    busyActionKey === `${user.id}:delete`;
                  const isEditingPass = editingPassId === user.id;
                  const isConfirmingDel = confirmDeleteId === user.id;

                  return (
                    <Fragment key={user.id}>
                      <tr className="transition-colors hover:bg-[var(--app-surface-hover)]">
                        <td className="px-5 py-3">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedUserId((curr) => (curr === user.id ? null : user.id))
                            }
                            className="flex items-center gap-2 text-left"
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                            ) : (
                              <ChevronDown
                                className="h-3.5 w-3.5 text-zinc-400"
                                aria-hidden="true"
                              />
                            )}
                            <span className="relative inline-flex shrink-0">
                              <UserAvatar
                                username={user.username}
                                displayName={user.displayName}
                                avatarDataUrl={user.avatarDataUrl}
                                size="sm"
                              />
                              <span
                                aria-hidden="true"
                                title={isOnline ? 'Activo en tiempo real' : 'Desconectado'}
                                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--app-surface)] ${
                                  !user.active
                                    ? 'bg-amber-500'
                                    : isOnline
                                      ? 'bg-emerald-500'
                                      : 'bg-zinc-300 dark:bg-zinc-600'
                                }`}
                              />
                            </span>
                            <div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-display text-sm font-semibold tracking-[0.04em] text-zinc-950 dark:text-white">
                                  {user.username}
                                </span>
                                {isAdminAccount && (
                                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                                    · Administrador
                                  </span>
                                )}
                                {!user.active ? (
                                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                    · Pausado
                                  </span>
                                ) : isOnline ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                    <span>·</span>
                                    <span>Activo</span>
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                                    · Desconectado
                                  </span>
                                )}
                                {!user.hasPassword && (
                                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                    · Falta asignar clave
                                  </span>
                                )}
                              </div>
                              {user.displayName && (
                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                  {user.displayName}
                                </p>
                              )}
                            </div>
                          </button>
                        </td>

                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                          <div>{formatMinutesLabel(summary.appSeconds)}</div>
                          <div className="text-[10px] text-zinc-400 dark:text-zinc-500">
                            {formatDuration(summary.appSeconds)}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                          <div>{formatMinutesLabel(summary.screenSeconds)}</div>
                          <div className="text-[10px] text-zinc-400 dark:text-zinc-500">
                            {formatDuration(summary.screenSeconds)}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                          <div>{formatMinutesLabel(summary.micSeconds)}</div>
                          <div className="text-[10px] text-zinc-400 dark:text-zinc-500">
                            {formatDuration(summary.micSeconds)}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono tabular-nums">
                          <div className="font-semibold text-zinc-950 dark:text-white">
                            {formatNumber(summary.translatedWords)}
                          </div>
                          <div className="text-[10px] text-zinc-400 dark:text-zinc-500">
                            {summary.untranslatedWords > 0
                              ? `${formatNumber(summary.untranslatedWords)} sin trad.`
                              : summary.accuracy !== null
                                ? `${summary.accuracy}%`
                                : '—'}
                          </div>
                        </td>

                        {/* 1. Practice Mode Permission Toggle (independent) */}
                        <td className="px-3 py-3 text-center">
                          {isAdminAccount ? (
                            <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                              Siempre activo
                            </span>
                          ) : (
                            <button
                              type="button"
                              role="switch"
                              aria-label={`Modo Práctica para ${user.username}`}
                              aria-checked={user.canUsePractice}
                              disabled={isPracticeBusy}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleUpdateUser(
                                  user.id,
                                  { canUsePractice: !user.canUsePractice },
                                  'practice'
                                );
                              }}
                              className="inline-flex items-center gap-2 rounded-md px-1.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50"
                            >
                              <span
                                aria-hidden="true"
                                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                                  user.canUsePractice
                                    ? 'bg-blue-700 dark:bg-blue-600'
                                    : 'bg-zinc-300 dark:bg-zinc-700'
                                }`}
                              >
                                <span
                                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                    user.canUsePractice ? 'translate-x-4' : 'translate-x-1'
                                  }`}
                                />
                              </span>
                              <span className="text-[11px] text-zinc-600 dark:text-zinc-300">
                                {user.canUsePractice ? 'Sí' : 'No'}
                              </span>
                            </button>
                          )}
                        </td>

                        {/* 2. Transcription Engine Permission Toggle (independent) */}
                        <td className="px-3 py-3 text-center">
                          {isAdminAccount ? (
                            <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                              Siempre activo
                            </span>
                          ) : (
                            <button
                              type="button"
                              role="switch"
                              aria-label={`Motor de transcripción para ${user.username}`}
                              aria-checked={user.canChangeAsrEngine}
                              disabled={isAsrBusy}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleUpdateUser(
                                  user.id,
                                  { canChangeAsrEngine: !user.canChangeAsrEngine },
                                  'asr'
                                );
                              }}
                              className="inline-flex items-center gap-2 rounded-md px-1.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50"
                            >
                              <span
                                aria-hidden="true"
                                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                                  user.canChangeAsrEngine
                                    ? 'bg-blue-700 dark:bg-blue-600'
                                    : 'bg-zinc-300 dark:bg-zinc-700'
                                }`}
                              >
                                <span
                                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                    user.canChangeAsrEngine ? 'translate-x-4' : 'translate-x-1'
                                  }`}
                                />
                              </span>
                              <span className="text-[11px] text-zinc-600 dark:text-zinc-300">
                                {user.canChangeAsrEngine ? 'Sí' : 'No'}
                              </span>
                            </button>
                          )}
                        </td>

                        {/* 3. Translation Engine Permission Toggle (independent) */}
                        <td className="px-3 py-3 text-center">
                          {isAdminAccount ? (
                            <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                              Siempre activo
                            </span>
                          ) : (
                            <button
                              type="button"
                              role="switch"
                              aria-label={`Motor de traducción para ${user.username}`}
                              aria-checked={user.canChangeTranslationEngine}
                              disabled={isTranslationBusy}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleUpdateUser(
                                  user.id,
                                  {
                                    canChangeTranslationEngine: !user.canChangeTranslationEngine,
                                  },
                                  'translation'
                                );
                              }}
                              className="inline-flex items-center gap-2 rounded-md px-1.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50"
                            >
                              <span
                                aria-hidden="true"
                                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                                  user.canChangeTranslationEngine
                                    ? 'bg-blue-700 dark:bg-blue-600'
                                    : 'bg-zinc-300 dark:bg-zinc-700'
                                }`}
                              >
                                <span
                                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                    user.canChangeTranslationEngine
                                      ? 'translate-x-4'
                                      : 'translate-x-1'
                                  }`}
                                />
                              </span>
                              <span className="text-[11px] text-zinc-600 dark:text-zinc-300">
                                {user.canChangeTranslationEngine ? 'Sí' : 'No'}
                              </span>
                            </button>
                          )}
                        </td>

                        {/* 4. Original / Translation Column Mode Toggle (independent, real-time) */}
                        <td className="px-3 py-3 text-center">
                          {isAdminAccount ? (
                            <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                              Siempre activo
                            </span>
                          ) : (
                            <button
                              type="button"
                              role="switch"
                              aria-label={`Modo Original y Traducción para ${user.username}`}
                              aria-checked={user.canUseOriginalTranslationMode}
                              disabled={isOrigTransBusy}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleUpdateUser(
                                  user.id,
                                  {
                                    canUseOriginalTranslationMode:
                                      !user.canUseOriginalTranslationMode,
                                  },
                                  'origtrans'
                                );
                              }}
                              className="inline-flex items-center gap-2 rounded-md px-1.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50"
                            >
                              <span
                                aria-hidden="true"
                                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                                  user.canUseOriginalTranslationMode
                                    ? 'bg-blue-700 dark:bg-blue-600'
                                    : 'bg-zinc-300 dark:bg-zinc-700'
                                }`}
                              >
                                <span
                                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                    user.canUseOriginalTranslationMode
                                      ? 'translate-x-4'
                                      : 'translate-x-1'
                                  }`}
                                />
                              </span>
                              <span className="text-[11px] text-zinc-600 dark:text-zinc-300">
                                {user.canUseOriginalTranslationMode ? 'Sí' : 'No'}
                              </span>
                            </button>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPassId((curr) => (curr === user.id ? null : user.id));
                                setEditingPassValue('');
                                setConfirmDeleteId(null);
                              }}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-[var(--app-border-strong)] hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-white"
                            >
                              <KeyRound className="h-3 w-3" aria-hidden="true" />
                              <span>{user.hasPassword ? 'Clave' : 'Asignar clave'}</span>
                            </button>

                            {!isAdminAccount && (
                              <button
                                type="button"
                                disabled={isAccountActionBusy}
                                onClick={() =>
                                  void handleUpdateUser(
                                    user.id,
                                    { active: !user.active },
                                    'active'
                                  )
                                }
                                className="inline-flex min-h-[30px] items-center rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] px-2.5 py-1 text-xs font-medium text-zinc-600 transition-colors hover:border-[var(--app-border-strong)] hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
                              >
                                {user.active ? 'Pausar' : 'Activar'}
                              </button>
                            )}

                            {!isAdminAccount &&
                              (isConfirmingDel ? (
                                <span className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2 py-1 dark:border-red-900/60 dark:bg-red-950/40">
                                  <button
                                    type="button"
                                    disabled={isAccountActionBusy}
                                    onClick={() => void handleDeleteUser(user.id)}
                                    className="font-semibold text-red-700 hover:underline dark:text-red-300"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400"
                                  >
                                    No
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteId(user.id);
                                    setEditingPassId(null);
                                  }}
                                  aria-label={`Eliminar cuenta ${user.username}`}
                                  title="Eliminar cuenta"
                                  className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-md border border-[var(--app-border)] text-zinc-500 transition-colors hover:border-red-300 hover:text-red-600 dark:text-zinc-400 dark:hover:border-red-900/60 dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>

                      {/* Inline Password Reset Row */}
                      {isEditingPass && (
                        <tr className="bg-[var(--app-bg)]">
                          <td colSpan={10} className="px-5 py-3">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                                Nueva contraseña para <strong>{user.username}</strong>:
                              </span>
                              <input
                                type="text"
                                value={editingPassValue}
                                onChange={(e) => setEditingPassValue(e.target.value)}
                                placeholder="Mínimo 6 caracteres"
                                className="min-h-[34px] w-56 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 font-mono text-xs text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-white"
                              />
                              <button
                                type="button"
                                onClick={() => setEditingPassValue(generateReadablePassword())}
                                className="min-h-[34px] rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 text-xs font-medium text-zinc-700 hover:text-zinc-950 dark:text-zinc-200"
                              >
                                Generar
                              </button>
                              <button
                                type="button"
                                disabled={isAccountActionBusy || editingPassValue.trim().length < 6}
                                onClick={() =>
                                  void handleUpdateUser(
                                    user.id,
                                    { password: editingPassValue.trim() },
                                    'password',
                                    user.username
                                  )
                                }
                                className="min-h-[34px] rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                              >
                                Guardar clave
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPassId(null);
                                  setEditingPassValue('');
                                }}
                                className="min-h-[34px] px-2 text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400"
                              >
                                Cancelar
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}

                      {/* Expanded Daily Usage Breakdown for this user */}
                      {isExpanded && (
                        <tr className="bg-[var(--app-bg)]">
                          <td colSpan={10} className="px-8 py-4">
                            <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                              Desglose diario de {user.username} ({range === 'daily' ? 'Hoy' : range === 'weekly' ? 'Últimos 7 días' : 'Últimos 30 días'})
                            </div>
                            {summary.rows.length === 0 ? (
                              <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                                Sin actividad registrada en este periodo para {user.username}.
                              </p>
                            ) : (
                              <div className="mt-2 overflow-x-auto">
                                <table className="w-full max-w-[760px] border-collapse text-xs">
                                  <thead>
                                    <tr className="border-b border-[var(--app-border)] text-[11px] text-zinc-500 dark:text-zinc-400">
                                      <th className="py-1.5 text-left font-medium">Fecha</th>
                                      <th className="py-1.5 text-right font-medium">Uso app</th>
                                      <th className="py-1.5 text-right font-medium">Pantalla</th>
                                      <th className="py-1.5 text-right font-medium">Micrófono</th>
                                      <th className="py-1.5 text-right font-medium">Traducidas</th>
                                      <th className="py-1.5 text-right font-medium">No traducidas</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[var(--app-border)] font-mono tabular-nums">
                                    {summary.rows.map((dayRow) => (
                                      <tr key={`${user.id}-${dayRow.date}`}>
                                        <td className="py-1.5 font-sans text-zinc-800 dark:text-zinc-200">
                                          {dayRow.date === todayKey ? `Hoy (${dayRow.date})` : dayRow.date}
                                        </td>
                                        <td className="py-1.5 text-right text-zinc-700 dark:text-zinc-300">
                                          {formatDuration(dayRow.appSeconds)}
                                        </td>
                                        <td className="py-1.5 text-right text-zinc-700 dark:text-zinc-300">
                                          {formatDuration(dayRow.screenSeconds)}
                                        </td>
                                        <td className="py-1.5 text-right text-zinc-700 dark:text-zinc-300">
                                          {formatDuration(dayRow.micSeconds)}
                                        </td>
                                        <td className="py-1.5 text-right font-semibold text-zinc-950 dark:text-white">
                                          {formatNumber(dayRow.translatedWords)}
                                        </td>
                                        <td className="py-1.5 text-right text-amber-700 dark:text-amber-400">
                                          {formatNumber(dayRow.untranslatedWords)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Admin Engine Control, Credit Consumption & Research Accuracy Guide */}
        <AdminEngineGuide
          activeAsr={activeAsrEngine}
          activeTranslation={activeTranslationEngine}
          hasKrispKey={hasKrispKey}
          onSelectAsr={onChangeAsrEngine}
          onSelectTranslation={onChangeTranslationEngine}
          collapsible={false}
        />

        {/* Firebase Firestore Cloud Backup & Sync Bar */}
        <section
          aria-label="Sincronización en la nube con Firebase"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-5 py-4"
        >
          <div className="flex items-start gap-3">
            <Cloud className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Respaldo en la nube (Firebase Firestore)
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {cloudMessage
                  ? cloudMessage
                  : firebaseUser
                    ? `Conectado como ${firebaseUser.email}. Guarda o restaura cuentas, permisos y minutos en tu base de datos Firebase.`
                    : 'Conecta tu cuenta de Google de administrador para respaldar cuentas y minutos en Firebase Firestore.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {firebaseUser ? (
              <>
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={() => void handlePushCloud()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  {cloudBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Guardar en Firebase</span>
                </button>
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={() => void handlePullCloud()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-[var(--app-border-strong)] hover:text-zinc-950 disabled:opacity-60 dark:text-zinc-200 dark:hover:text-white"
                >
                  <CloudDownload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Restaurar</span>
                </button>
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={() => void signOutAdminFirebase()}
                  className="inline-flex min-h-[36px] items-center rounded-lg px-2.5 py-1.5 text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                >
                  Desconectar
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => void handleConnectFirebase()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3.5 py-1.5 text-xs font-semibold text-zinc-800 transition-colors hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)] disabled:opacity-60 dark:text-zinc-100"
              >
                {cloudBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Conectar Firebase</span>
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
