import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bell,
  Camera,
  Check,
  KeyRound,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/authClient';
import { useI18n } from '../lib/i18n';
import type {
  AccountNotification,
  AppLocale,
  AppUser,
  DailyUsageReport,
} from '../types';
import { UserAvatar } from './UserAvatar';

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: AppUser;
  onUserUpdated: (user: AppUser) => void;
  reportsByDate: Record<string, DailyUsageReport>;
}

const ENGINE_DISPLAY_NAMES: Record<string, Record<AppLocale, string>> = {
  'gemini-precision-asr': {
    es: 'Gemini Precisión (Números y fechas)',
    en: 'Gemini Precision (Numbers & dates)',
    pt: 'Gemini Precisão (Números e datas)',
    it: 'Gemini Precisione (Numeri e date)',
  },
  'gemini-live-asr': {
    es: 'Gemini Live Transcribe (Rápido)',
    en: 'Gemini Live Transcribe (Fast)',
    pt: 'Gemini Live Transcribe (Rápido)',
    it: 'Gemini Live Transcribe (Veloce)',
  },
  'gemini-live-translate': {
    es: 'Gemini Todo-en-Uno (Directo)',
    en: 'Gemini All-in-One (Direct)',
    pt: 'Gemini Tudo-em-Um (Direto)',
    it: 'Gemini Tutto-in-Uno (Diretto)',
  },
  'browser-speech': {
    es: 'Voz del navegador (Chrome Speech)',
    en: 'Browser Speech (Chrome Speech)',
    pt: 'Voz do navegador (Chrome Speech)',
    it: 'Voce del browser (Chrome Speech)',
  },
  'google-translate': {
    es: 'Google Translate',
    en: 'Google Translate',
    pt: 'Google Translate',
    it: 'Google Translate',
  },
  'google-gtx': {
    es: 'Google GTX (Gratuito)',
    en: 'Google GTX (Free)',
    pt: 'Google GTX (Gratuito)',
    it: 'Google GTX (Gratuito)',
  },
  'gemini-lite': {
    es: 'Gemini 2.5 Flash-Lite',
    en: 'Gemini 2.5 Flash-Lite',
    pt: 'Gemini 2.5 Flash-Lite',
    it: 'Gemini 2.5 Flash-Lite',
  },
  'gemini-flash': {
    es: 'Gemini 2.5 Flash',
    en: 'Gemini 2.5 Flash',
    pt: 'Gemini 2.5 Flash',
    it: 'Gemini 2.5 Flash',
  },
  mymemory: {
    es: 'MyMemory (Gratuito)',
    en: 'MyMemory (Free)',
    pt: 'MyMemory (Gratuito)',
    it: 'MyMemory (Gratuito)',
  },
  krisp: {
    es: 'Krisp Voice',
    en: 'Krisp Voice',
    pt: 'Krisp Voice',
    it: 'Krisp Voice',
  },
};

const COPY: Record<
  AppLocale,
  {
    modalTitle: string;
    close: string;
    changePhoto: string;
    removePhoto: string;
    photoUpdated: string;
    photoError: string;
    usernameLabel: string;
    nameLabel: string;
    namePlaceholder: string;
    save: string;
    saved: string;
    passwordLabel: string;
    changePassword: string;
    cancel: string;
    currentPassword: string;
    newPassword: string;
    updatePassword: string;
    passwordUpdated: string;
    notificationsTitle: string;
    markRead: string;
    clearAll: string;
    asrChanged: string;
    asrChangedGeneric: string;
    translationChanged: string;
    translationChangedGeneric: string;
    permGrantedPrefix: string;
    permRevokedPrefix: string;
    permPracticeName: string;
    permAsrName: string;
    permTranslationName: string;
    permOrigTransName: string;
    adminPasswordUpdated: string;
    accountReactivated: string;
    accountPaused: string;
    profileUpdatedByAdmin: string;
    byAdmin: string;
    usageTitle: string;
    appUsageTime: string;
    translationTime: string;
    wordsTranslatedSoFar: string;
    adminRole: string;
    userRole: string;
  }
