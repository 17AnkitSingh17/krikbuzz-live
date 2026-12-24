import { useEffect, useRef, useState } from 'react';
import { Send, ShieldAlert, Clock, Lock, ShieldCheck, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function ChatPanel({ matchId = 'demo', messages = [], onOpenAuth }) {
  const { isAuthenticated, token, user } = useAuth();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [alert, setAlert] = useState(null); // { type: 'moderated' | 'ratelimit' | 'error', text: string }
  const [cooldownSec, setCooldownSec] = useState(0);

  const listRef = useRef(null);

  // Smooth container-only auto-scroll so page scroll does not jump
  useEffect(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  // Countdown timer when 429 rate limit triggers
  useEffect(() => {
    if (cooldownSec <= 0) return undefined;
    const t = setInterval(() => {
      setCooldownSec((prev) => {
        if (prev <= 1) {
          setAlert((cur) => (cur?.type === 'ratelimit' ? null : cur));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [cooldownSec]);

  const handleSend = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending || cooldownSec > 0) return;

    setSending(true);
    setAlert(null);

    try {
      await apiRequest(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        token,
        body: { text: trimmed },
      });
      setText('');
    } catch (err) {
      if (err.status === 422) {
        setAlert({
          type: 'moderated',
          text: err.message || 'Message blocked by AI moderation (keep chat respectful).',
        });
      } else if (err.status === 429) {
        const retry = Number(err.data?.retryAfterSeconds) || 10;
        setCooldownSec(retry);
        setAlert({
          type: 'ratelimit',
          text: `Rate limit reached (max 5 msgs / 10s). Wait ${retry}s before sending again.`,
        });
      } else {
        setAlert({
          type: 'error',
          text: err.message || 'Could not send message.',
        });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-[480px] flex-col">
      {/* Header info strip */}
      <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1 font-medium text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          AI-Moderated Live Room
        </span>
        <span className="font-mono text-[10px] text-slate-500">Limit: 5 msgs / 10s</span>
      </div>

      {/* Messages Feed */}
      <div
        ref={listRef}
        className="flex-1 space-y-2 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/70 p-3"
      >
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center text-xs text-slate-500">
            No fan messages yet. Start the match banter!
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isMine = user?.id && msg.userId === user.id;
            const isMsgAdmin = msg.userRole === 'admin';

            return (
              <div
                key={msg.id || `${msg.createdAt}-${idx}`}
                className={`rounded-xl border px-3 py-2 text-xs ${
                  isMine
                    ? 'border-emerald-500/30 bg-emerald-500/10'
                    : 'border-slate-800/80 bg-slate-900/70'
                }`}
              >
                <div className="mb-0.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-white">{msg.userName || 'Fan'}</span>
                    {isMsgAdmin && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                        Admin
                      </span>
                    )}
                    {isMine && (
                      <span className="text-[10px] font-semibold text-emerald-400">(You)</span>
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">
                    {formatTime(msg.createdAt)}
                  </span>
                </div>
                <p className="break-words text-slate-200">{msg.text}</p>
              </div>
            );
          })
        )}
      </div>

      {/* Moderation / Rate-Limit Alert Banner */}
      {alert && (
        <div
          role="alert"
          className={`mt-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            alert.type === 'moderated'
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              : alert.type === 'ratelimit'
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                : 'border-slate-700 bg-slate-800 text-slate-200'
          }`}
        >
          {alert.type === 'ratelimit' ? (
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          ) : (
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
          )}
          <span>
            {alert.type === 'ratelimit' && cooldownSec > 0
              ? `Rate limit active (5 msgs / 10s). Retry in ${cooldownSec}s.`
              : alert.text}
          </span>
        </div>
      )}

      {/* Input Area */}
      {!isAuthenticated ? (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs">
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <Lock className="h-3.5 w-3.5 text-slate-500" />
            Sign in to join the live fan chat
          </span>
          <button
            type="button"
            onClick={onOpenAuth}
            className="rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-slate-950 transition hover:bg-emerald-400"
          >
            Sign In
          </button>
        </div>
      ) : (
        <form onSubmit={handleSend} className="mt-3">
          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={500}
              value={text}
              disabled={sending || cooldownSec > 0}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                cooldownSec > 0
                  ? `Cooling down (${cooldownSec}s)...`
                  : 'Drop your match reaction...'
              }
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={sending || cooldownSec > 0 || !text.trim()}
              aria-label="Send chat message"
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Send
            </button>
          </div>
          <div className="mt-1 flex justify-end font-mono text-[10px] text-slate-500">
            {text.length}/500
          </div>
        </form>
      )}
    </div>
  );
}