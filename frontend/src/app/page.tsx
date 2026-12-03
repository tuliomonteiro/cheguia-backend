"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import * as api from "@/lib/api";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useMessages } from "@/lib/i18n";

function sourceLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export default function ChatPage() {
  const { user, accessToken, loading, logout } = useAuth();
  const router = useRouter();
  const t = useMessages(user?.language_preference);

  const [sessions, setSessions] = useState<api.ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<api.Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Mobile-only: below md the session list is an off-canvas drawer.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Session id of the send in flight (else null). The server commits the
  // user message before the slow AI call, so a session GET landing mid-send
  // already contains it — letting that snapshot or the append win blindly
  // duplicates message ids (React duplicate-key error).
  const sendingToRef = useRef<string | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  useEffect(() => {
    if (!accessToken) return;
    let ignore = false;
    api.listSessions(accessToken).then((list) => {
      if (ignore) return;
      setSessions(list);
      setActiveSessionId((prev) => prev ?? list[0]?.id ?? null);
    });
    return () => {
      ignore = true;
    };
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken || !activeSessionId) return;
    let ignore = false;
    api
      .getSession(accessToken, activeSessionId)
      .then((detail) => {
        if (!ignore && sendingToRef.current !== activeSessionId) {
          setMessages(detail.messages);
        }
      })
      .catch(() => {
        if (!ignore) setMessages([]);
      });
    return () => {
      ignore = true;
    };
  }, [accessToken, activeSessionId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  async function handleNewSession() {
    if (!accessToken) return;
    const session = await api.createSession(accessToken);
    setSessions((prev) => [session, ...prev]);
    setActiveSessionId(session.id);
    setMessages([]);
    setDrawerOpen(false);
  }

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !input.trim() || sending) return;

    setError(null);
    setSending(true);
    const content = input.trim();
    setInput("");

    try {
      let sessionId = activeSessionId;
      if (!sessionId) {
        const session = await api.createSession(accessToken);
        setSessions((prev) => [session, ...prev]);
        setActiveSessionId(session.id);
        sessionId = session.id;
      }
      sendingToRef.current = sessionId;

      setMessages((prev) => [
        ...prev,
        {
          id: `pending-${Date.now()}`,
          role: "user",
          content,
          sources: [],
          feedback: null,
          created_at: new Date().toISOString(),
        },
      ]);

      const result = await api.sendMessage(accessToken, sessionId, content);
      if (activeSessionIdRef.current === sessionId) {
        setMessages((prev) => {
          const kept = prev.filter((m) => !m.id.startsWith("pending-"));
          const ids = new Set(kept.map((m) => m.id));
          const turn = [result.user, result.assistant].filter((m) => !ids.has(m.id));
          return [...kept, ...turn];
        });
      }
      api.listSessions(accessToken).then(setSessions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.sendFailed);
      setMessages((prev) => prev.filter((m) => !m.id.startsWith("pending-")));
    } finally {
      sendingToRef.current = null;
      setSending(false);
    }
  }

  async function handleDeleteSession(id: string) {
    if (!accessToken || !window.confirm(t.deleteConfirm)) return;
    try {
      await api.deleteSession(accessToken, id);
    } catch {
      setError(t.deleteFailed);
      return;
    }
    const rest = sessions.filter((s) => s.id !== id);
    setSessions(rest);
    if (activeSessionId === id) {
      setMessages([]);
      setActiveSessionId(rest[0]?.id ?? null);
    }
  }

  async function handleRate(messageId: string, rating: "up" | "down") {
    if (!accessToken || !activeSessionId) return;
    const previous = messages;
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, feedback: { id: "pending", rating, comment: "", created_at: "", updated_at: "" } }
          : m,
      ),
    );
    try {
      const feedback = await api.rateMessage(accessToken, activeSessionId, messageId, rating);
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, feedback } : m)));
    } catch {
      setMessages(previous);
      setError(t.feedbackFailed);
    }
  }

  if (loading || !user) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-zinc-500">
        {t.loading}
      </div>
    );
  }

  const activeTitle =
    sessions.find((s) => s.id === activeSessionId)?.title || t.untitledChat;

  return (
    // min-h-0 lets this fill exactly what <body> (h-dvh) leaves after the
    // wake banner, so the input stays pinned instead of the page scrolling.
    <div className="relative flex min-h-0 flex-1 overflow-hidden bg-zinc-50 dark:bg-black">
      {drawerOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 max-w-[85vw] flex-col border-r border-black/10 bg-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] transition-transform duration-200 dark:border-white/10 dark:bg-zinc-900 md:static md:z-auto md:w-64 md:max-w-none md:translate-x-0 md:shrink-0 md:p-0 md:transition-none ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-black/10 p-4 dark:border-white/10">
          <span className="min-w-0 truncate text-sm font-medium text-zinc-900 dark:text-zinc-50">
            {user.email}
          </span>
          <span className="flex shrink-0 gap-3">
            <Link
              href="/settings"
              className="text-xs font-medium text-zinc-500 underline hover:text-zinc-800 dark:hover:text-zinc-200"
            >
              {t.settings}
            </Link>
            <button
              onClick={logout}
              className="text-xs font-medium text-zinc-500 underline hover:text-zinc-800 dark:hover:text-zinc-200"
            >
              {t.signOut}
            </button>
          </span>
        </div>

        <button
          onClick={handleNewSession}
          className="m-3 rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          {t.newChat}
        </button>

        <nav className="flex-1 space-y-1 overflow-y-auto px-2">
          {sessions.map((s) => (
            <div
              key={s.id}
              className={`group flex items-center rounded-md ${
                s.id === activeSessionId
                  ? "bg-zinc-200 dark:bg-zinc-700"
                  : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              <button
                onClick={() => {
                  // Re-selecting the active session must not clear the thread:
                  // the load effect only re-runs when the id actually changes.
                  setDrawerOpen(false);
                  if (s.id === activeSessionId) return;
                  setMessages([]);
                  setActiveSessionId(s.id);
                }}
                className={`min-w-0 flex-1 truncate px-3 py-2 text-left text-sm ${
                  s.id === activeSessionId
                    ? "text-zinc-900 dark:text-zinc-50"
                    : "text-zinc-600 dark:text-zinc-400"
                }`}
              >
                {s.title || t.untitledChat}
              </button>
              <button
                onClick={() => handleDeleteSession(s.id)}
                title={t.deleteChat}
                aria-label={t.deleteChat}
                className="shrink-0 px-3 py-2 text-xs text-zinc-400 hover:text-red-600 md:hidden md:px-2 md:group-hover:block dark:hover:text-red-400"
              >
                ✕
              </button>
            </div>
          ))}
        </nav>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-black/10 px-2 pt-[env(safe-area-inset-top)] dark:border-white/10 md:hidden">
          <button
            onClick={() => setDrawerOpen(true)}
            aria-label={t.openMenu}
            className="rounded-md p-3 text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              <path d="M3 5h14M3 10h14M3 15h14" />
            </svg>
          </button>
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-900 dark:text-zinc-50">
            {activeTitle}
          </span>
          <button
            onClick={handleNewSession}
            aria-label={t.newChat}
            title={t.newChat}
            className="rounded-md p-3 text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
          </button>
        </header>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 md:p-6">
          {messages.length === 0 && (
            <p className="text-center text-sm text-zinc-500">{t.emptyPrompt}</p>
          )}
          <div className="mx-auto flex max-w-2xl flex-col gap-4">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-[90%] min-w-0 break-words rounded-lg md:max-w-[80%] px-4 py-2 text-sm ${
                  m.role === "user"
                    ? "self-end whitespace-pre-wrap bg-zinc-900 text-white dark:bg-zinc-50 dark:text-zinc-900"
                    : "self-start bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-50"
                }`}
              >
                {m.role === "assistant" ? (
                  <div className="prose prose-sm max-w-none dark:prose-invert [&_table]:block [&_table]:overflow-x-auto">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        a: (props) => (
                          <a {...props} target="_blank" rel="noopener noreferrer" />
                        ),
                      }}
                    >
                      {m.content}
                    </ReactMarkdown>
                  </div>
                ) : (
                  m.content
                )}
                {m.sources.length > 0 && (
                  <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs opacity-80">
                    <span>{t.sources}</span>
                    {[...new Set(m.sources)].map((url) => (
                      <a
                        key={url}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:opacity-70"
                      >
                        {sourceLabel(url)}
                      </a>
                    ))}
                  </p>
                )}
                {m.role === "assistant" && (
                  <p className="mt-2 flex gap-2 text-xs">
                    <button
                      onClick={() => handleRate(m.id, "up")}
                      title={t.feedbackUp}
                      aria-label={t.feedbackUp}
                      aria-pressed={m.feedback?.rating === "up"}
                      className={`rounded px-1 ${
                        m.feedback?.rating === "up"
                          ? "opacity-100"
                          : "opacity-50 hover:opacity-100"
                      }`}
                    >
                      👍
                    </button>
                    <button
                      onClick={() => handleRate(m.id, "down")}
                      title={t.feedbackDown}
                      aria-label={t.feedbackDown}
                      aria-pressed={m.feedback?.rating === "down"}
                      className={`rounded px-1 ${
                        m.feedback?.rating === "down"
                          ? "opacity-100"
                          : "opacity-50 hover:opacity-100"
                      }`}
                    >
                      👎
                    </button>
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {error && (
          <p className="px-6 pb-2 text-center text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <form
          onSubmit={handleSend}
          className="flex gap-2 border-t border-black/10 p-3 dark:border-white/10 md:p-4"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t.inputPlaceholder}
            className="min-w-0 flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-50"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {sending ? t.sending : t.send}
          </button>
        </form>

        {/* Sits under the input rather than in the empty state: it has to be
            visible at the moment someone acts on an answer, not only before
            the first question. */}
        <p className="px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          {t.disclaimer}
        </p>
      </section>
    </div>
  );
}
