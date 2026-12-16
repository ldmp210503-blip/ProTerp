import fs from 'fs';
import path from 'path';
import type { AppUser, GlossaryStatus, GlossaryTerm } from '../src/types.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const GLOSSARY_FILE = path.join(DATA_DIR, 'glossary.json');

interface GlossaryStoreData {
  version: 1;
  terms: GlossaryTerm[];
}

const DEFAULT_SHARED_TERMS: Omit<GlossaryTerm, 'createdAt' | 'approvedAt'>[] = [
  {
    id: 'starter-1',
    term: 'Kubernetes',
    translation: '',
    keepOriginal: true,
    notes: 'Mantener nombre técnico sin traducir',
    enabled: true,
    status: 'approved',
    createdBy: 'LUCAS',
    approvedBy: 'LUCAS',
  },
  {
    id: 'starter-2',
    term: 'Stakeholder',
    translation: 'Parte interesada',
    keepOriginal: false,
    notes: 'Reuniones de producto y negocio',
    enabled: true,
    status: 'approved',
    createdBy: 'LUCAS',
    approvedBy: 'LUCAS',
  },
  {
    id: 'starter-3',
    term: 'Pull Request',
    translation: '',
    keepOriginal: true,
    notes: 'Flujo de desarrollo de software',
    enabled: true,
    status: 'approved',
    createdBy: 'LUCAS',
    approvedBy: 'LUCAS',
  },
];

let glossaryCache: GlossaryStoreData | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function sanitizeTermRecord(raw: unknown): GlossaryTerm | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<GlossaryTerm>;
  const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
  const term = typeof item.term === 'string' ? item.term.trim().slice(0, 120) : '';
  if (!id || !term) return null;

  const keepOriginal = Boolean(item.keepOriginal);
  const translation = keepOriginal
    ? ''
    : typeof item.translation === 'string'
      ? item.translation.trim().slice(0, 160)
      : '';
  const notes = typeof item.notes === 'string' ? item.notes.trim().slice(0, 240) : '';
  const status: GlossaryStatus = item.status === 'pending' ? 'pending' : 'approved';
  const enabled = item.enabled !== false;
  const now = new Date().toISOString();

  return {
    id,
    term,
    translation,
    keepOriginal,
    notes,
    enabled,
    status,
    createdBy: typeof item.createdBy === 'string' && item.createdBy.trim() ? item.createdBy.trim() : 'LUCAS',
    createdAt: typeof item.createdAt === 'string' && item.createdAt ? item.createdAt : now,
    approvedBy:
      status === 'approved'
        ? typeof item.approvedBy === 'string' && item.approvedBy.trim()
          ? item.approvedBy.trim()
          : 'LUCAS'
        : undefined,
    approvedAt:
      status === 'approved'
        ? typeof item.approvedAt === 'string' && item.approvedAt
          ? item.approvedAt
          : now
        : undefined,
  };
}

function saveGlossaryStore(data: GlossaryStoreData): void {
  ensureDataDir();
  glossaryCache = data;
  const tmpFile = `${GLOSSARY_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, GLOSSARY_FILE);
}

function loadGlossaryStore(): GlossaryStoreData {
  if (glossaryCache) return glossaryCache;

  ensureDataDir();
  if (fs.existsSync(GLOSSARY_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(GLOSSARY_FILE, 'utf8')) as Partial<GlossaryStoreData>;
      const terms = Array.isArray(parsed.terms)
        ? parsed.terms.map(sanitizeTermRecord).filter((t): t is GlossaryTerm => t !== null)
        : [];
      glossaryCache = { version: 1, terms };
      return glossaryCache;
    } catch (err) {
      console.warn('[glossaryStore] failed to parse glossary.json, reinitializing defaults:', err);
    }
  }

  const now = new Date().toISOString();
  const initial: GlossaryStoreData = {
    version: 1,
    terms: DEFAULT_SHARED_TERMS.map((item) => ({
      ...item,
      createdAt: now,
      approvedAt: now,
    })),
  };
  saveGlossaryStore(initial);
  return initial;
}

function sortGlossaryTerms(terms: GlossaryTerm[]): GlossaryTerm[] {
  return [...terms].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'pending' ? -1 : 1;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function listSharedGlossaryForUser(user: AppUser): {
  terms: GlossaryTerm[];
  pendingCount: number;
} {
  const store = loadGlossaryStore();
  const pendingCount = store.terms.filter((t) => t.status === 'pending').length;

  if (user.role === 'admin') {
    return {
      terms: sortGlossaryTerms(store.terms),
      pendingCount,
    };
  }

  const visible = store.terms.filter(
    (t) =>
      t.status === 'approved' ||
      (t.status === 'pending' && t.createdBy.toUpperCase() === user.username.toUpperCase())
  );

  return {
    terms: sortGlossaryTerms(visible),
    pendingCount: visible.filter((t) => t.status === 'pending').length,
  };
}

export function getActiveApprovedGlossary(): GlossaryTerm[] {
  const store = loadGlossaryStore();
  return store.terms.filter((t) => t.status === 'approved' && t.enabled && t.term.trim().length > 0);
}

export function createSharedGlossaryTerm(
  user: AppUser,
  input: {
    term: string;
    translation?: string;
    keepOriginal?: boolean;
    notes?: string;
  }
): { ok: true; term: GlossaryTerm } | { ok: false; status: number; error: string } {
  const store = loadGlossaryStore();
  const cleanTerm = input.term.trim().slice(0, 120);
  const keepOriginal = Boolean(input.keepOriginal);
  const cleanTranslation = keepOriginal ? '' : (input.translation ?? '').trim().slice(0, 160);
  const cleanNotes = (input.notes ?? '').trim().slice(0, 240);

  if (!cleanTerm) {
    return { ok: false, status: 400, error: 'Escribe el término técnico o nombre propio.' };
  }
  if (!keepOriginal && !cleanTranslation) {
    return {
      ok: false,
      status: 400,
      error: 'Indica la equivalencia deseada o marca «Mantener sin traducir».',
    };
  }

  const duplicate = store.terms.find(
    (t) => t.term.trim().toLowerCase() === cleanTerm.toLowerCase()
  );
  if (duplicate) {
    return {
      ok: false,
      status: 409,
      error:
        duplicate.status === 'pending'
          ? `El término «${cleanTerm}» ya fue propuesto y está pendiente de aprobación.`
          : `El término «${cleanTerm}» ya existe en el glosario compartido.`,
    };
  }

  const now = new Date().toISOString();
  const isAdmin = user.role === 'admin';
  const created: GlossaryTerm = {
    id: `term-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    term: cleanTerm,
    translation: cleanTranslation,
    keepOriginal,
    notes: cleanNotes,
    enabled: true,
    status: isAdmin ? 'approved' : 'pending',
    createdBy: user.username,
    createdAt: now,
    approvedBy: isAdmin ? user.username : undefined,
    approvedAt: isAdmin ? now : undefined,
  };

  store.terms.unshift(created);
  saveGlossaryStore(store);
  return { ok: true, term: created };
}

