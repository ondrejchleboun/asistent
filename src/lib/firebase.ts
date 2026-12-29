import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaV3Provider,
  type AppCheck,
} from 'firebase/app-check';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';
import {
  appCheckDebugToken,
  firebaseConfig,
  isFirebaseConfigured,
  recaptchaSiteKey,
} from './env';

declare global {
  interface Window {
    FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string;
  }
}

interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  ai: AI;
  googleProvider: GoogleAuthProvider;
  appCheck: AppCheck | null;
}

let cachedServices: FirebaseServices | null = null;

export function getFirebaseServices(): FirebaseServices | null {
  if (!isFirebaseConfigured) return null;
  if (cachedServices) return cachedServices;

  const app = initializeApp(firebaseConfig);

  let appCheck: AppCheck | null = null;
  if (recaptchaSiteKey) {
    // Enable debug token only during local development when explicitly provided.
    if (import.meta.env.DEV && appCheckDebugToken) {
      window.FIREBASE_APPCHECK_DEBUG_TOKEN =
        appCheckDebugToken === 'true' ? true : appCheckDebugToken;
    }

    try {
      appCheck = initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(recaptchaSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch (err) {
      console.warn('App Check initialization failed:', err);
    }
  }

  const auth = getAuth(app);
  const db = getFirestore(app);
  // Uses Gemini Developer API within the same Firebase project (Option A).
  const ai = getAI(app, { backend: new GoogleAIBackend() });

  const googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });

  cachedServices = { app, auth, db, ai, googleProvider, appCheck };
  return cachedServices;
}
