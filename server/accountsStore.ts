import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AdminUserSummary,
  AppUser,
  DailyUsageReport,
  UserRole,
} from '../src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '..', '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'accounts-store.json');

export interface StoredAccountRecord {
  id: string;
  username: string;
  role: UserRole;
  canUsePractice: boolean;
  canChangeAsrEngine: boolean;
  active: boolean;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

interface AccountsStoreFile {
  version: 1;
  accounts: Record<string, StoredAccountRecord>;
  usageByAccount: Record<string, Record<string, DailyUsageReport>>;
}

const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{2,32}$/;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

// Ephemeral in-memory signing key fallback if SESSION_SECRET is unset
const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const revokedTokenIds = new Set<string>();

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
        active: true,
        passwordHash: '',
        createdAt: now,
        updatedAt: now,
      },
    },
    usageByAccount: {},
  };
}

function loadStoreFromDisk(): AccountsStoreFile {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AccountsStoreFile>;
      if (parsed && typeof parsed === 'object' && parsed.accounts && typeof parsed.accounts === 'object') {
        const store: AccountsStoreFile = {
          version: 1,
          accounts: parsed.accounts,
          usageByAccount: parsed.usageByAccount && typeof parsed.usageByAccount === 'object'
            ? parsed.usageByAccount
            : {},
        };
        // Ensure admin & seeded MARCO exist
        const adminUsername = getConfiguredAdminUsername();
        const adminId = normalizeAccountId(adminUsername);
        const now = new Date().toISOString();
        if (!store.accounts[adminId]) {
          store.accounts[adminId] = {
            id: adminId,
            username: adminUsername,
            role: 'admin',
            canUsePractice: true,
            canChangeAsrEngine: true,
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

export function toPublicUser(account: StoredAccountRecord): AppUser {
  return {
    id: account.id,
    username: account.username,
    role: account.role,
    canUsePractice: account.role === 'admin' ? true : Boolean(account.canUsePractice),
    canChangeAsrEngine: account.role === 'admin' ? true : Boolean(account.canChangeAsrEngine),
    active: Boolean(account.active),
    hasPassword:
      account.role === 'admin'
        ? Boolean(getConfiguredAdminPassword() || account.passwordHash)
        : Boolean(account.passwordHash),
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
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

export function issueSessionToken(account: StoredAccountRecord): string {
  const payload = {
    sub: account.id,
    jti: crypto.randomBytes(12).toString('hex'),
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
      jti?: string;
    };
    if (parsed.jti) {
      revokedTokenIds.add(parsed.jti);
    }
  } catch {
    // Ignore malformed token
  }
}

export function verifySessionToken(token: string | null | undefined): AppUser | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');

  if (!timingSafeCompareStrings(providedSig, expectedSig)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      sub?: string;
      jti?: string;
      exp?: number;
    };
    if (!payload.sub || !payload.jti || !payload.exp) return null;
    if (Date.now() > payload.exp) return null;
    if (revokedTokenIds.has(payload.jti)) return null;

    const account = storeState.accounts[payload.sub];
    if (!account || !account.active) return null;
    return toPublicUser(account);
  } catch {
    return null;
  }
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
    active?: boolean;
    password?: string;
  }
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
  }

  if (account.role !== 'admin') {
    if (typeof updates.canUsePractice === 'boolean') {
      account.canUsePractice = updates.canUsePractice;
    }
    if (typeof updates.canChangeAsrEngine === 'boolean') {
      account.canChangeAsrEngine = updates.canChangeAsrEngine;
    }
    if (typeof updates.active === 'boolean') {
      account.active = updates.active;
    }
  }

  account.updatedAt = new Date().toISOString();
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
        role,
        canUsePractice: role === 'admin' ? true : Boolean(acc.canUsePractice),
        canChangeAsrEngine: role === 'admin' ? true : Boolean(acc.canChangeAsrEngine),
        active: role === 'admin' ? true : acc.active !== false,
        passwordHash:
          typeof acc.passwordHash === 'string' && acc.passwordHash.startsWith('scrypt:')
            ? acc.passwordHash
            : existing?.passwordHash ?? '',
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
