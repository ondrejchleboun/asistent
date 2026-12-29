import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import { fcmVapidKey } from './env';
import { getFirebaseServices } from './firebase';
import { saveFcmToken } from './firestore';

export interface NotificationEnv {
  isIos: boolean;
  isStandalone: boolean;
  supportsNotificationApi: boolean;
  supportsServiceWorker: boolean;
  permission: NotificationPermission | 'unsupported';
}

export function getNotificationEnv(): NotificationEnv {
  const ua = navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const supportsNotificationApi = 'Notification' in window;
  const supportsServiceWorker = 'serviceWorker' in navigator;

  return {
    isIos,
    isStandalone,
    supportsNotificationApi,
    supportsServiceWorker,
    permission: supportsNotificationApi ? Notification.permission : 'unsupported',
  };
}

let swPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function registerAppServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);
  if (!swPromise) {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`;
    swPromise = navigator.serviceWorker
      .register(swUrl, { scope: import.meta.env.BASE_URL })
      .catch((err) => {
        console.warn('Service worker registration failed:', err);
        return null;
      });
  }
  return swPromise;
}

export async function enablePushNotifications(uid: string | null): Promise<{
  ok: boolean;
  message: string;
  token?: string;
}> {
  const env = getNotificationEnv();

  if (env.isIos && !env.isStandalone) {
    return {
      ok: false,
      message:
        'Na iPhonu musíš aplikaci nejdřív přidat na plochu: v Safari klepni na Sdílet → Přidat na plochu a otevři ji z nové ikony.',
    };
  }

  if (!env.supportsNotificationApi || !env.supportsServiceWorker) {
    return {
      ok: false,
      message: 'Tento prohlížeč nepodporuje webové push notifikace.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      message: 'Oprávnění k notifikacím nebylo uděleno. Můžeš ho povolit v nastavení prohlížeče / systému.',
    };
  }

  const registration = await registerAppServiceWorker();
  if (!registration) {
    return {
      ok: false,
      message: 'Nepodařilo se zaregistrovat Service Worker.',
    };
  }

  const services = getFirebaseServices();
  if (!services || !uid) {
    return {
      ok: true,
      message: 'Lokální notifikace jsou povoleny (demo režim bez FCM tokenu).',
    };
  }

  if (!fcmVapidKey) {
    return {
      ok: true,
      message:
        'Oprávnění uděleno! Pro vzdálené push notifikace ještě doplň VITE_FCM_VAPID_KEY do nastavení.',
    };
  }

  const supported = await isSupported().catch(() => false);
  if (!supported) {
    return {
      ok: false,
      message: 'Firebase Cloud Messaging není v tomto prohlížeči podporovaný.',
    };
  }

  const messaging = getMessaging(services.app);
  const token = await getToken(messaging, {
    vapidKey: fcmVapidKey,
    serviceWorkerRegistration: registration,
  });

  if (!token) {
    return {
      ok: false,
      message: 'Nepodařilo se získat FCM token pro toto zařízení.',
    };
  }

  await saveFcmToken(uid, token);
  localStorage.setItem('asistent_fcm_token', token);

  return {
    ok: true,
    token,
    message: 'Notifikace jsou aktivní a toto zařízení bylo uloženo pro příjem upozornění.',
  };
}

export async function listenForegroundMessages(
  onPayload: (title: string, body: string) => void
): Promise<() => void> {
  const services = getFirebaseServices();
  if (!services) return () => {};
  const supported = await isSupported().catch(() => false);
  if (!supported) return () => {};

  const messaging = getMessaging(services.app);
  return onMessage(messaging, (payload) => {
    const title = payload.notification?.title || payload.data?.title || 'Osobní Asistent';
    const body = payload.notification?.body || payload.data?.body || '';
    onPayload(title, body);
  });
}

export async function sendTestLocalNotification(): Promise<boolean> {
  const registration = await registerAppServiceWorker();
  if (registration && Notification.permission === 'granted') {
    await registration.showNotification('Osobní Asistent', {
      body: 'Notifikace na tomto zařízení fungují správně.',
      icon: `${import.meta.env.BASE_URL}icon-192.png`,
      badge: `${import.meta.env.BASE_URL}icon-192.png`,
      tag: 'asistent-test',
    });
    return true;
  }
  return false;
}
