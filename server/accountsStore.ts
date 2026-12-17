import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AccountNotification,
  AccountNotificationKind,
  AdminUserSummary,
  AppUser,
  DailyUsageReport,
  GlobalEngineSettings,
  TranscriptionEngine,
  TranslationEngine,
  UserRole,
} from '../src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '..', '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'accounts-store.json');

export interface StoredAccountRecord {
  id: string;
  username: string;
  displayName?: string;
  avatarDataUrl?: string;
  role: UserRole;
  canUsePractice: boolean;
  canChangeAsrEngine: boolean;
  canChangeTranslationEngine: boolean;
  canUseOriginalTranslationMode: boolean;
  active: boolean;
  passwordHash: string;
  activeSessionJti?: string;
  notifications?: AccountNotification[];
  createdAt: string;
  updatedAt: string;
}

interface AccountsStoreFile {
  version: 1;
  accounts: Record<string, StoredAccountRecord>;
  usageByAccount: Record<string, Record<string, DailyUsageReport>>;
  globalEngines?: GlobalEngineSettings;
}

const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{2,32}$/;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const AVATAR_DATA_URL_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR_DATA_URL_LENGTH = 220_000;
const MAX_NOTIFICATIONS_PER_USER = 25;
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

const VALID_NOTIFICATION_KINDS = new Set<AccountNotificationKind>([
  'asr_changed',
  'translation_changed',
  'permission_practice',
  'permission_asr_engine',
  'permission_translation_engine',
  'permission_original_translation',
  'password_updated',
  'account_status_changed',
  'profile_updated',
]);

// Ephemeral in-memory signing key fallback if SESSION_SECRET is unset
const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const revokedTokenIds = new Set<string>();
const replacedTokenIds = new Set<string>();
const MAX_TRACKED_REVOKED_TOKENS = 2000;

function trackTokenInSet(set: Set<string>, jti: string): void {
  if (set.size >= MAX_TRACKED_REVOKED_TOKENS) {
    const oldest = set.values().next().value;
    if (oldest !== undefined) set.delete(oldest);
  }
  set.add(jti);
}

function normalizeAccountId(username: string): string {
  return username.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 48);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Compare against dummy buffer to keep constant-ish timing
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeHourly(arr: unknown): number[] {
  const out = new Array<number>(24).fill(0);
  if (Array.isArray(arr)) {
    for (let i = 0; i < 24; i++) {
      const n = Number(arr[i]);
      out[i] = Number.isFinite(n) && n >= 0 ? Math.min(864000, Math.floor(n)) : 0;
    }
  }
  return out;
}

function sanitizeNonNegInt(value: unknown, max = 100000000): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, Math.floor(n));
}

function sanitizeDailyReport(dateKey: string, input: Partial<DailyUsageReport>): DailyUsageReport {
  return {
    date: dateKey,
    appSeconds: sanitizeNonNegInt(input.appSeconds, 86400 * 31),
    screenSeconds: sanitizeNonNegInt(input.screenSeconds, 86400 * 31),
    micSeconds: sanitizeNonNegInt(input.micSeconds, 86400 * 31),
    translatedWords: sanitizeNonNegInt(input.translatedWords),
    untranslatedWords: sanitizeNonNegInt(input.untranslatedWords),
    segmentsCount: sanitizeNonNegInt(input.segmentsCount),
    screenWords: sanitizeNonNegInt(input.screenWords),
    micWords: sanitizeNonNegInt(input.micWords),
    langWords: {
      en: sanitizeNonNegInt(input.langWords?.en),
      pt: sanitizeNonNegInt(input.langWords?.pt),
      es: sanitizeNonNegInt(input.langWords?.es),
    },
    hourlySeconds: sanitizeHourly(input.hourlySeconds),
    hourlyWords: sanitizeHourly(input.hourlyWords),
  };
}

function getConfiguredAdminUsername(): string {
  const envUser = process.env.ADMIN_USERNAME?.trim();
  if (envUser && USERNAME_PATTERN.test(envUser)) {
    return envUser.toUpperCase();
  }
  return 'LUCAS';
}

function getConfiguredAdminPassword(): string {
  return process.env.ADMIN_PASSWORD?.trim() || '';
}

const VALID_TRANSLATION_ENGINES = new Set<TranslationEngine>([
  'google-translate',
  'google-gtx',
  'gemini-lite',
  'gemini-flash',
  'mymemory',
  'krisp',
]);

const VALID_TRANSCRIPTION_ENGINES = new Set<TranscriptionEngine>([
  'gemini-live-asr',
  'gemini-precision-asr',
  'gemini-live-translate',
  'browser-speech',
]);

