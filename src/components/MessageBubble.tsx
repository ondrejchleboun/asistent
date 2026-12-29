import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';
import type { ChatMessage } from '../types';

interface MessageBubbleProps {
  message: ChatMessage;
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS previews.
    }
  };

  if (message.role === 'user') {
    return (
      <div className="msg-row user">
        <div className="user-bubble">{message.content}</div>
      </div>
    );
  }

  return (
    <div className="msg-row model">
      <div className="model-message">
        <img
          src={`${import.meta.env.BASE_URL}icon-192.png`}
          alt="Asistent"
          className="model-avatar"
        />
        <div className="model-body">
          {message.error ? (
            <div className="msg-error">{message.content}</div>
          ) : message.pending && !message.content ? (
            <div className="typing-dots" aria-label="Asistent přemýšlí">
              <span />
              <span />
              <span />
            </div>
          ) : (
            <div className="prose">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
            </div>
          )}

          {!message.pending && !message.error && message.content && (
            <div className="msg-actions">
              <button
                type="button"
                className="msg-action-btn"
                onClick={handleCopy}
                aria-label="Kopírovat odpověď"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? 'Zkopírováno' : 'Kopírovat'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
