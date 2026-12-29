export type Role = 'user' | 'model';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  createdAt: number;
  model?: string;
  pending?: boolean;
  error?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  model: string;
}

export interface UserSettings {
  model: string;
  systemPrompt: string;
  theme: ThemeMode;
}

export interface ModelOption {
  id: string;
  label: string;
  note: string;
}

export const AVAILABLE_MODELS: ModelOption[] = [
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    note: 'Rychlý výchozí model (free tier)',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    note: 'Novější Gemini 4 (free tier)',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    note: 'Nejlehčí, vyšší denní limity',
  },
];

export const DEFAULT_SYSTEM_PROMPT =
  'Jsi můj osobní, věcný a spolehlivý AI asistent. Odpovídej přirozenou češtinou, stručně a prakticky. Když něco dává smysl rozdělit do kroků nebo bodů, udělej to přehledně.';

export const DEFAULT_SETTINGS: UserSettings = {
  model: import.meta.env.VITE_GEMINI_MODEL || AVAILABLE_MODELS[0].id,
  systemPrompt: DEFAULT_SYSTEM_PROMPT,
  theme: 'system',
};