function sanitizeGlobalEngines(
  raw: Partial<GlobalEngineSettings> | undefined,
  fallbackAdmin: string
): GlobalEngineSettings {
  const now = new Date().toISOString();
  const translationEngine: TranslationEngine =
    raw?.translationEngine && VALID_TRANSLATION_ENGINES.has(raw.translationEngine)
      ? raw.translationEngine
      : 'google-translate';
  const transcriptionEngine: TranscriptionEngine =
    raw?.transcriptionEngine && VALID_TRANSCRIPTION_ENGINES.has(raw.transcriptionEngine)
      ? raw.transcriptionEngine
      : 'gemini-precision-asr';
  return {
    translationEngine,
    transcriptionEngine,
    updatedAt: typeof raw?.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now,
    updatedBy: typeof raw?.updatedBy === 'string' && raw.updatedBy ? raw.updatedBy : fallbackAdmin,
  };
}

function createInitialStore(): AccountsStoreFile {
  const now = new Date().toISOString();
  const adminUsername = getConfiguredAdminUsername();
  const adminId = normalizeAccountId(adminUsername);

  return {
    version: 1,
    accounts: {
      [adminId]: {
        id: adminId,
        username: adminUsername,
        role: 'admin',
        canUsePractice: true,
        canChangeAsrEngine: true,
        canChangeTranslationEngine: true,
        canUseOriginalTranslationMode: true,
        active: true,
        passwordHash: '',
        createdAt: now,
        updatedAt: now,
      },
      marco: {
        id: 'marco',
        username: 'MARCO',
        role: 'user',
        canUsePractice: false,
        canChangeAsrEngine: false,
        canChangeTranslationEngine: false,
        canUseOriginalTranslationMode: false,
        active: true,
        passwordHash: '',
        createdAt: now,
        updatedAt: now,
      },
    },
    usageByAccount: {},
    globalEngines: sanitizeGlobalEngines(undefined, adminUsername),
  };
}

function loadStoreFromDisk(): AccountsStoreFile {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AccountsStoreFile>;
      if (parsed && typeof parsed === 'object' && parsed.accounts && typeof parsed.accounts === 'object') {
        const adminUsername = getConfiguredAdminUsername();
        const adminId = normalizeAccountId(adminUsername);
        const now = new Date().toISOString();
        // Backfill missing canChangeTranslationEngine on existing persisted accounts
        const normalizedAccounts: Record<string, StoredAccountRecord> = {};
        for (const [id, acc] of Object.entries(parsed.accounts)) {
          if (!acc || typeof acc !== 'object') continue;
          normalizedAccounts[id] = {
            ...acc,
            canUsePractice: acc.role === 'admin' ? true : Boolean(acc.canUsePractice),
            canChangeAsrEngine: acc.role === 'admin' ? true : Boolean(acc.canChangeAsrEngine),
            canChangeTranslationEngine:
              acc.role === 'admin' ? true : Boolean(acc.canChangeTranslationEngine),
            canUseOriginalTranslationMode:
              acc.role === 'admin' ? true : Boolean(acc.canUseOriginalTranslationMode),
          };
        }

        const store: AccountsStoreFile = {
          version: 1,
          accounts: normalizedAccounts,
          usageByAccount: parsed.usageByAccount && typeof parsed.usageByAccount === 'object'
            ? parsed.usageByAccount
            : {},
          globalEngines: sanitizeGlobalEngines(parsed.globalEngines, adminUsername),
        };
        // Ensure admin exists
        if (!store.accounts[adminId]) {
          store.accounts[adminId] = {
            id: adminId,
            username: adminUsername,
            role: 'admin',
            canUsePractice: true,
            canChangeAsrEngine: true,
            canChangeTranslationEngine: true,
            canUseOriginalTranslationMode: true,
            active: true,
            passwordHash: '',
            createdAt: now,
            updatedAt: now,
          };
        }
        return store;
      }
    }
  } catch (err) {
    console.warn('[accountsStore] Failed to load existing store, initializing fresh:', err);
  }
  return createInitialStore();
}

let storeState: AccountsStoreFile = loadStoreFromDisk();

function persistStoreToDisk(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(storeState, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('[accountsStore] Failed to persist accounts store:', err);
  }
}

function sanitizeNotifications(raw: unknown): AccountNotification[] {
  if (!Array.isArray(raw)) return [];
  const clean: AccountNotification[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<AccountNotification>;
    if (!rec.kind || !VALID_NOTIFICATION_KINDS.has(rec.kind)) continue;
    if (typeof rec.id !== 'string' || !rec.id.trim()) continue;
    if (
      (rec.kind === 'asr_changed' || rec.kind === 'translation_changed') &&
      (typeof rec.engineId !== 'string' || !rec.engineId.trim())
    ) {
      continue;
    }
    clean.push({
      id: rec.id.slice(0, 64),
      kind: rec.kind,
      engineId:
        typeof rec.engineId === 'string' && rec.engineId.trim()
          ? rec.engineId.slice(0, 64)
          : undefined,
      enabled: typeof rec.enabled === 'boolean' ? rec.enabled : undefined,
      updatedBy: typeof rec.updatedBy === 'string' ? rec.updatedBy.slice(0, 32) : 'ADMIN',
      createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
      read: Boolean(rec.read),
    });
    if (clean.length >= MAX_NOTIFICATIONS_PER_USER) break;
  }
  return clean;
}

function sanitizeAvatarDataUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > MAX_AVATAR_DATA_URL_LENGTH) return undefined;
  if (!AVATAR_DATA_URL_PATTERN.test(trimmed)) return undefined;
  return trimmed;
}

export function toPublicUser(account: StoredAccountRecord): AppUser {
  const safeAvatar = sanitizeAvatarDataUrl(account.avatarDataUrl);
  const canSeeAsr = account.role === 'admin' || Boolean(account.canChangeAsrEngine);
  const canSeeTranslation = account.role === 'admin' || Boolean(account.canChangeTranslationEngine);
  const notifications = sanitizeNotifications(account.notifications).map((notif) => {
    if (notif.kind === 'asr_changed' && !canSeeAsr) {
      return { ...notif, engineId: undefined };
    }
    if (notif.kind === 'translation_changed' && !canSeeTranslation) {
      return { ...notif, engineId: undefined };
    }
    return notif;
  });
  return {
    id: account.id,
    username: account.username,
    displayName: typeof account.displayName === 'string' ? account.displayName.trim() : '',
    avatarDataUrl: safeAvatar || '',
    role: account.role,
    canUsePractice: account.role === 'admin' ? true : Boolean(account.canUsePractice),
    canChangeAsrEngine: account.role === 'admin' ? true : Boolean(account.canChangeAsrEngine),
    canChangeTranslationEngine:
      account.role === 'admin' ? true : Boolean(account.canChangeTranslationEngine),
    canUseOriginalTranslationMode:
      account.role === 'admin' ? true : Boolean(account.canUseOriginalTranslationMode),
    active: Boolean(account.active),
    hasPassword:
      account.role === 'admin'
        ? Boolean(getConfiguredAdminPassword() || account.passwordHash)
        : Boolean(account.passwordHash),
    notifications,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

export function getGlobalEngineSettings(): GlobalEngineSettings {
  if (!storeState.globalEngines) {
    storeState.globalEngines = sanitizeGlobalEngines(undefined, getConfiguredAdminUsername());
  }
  return { ...storeState.globalEngines };
}

export function updateGlobalEngineSettings(
  updates: {
    translationEngine?: TranslationEngine;
    transcriptionEngine?: TranscriptionEngine;
  },
  updatedBy: string,
  updatedByAccountId?: string
): {
  settings: GlobalEngineSettings;
  notifiedUsers: AppUser[];
  translationChanged: boolean;
  transcriptionChanged: boolean;
} {
  const current = getGlobalEngineSettings();
  const nextTranslation =
    updates.translationEngine && VALID_TRANSLATION_ENGINES.has(updates.translationEngine)
      ? updates.translationEngine
      : current.translationEngine;
  const nextTranscription =
    updates.transcriptionEngine && VALID_TRANSCRIPTION_ENGINES.has(updates.transcriptionEngine)
      ? updates.transcriptionEngine
      : current.transcriptionEngine;

  const translationChanged = nextTranslation !== current.translationEngine;
  const transcriptionChanged = nextTranscription !== current.transcriptionEngine;
  const now = new Date().toISOString();
  const actorName = updatedBy.trim() || getConfiguredAdminUsername();

  const next: GlobalEngineSettings = {
    translationEngine: nextTranslation,
    transcriptionEngine: nextTranscription,
    updatedAt: now,
    updatedBy: actorName,
  };

  storeState.globalEngines = next;

  const notifiedUsers: AppUser[] = [];
  if (translationChanged || transcriptionChanged) {
    for (const acc of Object.values(storeState.accounts)) {
      if (!acc.active) continue;
      if (updatedByAccountId && acc.id === updatedByAccountId) continue;
      const newNotifs: AccountNotification[] = [];
      if (transcriptionChanged) {
        newNotifs.push({
          id: `notif-asr-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
          kind: 'asr_changed',
          engineId: nextTranscription,
          updatedBy: actorName,
          createdAt: now,
          read: false,
        });
      }
      if (translationChanged) {
        newNotifs.push({
          id: `notif-tr-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
          kind: 'translation_changed',
          engineId: nextTranslation,
          updatedBy: actorName,
          createdAt: now,
          read: false,
        });
      }
      const existingNotifs = sanitizeNotifications(acc.notifications);
      acc.notifications = [...newNotifs, ...existingNotifs].slice(0, MAX_NOTIFICATIONS_PER_USER);
      notifiedUsers.push(toPublicUser(acc));
    }
  }

  persistStoreToDisk();
  return {
    settings: { ...next },
    notifiedUsers,
    translationChanged,
    transcriptionChanged,
  };
}

export function updateOwnProfile(
  accountId: string,
  updates: {
    displayName?: string;
    avatarDataUrl?: string;
  }
): { ok: true; user: AppUser } | { ok: false; error: string; status: number } {
  const account = storeState.accounts[accountId];
  if (!account || !account.active) {
    return { ok: false, error: 'Cuenta no encontrada.', status: 404 };
  }

  if (typeof updates.displayName === 'string') {
    const cleanName = updates.displayName.replace(/\s+/g, ' ').trim();
    if (cleanName.length > 60) {
      return {
        ok: false,
        error: 'El nombre no puede superar 60 caracteres.',
        status: 400,
      };
    }
    account.displayName = cleanName;
  }

  if (updates.avatarDataUrl !== undefined) {
    if (typeof updates.avatarDataUrl !== 'string') {
      return { ok: false, error: 'Formato de foto de perfil inválido.', status: 400 };
    }
    const trimmed = updates.avatarDataUrl.trim();
    if (!trimmed) {
      account.avatarDataUrl = '';
    } else {
      if (trimmed.length > MAX_AVATAR_DATA_URL_LENGTH) {
        return {
          ok: false,
          error: 'La imagen es demasiado grande. Intenta con una foto más pequeña.',
          status: 400,
        };
      }
      if (!AVATAR_DATA_URL_PATTERN.test(trimmed)) {
        return {
          ok: false,
          error: 'Solo se admiten imágenes JPG, PNG o WebP para la foto de perfil.',
          status: 400,
        };
      }
      account.avatarDataUrl = trimmed;
    }
  }

  account.updatedAt = new Date().toISOString();
  persistStoreToDisk();
  return { ok: true, user: toPublicUser(account) };
}

export function changeOwnPassword(
  accountId: string,
  currentPassword: string,
  newPassword: string
): { ok: true; user: AppUser } | { ok: false; error: string; status: number } {
  const account = storeState.accounts[accountId];
  if (!account || !account.active) {
    return { ok: false, error: 'Cuenta no encontrada.', status: 404 };
  }

  const envAdminPass = getConfiguredAdminPassword();
  if (account.role === 'admin' && envAdminPass) {
    return {
      ok: false,
      error:
        'La contraseña de administrador está configurada mediante la variable de entorno ADMIN_PASSWORD.',
      status: 400,
    };
  }

  if (!account.passwordHash || !verifyPasswordHash(currentPassword, account.passwordHash)) {
    return { ok: false, error: 'La contraseña actual es incorrecta.', status: 401 };
  }

  const cleanNew = newPassword.trim();
  if (cleanNew.length < 6 || cleanNew.length > 128) {
    return {
      ok: false,
      error: 'La nueva contraseña debe tener entre 6 y 128 caracteres.',
      status: 400,
    };
  }

  account.passwordHash = hashPassword(cleanNew);
  account.updatedAt = new Date().toISOString();
  persistStoreToDisk();
  return { ok: true, user: toPublicUser(account) };
}

export function markUserNotificationsRead(
  accountId: string,
  clearAll = false
): { ok: true; user: AppUser } | { ok: false; error: string; status: number } {
  const account = storeState.accounts[accountId];
  if (!account || !account.active) {
    return { ok: false, error: 'Cuenta no encontrada.', status: 404 };
  }

  if (clearAll) {
    account.notifications = [];
  } else {
    account.notifications = sanitizeNotifications(account.notifications).map((n) => ({
      ...n,
      read: true,
    }));
  }

  persistStoreToDisk();
  return { ok: true, user: toPublicUser(account) };
}

export function getAdminAccount(): StoredAccountRecord {
  const adminUsername = getConfiguredAdminUsername();
  const adminId = normalizeAccountId(adminUsername);
  const existing =
    storeState.accounts[adminId] ??
    Object.values(storeState.accounts).find((a) => a.role === 'admin');
  if (existing) return existing;

  const now = new Date().toISOString();
  const created: StoredAccountRecord = {
    id: adminId,
    username: adminUsername,
    role: 'admin',
    canUsePractice: true,
    canChangeAsrEngine: true,
    canChangeTranslationEngine: true,
    canUseOriginalTranslationMode: true,
    active: true,
    passwordHash: '',
    createdAt: now,
    updatedAt: now,
  };
  storeState.accounts[adminId] = created;
  persistStoreToDisk();
  return created;
}

export function isBootstrapRequired(): boolean {
  const envAdminPass = getConfiguredAdminPassword();
  if (envAdminPass) return false;
  const admin = getAdminAccount();
  return !admin.passwordHash;
}

export function getAuthStatus() {
  const admin = getAdminAccount();
  const marco = storeState.accounts['marco'];
  return {
    bootstrapRequired: isBootstrapRequired(),
    adminUsername: admin.username,
    hasSeededMarco: Boolean(marco),
    marcoNeedsPassword: Boolean(marco && !marco.passwordHash),
  };
}

export function bootstrapFirstRunAccounts(
  adminPassword: string,
  marcoPassword?: string
): { ok: true; user: AppUser } | { ok: false; error: string; status: number } {
  if (!isBootstrapRequired()) {
    return {
      ok: false,
      error: 'La configuración inicial de administrador ya fue completada.',
      status: 409,
    };
  }
  const trimmedAdminPass = adminPassword.trim();
  if (trimmedAdminPass.length < 6 || trimmedAdminPass.length > 128) {
    return {
      ok: false,
      error: 'La contraseña de administrador debe tener entre 6 y 128 caracteres.',
      status: 400,
    };
  }

  const now = new Date().toISOString();
  const admin = getAdminAccount();
  admin.passwordHash = hashPassword(trimmedAdminPass);
  admin.updatedAt = now;

  const trimmedMarcoPass = typeof marcoPassword === 'string' ? marcoPassword.trim() : '';
  if (trimmedMarcoPass) {
    if (trimmedMarcoPass.length < 6 || trimmedMarcoPass.length > 128) {
      return {
        ok: false,
        error: 'La contraseña de MARCO debe tener entre 6 y 128 caracteres.',
        status: 400,
      };
    }
    const marco = storeState.accounts['marco'];
    if (marco) {
      marco.passwordHash = hashPassword(trimmedMarcoPass);
      marco.updatedAt = now;
    }
  }

  persistStoreToDisk();
  return { ok: true, user: toPublicUser(admin) };
}

export type SessionVerificationResult =
  | { ok: true; user: AppUser; jti: string }
  | { ok: false; reason: 'replaced' | 'expired' | 'invalid' };

export function extractSessionTokenJti(token: string | null | undefined): string | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  try {
    const parsed = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      jti?: string;
    };
    return typeof parsed.jti === 'string' && parsed.jti ? parsed.jti : null;
  } catch {
    return null;
  }
}

