import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, AlertCircle, Wifi } from 'lucide-react';
import { apiClient } from '../../services/api.js';
import { getSocket } from '../../services/socket.js';

function mergeMessage(list, incoming) {
  if (!incoming?._id) return list;
  const id = String(incoming._id);
  if (list.some((m) => String(m._id) === id)) return list;
  return [...list, incoming];
}

export function PoolChatBox({ poolId, currentUserId, participantCount = 0, poolStatus = 'OPEN' }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [socketLive, setSocketLive] = useState(false);
  const bottomRef = useRef(null);

  const chatClosed = ['CANCELLED', 'COMPLETED'].includes(poolStatus);
  const waitingForPartner = participantCount < 2;

  useEffect(() => {
    if (!poolId || waitingForPartner) {
      setLoading(false);
      return undefined;
    }

    let active = true;

    const loadMessages = async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      try {
        const res = await apiClient.get(`/pools/${poolId}/messages`);
        if (active) {
          setMessages(res.data?.data?.messages || []);
          if (!silent) setError('');
        }
      } catch (err) {
        if (active && !silent) {
          setError(err.message || 'Unable to load pool chat');
        }
      } finally {
        if (active && !silent) setLoading(false);
      }
    };

    loadMessages();

    let socket = null;
    let joinedRoom = false;
    try {
      socket = getSocket();
      const handleMessage = (incoming) => {
        if (active && String(incoming?.poolId) === String(poolId)) {
          setMessages((prev) => mergeMessage(prev, incoming));
        }
      };
      const subscribe = () => {
        socket.emit('pool-chat:subscribe', poolId, (ack) => {
          if (active) {
            joinedRoom = Boolean(ack?.ok);
            setSocketLive(joinedRoom);
          }
        });
      };
      const handleDisconnect = () => {
        joinedRoom = false;
        if (active) setSocketLive(false);
      };

      socket.on('connect', subscribe);
      socket.on('disconnect', handleDisconnect);
      socket.on('chat:message', handleMessage);

      if (socket.connected) {
        subscribe();
      } else {
        socket.connect();
      }

      const pollTimer = window.setInterval(() => {
        if (!joinedRoom) {
          loadMessages({ silent: true });
        }
      }, 5000);

      return () => {
        active = false;
        window.clearInterval(pollTimer);
        socket.off('connect', subscribe);
        socket.off('disconnect', handleDisconnect);
        socket.off('chat:message', handleMessage);
        socket.emit('pool-chat:unsubscribe', poolId);
      };
    } catch {
      const pollTimer = window.setInterval(() => loadMessages({ silent: true }), 5000);
      return () => {
        active = false;
        window.clearInterval(pollTimer);
      };
    }
  }, [poolId, waitingForPartner]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const handleSend = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending || chatClosed) return;

    setSending(true);
    setError('');
    try {
      const res = await apiClient.post(`/pools/${poolId}/messages`, { text: trimmed });
      const created = res.data?.data?.message;
      if (created) {
        setMessages((prev) => mergeMessage(prev, created));
      }
      setText('');
    } catch (err) {
      setError(err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  if (waitingForPartner) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-900">Split Chat Box</h2>
        </div>
        <p className="mt-2 text-xs text-slate-600">
          Private chat unlocks automatically as soon as another partner joins this split so you can
          coordinate details safely.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="Private split chat"
      className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card"
    >
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-900">Private Split Chat</h2>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            socketLive
              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
              : 'bg-slate-100 text-slate-600'
          }`}
        >
          <Wifi className="h-3 w-3" aria-hidden="true" />
          {socketLive ? 'Live' : 'Auto-sync'}
        </span>
      </div>

      {error ? (
        <div
          role="alert"
          className="mx-4 mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {error}
        </div>
      ) : null}

      <div className="h-64 space-y-2.5 overflow-y-auto px-4 py-4">
        {loading ? (
          <p className="py-8 text-center text-xs text-slate-500">Loading messages…</p>
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            No messages yet. Say hello to coordinate your split!
          </p>
        ) : (
          messages.map((msg) => {
            const isMine = String(msg.senderId) === String(currentUserId);
            return (
              <div
                key={msg._id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <span className="mb-0.5 text-[10px] font-semibold text-slate-500">
                  {isMine ? 'You' : msg.senderName || 'Partner'}
                </span>
                <div
                  className={`max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                    isMine
                      ? 'rounded-br-sm bg-gradient-to-r from-indigo-600 to-purple-600 text-white'
                      : 'rounded-bl-sm bg-slate-100 text-slate-800'
                  }`}
                >
                  {msg.text}
                </div>
                <span className="mt-0.5 text-[10px] text-slate-400">
                  {msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                </span>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {chatClosed ? (
        <p className="border-t border-slate-100 bg-slate-50 px-4 py-3 text-center text-xs text-slate-500">
          This split is {poolStatus.toLowerCase()}. Chat is now read-only.
        </p>
      ) : (
        <form onSubmit={handleSend} className="flex items-end gap-2 border-t border-slate-100 p-3">
          <textarea
            rows={1}
            maxLength={1000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend(e);
              }
            }}
            placeholder="Message your split partner…"
            aria-label="Chat message"
            className="max-h-24 flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            aria-label="Send message"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      )}
    </section>
  );
}
