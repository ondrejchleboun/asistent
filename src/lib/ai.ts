import type { ChatMessage } from '../types';
import { aiProxyUrl } from './env';
import { getFirebaseServices } from './firebase';

interface StreamOptions {
  model: string;
  systemPrompt: string;
  history: ChatMessage[];
  prompt: string;
  signal?: AbortSignal;
  onChunk: (fullText: string) => void;
}

interface ProxyContent {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

interface GeminiSseChunk {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: { message?: string };
}

function buildContents(history: ChatMessage[], prompt: string): ProxyContent[] {
  const valid = history.filter((m) => !m.error && !m.pending && m.content.trim().length > 0);
  const firstUserIdx = valid.findIndex((m) => m.role === 'user');
  const sliced = firstUserIdx === -1 ? [] : valid.slice(firstUserIdx);

  return [
    ...sliced.map((m) => ({
      role: m.role,
      parts: [{ text: m.content }],
    })),
    {
      role: 'user',
      parts: [{ text: prompt }],
    },
  ];
}

export function formatAiError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();

  if (lower.includes('401') || lower.includes('token') || lower.includes('oprávnění')) {
    return 'Ověření přihlášení u proxy selhalo. Zkus se odhlásit a znovu přihlásit nebo zkontroluj FIREBASE_PROJECT_ID a ALLOWED_EMAILS ve Workeru.';
  }
  if (lower.includes('403') || lower.includes('origin')) {
    return 'Požadavek byl zablokován pravidly proxy (zkontroluj ALLOWED_ORIGINS nebo ALLOWED_MODELS v worker/wrangler.toml).';
  }
  if (lower.includes('quota') || lower.includes('429') || lower.includes('resource_exhausted')) {
    return 'Dosáhl jsi dočasného limitu bezplatného tieru Gemini API. Zkus to za chvilku znovu nebo přepni na lehčí model (Flash-Lite).';
  }
  if (lower.includes('404') || lower.includes('not found')) {
    return 'Vybraný model není v tomto projektu dostupný nebo proxy neběží na správné URL.';
  }
  if (lower.includes('network') || lower.includes('offline') || lower.includes('failed to fetch')) {
    return 'Nepodařilo se spojit s AI proxy (Cloudflare Worker). Zkontroluj internet a VITE_AI_PROXY_URL.';
  }
  return `Nepodařilo se získat odpověď: ${message}`;
}

export async function streamAssistantReply({
  model,
  systemPrompt,
  history,
  prompt,
  signal,
  onChunk,
}: StreamOptions): Promise<string> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase není nakonfigurovaný.');
  }
  if (!aiProxyUrl) {
    throw new Error('Chybí VITE_AI_PROXY_URL pro AI proxy.');
  }

  const currentUser = services.auth.currentUser;
  if (!currentUser) {
    throw new Error('Nejsi přihlášený.');
  }

  const idToken = await currentUser.getIdToken();

  const response = await fetch(`${aiProxyUrl}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      model,
      systemPrompt,
      contents: buildContents(history, prompt),
    }),
    signal,
  });

  if (!response.ok) {
    let errMsg = `Chyba ${response.status}`;
    try {
      const data = (await response.json()) as { error?: string };
      if (data.error) errMsg = `${data.error} (${response.status})`;
    } catch {
      // Keep generic HTTP status error.
    }
    throw new Error(errMsg);
  }

  if (!response.body) {
    throw new Error('Proxy nevrátil datový stream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const dataStr = line.slice(5).trim();
    if (!dataStr || dataStr === '[DONE]') return;

    let parsed: GeminiSseChunk;
    try {
      parsed = JSON.parse(dataStr) as GeminiSseChunk;
    } catch {
      return;
    }

    if (parsed.error?.message) {
      throw new Error(parsed.error.message);
    }

    const parts = parsed.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.text) {
        fullText += part.text;
      }
    }
    if (fullText) {
      onChunk(fullText);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (signal?.aborted) {
      await reader.cancel().catch(() => undefined);
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      processLine(line);
    }
  }

  if (buffer.trim()) {
    processLine(buffer);
  }

  if (!fullText.trim() && !signal?.aborted) {
    throw new Error('Model vrátil prázdnou odpověď.');
  }

  return fullText;
}

/** Deterministic offline demo streamer so the UI can be previewed before Firebase/proxy are configured. */
export async function streamDemoReply(
  prompt: string,
  signal: AbortSignal | undefined,
  onChunk: (fullText: string) => void
): Promise<string> {
  const reply = [
    `Rozumím! Tady je ukázková odpověď z **demo režimu** na tvůj dotaz:\n\n> ${prompt}`,
    '\n\nJakmile vyplníš `.env` údaji z **Firebase (účet A)** a nasadíš **Cloudflare Worker proxy** s klíčem **Gemini (účet B)** podle `README.md`, bude tady proudit reálná odpověď přímo z Gemini a konverzace se sesynchronizují napříč zařízeními.',
    '\n\n- Zkus si otevřít **Nastavení** (vlevo dole) a otestovat přepnutí motivu, modelu nebo systémového promptu.\n- Na iPhonu můžeš vyzkoušet přidání na plochu přes *Sdílet → Přidat na plochu*.',
  ].join('');

  let current = '';
  const words = reply.split(' ');
  for (const word of words) {
    if (signal?.aborted) break;
    current += (current ? ' ' : '') + word;
    onChunk(current);
    await new Promise((resolve) => setTimeout(resolve, 26));
  }
  return current;
}