export function issueSessionToken(account: StoredAccountRecord): string {
  const jti = crypto.randomBytes(16).toString('hex');
  // Single-device enforcement: invalidate any previous active session for this account
  if (account.activeSessionJti && account.activeSessionJti !== jti) {
    trackTokenInSet(revokedTokenIds, account.activeSessionJti);
    trackTokenInSet(replacedTokenIds, account.activeSessionJti);
  }
  account.activeSessionJti = jti;
  persistStoreToDisk();

  const payload = {
    sub: account.id,
    jti,
    iat: Date.now(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function revokeSessionToken(token: string): void {
  const parts = token.split('.');
  if (parts.length !== 2) return;
  try {
    const parsed = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      sub?: string;
      jti?: string;
    };
    if (parsed.jti) {
      trackTokenInSet(revokedTokenIds, parsed.jti);
      if (parsed.sub) {
        const account = storeState.accounts[parsed.sub];
        if (account && account.activeSessionJti === parsed.jti) {
          account.activeSessionJti = undefined;
          persistStoreToDisk();
        }
      }
    }
  } catch {
    // Ignore malformed token
  }
}

export function verifySessionTokenDetailed(
  token: string | null | undefined
): SessionVerificationResult {
  if (!token || typeof token !== 'string') return { ok: false, reason: 'invalid' };
  const parts = token.trim().split('.');
  if (parts.length !== 2) return { ok: false, reason: 'invalid' };
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return { ok: false, reason: 'invalid' };

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');

  if (!timingSafeCompareStrings(providedSig, expectedSig)) {
    return { ok: false, reason: 'invalid' };
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      sub?: string;
      jti?: string;
      exp?: number;
    };
    if (!payload.sub || !payload.jti || !payload.exp) return { ok: false, reason: 'invalid' };
    if (replacedTokenIds.has(payload.jti)) return { ok: false, reason: 'replaced' };
    if (Date.now() > payload.exp) return { ok: false, reason: 'expired' };
    if (revokedTokenIds.has(payload.jti)) return { ok: false, reason: 'invalid' };

    const account = storeState.accounts[payload.sub];
    if (!account || !account.active) return { ok: false, reason: 'invalid' };

    // Single-device enforcement: only the latest issued session jti is valid
    if (account.activeSessionJti && account.activeSessionJti !== payload.jti) {
      return { ok: false, reason: 'replaced' };
    }

    return { ok: true, user: toPublicUser(account), jti: payload.jti };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}

export function verifySessionToken(token: string | null | undefined): AppUser | null {
  const result = verifySessionTokenDetailed(token);
  return result.ok ? result.user : null;
}

export function authenticateUser(
  username: string,
  password: string
): { ok: true; user: AppUser; token: string } | { ok: false; error: string; status: number } {
  const cleanUser = username.trim();
  const cleanPass = password;
  if (!cleanUser || !cleanPass) {
    return { ok: false, error: 'Ingresa tu nombre de usuario y contraseña.', status: 400 };
  }

  const accountId = normalizeAccountId(cleanUser);
  const account =
    storeState.accounts[accountId] ??
    Object.values(storeState.accounts).find(
      (a) => a.username.toLowerCase() === cleanUser.toLowerCase()
    );

  if (!account) {
    return { ok: false, error: 'Usuario o contraseña incorrectos.', status: 401 };
  }

  if (!account.active) {
    return {
      ok: false,
      error: 'Esta cuenta está desactivada. Contacta al administrador.',
      status: 403,
    };
  }

  // Configured ADMIN_PASSWORD env var always overrides claimed fallback hash for primary admin
  const envAdminPass = getConfiguredAdminPassword();
  let validPassword = false;
  if (account.role === 'admin' && envAdminPass) {
    validPassword = timingSafeCompareStrings(cleanPass, envAdminPass);
  } else if (account.passwordHash) {
    validPassword = verifyPasswordHash(cleanPass, account.passwordHash);
  } else {
    return {
      ok: false,
      error:
        account.role === 'admin'
          ? 'Configura primero la contraseña de administrador.'
          : 'Esta cuenta aún no tiene contraseña asignada por el administrador.',
      status: 401,
    };
  }

  if (!validPassword) {
    return { ok: false, error: 'Usuario o contraseña incorrectos.', status: 401 };
  }

  const token = issueSessionToken(account);
  return { ok: true, user: toPublicUser(account), token };
}

export function createManagedUser(input: {
  username: string;
  password: string;
  canUsePractice?: boolean;
  canChangeAsrEngine?: boolean;
  canChangeTranslationEngine?: boolean;
  canUseOriginalTranslationMode?: boolean;
}): { ok: true; user: AppUser } | { ok: false; error: string; status: number } {
  const cleanUsername = input.username.trim().toUpperCase();
  const cleanPassword = input.password.trim();

  if (!USERNAME_PATTERN.test(cleanUsername)) {
    return {
      ok: false,
      error: 'El nombre de usuario debe tener 2–32 caracteres (letras, números, . _ -).',
      status: 400,
    };
  }
  if (cleanPassword.length < 6 || cleanPassword.length > 128) {
    return {
      ok: false,
      error: 'La contraseña debe tener entre 6 y 128 caracteres.',
      status: 400,
    };
  }

  const accountId = normalizeAccountId(cleanUsername);
  if (storeState.accounts[accountId]) {
    return {
      ok: false,
      error: `Ya existe una cuenta con el usuario ${cleanUsername}.`,
      status: 409,
    };
  }

  const now = new Date().toISOString();
  const record: StoredAccountRecord = {
    id: accountId,
    username: cleanUsername,
    role: 'user',
    canUsePractice: Boolean(input.canUsePractice),
    canChangeAsrEngine: Boolean(input.canChangeAsrEngine),
    canChangeTranslationEngine: Boolean(input.canChangeTranslationEngine),
    canUseOriginalTranslationMode: Boolean(input.canUseOriginalTranslationMode),
    active: true,
    passwordHash: hashPassword(cleanPassword),
    createdAt: now,
    updatedAt: now,
  };
  storeState.accounts[accountId] = record;
  persistStoreToDisk();

  return { ok: true, user: toPublicUser(record) };
}

export function updateManagedUser(
  accountId: string,
  updates: {
    canUsePractice?: boolean;
    canChangeAsrEngine?: boolean;
    canChangeTranslationEngine?: boolean;
    canUseOriginalTranslationMode?: boolean;
    active?: boolean;
    password?: string;
  },
  updatedBy?: string
): { ok: true; user: AppUser } | { ok: false; error: string; status: number } {
  const account = storeState.accounts[accountId];
  if (!account) {
    return { ok: false, error: 'Cuenta no encontrada.', status: 404 };
  }

  if (account.role === 'admin' && updates.active === false) {
    return {
      ok: false,
      error: 'No puedes desactivar la cuenta de administrador.',
      status: 400,
    };
  }

  const now = new Date().toISOString();
  const actorName = updatedBy?.trim() || getConfiguredAdminUsername();
  const newNotifs: AccountNotification[] = [];
  const pushNotif = (kind: AccountNotificationKind, enabled?: boolean) => {
    newNotifs.push({
      id: `notif-${kind}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      kind,
      enabled,
      updatedBy: actorName,
      createdAt: now,
      read: false,
    });
  };

  if (typeof updates.password === 'string' && updates.password.trim().length > 0) {
    const cleanPass = updates.password.trim();
    if (cleanPass.length < 6 || cleanPass.length > 128) {
      return {
        ok: false,
        error: 'La contraseña debe tener entre 6 y 128 caracteres.',
        status: 400,
      };
    }
    account.passwordHash = hashPassword(cleanPass);
    if (account.role !== 'admin') {
      pushNotif('password_updated');
    }
  }

  if (account.role !== 'admin') {
    if (
      typeof updates.canUsePractice === 'boolean' &&
      updates.canUsePractice !== account.canUsePractice
    ) {
      account.canUsePractice = updates.canUsePractice;
      pushNotif('permission_practice', account.canUsePractice);
    }
    if (
      typeof updates.canChangeAsrEngine === 'boolean' &&
      updates.canChangeAsrEngine !== account.canChangeAsrEngine
    ) {
      account.canChangeAsrEngine = updates.canChangeAsrEngine;
      pushNotif('permission_asr_engine', account.canChangeAsrEngine);
    }
    if (
      typeof updates.canChangeTranslationEngine === 'boolean' &&
      updates.canChangeTranslationEngine !== account.canChangeTranslationEngine
    ) {
      account.canChangeTranslationEngine = updates.canChangeTranslationEngine;
      pushNotif('permission_translation_engine', account.canChangeTranslationEngine);
    }
    if (
      typeof updates.canUseOriginalTranslationMode === 'boolean' &&
      updates.canUseOriginalTranslationMode !== account.canUseOriginalTranslationMode
    ) {
      account.canUseOriginalTranslationMode = updates.canUseOriginalTranslationMode;
      pushNotif('permission_original_translation', account.canUseOriginalTranslationMode);
    }
    if (typeof updates.active === 'boolean' && updates.active !== account.active) {
      account.active = updates.active;
      pushNotif('account_status_changed', account.active);
    }
  }

  if (newNotifs.length > 0) {
    const existingNotifs = sanitizeNotifications(account.notifications);
    account.notifications = [...newNotifs, ...existingNotifs].slice(0, MAX_NOTIFICATIONS_PER_USER);
  }

  account.updatedAt = now;
  persistStoreToDisk();
  return { ok: true, user: toPublicUser(account) };
}

export function deleteManagedUser(
  accountId: string
): { ok: true } | { ok: false; error: string; status: number } {
  const account = storeState.accounts[accountId];
  if (!account) {
    return { ok: false, error: 'Cuenta no encontrada.', status: 404 };
  }
  if (account.role === 'admin') {
    return {
      ok: false,
      error: 'No se puede eliminar la cuenta de administrador.',
      status: 400,
    };
  }
  delete storeState.accounts[accountId];
  delete storeState.usageByAccount[accountId];
  persistStoreToDisk();
  return { ok: true };
}

export function syncUserDailyUsage(
  accountId: string,
  incomingReport: Partial<DailyUsageReport>
): DailyUsageReport | null {
  const account = storeState.accounts[accountId];
  if (!account) return null;
  const dateKey = typeof incomingReport.date === 'string' ? incomingReport.date.trim() : '';
  if (!DATE_KEY_PATTERN.test(dateKey)) return null;

  const clean = sanitizeDailyReport(dateKey, incomingReport);
  if (!storeState.usageByAccount[accountId]) {
    storeState.usageByAccount[accountId] = {};
  }

  const prev = storeState.usageByAccount[accountId][dateKey];
  if (!prev) {
    storeState.usageByAccount[accountId][dateKey] = clean;
  } else {
    // Merge monotonically so reloads / multiple tabs never regress usage minutes
    const mergedHourlySeconds = new Array<number>(24).fill(0);
    const mergedHourlyWords = new Array<number>(24).fill(0);
    for (let h = 0; h < 24; h++) {
      mergedHourlySeconds[h] = Math.max(prev.hourlySeconds[h] ?? 0, clean.hourlySeconds[h] ?? 0);
      mergedHourlyWords[h] = Math.max(prev.hourlyWords[h] ?? 0, clean.hourlyWords[h] ?? 0);
    }

    storeState.usageByAccount[accountId][dateKey] = {
      date: dateKey,
      appSeconds: Math.max(prev.appSeconds, clean.appSeconds),
      screenSeconds: Math.max(prev.screenSeconds, clean.screenSeconds),
      micSeconds: Math.max(prev.micSeconds, clean.micSeconds),
      translatedWords: Math.max(prev.translatedWords, clean.translatedWords),
      untranslatedWords: Math.max(prev.untranslatedWords, clean.untranslatedWords),
      segmentsCount: Math.max(prev.segmentsCount, clean.segmentsCount),
      screenWords: Math.max(prev.screenWords, clean.screenWords),
      micWords: Math.max(prev.micWords, clean.micWords),
      langWords: {
        en: Math.max(prev.langWords.en, clean.langWords.en),
        pt: Math.max(prev.langWords.pt, clean.langWords.pt),
        es: Math.max(prev.langWords.es, clean.langWords.es),
      },
      hourlySeconds: mergedHourlySeconds,
      hourlyWords: mergedHourlyWords,
    };
  }

  // Keep last 365 days per user
  const keys = Object.keys(storeState.usageByAccount[accountId]).sort();
  if (keys.length > 365) {
    for (const oldKey of keys.slice(0, keys.length - 365)) {
      delete storeState.usageByAccount[accountId][oldKey];
    }
  }

  persistStoreToDisk();
  return storeState.usageByAccount[accountId][dateKey];
}

export function getUserDailyUsage(accountId: string): Record<string, DailyUsageReport> {
  return storeState.usageByAccount[accountId] ?? {};
}

export function resetUserDailyUsage(accountId: string): void {
  storeState.usageByAccount[accountId] = {};
  persistStoreToDisk();
}

export function listAdminUsersWithUsage(): AdminUserSummary[] {
  const accounts = Object.values(storeState.accounts).sort((a, b) => {
    if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
    return a.username.localeCompare(b.username);
  });

  return accounts.map((acc) => ({
    user: toPublicUser(acc),
    dailyReports: storeState.usageByAccount[acc.id] ?? {},
    isOnline: false,
  }));
}

export function exportForCloudSync() {
  return {
    accounts: Object.values(storeState.accounts),
    usageByAccount: storeState.usageByAccount,
  };
}

export function importFromCloudSync(payload: {
  accounts?: StoredAccountRecord[];
  usageByAccount?: Record<string, Record<string, Partial<DailyUsageReport>>>;
}): { importedAccounts: number; importedDays: number } {
  let importedAccounts = 0;
  let importedDays = 0;

  if (Array.isArray(payload.accounts)) {
    for (const acc of payload.accounts) {
      if (!acc || typeof acc.username !== 'string' || !USERNAME_PATTERN.test(acc.username.trim())) {
        continue;
      }
      const id = normalizeAccountId(acc.id || acc.username);
      if (!id) continue;
      const role: UserRole = acc.role === 'admin' ? 'admin' : 'user';
      const existing = storeState.accounts[id];
      const now = new Date().toISOString();
      storeState.accounts[id] = {
        id,
        username: acc.username.trim().toUpperCase(),
        displayName:
          typeof acc.displayName === 'string' && acc.displayName.trim()
            ? acc.displayName.trim().slice(0, 60)
            : existing?.displayName ?? '',
        avatarDataUrl:
          sanitizeAvatarDataUrl(acc.avatarDataUrl) || existing?.avatarDataUrl || '',
        role,
        canUsePractice: role === 'admin' ? true : Boolean(acc.canUsePractice),
        canChangeAsrEngine: role === 'admin' ? true : Boolean(acc.canChangeAsrEngine),
        canChangeTranslationEngine:
          role === 'admin' ? true : Boolean(acc.canChangeTranslationEngine),
        canUseOriginalTranslationMode:
          role === 'admin' ? true : Boolean(acc.canUseOriginalTranslationMode),
        active: role === 'admin' ? true : acc.active !== false,
        passwordHash:
          typeof acc.passwordHash === 'string' && acc.passwordHash.startsWith('scrypt:')
            ? acc.passwordHash
            : existing?.passwordHash ?? '',
        activeSessionJti: existing?.activeSessionJti,
        notifications: existing?.notifications ?? [],
        createdAt: typeof acc.createdAt === 'string' && acc.createdAt ? acc.createdAt : existing?.createdAt ?? now,
        updatedAt: now,
      };
      importedAccounts += 1;
    }
  }

  if (payload.usageByAccount && typeof payload.usageByAccount === 'object') {
    for (const [accountId, daysMap] of Object.entries(payload.usageByAccount)) {
      if (!storeState.accounts[accountId] || !daysMap || typeof daysMap !== 'object') continue;
      for (const [dateKey, report] of Object.entries(daysMap)) {
        if (!DATE_KEY_PATTERN.test(dateKey) || !report) continue;
        if (syncUserDailyUsage(accountId, { ...report, date: dateKey })) {
          importedDays += 1;
        }
      }
    }
  }

  persistStoreToDisk();
  return { importedAccounts, importedDays };
}
