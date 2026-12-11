import { getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserPopupRedirectResolver,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  signInWithPopup,
  signOut,
} from 'firebase/auth';

function readTrimmedEnv(name) {
  const val = import.meta.env?.[name];
  return typeof val === 'string' ? val.trim() : '';
}

function getFirebaseConfig() {
  return {
    apiKey: readTrimmedEnv('VITE_FIREBASE_API_KEY'),
    authDomain: readTrimmedEnv('VITE_FIREBASE_AUTH_DOMAIN'),
    projectId: readTrimmedEnv('VITE_FIREBASE_PROJECT_ID'),
    appId: readTrimmedEnv('VITE_FIREBASE_APP_ID'),
    storageBucket: readTrimmedEnv('VITE_FIREBASE_STORAGE_BUCKET') || undefined,
    messagingSenderId: readTrimmedEnv('VITE_FIREBASE_MESSAGING_SENDER_ID') || undefined,
  };
}

/**
 * Return true when minimum required Firebase Web App settings exist in Vite env vars.
 */
export function isFirebaseGoogleConfigured() {
  const cfg = getFirebaseConfig();
  return Boolean(cfg.apiKey && cfg.authDomain && cfg.projectId && cfg.appId);
}

function mapFirebaseAuthError(error) {
  const code = error?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in popup was closed before completing authentication.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Browser blocked the Google sign-in popup. Allow popups for this site and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This site domain is not authorized in Firebase Authentication settings yet.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to Google authentication. Please try again.';
  }
  return error?.message || 'Unable to authenticate with Google right now.';
}

function getMemoryAuth(app) {
  try {
    return initializeAuth(app, {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

/**
 * Trigger Firebase Google Sign-In popup using memory-only persistence and clear Firebase state immediately after token extraction.
 */
export async function signInWithGooglePopup() {
  if (!isFirebaseGoogleConfigured()) {
    throw new Error(
      'Google Sign-In is not configured yet. Add your Firebase Web config to client/.env and FIREBASE_PROJECT_ID to server/.env.',
    );
  }

  let auth = null;
  try {
    const existingApps = getApps();
    const app = existingApps.length > 0 ? existingApps[0] : initializeApp(getFirebaseConfig());
    auth = getMemoryAuth(app);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    const credential = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
    const idToken = await credential.user.getIdToken();
    return { idToken };
  } catch (err) {
    throw new Error(mapFirebaseAuthError(err));
  } finally {
    if (auth) {
      await signOut(auth).catch(() => {});
    }
  }
}
