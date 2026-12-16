import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, User } from 'lucide-react';
import type { AppUser, AuthStatus } from '../types';
import { BrandLogo } from './BrandLogo';

interface LoginViewProps {
  onAuthenticated: (token: string, user: AppUser) => void;
}

export function LoginView({ onAuthenticated }: LoginViewProps) {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  // Standard login fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run setup fields
  const [adminPassword, setAdminPassword] = useState('');
  const [marcoPassword, setMarcoPassword] = useState('');
  const [showSetupPasswords, setShowSetupPasswords] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AuthStatus | null) => {
        if (!active) return;
        setStatus(
          data ?? {
            bootstrapRequired: false,
            adminUsername: 'LUCAS',
            hasSeededMarco: true,
            marcoNeedsPassword: false,
          }
        );
      })
      .catch(() => {
        if (!active) return;
        setStatus({
          bootstrapRequired: false,
          adminUsername: 'LUCAS',
          hasSeededMarco: true,
          marcoNeedsPassword: false,
        });
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Ingresa tu nombre de usuario y contraseña.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: AppUser;
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Usuario o contraseña incorrectos.');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setError('No se pudo conectar con el servidor. Intenta de nuevo.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrap = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (adminPassword.trim().length < 6) {
      setError('La contraseña del administrador debe tener al menos 6 caracteres.');
      return;
    }
    if (marcoPassword.trim().length > 0 && marcoPassword.trim().length < 6) {
      setError('La contraseña de MARCO debe tener al menos 6 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminPassword: adminPassword.trim(),
          marcoPassword: marcoPassword.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: AppUser;
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'No se pudo completar la configuración inicial.');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setError('No se pudo conectar con el servidor. Intenta de nuevo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--app-bg)] px-4 py-10 text-zinc-900 dark:text-zinc-100">
      <div className="w-full max-w-[430px] rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-6 shadow-sm sm:p-8">
        <div className="mb-7 flex flex-col items-center text-center">
          <BrandLogo variant="full" className="h-28 w-auto" alt="ProTerp — Interpreter Assistant" />
          <p className="mt-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {status?.bootstrapRequired
              ? 'Activación inicial de cuentas'
              : 'Acceso privado por cuenta'}
          </p>
        </div>

        {loadingStatus ? (
          <div className="flex items-center justify-center py-12 text-xs text-zinc-500 dark:text-zinc-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Verificando acceso…</span>
          </div>
        ) : status?.bootstrapRequired ? (
          <form onSubmit={handleBootstrap} className="space-y-4">
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
              Define la contraseña de tu cuenta de administrador{' '}
              <strong className="font-mono font-semibold text-zinc-950 dark:text-white">
                {status.adminUsername}
              </strong>{' '}
              para activar el panel de cuentas. También puedes asignar de una vez la contraseña inicial para{' '}
              <strong className="font-mono font-semibold text-zinc-950 dark:text-white">
                MARCO
              </strong>
              .
            </p>

            <div>
              <label
                htmlFor="bootstrap-admin-pass"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Contraseña para {status.adminUsername} (Administrador)
              </label>
              <div className="relative mt-1.5">
                <KeyRound
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  id="bootstrap-admin-pass"
                  type={showSetupPasswords ? 'text' : 'password'}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  autoComplete="new-password"
                  autoFocus
                  required
                  className="min-h-[42px] w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] pl-9 pr-10 text-sm text-zinc-950 placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowSetupPasswords((prev) => !prev)}
                  aria-label={showSetupPasswords ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  {showSetupPasswords ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {status.hasSeededMarco && (
              <div>
                <label
                  htmlFor="bootstrap-marco-pass"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Contraseña inicial para MARCO (Usuario · opcional ahora)
                </label>
                <div className="relative mt-1.5">
                  <User
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                    aria-hidden="true"
                  />
                  <input
                    id="bootstrap-marco-pass"
                    type={showSetupPasswords ? 'text' : 'password'}
                    value={marcoPassword}
                    onChange={(e) => setMarcoPassword(e.target.value)}
                    placeholder="Asignar ahora o luego desde Cuentas"
                    autoComplete="new-password"
                    className="min-h-[42px] w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] pl-9 pr-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-white"
                  />
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Activando cuentas…</span>
                </>
              ) : (
                <span>Activar y entrar como {status.adminUsername}</span>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Nombre de usuario
              </label>
              <div className="relative mt-1.5">
                <User
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  id="login-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ej. Lucas"
                  autoComplete="username"
                  autoFocus
                  required
                  className="min-h-[42px] w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] pl-9 pr-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Contraseña
              </label>
              <div className="relative mt-1.5">
                <KeyRound
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Ingresa tu contraseña"
                  autoComplete="current-password"
                  required
                  className="min-h-[42px] w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] pl-9 pr-10 text-sm text-zinc-950 placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Verificando…</span>
                </>
              ) : (
                <span>Iniciar sesión</span>
              )}
            </button>

            <p className="pt-1 text-center text-[11px] text-zinc-400 dark:text-zinc-500">
              Las cuentas y permisos son administrados únicamente por el administrador.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
