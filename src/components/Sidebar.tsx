import { Plus, Settings, Trash2, X } from 'lucide-react';
import type { Conversation } from '../types';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDelete: (id: string) => void;
  onOpenSettings: () => void;
  userName: string;
  userEmail: string;
  userPhoto: string | null;
  isDemo: boolean;
}

function formatShortTime(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (isToday) {
    return date.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' });
}

export function Sidebar({
  open,
  onClose,
  conversations,
  activeId,
  onSelect,
  onNewChat,
  onDelete,
  onOpenSettings,
  userName,
  userEmail,
  userPhoto,
  isDemo,
}: SidebarProps) {
  const initial = (userName || userEmail || 'A').slice(0, 1).toUpperCase();

  return (
    <>
      {open && <div className="sidebar-backdrop" onClick={onClose} aria-hidden="true" />}
      <aside className={`sidebar${open ? ' open' : ''}`} aria-label="Historie konverzací">
        <div className="sidebar-header">
          <div className="brand">
            <img
              src={`${import.meta.env.BASE_URL}icon-192.png`}
              alt=""
              className="brand-mark"
            />
            <span>Asistent</span>
          </div>
          <button
            type="button"
            className="icon-btn mobile-only"
            onClick={onClose}
            aria-label="Zavřít menu"
          >
            <X size={18} />
          </button>
        </div>

        <button
          id="new-chat-btn"
          type="button"
          className="new-chat-btn"
          onClick={() => {
            onNewChat();
            onClose();
          }}
        >
          <Plus size={16} />
          <span>Nová konverzace</span>
        </button>

        <div className="sidebar-section-label">Konverzace</div>

        <nav className="conversation-list">
          {conversations.length === 0 ? (
            <div className="conversation-empty">
              Zatím tu nic není. Začni novým dotazem.
            </div>
          ) : (
            conversations.map((item) => (
              <div
                key={item.id}
                className={`conversation-item${item.id === activeId ? ' active' : ''}`}
              >
                <button
                  type="button"
                  className="conversation-item-btn"
                  onClick={() => {
                    onSelect(item.id);
                    onClose();
                  }}
                >
                  <span className="conversation-title">{item.title}</span>
                  <span className="conversation-time">{formatShortTime(item.updatedAt)}</span>
                </button>
                <button
                  type="button"
                  className="conversation-delete"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(item.id);
                  }}
                  aria-label={`Smazat konverzaci ${item.title}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </nav>

        <div className="sidebar-footer">
          <button
            id="open-settings-btn"
            type="button"
            className="account-row"
            onClick={() => {
              onOpenSettings();
              onClose();
            }}
          >
            <div className="account-info">
              <div className="avatar">
                {userPhoto ? <img src={userPhoto} alt="" referrerPolicy="no-referrer" /> : initial}
              </div>
              <div className="account-text">
                <span className="account-name">{isDemo ? 'Ukázkový režim' : userName}</span>
                <span className="account-sub">
                  {isDemo ? 'Bez připojení k Firebase' : userEmail}
                </span>
              </div>
            </div>
            <Settings size={16} color="var(--text-muted)" />
          </button>
        </div>
      </aside>
    </>
  );
}
