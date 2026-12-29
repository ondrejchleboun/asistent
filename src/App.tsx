import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowUp, Menu, Settings, Square } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  AVAILABLE_MODELS,
  type ChatMessage,
  type Conversation,
  type UserSettings,
} from './types';
import { isEmailAllowed, isFirebaseConfigured } from './lib/env';
import { getFirebaseServices } from './lib/firebase';
import {
  appendMessage,
  createConversation,
  deleteConversation,
  saveUserSettings,
  subscribeConversations,
  subscribeMessages,
  subscribeUserSettings,
} from './lib/firestore';
import { formatAiError, streamAssistantReply, streamDemoReply } from './lib/ai';
import { listenForegroundMessages, registerAppServiceWorker } from './lib/notifications';
import { AuthGate } from './components/AuthGate';
import { MessageBubble } from './components/MessageBubble';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';

const STARTER_PROMPTS = [
  {
    title: 'Naplánovat den',
    desc: 'Rozděl úkoly podle priority',
    prompt: 'Pomoz mi naplánovat dnešní den. Zeptej se mě na 3 hlavní věci, které chci stihnout.',
  },
  {
    title: 'Shrnout poznámky',
    desc: 'Vytáhni to nejdůležitější',
    prompt: 'Jsem připravený vložit delší text nebo poznámky. Pošli mi krátký přehled a další kroky.',
  },
  {
    title: 'Nápady a řešení',
    desc: 'Rozebrat nový projekt',
    prompt: 'Navrhni mi 3 praktické funkce, které bych měl do tohoto osobního asistenta přidat jako další.',
  },
];

function deriveTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= 44) return clean || 'Nová konverzace';
  return `${clean.slice(0, 44).trim()}…`;
}

