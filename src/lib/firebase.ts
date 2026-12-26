import { initializeApp, type FirebaseApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { OperationType } from '../types/journal';

let app: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let providerInstance: GoogleAuthProvider | null = null;
let initErrorMessage: string | null = null;

try {
  if (!firebaseConfig || !firebaseConfig.projectId || !firebaseConfig.apiKey) {
    throw new Error('Konfigurasi Firebase (firebase-applet-config.json) tidak lengkap.');
  }
  app = initializeApp(firebaseConfig);
  dbInstance = firebaseConfig.firestoreDatabaseId
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
  authInstance = getAuth(app);
  providerInstance = new GoogleAuthProvider();
  providerInstance.setCustomParameters({ prompt: 'select_account' });
} catch (error) {
  initErrorMessage =
    error instanceof Error ? error.message : 'Gagal menginisialisasi layanan Firebase.';
  console.error('Firebase initialization error:', error);
}

export const db = dbInstance;
export const auth = authInstance;
export const googleProvider = providerInstance;
export const firebaseInitError = initErrorMessage;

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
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

export function isQuotaExceededError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes('Quota exceeded') || message.includes('RESOURCE_EXHAUSTED');
}

export function getFirebaseUpgradeLink(): string {
  return `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
}

let connectionTested = false;

export interface AuthErrorDetails {
  code: string;
  message: string;
  summary: string;
}

const AUTH_ERROR_SUMMARIES: Record<string, string> = {
  'auth/popup-blocked': 'Popup login diblokir oleh browser.',
  'auth/popup-closed-by-user': 'Jendela popup login ditutup sebelum proses selesai.',
  'auth/cancelled-popup-request':
    'Permintaan popup sebelumnya dibatalkan karena ada permintaan login lain.',
  'auth/unauthorized-domain':
    'Domain aplikasi ini belum diizinkan di Authorized Domains Firebase Authentication.',
  'auth/operation-not-allowed':
    'Metode login Google belum diaktifkan di Firebase Authentication.',
  'auth/operation-not-supported-in-this-environment':
    'Lingkungan browser atau iframe ini tidak mendukung popup login.',
  'auth/network-request-failed':
    'Koneksi jaringan gagal saat menghubungi layanan Firebase Authentication.',
  'auth/invalid-api-key': 'API key Firebase tidak valid.',
  'auth/user-disabled': 'Akun ini telah dinonaktifkan di Firebase Authentication.',
  'auth/web-storage-unsupported':
    'Penyimpanan browser (cookie/storage) diblokir sehingga sesi login tidak dapat disimpan.',
  'auth/internal-error': 'Terjadi kesalahan internal pada layanan Firebase Authentication.',
};

const NON_REDIRECT_AUTH_CODES = new Set([
  'auth/unauthorized-domain',
  'auth/operation-not-allowed',
  'auth/invalid-api-key',
  'auth/app-not-authorized',
  'auth/user-disabled',
  'auth/network-request-failed',
  'auth/internal-error',
]);

export function isInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function extractFirebaseAuthError(error: unknown): AuthErrorDetails {
  const errObj = error as { code?: unknown; message?: unknown } | null;
  const code = typeof errObj?.code === 'string' && errObj.code ? errObj.code : 'auth/unknown';
  const rawMessage =
    typeof errObj?.message === 'string' && errObj.message
      ? errObj.message
      : error instanceof Error
        ? error.message
        : String(error);
  const summary =
    AUTH_ERROR_SUMMARIES[code] ?? 'Gagal masuk dengan akun Google karena error autentikasi.';
  return { code, message: rawMessage, summary };
}

export function shouldFallbackToRedirect(code: string): boolean {
  if (
    code === 'auth/popup-blocked' ||
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/operation-not-supported-in-this-environment'
  ) {
    return true;
  }
  if (NON_REDIRECT_AUTH_CODES.has(code)) {
    return false;
  }
  return isInIframe();
}

export async function testConnection(): Promise<void> {
  if (connectionTested || !db) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