> = {
  es: {
    modalTitle: 'Detalles de la cuenta',
    close: 'Cerrar',
    changePhoto: 'Editar foto',
    removePhoto: 'Quitar foto',
    photoUpdated: 'Foto de perfil actualizada.',
    photoError: 'No se pudo procesar la imagen seleccionada.',
    usernameLabel: 'Nombre de usuario',
    nameLabel: 'Nombre',
    namePlaceholder: 'Agrega tu nombre completo',
    save: 'Guardar',
    saved: 'Guardado',
    passwordLabel: 'Contraseña',
    changePassword: 'Cambiar',
    cancel: 'Cancelar',
    currentPassword: 'Contraseña actual',
    newPassword: 'Nueva contraseña (mín. 6 caracteres)',
    updatePassword: 'Actualizar contraseña',
    passwordUpdated: 'Contraseña actualizada correctamente.',
    notificationsTitle: 'Notificaciones',
    markRead: 'Marcar leídas',
    clearAll: 'Limpiar',
    asrChanged: 'El motor de transcripción ha sido cambiado a',
    asrChangedGeneric: 'El motor de transcripción ha sido actualizado por el administrador.',
    translationChanged: 'El motor de traducción ha sido cambiado a',
    translationChangedGeneric: 'El motor de traducción ha sido actualizado por el administrador.',
    permGrantedPrefix: 'Se te ha otorgado el permiso de',
    permRevokedPrefix: 'Se ha desactivado el permiso de',
    permPracticeName: 'Modo Práctica',
    permAsrName: 'cambiar el motor de transcripción',
    permTranslationName: 'cambiar el motor de traducción',
    permOrigTransName: 'modo Original / Traducción',
    adminPasswordUpdated: 'Tu contraseña fue actualizada por el administrador.',
    accountReactivated: 'Tu cuenta fue reactivada.',
    accountPaused: 'Tu cuenta fue pausada temporalmente.',
    profileUpdatedByAdmin: 'Tu perfil fue actualizado por el administrador.',
    byAdmin: 'por',
    usageTitle: 'Resumen de actividad',
    appUsageTime: 'Tiempo de uso de la aplicación',
    translationTime: 'Tiempo de traducción',
    wordsTranslatedSoFar: 'Palabras traducidas hasta ahora',
    adminRole: 'Administrador',
    userRole: 'Usuario',
  },
  en: {
    modalTitle: 'Account details',
    close: 'Close',
    changePhoto: 'Edit photo',
    removePhoto: 'Remove photo',
    photoUpdated: 'Profile photo updated.',
    photoError: 'Could not process the selected image.',
    usernameLabel: 'Username',
    nameLabel: 'Name',
    namePlaceholder: 'Add your full name',
    save: 'Save',
    saved: 'Saved',
    passwordLabel: 'Password',
    changePassword: 'Change',
    cancel: 'Cancel',
    currentPassword: 'Current password',
    newPassword: 'New password (min. 6 characters)',
    updatePassword: 'Update password',
    passwordUpdated: 'Password updated successfully.',
    notificationsTitle: 'Notifications',
    markRead: 'Mark as read',
    clearAll: 'Clear',
    asrChanged: 'The transcription engine has been changed to',
    asrChangedGeneric: 'The transcription engine has been updated by the administrator.',
    translationChanged: 'The translation engine has been changed to',
    translationChangedGeneric: 'The translation engine has been updated by the administrator.',
    permGrantedPrefix: 'You have been granted permission for',
    permRevokedPrefix: 'Permission was turned off for',
    permPracticeName: 'Practice Mode',
    permAsrName: 'changing the transcription engine',
    permTranslationName: 'changing the translation engine',
    permOrigTransName: 'Original / Translation mode',
    adminPasswordUpdated: 'Your password was updated by the administrator.',
    accountReactivated: 'Your account has been reactivated.',
    accountPaused: 'Your account was paused temporarily.',
    profileUpdatedByAdmin: 'Your profile was updated by the administrator.',
    byAdmin: 'by',
    usageTitle: 'Activity summary',
    appUsageTime: 'App usage time',
    translationTime: 'Translation time',
    wordsTranslatedSoFar: 'Words translated so far',
    adminRole: 'Administrator',
    userRole: 'User',
  },
  pt: {
    modalTitle: 'Detalhes da conta',
    close: 'Fechar',
    changePhoto: 'Editar foto',
    removePhoto: 'Remover foto',
    photoUpdated: 'Foto de perfil atualizada.',
    photoError: 'Não foi possível processar a imagem selecionada.',
    usernameLabel: 'Nome de usuário',
    nameLabel: 'Nome',
    namePlaceholder: 'Adicione seu nome completo',
    save: 'Salvar',
    saved: 'Salvo',
    passwordLabel: 'Senha',
    changePassword: 'Alterar',
    cancel: 'Cancelar',
    currentPassword: 'Senha atual',
    newPassword: 'Nova senha (mín. 6 caracteres)',
    updatePassword: 'Atualizar senha',
    passwordUpdated: 'Senha atualizada com sucesso.',
    notificationsTitle: 'Notificações',
    markRead: 'Marcar como lidas',
    clearAll: 'Limpar',
    asrChanged: 'O motor de transcrição foi alterado para',
    asrChangedGeneric: 'O motor de transcrição foi atualizado pelo administrador.',
    translationChanged: 'O motor de tradução foi alterado para',
    translationChangedGeneric: 'O motor de tradução foi atualizado pelo administrador.',
    permGrantedPrefix: 'Você recebeu permissão para',
    permRevokedPrefix: 'A permissão foi desativada para',
    permPracticeName: 'Modo Prática',
    permAsrName: 'alterar o motor de transcrição',
    permTranslationName: 'alterar o motor de tradução',
    permOrigTransName: 'modo Original / Tradução',
    adminPasswordUpdated: 'Sua senha foi atualizada pelo administrador.',
    accountReactivated: 'Sua conta foi reativada.',
    accountPaused: 'Sua conta foi pausada temporariamente.',
    profileUpdatedByAdmin: 'Seu perfil foi atualizado pelo administrador.',
    byAdmin: 'por',
    usageTitle: 'Resumo de atividade',
    appUsageTime: 'Tempo de uso do aplicativo',
    translationTime: 'Tempo de tradução',
    wordsTranslatedSoFar: 'Palavras traduzidas até agora',
    adminRole: 'Administrador',
    userRole: 'Usuário',
  },
  it: {
    modalTitle: 'Dettagli account',
    close: 'Chiudi',
    changePhoto: 'Modifica foto',
    removePhoto: 'Rimuovi foto',
    photoUpdated: 'Foto profilo aggiornata.',
    photoError: 'Impossibile elaborare l’immagine selezionata.',
    usernameLabel: 'Nome utente',
    nameLabel: 'Nome',
    namePlaceholder: 'Aggiungi il tuo nome completo',
    save: 'Salva',
    saved: 'Salvato',
    passwordLabel: 'Password',
    changePassword: 'Cambia',
    cancel: 'Annulla',
    currentPassword: 'Password attuale',
    newPassword: 'Nuova password (min. 6 caratteri)',
    updatePassword: 'Aggiorna password',
    passwordUpdated: 'Password aggiornata correttamente.',
    notificationsTitle: 'Notifiche',
    markRead: 'Segna come lette',
    clearAll: 'Cancella',
    asrChanged: 'Il motore di trascrizione è stato cambiato in',
    asrChangedGeneric: 'Il motore di trascrizione è stato aggiornato dall’amministratore.',
    translationChanged: 'Il motore di traduzione è stato cambiato in',
    translationChangedGeneric: 'Il motore di traduzione è stato aggiornato dall’amministratore.',
    permGrantedPrefix: 'Ti è stato concesso il permesso per',
    permRevokedPrefix: 'Il permesso è stato disattivato per',
    permPracticeName: 'Modalità Pratica',
    permAsrName: 'cambiare il motore di trascrizione',
    permTranslationName: 'cambiare il motore di traduzione',
    permOrigTransName: 'modalità Originale / Traduzione',
    adminPasswordUpdated: 'La tua password è stata aggiornata dall’amministratore.',
    accountReactivated: 'Il tuo account è stato riattivato.',
    accountPaused: 'Il tuo account è stato sospeso temporaneamente.',
    profileUpdatedByAdmin: 'Il tuo profilo è stato aggiornato dall’amministratore.',
    byAdmin: 'da',
    usageTitle: 'Riepilogo attività',
    appUsageTime: 'Tempo di utilizzo dell’app',
    translationTime: 'Tempo di traduzione',
    wordsTranslatedSoFar: 'Parole tradotte finora',
    adminRole: 'Amministratore',
    userRole: 'Utente',
  },
};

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

