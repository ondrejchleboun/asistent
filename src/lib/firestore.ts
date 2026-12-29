import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { DEFAULT_SETTINGS, type ChatMessage, type Conversation, type Role, type UserSettings } from '../types';
import { getFirebaseServices } from './firebase';

function toMillis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number') return value;
  return Date.now();
}

export function subscribeConversations(
  uid: string,
  onChange: (items: Conversation[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const services = getFirebaseServices();
  if (!services) return () => {};

  const q = query(
    collection(services.db, 'users', uid, 'conversations'),
    orderBy('updatedAt', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Conversation[] = snapshot.docs.map((snap) => {
        const data = snap.data();
        return {
          id: snap.id,
          title: typeof data.title === 'string' ? data.title : 'Nová konverzace',
          model: typeof data.model === 'string' ? data.model : DEFAULT_SETTINGS.model,
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt),
        };
      });
      onChange(list);
    },
    (err) => onError?.(err)
  );
}

export function subscribeMessages(
  uid: string,
  conversationId: string,
  onChange: (items: ChatMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const services = getFirebaseServices();
  if (!services) return () => {};

  const q = query(
    collection(services.db, 'users', uid, 'conversations', conversationId, 'messages'),
    orderBy('createdAt', 'asc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: ChatMessage[] = snapshot.docs.map((snap) => {
        const data = snap.data();
        return {
          id: snap.id,
          role: (data.role === 'model' ? 'model' : 'user') as Role,
          content: typeof data.content === 'string' ? data.content : '',
          model: typeof data.model === 'string' ? data.model : undefined,
          createdAt: toMillis(data.createdAt),
        };
      });
      onChange(list);
    },
    (err) => onError?.(err)
  );
}

export async function createConversation(uid: string, title: string, model: string): Promise<string> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase není nakonfigurovaný.');

  const ref = await addDoc(collection(services.db, 'users', uid, 'conversations'), {
    title: title.slice(0, 72) || 'Nová konverzace',
    model,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function appendMessage(
  uid: string,
  conversationId: string,
  role: Role,
  content: string,
  model?: string
): Promise<string> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase není nakonfigurovaný.');

  const msgRef = await addDoc(
    collection(services.db, 'users', uid, 'conversations', conversationId, 'messages'),
    {
      role,
      content,
      model: model ?? null,
      createdAt: serverTimestamp(),
    }
  );

  await updateDoc(doc(services.db, 'users', uid, 'conversations', conversationId), {
    updatedAt: serverTimestamp(),
  });

  return msgRef.id;
}

export async function deleteConversation(uid: string, conversationId: string): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;

  const messagesSnap = await getDocs(
    collection(services.db, 'users', uid, 'conversations', conversationId, 'messages')
  );
  const batch = writeBatch(services.db);
  messagesSnap.forEach((msgDoc) => batch.delete(msgDoc.ref));
  batch.delete(doc(services.db, 'users', uid, 'conversations', conversationId));
  await batch.commit();
}

export function subscribeUserSettings(
  uid: string,
  onChange: (settings: UserSettings) => void
): Unsubscribe {
  const services = getFirebaseServices();
  if (!services) return () => {};

  return onSnapshot(doc(services.db, 'users', uid, 'settings', 'preferences'), (snap) => {
    if (!snap.exists()) {
      onChange(DEFAULT_SETTINGS);
      return;
    }
    const data = snap.data();
    onChange({
      model: typeof data.model === 'string' && data.model.trim() ? data.model : DEFAULT_SETTINGS.model,
      systemPrompt:
        typeof data.systemPrompt === 'string' ? data.systemPrompt : DEFAULT_SETTINGS.systemPrompt,
      theme:
        data.theme === 'light' || data.theme === 'dark' || data.theme === 'system'
          ? data.theme
          : DEFAULT_SETTINGS.theme,
    });
  });
}

export async function saveUserSettings(uid: string, settings: UserSettings): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;

  await setDoc(
    doc(services.db, 'users', uid, 'settings', 'preferences'),
    {
      ...settings,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

async function hashToken(token: string): Promise<string> {
  const bytes = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function saveFcmToken(uid: string, token: string): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;

  const id = await hashToken(token);
  await setDoc(
    doc(services.db, 'users', uid, 'devices', id),
    {
      token,
      userAgent: navigator.userAgent.slice(0, 240),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function removeFcmToken(uid: string, token: string): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;

  const id = await hashToken(token);
  await deleteDoc(doc(services.db, 'users', uid, 'devices', id));
}