export default function App() {
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [demoMode, setDemoMode] = useState(false);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamingMsg, setStreamingMsg] = useState<ChatMessage | null>(null);
  const [demoMessagesByConv, setDemoMessagesByConv] = useState<Record<string, ChatMessage[]>>({});

  const [draft, setDraft] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Register PWA service worker once.
  useEffect(() => {
    registerAppServiceWorker();
  }, []);

  // Apply chosen color theme.
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', settings.theme);
    }
  }, [settings.theme]);

  // Firebase Auth listener.
  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const services = getFirebaseServices();
    if (!services) return;

    const unsub = onAuthStateChanged(services.auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const authorizedUser = user && isEmailAllowed(user.email) ? user : null;

  // Firestore subscriptions when signed in and authorized.
  useEffect(() => {
    if (!authorizedUser || demoMode) return;
    const unsubConvs = subscribeConversations(
      authorizedUser.uid,
      (items) => setConversations(items),
      () => showToast('Nepodařilo se načíst konverzace z Firestore.')
    );
    const unsubSettings = subscribeUserSettings(authorizedUser.uid, (next) => {
      setSettings(next);
    });
    let unsubFg: (() => void) | undefined;
    listenForegroundMessages((title, body) => {
      showToast(body ? `${title}: ${body}` : title);
    }).then((fn) => {
      unsubFg = fn;
    });

    return () => {
      unsubConvs();
      unsubSettings();
      unsubFg?.();
    };
  }, [authorizedUser, demoMode]);

  const activeMessages: ChatMessage[] = demoMode
    ? activeId
      ? demoMessagesByConv[activeId] || []
      : []
    : activeId
      ? messages
      : [];

  // Messages subscription for active conversation (Firebase mode only).
  useEffect(() => {
    if (demoMode || !authorizedUser || !activeId) {
      return;
    }
    const unsub = subscribeMessages(
      authorizedUser.uid,
      activeId,
      (items) => setMessages(items),
      () => showToast('Nepodařilo se načíst zprávy.')
    );
    return () => unsub();
  }, [authorizedUser, activeId, demoMode]);

  // Auto-scroll to bottom on new content.
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeMessages.length, streamingMsg?.content]);

  // Auto-resize composer textarea.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

  const handleSignIn = async () => {
    const services = getFirebaseServices();
    if (!services) return;
    setAuthBusy(true);
    setAuthError('');
    try {
      await signInWithPopup(services.auth, services.googleProvider);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!message.includes('popup-closed-by-user')) {
        setAuthError('Přihlášení se nezdařilo. Zkontroluj autorizované domény ve Firebase Auth.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    abortRef.current?.abort();
    if (demoMode) {
      setDemoMode(false);
      setConversations([]);
      setActiveId(null);
      setMessages([]);
      setDemoMessagesByConv({});
      setSettingsOpen(false);
      return;
    }
    const services = getFirebaseServices();
    if (services) {
      await signOut(services.auth);
    }
    setConversations([]);
    setActiveId(null);
    setMessages([]);
    setSettingsOpen(false);
  };

  const handleNewChat = () => {
    if (isGenerating) abortRef.current?.abort();
    setActiveId(null);
    setStreamingMsg(null);
    setDraft('');
    textareaRef.current?.focus();
  };

  const handleDeleteConversation = async (id: string) => {
    if (demoMode) {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      setDemoMessagesByConv((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      if (activeId === id) setActiveId(null);
      return;
    }
    if (!authorizedUser) return;
    try {
      await deleteConversation(authorizedUser.uid, id);
      if (activeId === id) setActiveId(null);
    } catch {
      showToast('Konverzaci se nepodařilo smazat.');
    }
  };

  const handleSaveSettings = async (next: UserSettings) => {
    setSettings(next);
    if (!demoMode && authorizedUser) {
      await saveUserSettings(authorizedUser.uid, next);
    }
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text || isGenerating) return;

    setDraft('');
    setIsGenerating(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const historySnapshot = messages;
    const tempModelId = `temp-${Date.now()}`;
    let convId = activeId;

    try {
      if (demoMode) {
        if (!convId) {
          convId = `demo-${Date.now()}`;
          const newConv: Conversation = {
            id: convId,
            title: deriveTitle(text),
            createdAt: Date.now(),
            updatedAt: Date.now(),
            model: settings.model,
          };
          setConversations((prev) => [newConv, ...prev]);
          setActiveId(convId);
        } else {
          setConversations((prev) =>
            prev
              .map((c) => (c.id === convId ? { ...c, updatedAt: Date.now() } : c))
              .sort((a, b) => b.updatedAt - a.updatedAt)
          );
        }

        const userMsg: ChatMessage = {
          id: `u-${Date.now()}`,
          role: 'user',
          content: text,
          createdAt: Date.now(),
        };
        setDemoMessagesByConv((prev) => ({
          ...prev,
          [convId!]: [...(prev[convId!] || []), userMsg],
        }));

        setStreamingMsg({
          id: tempModelId,
          role: 'model',
          content: '',
          createdAt: Date.now(),
          model: settings.model,
          pending: true,
        });

        const reply = await streamDemoReply(text, controller.signal, (full) => {
          setStreamingMsg({
            id: tempModelId,
            role: 'model',
            content: full,
            createdAt: Date.now(),
            model: settings.model,
            pending: true,
          });
        });

        if (reply.trim()) {
          const modelMsg: ChatMessage = {
            id: `m-${Date.now()}`,
            role: 'model',
            content: reply,
            createdAt: Date.now(),
            model: settings.model,
          };
          setDemoMessagesByConv((prev) => ({
            ...prev,
            [convId!]: [...(prev[convId!] || []), modelMsg],
          }));
        }
        setStreamingMsg(null);
      } else if (authorizedUser) {
        if (!convId) {
          convId = await createConversation(authorizedUser.uid, deriveTitle(text), settings.model);
          setActiveId(convId);
        }

        await appendMessage(authorizedUser.uid, convId, 'user', text);

        setStreamingMsg({
          id: tempModelId,
          role: 'model',
          content: '',
          createdAt: Date.now(),
          model: settings.model,
          pending: true,
        });

        const reply = await streamAssistantReply({
          model: settings.model,
          systemPrompt: settings.systemPrompt,
          history: historySnapshot,
          prompt: text,
          signal: controller.signal,
          onChunk: (full) => {
            setStreamingMsg({
              id: tempModelId,
              role: 'model',
              content: full,
              createdAt: Date.now(),
              model: settings.model,
              pending: true,
            });
          },
        });

        if (reply.trim()) {
          await appendMessage(authorizedUser.uid, convId, 'model', reply, settings.model);
        }
        setStreamingMsg(null);
      }
    } catch (err) {
      setStreamingMsg({
        id: tempModelId,
        role: 'model',
        content: formatAiError(err),
        createdAt: Date.now(),
        error: true,
      });
    } finally {
      setIsGenerating(false);
      abortRef.current = null;
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void handleSend();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  if (!authReady) {
    return (
      <main className="gate-page">
        <div className="typing-dots" aria-label="Načítám">
          <span />
          <span />
          <span />
        </div>
      </main>
    );
  }

  if (!demoMode) {
    if (!isFirebaseConfigured) {
      return <AuthGate mode="setup" onStartDemo={() => setDemoMode(true)} />;
    }
    if (!user) {
      return (
        <AuthGate mode="login" busy={authBusy} error={authError} onSignIn={handleSignIn} />
      );
    }
    if (!authorizedUser) {
      return (
        <AuthGate
          mode="unauthorized"
          email={user.email || 'neznámý účet'}
          onSignOut={handleSignOut}
        />
      );
    }
  }

  const activeConversation = conversations.find((c) => c.id === activeId);
  const displayedModelLabel =
    AVAILABLE_MODELS.find((m) => m.id === settings.model)?.label || settings.model;
  const visibleMessages = streamingMsg ? [...activeMessages, streamingMsg] : activeMessages;

  return (
    <div className="app-shell">
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        conversations={conversations}
        activeId={activeId}
        onSelect={(id) => {
          if (id !== activeId && !demoMode) setMessages([]);
          setActiveId(id);
          setStreamingMsg(null);
        }}
        onNewChat={handleNewChat}
        onDelete={handleDeleteConversation}
        onOpenSettings={() => setSettingsOpen(true)}
        userName={authorizedUser?.displayName || 'Uživatel'}
        userEmail={authorizedUser?.email || ''}
        userPhoto={authorizedUser?.photoURL || null}
        isDemo={demoMode}
      />

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setSidebarOpen(true)}
              aria-label="Otevřít menu"
            >
              <Menu size={20} />
            </button>
            <span className="topbar-title">
              {activeConversation ? activeConversation.title : 'Osobní Asistent'}
            </span>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="model-chip"
              onClick={() => setSettingsOpen(true)}
              aria-label="Změnit model nebo nastavení"
            >
              <span className={`status-dot${demoMode ? ' demo' : ''}`} />
              <span>{demoMode ? 'Demo' : displayedModelLabel}</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSettingsOpen(true)}
              aria-label="Nastavení"
            >
              <Settings size={18} />
            </button>
          </div>
        </header>

        {demoMode && (
          <div className="banner">
            <span>
              Ukázkový režim — zprávy se neukládají na server. Pro reálné Gemini doplň{' '}
              <code>.env</code> podle <code>README.md</code>.
            </span>
            <button type="button" className="banner-link" onClick={handleSignOut}>
              Nastavení
            </button>
          </div>
        )}

        <div className="chat-scroll">
          <div className="chat-container">
            {visibleMessages.length === 0 ? (
              <section className="empty-state">
                <img
                  src={`${import.meta.env.BASE_URL}icon-192.png`}
                  alt=""
                  className="empty-icon"
                />
                <h1 className="empty-title">S čím ti dnes pomůžu?</h1>
                <p className="empty-subtitle">
                  Napiš dotaz, úkol nebo nápad. Konverzace máš vždy po ruce na mobilu i počítači.
                </p>
                <div className="starter-grid">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      className="starter-btn"
                      onClick={() => void handleSend(item.prompt)}
                    >
                      <span className="starter-title">{item.title}</span>
                      <span className="starter-desc">{item.desc}</span>
                    </button>
                  ))}
                </div>
              </section>
            ) : (
              visibleMessages.map((msg) => <MessageBubble key={msg.id} message={msg} />)
            )}
            <div ref={scrollEndRef} />
          </div>
        </div>

        <div className="composer-wrap">
          <form className="composer-box" onSubmit={handleSubmit}>
            <textarea
              ref={textareaRef}
              id="chat-input"
              className="composer-input"
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Napiš zprávu…"
              aria-label="Zpráva pro asistenta"
            />
            {isGenerating ? (
              <button
                id="stop-btn"
                type="button"
                className="send-btn stop"
                onClick={() => abortRef.current?.abort()}
                aria-label="Zastavit odpověď"
              >
                <Square size={14} fill="currentColor" />
              </button>
            ) : (
              <button
                id="send-btn"
                type="submit"
                className="send-btn"
                disabled={!draft.trim()}
                aria-label="Odeslat zprávu"
              >
                <ArrowUp size={18} strokeWidth={2.2} />
              </button>
            )}
          </form>
          <p className="composer-hint">
            Enter odešle zprávu · Shift + Enter nový řádek
          </p>
        </div>
      </main>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSave={handleSaveSettings}
        uid={authorizedUser?.uid || null}
        isDemo={demoMode}
        userEmail={authorizedUser?.email || ''}
        onSignOut={handleSignOut}
        onNotify={showToast}
      />
    </div>
  );
}