function formatNumber(n: number, locale: AppLocale): string {
  const intlLocale =
    locale === 'en' ? 'en-US' : locale === 'pt' ? 'pt-BR' : locale === 'it' ? 'it-IT' : 'es-ES';
  return new Intl.NumberFormat(intlLocale).format(Math.max(0, Math.round(n)));
}

function formatNotificationTime(iso: string, locale: AppLocale): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    const intlLocale =
      locale === 'en' ? 'en-US' : locale === 'pt' ? 'pt-BR' : locale === 'it' ? 'it-IT' : 'es-ES';
    return new Intl.DateTimeFormat(intlLocale, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(dt);
  } catch {
    return '';
  }
}

async function compressAvatarImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Invalid file'));
      }
    };
    reader.onerror = () => reject(new Error('Read error'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Image decode error'));
    el.src = dataUrl;
  });

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const side = Math.min(img.width, img.height);
  const sx = Math.max(0, Math.floor((img.width - side) / 2));
  const sy = Math.max(0, Math.floor((img.height - side) / 2));

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

  return canvas.toDataURL('image/jpeg', 0.84);
}

export function AccountModal({
  open,
  onClose,
  currentUser,
  onUserUpdated,
  reportsByDate,
}: AccountModalProps) {
  const { locale } = useI18n();
  const c = COPY[locale] ?? COPY.es;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [displayName, setDisplayName] = useState(currentUser.displayName ?? '');
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [nameSaved, setNameSaved] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Password change state
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [markingNotifs, setMarkingNotifs] = useState(false);

  useEffect(() => {
    if (open) {
      setDisplayName(currentUser.displayName ?? '');
      setProfileError(null);
      setProfileMessage(null);
      setPasswordError(null);
      setPasswordMessage(null);
      setShowPasswordForm(false);
      setCurrentPassword('');
      setNewPassword('');
    }
  }, [open, currentUser.displayName]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const notifications: AccountNotification[] = currentUser.notifications ?? [];
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  // Aggregate lifetime usage totals across all recorded days
  const lifetimeStats = useMemo(() => {
    let appSeconds = 0;
    let translationSeconds = 0;
    let translatedWords = 0;

    for (const rep of Object.values(reportsByDate)) {
      if (!rep) continue;
      appSeconds += Math.max(0, rep.appSeconds || 0);
      const hourlySum = Array.isArray(rep.hourlySeconds)
        ? rep.hourlySeconds.reduce((acc, s) => acc + Math.max(0, s || 0), 0)
        : 0;
      const fallbackActive = Math.max(rep.screenSeconds || 0, rep.micSeconds || 0);
      translationSeconds += hourlySum > 0 ? hourlySum : fallbackActive;
      translatedWords += Math.max(0, rep.translatedWords || 0);
    }

    const totalRingSeconds = Math.max(appSeconds, translationSeconds);
    const translationRatio =
      totalRingSeconds > 0 ? Math.min(1, translationSeconds / totalRingSeconds) : 0;

    return {
      appSeconds,
      translationSeconds,
      translatedWords,
      totalRingSeconds,
      translationRatio,
    };
  }, [reportsByDate]);

  if (!open) return null;

  const radius = 78;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;
  const translationArcLength =
    lifetimeStats.totalRingSeconds > 0 ? lifetimeStats.translationRatio * circumference : 0;

  const getEngineName = (engineId: string) =>
    ENGINE_DISPLAY_NAMES[engineId]?.[locale] ??
    ENGINE_DISPLAY_NAMES[engineId]?.es ??
    engineId;

  const handlePhotoSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setProfileError(null);
    setProfileMessage(null);
    setSavingPhoto(true);
    try {
      const compressed = await compressAvatarImage(file);
      const res = await authFetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatarDataUrl: compressed }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: AppUser;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setProfileError(data.error || c.photoError);
        return;
      }
      onUserUpdated(data.user);
      setProfileMessage(c.photoUpdated);
    } catch {
      setProfileError(c.photoError);
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    setProfileError(null);
    setProfileMessage(null);
    setSavingPhoto(true);
    try {
      const res = await authFetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatarDataUrl: '' }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: AppUser;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setProfileError(data.error || c.photoError);
        return;
      }
      onUserUpdated(data.user);
      setProfileMessage(c.photoUpdated);
    } catch {
      setProfileError(c.photoError);
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileMessage(null);
    setSavingName(true);
    try {
      const res = await authFetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: displayName.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: AppUser;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setProfileError(data.error || 'No se pudo actualizar el nombre.');
        return;
      }
      onUserUpdated(data.user);
      setNameSaved(true);
      setTimeout(() => setNameSaved(false), 1800);
    } catch {
      setProfileError('Error de conexión al guardar el nombre.');
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordMessage(null);
    setSavingPassword(true);
    try {
      const res = await authFetch('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: AppUser;
        error?: string;
      };
      if (!res.ok) {
        setPasswordError(data.error || 'No se pudo cambiar la contraseña.');
        return;
      }
      if (data.user) onUserUpdated(data.user);
      setCurrentPassword('');
      setNewPassword('');
      setShowPasswordForm(false);
      setPasswordMessage(c.passwordUpdated);
    } catch {
      setPasswordError('Error de conexión al cambiar la contraseña.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleMarkNotifications = async (clearAll: boolean) => {
    setMarkingNotifs(true);
    try {
      const res = await authFetch('/api/auth/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearAll }),
      });
      const data = (await res.json().catch(() => ({}))) as { user?: AppUser };
      if (res.ok && data.user) {
        onUserUpdated(data.user);
      }
    } finally {
      setMarkingNotifs(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-bg)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--app-border)] px-5 py-3.5">
          <h2
            id="account-modal-title"
            className="font-display text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50"
          >
            {c.modalTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={c.close}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-[var(--app-surface)] hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-6">
          {/* 1. Centered Profile Photo & Username */}
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              <UserAvatar
                username={currentUser.username}
                displayName={currentUser.displayName}
                avatarDataUrl={currentUser.avatarDataUrl}
                size="xl"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={savingPhoto}
                title={c.changePhoto}
                aria-label={c.changePhoto}
                className="absolute bottom-0 right-0 inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-[var(--app-bg)] bg-blue-700 text-white shadow-sm transition-colors hover:bg-blue-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {savingPhoto ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handlePhotoSelected(e)}
                className="hidden"
              />
            </div>

            <div className="mt-3">
              <p className="font-display text-lg font-semibold tracking-[0.04em] text-zinc-950 dark:text-white">
                {currentUser.username}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {currentUser.role === 'admin' ? c.adminRole : c.userRole}
              </p>
            </div>

            <div className="mt-2.5 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={savingPhoto}
                className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-[var(--app-border-strong)] hover:text-zinc-950 disabled:opacity-60 dark:text-zinc-200 dark:hover:text-white"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{c.changePhoto}</span>
              </button>

              {currentUser.avatarDataUrl && (
                <button
                  type="button"
                  onClick={() => void handleRemovePhoto()}
                  disabled={savingPhoto}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-1 text-xs font-medium text-zinc-500 transition-colors hover:border-red-300 hover:text-red-700 disabled:opacity-60 dark:text-zinc-400 dark:hover:border-red-800 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{c.removePhoto}</span>
                </button>
              )}
            </div>

            {profileMessage && (
              <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {profileMessage}
              </p>
            )}
            {profileError && (
              <p role="alert" className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
                {profileError}
              </p>
            )}
          </div>

          {/* 2. Engine-Change Notifications from Admin */}
          {notifications.length > 0 && (
            <section
              aria-label={c.notificationsTitle}
              className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4"
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <h3 className="text-xs font-semibold uppercase tracking-[0.05em] text-zinc-700 dark:text-zinc-300">
                    {c.notificationsTitle}
                    {unreadCount > 0 && (
                      <span className="ml-1.5 font-mono text-blue-700 dark:text-blue-400">
                        ({unreadCount})
                      </span>
                    )}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleMarkNotifications(false)}
                      disabled={markingNotifs}
                      className="text-xs font-medium text-blue-700 hover:underline disabled:opacity-50 dark:text-blue-400"
                    >
                      {c.markRead}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleMarkNotifications(true)}
                    disabled={markingNotifs}
                    className="text-xs font-medium text-zinc-400 hover:text-zinc-700 disabled:opacity-50 dark:text-zinc-500 dark:hover:text-zinc-200"
                  >
                    {c.clearAll}
                  </button>
                </div>
              </div>

              <ul className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {notifications.map((notif) => {
                  const renderBody = () => {
                    if (notif.kind === 'asr_changed' || notif.kind === 'translation_changed') {
                      const canRevealEngine =
                        currentUser.role === 'admin' ||
                        (notif.kind === 'asr_changed'
                          ? currentUser.canChangeAsrEngine
                          : currentUser.canChangeTranslationEngine);
                      if (!canRevealEngine || !notif.engineId) {
                        return notif.kind === 'asr_changed'
                          ? c.asrChangedGeneric
                          : c.translationChangedGeneric;
                      }
                      return (
                        <>
                          {notif.kind === 'asr_changed' ? c.asrChanged : c.translationChanged}{' '}
                          <strong className="font-semibold text-zinc-950 dark:text-white">
                            {getEngineName(notif.engineId)}
                          </strong>
                          .
                        </>
                      );
                    }
                    if (
                      notif.kind === 'permission_practice' ||
                      notif.kind === 'permission_asr_engine' ||
                      notif.kind === 'permission_translation_engine' ||
                      notif.kind === 'permission_original_translation'
                    ) {
                      const permName =
                        notif.kind === 'permission_practice'
                          ? c.permPracticeName
                          : notif.kind === 'permission_asr_engine'
                            ? c.permAsrName
                            : notif.kind === 'permission_translation_engine'
                              ? c.permTranslationName
                              : c.permOrigTransName;
                      return (
                        <>
                          {notif.enabled ? c.permGrantedPrefix : c.permRevokedPrefix}{' '}
                          <strong className="font-semibold text-zinc-950 dark:text-white">
                            {permName}
                          </strong>
                          .
                        </>
                      );
                    }
                    if (notif.kind === 'password_updated') {
                      return c.adminPasswordUpdated;
                    }
                    if (notif.kind === 'account_status_changed') {
                      return notif.enabled ? c.accountReactivated : c.accountPaused;
                    }
                    return c.profileUpdatedByAdmin;
                  };

                  return (
                    <li
                      key={notif.id}
                      className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs ${
                        !notif.read
                          ? 'border-blue-200/90 bg-blue-50/70 text-zinc-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-zinc-100'
                          : 'border-[var(--app-border)] bg-[var(--app-bg)] text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          !notif.read ? 'bg-blue-600 dark:bg-blue-400' : 'bg-zinc-300 dark:bg-zinc-600'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="leading-snug">{renderBody()}</p>
                        <p className="mt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500">
                          {c.byAdmin} {notif.updatedBy}
                          {notif.createdAt
                            ? ` · ${formatNotificationTime(notif.createdAt, locale)}`
                            : ''}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* 3. Account Info: Name & Password */}
          <section className="space-y-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
            {/* Name Field */}
            <form onSubmit={(e) => void handleSaveName(e)} className="space-y-1.5">
              <label
                htmlFor="account-display-name"
                className="block text-xs font-medium text-zinc-500 dark:text-zinc-400"
              >
                {c.nameLabel}
              </label>
              <div className="flex gap-2">
                <input
                  id="account-display-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={c.namePlaceholder}
                  maxLength={60}
                  className="min-h-[36px] flex-1 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={savingName}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  {savingName ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : nameSaved ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : null}
                  <span>{nameSaved ? c.saved : c.save}</span>
                </button>
              </div>
            </form>

            {/* Password Row */}
            <div className="border-t border-[var(--app-border)] pt-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="block text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    {c.passwordLabel}
                  </span>
                  <span className="mt-0.5 block font-mono text-sm tracking-[0.2em] text-zinc-800 dark:text-zinc-200">
                    ••••••••••••
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowPasswordForm((prev) => !prev);
                    setPasswordError(null);
                    setPasswordMessage(null);
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 text-xs font-medium text-zinc-700 transition-colors hover:border-[var(--app-border-strong)] hover:text-zinc-950 dark:text-zinc-200 dark:hover:text-white"
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{showPasswordForm ? c.cancel : c.changePassword}</span>
                </button>
              </div>

              {passwordMessage && (
                <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {passwordMessage}
                </p>
              )}

              {showPasswordForm && (
                <form
                  onSubmit={(e) => void handleChangePassword(e)}
                  className="mt-3 space-y-2.5 border-t border-[var(--app-border)] pt-3"
                >
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder={c.currentPassword}
                    autoComplete="current-password"
                    required
                    className="min-h-[36px] w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-white"
                  />
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={c.newPassword}
                    autoComplete="new-password"
                    minLength={6}
                    maxLength={128}
                    required
                    className="min-h-[36px] w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-white"
                  />
                  {passwordError && (
                    <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                      {passwordError}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    {savingPassword && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    <span>{c.updatePassword}</span>
                  </button>
                </form>
              )}
            </div>
          </section>

          {/* 4. Single Usage Donut Report */}
          <section
            aria-label={c.usageTitle}
            className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5"
          >
            <h3 className="text-center font-display text-xs font-semibold uppercase tracking-[0.06em] text-zinc-500 dark:text-zinc-400">
              {c.appUsageTime}
            </h3>

            <div className="mt-4 flex flex-col items-center">
              <div className="relative h-52 w-52">
                <svg
                  viewBox="0 0 200 200"
                  className="h-full w-full -rotate-90"
                  role="img"
                  aria-label={`${c.appUsageTime}: ${formatDuration(lifetimeStats.appSeconds)}. ${c.translationTime}: ${formatDuration(lifetimeStats.translationSeconds)}. ${c.wordsTranslatedSoFar}: ${formatNumber(lifetimeStats.translatedWords, locale)}.`}
                >
                  {/* Base track / Total App Usage Time ring */}
                  <circle
                    cx="100"
                    cy="100"
                    r={radius}
                    fill="none"
                    stroke={lifetimeStats.totalRingSeconds > 0 ? '#2563EB' : 'currentColor'}
                    strokeOpacity={lifetimeStats.totalRingSeconds > 0 ? 0.25 : 0.14}
                    strokeWidth={strokeWidth}
                    className="text-zinc-400 dark:text-zinc-600"
                  />
                  {/* App usage ring */}
                  {lifetimeStats.totalRingSeconds > 0 && (
                    <circle
                      cx="100"
                      cy="100"
                      r={radius}
                      fill="none"
                      stroke="#2563EB"
                      strokeWidth={strokeWidth}
                      strokeDasharray={`${circumference} ${circumference}`}
                    />
                  )}
                  {/* Translation active time filling the donut */}
                  {translationArcLength > 0 && (
                    <circle
                      cx="100"
                      cy="100"
                      r={radius}
                      fill="none"
                      stroke="#10B981"
                      strokeWidth={strokeWidth}
                      strokeLinecap={lifetimeStats.translationRatio < 0.98 ? 'round' : 'butt'}
                      strokeDasharray={`${translationArcLength} ${circumference}`}
                      className="transition-all duration-500"
                    />
                  )}
                </svg>

                {/* Exact Center of the Donut: Words Translated So Far */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                  <span className="font-mono text-2xl font-bold tabular-nums leading-none text-zinc-950 dark:text-white">
                    {formatNumber(lifetimeStats.translatedWords, locale)}
                  </span>
                  <span className="mt-1.5 text-[11px] font-medium leading-tight text-zinc-500 dark:text-zinc-400">
                    {c.wordsTranslatedSoFar}
                  </span>
                </div>
              </div>

              {/* Clean 2-Item Donut Legend */}
              <div className="mt-4 grid w-full grid-cols-2 gap-3">
                <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2.5 text-center">
                  <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <span className="h-2.5 w-2.5 rounded-full bg-blue-600" aria-hidden="true" />
                    <span className="truncate">{c.appUsageTime}</span>
                  </div>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-zinc-950 dark:text-white">
                    {formatDuration(lifetimeStats.appSeconds)}
                  </p>
                </div>

                <div className="rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2.5 text-center">
                  <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
                    <span className="truncate">{c.translationTime}</span>
                  </div>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-zinc-950 dark:text-white">
                    {formatDuration(lifetimeStats.translationSeconds)}
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
