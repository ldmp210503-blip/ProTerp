import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';
import { authFetch } from './authClient';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import type { DailyUsageReport } from '../types';

export interface CloudExportAccount {
  id: string;
  username: string;
  role: 'admin' | 'user';
  canUsePractice: boolean;
  canChangeAsrEngine: boolean;
  canChangeTranslationEngine: boolean;
  canUseOriginalTranslationMode: boolean;
  active: boolean;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export async function signInAdminFirebase(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  const user = credential.user;
  if (!user.emailVerified) {
    await signOut(auth);
    throw new Error('Tu cuenta de Google debe tener el correo verificado.');
  }
  // Ensure admin registry document exists for verified admin
  const adminDocPath = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    if (!snap.exists()) {
      await setDoc(doc(db, 'admins', user.uid), {
        email: (user.email ?? '').slice(0, 160),
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, adminDocPath);
  }
  return user;
}

export async function signOutAdminFirebase(): Promise<void> {
  await signOut(auth);
}

/**
 * Push all managed accounts (with salted hashes only) and per-user daily usage
 * to Firestore under /managedAccounts/{accountId} and /managedAccounts/{accountId}/dailyUsage/{dateKey}.
 */
export async function pushAccountsToFirestore(firebaseUser: User): Promise<{
  syncedAccounts: number;
  syncedDays: number;
}> {
  const exportRes = await authFetch('/api/admin/cloud-export');
  if (!exportRes.ok) {
    const errBody = (await exportRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'No se pudo exportar el estado de cuentas.');
  }
  const payload = (await exportRes.json()) as {
    accounts: CloudExportAccount[];
    usageByAccount: Record<string, Record<string, DailyUsageReport>>;
  };

  let syncedAccounts = 0;
  let syncedDays = 0;

  for (const acc of payload.accounts) {
    const accPath = `managedAccounts/${acc.id}`;
    try {
      const ref = doc(db, 'managedAccounts', acc.id);
      const existing = await getDoc(ref);
      const safeUsername = acc.username.slice(0, 32);
      const safeHash = (acc.passwordHash || '').slice(0, 256);

      if (!existing.exists()) {
        await setDoc(ref, {
          username: safeUsername,
          role: acc.role,
          canUsePractice: Boolean(acc.canUsePractice),
          canChangeAsrEngine: Boolean(acc.canChangeAsrEngine),
          canChangeTranslationEngine: Boolean(acc.canChangeTranslationEngine),
          canUseOriginalTranslationMode: Boolean(acc.canUseOriginalTranslationMode),
          active: Boolean(acc.active),
          passwordHash: safeHash,
          ownerUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const existingData = existing.data();
        await setDoc(ref, {
          username: safeUsername,
          role: acc.role,
          canUsePractice: Boolean(acc.canUsePractice),
          canChangeAsrEngine: Boolean(acc.canChangeAsrEngine),
          canChangeTranslationEngine: Boolean(acc.canChangeTranslationEngine),
          canUseOriginalTranslationMode: Boolean(acc.canUseOriginalTranslationMode),
          active: Boolean(acc.active),
          passwordHash: safeHash,
          ownerUid: firebaseUser.uid,
          createdAt: existingData.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      syncedAccounts += 1;

      const userDays = payload.usageByAccount[acc.id] ?? {};
      const dateKeys = Object.keys(userDays).sort().slice(-60);
      if (dateKeys.length > 0) {
        const batch = writeBatch(db);
        for (const dateKey of dateKeys) {
          const r = userDays[dateKey];
          if (!r) continue;
          const usageRef = doc(db, 'managedAccounts', acc.id, 'dailyUsage', dateKey);
          batch.set(usageRef, {
            accountId: acc.id.slice(0, 64),
            username: safeUsername,
            date: dateKey,
            appSeconds: Math.max(0, Math.floor(r.appSeconds || 0)),
            screenSeconds: Math.max(0, Math.floor(r.screenSeconds || 0)),
            micSeconds: Math.max(0, Math.floor(r.micSeconds || 0)),
            translatedWords: Math.max(0, Math.floor(r.translatedWords || 0)),
            untranslatedWords: Math.max(0, Math.floor(r.untranslatedWords || 0)),
            segmentsCount: Math.max(0, Math.floor(r.segmentsCount || 0)),
            screenWords: Math.max(0, Math.floor(r.screenWords || 0)),
            micWords: Math.max(0, Math.floor(r.micWords || 0)),
            langEn: Math.max(0, Math.floor(r.langWords?.en || 0)),
            langPt: Math.max(0, Math.floor(r.langWords?.pt || 0)),
            langEs: Math.max(0, Math.floor(r.langWords?.es || 0)),
            ownerUid: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          });
          syncedDays += 1;
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, accPath);
    }
  }

  return { syncedAccounts, syncedDays };
}

/**
 * Pull managed accounts and daily usage records from Firestore and merge them
 * into the server's active accounts store.
 */
export async function pullAccountsFromFirestore(firebaseUser: User): Promise<{
  importedAccounts: number;
  importedDays: number;
}> {
  const accountsPath = 'managedAccounts';
  const accounts: CloudExportAccount[] = [];
  const usageByAccount: Record<string, Record<string, Partial<DailyUsageReport>>> = {};

  try {
    const accountsQuery = query(
      collection(db, accountsPath),
      where('ownerUid', '==', firebaseUser.uid),
      limit(100)
    );
    const snap = await getDocs(accountsQuery);

    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      accounts.push({
        id: docSnap.id,
        username: String(data.username || ''),
        role: data.role === 'admin' ? 'admin' : 'user',
        canUsePractice: Boolean(data.canUsePractice),
        canChangeAsrEngine: Boolean(data.canChangeAsrEngine),
        canChangeTranslationEngine: Boolean(data.canChangeTranslationEngine),
        canUseOriginalTranslationMode: Boolean(data.canUseOriginalTranslationMode),
        active: data.active !== false,
        passwordHash: String(data.passwordHash || ''),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      const usagePath = `managedAccounts/${docSnap.id}/dailyUsage`;
      try {
        const usageQuery = query(
          collection(db, 'managedAccounts', docSnap.id, 'dailyUsage'),
          where('ownerUid', '==', firebaseUser.uid),
          limit(90)
        );
        const usageSnap = await getDocs(usageQuery);
        usageByAccount[docSnap.id] = {};
        for (const uDoc of usageSnap.docs) {
          const u = uDoc.data();
          usageByAccount[docSnap.id][uDoc.id] = {
            date: String(u.date || uDoc.id),
            appSeconds: Number(u.appSeconds) || 0,
            screenSeconds: Number(u.screenSeconds) || 0,
            micSeconds: Number(u.micSeconds) || 0,
            translatedWords: Number(u.translatedWords) || 0,
            untranslatedWords: Number(u.untranslatedWords) || 0,
            segmentsCount: Number(u.segmentsCount) || 0,
            screenWords: Number(u.screenWords) || 0,
            micWords: Number(u.micWords) || 0,
            langWords: {
              en: Number(u.langEn) || 0,
              pt: Number(u.langPt) || 0,
              es: Number(u.langEs) || 0,
            },
          };
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, usagePath);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, accountsPath);
  }

  const importRes = await authFetch('/api/admin/cloud-import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accounts, usageByAccount }),
  });

  if (!importRes.ok) {
    const errBody = (await importRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'No se pudieron importar los datos desde Firebase.');
  }

  return (await importRes.json()) as { importedAccounts: number; importedDays: number };
}
