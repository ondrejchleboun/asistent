import { getGenerativeModel, type Content } from 'firebase/ai';
import type { ChatMessage } from '../types';
import { getFirebaseServices } from './firebase';

interface StreamOptions {
  model: string;
  systemPrompt: string;
  history: ChatMessage[];
  prompt: string;
  signal?: AbortSignal;
  onChunk: (fullText: string) => void;
}

function buildGeminiHistory(messages: ChatMessage[]): Content[] {
  const valid = messages.filter((m) => !m.error && !m.pending && m.content.trim().length > 0);
  // Gemini requires history to start with a user turn.
  const firstUserIdx = valid.findIndex((m) => m.role === 'user');
  if (firstUserIdx === -1) return [];

  return valid.slice(firstUserIdx).map((m) => ({
    role: m.role,
    parts: [{ type: 'text' as const, text: m.content }],
  }));
}

export function formatAiError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();

  if (lower.includes('app check') || lower.includes('appcheck') || lower.includes('403')) {
    return 'Chyba ověření App Check. Zkontroluj, že máš v Nastavení Firebase správně zadaný klíč reCAPTCHA v3 pro tuto doménu (případně debug token pro localhost).';
  }
  if (lower.includes('quota') || lower.includes('429') || lower.includes('resource_exhausted')) {
    return 'Dosáhl jsi dočasného limitu bezplatného tieru Gemini API. Zkus to za chvilku znovu nebo přepni na lehčí model (např. Flash-Lite).';
  }
  if (lower.includes('not found') || lower.includes('404')) {
    return 'Vybraný model není v tomto projektu dostupný. Zkus v nastavení přepnout na jiný model Gemini.';
  }
  if (lower.includes('network') || lower.includes('offline') || lower.includes('fetch')) {
    return 'Nepodařilo se spojit se službou Gemini. Zkontroluj připojení k internetu.';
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

  const generativeModel = getGenerativeModel(services.ai, {
    model,
    systemInstruction: systemPrompt.trim() || undefined,
  });

  const chat = generativeModel.startChat({
    history: buildGeminiHistory(history),
  });

  const result = await chat.sendMessageStream(prompt);
  let fullText = '';

  for await (const chunk of result.stream) {
    if (signal?.aborted) {
      break;
    }
    const piece = chunk.text();
    if (piece) {
      fullText += piece;
      onChunk(fullText);
    }
  }

  if (!fullText.trim() && !signal?.aborted) {
    throw new Error('Model vrátil prázdnou odpověď.');
  }

  return fullText;
}

/** Deterministic offline demo streamer so the UI can be previewed before Firebase is configured. */
export async function streamDemoReply(
  prompt: string,
  signal: AbortSignal | undefined,
  onChunk: (fullText: string) => void
): Promise<string> {
  const reply = [
    `Rozumím! Tady je ukázková odpověď z **demo režimu** na tvůj dotaz:\n\n> ${prompt}`,
    '\n\nJakmile vyplníš `.env` údaji ze svého Firebase projektu (Varianta A), bude tady proudit reálná odpověď přímo z **Gemini** přes Firebase AI Logic a všechny konverzace se automaticky sesynchronizují napříč zařízeními.',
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
