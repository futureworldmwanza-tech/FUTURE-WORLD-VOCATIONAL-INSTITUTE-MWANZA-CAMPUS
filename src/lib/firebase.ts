import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
  type Auth,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer, type Firestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app: FirebaseApp = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];

function initPrimaryAuth(targetApp: FirebaseApp): Auth {
  try {
    return initializeAuth(targetApp, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(targetApp);
  }
}

export const db: Firestore = getFirestore(app);
export const auth: Auth = initPrimaryAuth(app);

/**
 * Secondary Auth instance so an Admin can create new Email/Password staff accounts
 * without signing out of their own Admin session.
 */
export function getSecondaryAuth(): Auth {
  const existing = getApps().find((a) => a.name === 'staff-provisioning');
  const secApp = existing ?? initializeApp(firebaseConfig, 'staff-provisioning');
  try {
    return initializeAuth(secApp, {
      persistence: inMemoryPersistence,
    });
  } catch {
    return getAuth(secApp);
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;

let cachedAuthorizedHostPromise: Promise<boolean> | null = null;

export function isBuiltinFirebaseHost(hostname?: string): boolean {
  const host = (hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '')).toLowerCase();
  if (!host) return false;
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app') ||
    host.endsWith('.firebaseapp.com') ||
    host.endsWith('.web.app')
  );
}

/**
 * Checks window.location.hostname against Firebase Auth's live authorizedDomains list
 * for the configured Firebase project so popup auth is only shown on authorized hosts.
 */
export function checkFirebaseAuthorizedHost(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  const currentHost = window.location.hostname.toLowerCase();
  if (!currentHost) return Promise.resolve(false);

  if (cachedAuthorizedHostPromise) return cachedAuthorizedHostPromise;

  cachedAuthorizedHostPromise = (async () => {
    try {
      if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
        cachedAuthorizedHostPromise = null;
        return isBuiltinFirebaseHost(currentHost);
      }
      const res = await fetch(
        `https://identitytoolkit.googleapis.com/v1/projects?key=${encodeURIComponent(firebaseConfig.apiKey)}`
      );
      if (!res.ok) {
        cachedAuthorizedHostPromise = null;
        return isBuiltinFirebaseHost(currentHost);
      }
      const data = (await res.json()) as { authorizedDomains?: unknown };
      if (Array.isArray(data.authorizedDomains)) {
        return data.authorizedDomains.some((domain) => {
          if (typeof domain !== 'string') return false;
          const normalized = domain.trim().toLowerCase();
          return (
            currentHost === normalized ||
            currentHost.endsWith(`.${normalized}`)
          );
        });
      }
      return isBuiltinFirebaseHost(currentHost);
    } catch {
      cachedAuthorizedHostPromise = null;
      return isBuiltinFirebaseHost(currentHost);
    }
  })();

  return cachedAuthorizedHostPromise;
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'system_settings', 'bootstrap'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: client appears offline.');
      return false;
    }
    // Permission error when signed out is expected; server connection itself succeeded.
    return true;
  }
}