export function approveSharedGlossaryTerm(
  adminUser: AppUser,
  termId: string
): { ok: true; term: GlossaryTerm } | { ok: false; status: number; error: string } {
  const store = loadGlossaryStore();
  const existing = store.terms.find((t) => t.id === termId);
  if (!existing) {
    return { ok: false, status: 404, error: 'Término no encontrado.' };
  }

  const now = new Date().toISOString();
  existing.status = 'approved';
  existing.enabled = true;
  existing.approvedBy = adminUser.username;
  existing.approvedAt = now;

  saveGlossaryStore(store);
  return { ok: true, term: existing };
}

export function updateSharedGlossaryTerm(
  adminUser: AppUser,
  termId: string,
  updates: {
    term?: string;
    translation?: string;
    keepOriginal?: boolean;
    notes?: string;
    enabled?: boolean;
    status?: GlossaryStatus;
  }
): { ok: true; term: GlossaryTerm } | { ok: false; status: number; error: string } {
  const store = loadGlossaryStore();
  const existing = store.terms.find((t) => t.id === termId);
  if (!existing) {
    return { ok: false, status: 404, error: 'Término no encontrado.' };
  }

  const nextTerm =
    typeof updates.term === 'string' ? updates.term.trim().slice(0, 120) : existing.term;
  const nextKeepOriginal =
    typeof updates.keepOriginal === 'boolean' ? updates.keepOriginal : existing.keepOriginal;
  const nextTranslation = nextKeepOriginal
    ? ''
    : typeof updates.translation === 'string'
      ? updates.translation.trim().slice(0, 160)
      : existing.translation;
  const nextNotes =
    typeof updates.notes === 'string' ? updates.notes.trim().slice(0, 240) : existing.notes;

  if (!nextTerm) {
    return { ok: false, status: 400, error: 'El término no puede quedar vacío.' };
  }
  if (!nextKeepOriginal && !nextTranslation) {
    return {
      ok: false,
      status: 400,
      error: 'Indica la equivalencia deseada o marca «Mantener sin traducir».',
    };
  }

  const duplicate = store.terms.find(
    (t) => t.id !== termId && t.term.trim().toLowerCase() === nextTerm.toLowerCase()
  );
  if (duplicate) {
    return { ok: false, status: 409, error: `Ya existe un término con el nombre «${nextTerm}».` };
  }

  existing.term = nextTerm;
  existing.keepOriginal = nextKeepOriginal;
  existing.translation = nextTranslation;
  existing.notes = nextNotes;

  if (typeof updates.enabled === 'boolean') {
    existing.enabled = updates.enabled;
  }
  if (updates.status === 'approved' && existing.status !== 'approved') {
    existing.status = 'approved';
    existing.approvedBy = adminUser.username;
    existing.approvedAt = new Date().toISOString();
  } else if (updates.status === 'pending') {
    existing.status = 'pending';
    existing.approvedBy = undefined;
    existing.approvedAt = undefined;
  }

  saveGlossaryStore(store);
  return { ok: true, term: existing };
}

export function deleteSharedGlossaryTerm(
  user: AppUser,
  termId: string
): { ok: true } | { ok: false; status: number; error: string } {
  const store = loadGlossaryStore();
  const idx = store.terms.findIndex((t) => t.id === termId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Término no encontrado.' };
  }

  const target = store.terms[idx];
  const isOwnerPending =
    target.status === 'pending' &&
    target.createdBy.toUpperCase() === user.username.toUpperCase();

  if (user.role !== 'admin' && !isOwnerPending) {
    return {
      ok: false,
      status: 403,
      error: 'Solo el administrador puede eliminar términos aprobados del glosario compartido.',
    };
  }

  store.terms.splice(idx, 1);
  saveGlossaryStore(store);
  return { ok: true };
}
