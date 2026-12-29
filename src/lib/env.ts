const REQUIRED_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || '',
};

export const missingRequiredEnvVars = REQUIRED_KEYS.filter((key) => {
  const val = import.meta.env[key];
  return !val || !String(val).trim();
});

export const isFirebaseConfigured = missingRequiredEnvVars.length === 0;

export const recaptchaSiteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY?.trim() || '';
export const appCheckDebugToken = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN?.trim() || '';
export const fcmVapidKey = import.meta.env.VITE_FCM_VAPID_KEY?.trim() || '';

export const allowedEmails: string[] = (import.meta.env.VITE_ALLOWED_EMAILS || '')
  .split(',')
  .map((item: string) => item.trim().toLowerCase())
  .filter(Boolean);

export function isEmailAllowed(email: string | null | undefined): boolean {
  if (allowedEmails.length === 0) return true;
  if (!email) return false;
  return allowedEmails.includes(email.trim().toLowerCase());
}
