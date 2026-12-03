"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Megaphone,
  MessageSquare,
  Pin,
  PinOff,
  Send,
  Trash2,
} from "lucide-react";
import {
  deleteCourseMessage,
  sendCourseMessage,
  togglePinMessage,
  type CourseMessageWithSender,
} from "@/app/actions/chat";
import {
  BroadcastsPanel,
  type BroadcastHistoryItem,
} from "@/components/chat/BroadcastsPanel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { CourseMessage, UserRole } from "@/types/database";

export interface ChatParticipantInfo {
  id: string;
  fullName: string;
  role: UserRole;
}

export interface CourseChatTabProps {
  courseId: string;
  currentUserId: string;
  isLecturer?: boolean;
  canPin: boolean;
  canDeleteAny: boolean;
  initialMessages: CourseMessageWithSender[];
  initialPinnedMessages: CourseMessageWithSender[];
  participants: ChatParticipantInfo[];
  broadcasts: BroadcastHistoryItem[];
}

type ChatSubView = "discussion" | "broadcasts";

function formatMessageTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function mergeMessages(
  existing: CourseMessageWithSender[],
  incoming: CourseMessageWithSender
): CourseMessageWithSender[] {
  const index = existing.findIndex((m) => m.id === incoming.id);
  if (index >= 0) {
    const next = [...existing];
    next[index] = incoming;
    return next;
  }
  return [...existing, incoming].sort(
    (a, b) =>
      new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

/**
 * Supabase Realtime course discussion tab with pinned banner, live feed, and broadcast slot.
 */
export function CourseChatTab({
  courseId,
  currentUserId,
  isLecturer = false,
  canPin,
  canDeleteAny,
  initialMessages,
  initialPinnedMessages,
  participants,
  broadcasts,
}: CourseChatTabProps) {
  const [subView, setSubView] = useState<ChatSubView>(
    isLecturer ? "broadcasts" : "discussion"
  );
  const activeSubView: ChatSubView = isLecturer ? "broadcasts" : subView;
  const [messages, setMessages] =
    useState<CourseMessageWithSender[]>(initialMessages);
  const [extraPinned, setExtraPinned] = useState<CourseMessageWithSender[]>(
    initialPinnedMessages
  );
  const [pinnedExpanded, setPinnedExpanded] = useState(true);

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [busyMessageId, setBusyMessageId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const senderDirectoryRef = useRef<Map<string, ChatParticipantInfo>>(new Map());

  useEffect(() => {
    const map = new Map<string, ChatParticipantInfo>();
    participants.forEach((p) => map.set(p.id, p));
    initialMessages.forEach((m) => {
      if (!map.has(m.sender_id)) {
        map.set(m.sender_id, {
          id: m.sender_id,
          fullName: m.sender_name,
          role: m.sender_role,
        });
      }
    });
    initialPinnedMessages.forEach((m) => {
      if (!map.has(m.sender_id)) {
        map.set(m.sender_id, {
          id: m.sender_id,
          fullName: m.sender_name,
          role: m.sender_role,
        });
      }
    });
    senderDirectoryRef.current = map;
  }, [participants, initialMessages, initialPinnedMessages]);

  useEffect(() => {
    if (activeSubView === "discussion") {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, activeSubView]);

  // Subscribe to Supabase Realtime changes for this course's messages (students & course reps only).
  useEffect(() => {
    if (isLecturer) return;

    const supabase = createClient();

    async function enrichRawMessage(
      raw: CourseMessage
    ): Promise<CourseMessageWithSender> {
      const known = senderDirectoryRef.current.get(raw.sender_id);
      if (known) {
        return {
          ...raw,
          sender_name: known.fullName,
          sender_role: known.role,
        };
      }

      const { data: userRow } = await supabase
        .from("users")
        .select("id, full_name, role")
        .eq("id", raw.sender_id)
        .maybeSingle();

      const info: ChatParticipantInfo = {
        id: raw.sender_id,
        fullName: userRow?.full_name ?? "Course Member",
        role: userRow?.role ?? "student",
      };
      senderDirectoryRef.current.set(raw.sender_id, info);

      return {
        ...raw,
        sender_name: info.fullName,
        sender_role: info.role,
      };
    }

    const instanceId = Math.random().toString(36).slice(2);
    const channel = supabase
      .channel(`course-chat-${courseId}-${instanceId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "course_messages",
          filter: `course_id=eq.${courseId}`,
        },
        async (payload) => {
          const raw = payload.new as CourseMessage;
          const enriched = await enrichRawMessage(raw);
          setMessages((prev) => mergeMessages(prev, enriched));
          if (enriched.is_pinned) {
            setExtraPinned((prev) => mergeMessages(prev, enriched));
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "course_messages",
          filter: `course_id=eq.${courseId}`,
        },
        async (payload) => {
          const raw = payload.new as CourseMessage;
          const enriched = await enrichRawMessage(raw);
          setMessages((prev) =>
            prev.map((m) => (m.id === enriched.id ? enriched : m))
          );
          setExtraPinned((prev) => {
            const without = prev.filter((m) => m.id !== enriched.id);
            return enriched.is_pinned ? mergeMessages(without, enriched) : without;
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "course_messages",
          filter: `course_id=eq.${courseId}`,
        },
        (payload) => {
          const deletedId = (payload.old as Partial<CourseMessage>)?.id;
          if (!deletedId) return;
          setMessages((prev) => prev.filter((m) => m.id !== deletedId));
          setExtraPinned((prev) => prev.filter((m) => m.id !== deletedId));
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [courseId, isLecturer]);

  const pinnedMessages = useMemo(() => {
    const map = new Map<string, CourseMessageWithSender>();
    extraPinned.forEach((m) => {
      if (m.is_pinned) map.set(m.id, m);
    });
    messages.forEach((m) => {
      if (m.is_pinned) map.set(m.id, m);
    });
    return Array.from(map.values()).sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
  }, [extraPinned, messages]);

  async function submitCurrentMessage() {
    const trimmed = draft.trim();
    if (!trimmed || sending) return;

    setError(null);
    setSending(true);
    try {
      const result = await sendCourseMessage(courseId, trimmed);
      if (!result.ok || !result.data) {
        setError(result.error ?? "Failed to send message.");
        return;
      }

      const created = result.data;
      setDraft("");
      setMessages((prev) => mergeMessages(prev, created));
    } catch {
      setError("Unable to send message right now.");
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitCurrentMessage();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submitCurrentMessage();
    }
  }

  async function handleTogglePin(message: CourseMessageWithSender) {
    setError(null);
    setBusyMessageId(message.id);
    const nextPinned = !message.is_pinned;

    try {
      const result = await togglePinMessage(message.id, courseId, nextPinned);
      if (!result.ok) {
        setError(result.error ?? "Could not update pin status.");
        return;
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === message.id ? { ...m, is_pinned: nextPinned } : m
        )
      );
      setExtraPinned((prev) => {
        const without = prev.filter((m) => m.id !== message.id);
        return nextPinned
          ? mergeMessages(without, { ...message, is_pinned: true })
          : without;
      });
    } finally {
      setBusyMessageId(null);
    }
  }

  async function handleDelete(messageId: string) {
    setError(null);
    setBusyMessageId(messageId);
    try {
      const result = await deleteCourseMessage(messageId, courseId);
      if (!result.ok) {
        setError(result.error ?? "Could not delete message.");
        return;
      }
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      setExtraPinned((prev) => prev.filter((m) => m.id !== messageId));
    } finally {
      setBusyMessageId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Header & sub-view toggle */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-heading text-lg font-semibold text-foreground">
            {isLecturer ? "Urgent Broadcasts" : "Course Chat & Broadcasts"}
          </h2>
          <p className="text-sm text-muted">
            {isLecturer
              ? "Push urgent class announcements via In-App Notifications, Email, and WhatsApp."
              : "Real-time class discussion with pinned announcements from your course rep."}
          </p>
        </div>

        {!isLecturer ? (
          <div className="inline-flex rounded-xl border border-border bg-surface p-1 self-start">
            <button
              type="button"
              onClick={() => setSubView("discussion")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                activeSubView === "discussion"
                  ? "bg-background text-brand-maroon shadow-xs border border-brand-border"
                  : "text-muted hover:text-foreground"
              )}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Discussion
            </button>
            <button
              type="button"
              onClick={() => setSubView("broadcasts")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                activeSubView === "broadcasts"
                  ? "bg-background text-brand-maroon shadow-xs border border-brand-border"
                  : "text-muted hover:text-foreground"
              )}
            >
              <Megaphone className="h-3.5 w-3.5" />
              Urgent Broadcasts
            </button>
          </div>
        ) : null}
      </div>

      {activeSubView === "broadcasts" ? (
        <BroadcastsPanel
          courseId={courseId}
          canSendBroadcasts={canPin}
          broadcasts={broadcasts}
        />
      ) : (
        <Card className="flex h-[36rem] flex-col overflow-hidden">
          {/* Collapsible Pinned Banner */}
          {pinnedMessages.length > 0 ? (
            <div className="border-b border-brand-border bg-brand-tint px-4 py-2.5">
              <button
                type="button"
                onClick={() => setPinnedExpanded((prev) => !prev)}
                className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold text-brand-maroon cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Pin className="h-3.5 w-3.5" />
                  {pinnedMessages.length}{" "}
                  {pinnedMessages.length === 1
                    ? "Pinned Announcement"
                    : "Pinned Announcements"}
                </span>
                {pinnedExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>

              {pinnedExpanded ? (
                <div className="mt-2 max-h-32 space-y-2 overflow-y-auto pr-1">
                  {pinnedMessages.map((pinned) => (
                    <div
                      key={pinned.id}
                      className="flex items-start justify-between gap-3 rounded-lg border border-brand-border bg-background/90 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-foreground">
                            {pinned.sender_name}
                          </span>
                          <span className="text-[11px] text-muted">
                            &bull; {formatMessageTime(pinned.created_at)}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-foreground">
                          {pinned.content}
                        </p>
                      </div>
                      {canPin ? (
                        <button
                          type="button"
                          disabled={busyMessageId === pinned.id}
                          onClick={() => handleTogglePin(pinned)}
                          title="Unpin message"
                          aria-label="Unpin message"
                          className="shrink-0 rounded p-1 text-muted hover:bg-surface hover:text-brand-maroon"
                        >
                          <PinOff className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Live Message Feed */}
          <div className="flex-1 space-y-4 overflow-y-auto bg-surface/50 p-4 sm:p-5">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-brand-border bg-brand-tint text-brand-maroon">
                  <MessageSquare className="h-5 w-5" />
                </div>
                <p className="mt-3 text-sm font-semibold text-foreground">
                  Start the class discussion
                </p>
                <p className="mt-1 max-w-xs text-xs text-muted">
                  Ask questions, clarify assignment details, or share quick
                  reminders with everyone in this course.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isOwn = msg.sender_id === currentUserId;
                const canDelete = isOwn || canDeleteAny;
                const isBusy = busyMessageId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className={cn(
                      "group flex flex-col",
                      isOwn ? "items-end" : "items-start"
                    )}
                  >
                    <div
                      className={cn(
                        "mb-1 flex flex-wrap items-center gap-1.5 text-xs",
                        isOwn ? "justify-end" : "justify-start"
                      )}
                    >
                      <span className="font-semibold text-foreground">
                        {isOwn ? "You" : msg.sender_name}
                      </span>

                      {msg.sender_role === "lecturer" ||
                      msg.sender_role === "admin" ? (
                        <Badge variant="maroon" className="px-2 py-0 text-[10px]">
                          Lecturer
                        </Badge>
                      ) : msg.sender_role === "course_rep" ? (
                        <span className="inline-flex items-center rounded-full border border-foreground bg-foreground px-2 py-0 text-[10px] font-medium leading-tight text-background">
                          Course Rep
                        </span>
                      ) : null}

                      <span className="text-[11px] text-muted">
                        {formatMessageTime(msg.created_at)}
                      </span>
                    </div>

                    <div
                      className={cn(
                        "flex max-w-[85%] items-start gap-2 sm:max-w-[75%]",
                        isOwn ? "flex-row-reverse" : "flex-row"
                      )}
                    >
                      <div
                        className={cn(
                          "rounded-2xl border px-3.5 py-2.5 text-sm leading-relaxed shadow-2xs",
                          isOwn
                            ? "border-brand-maroon bg-brand-maroon text-white rounded-tr-xs"
                            : "border-border bg-background text-foreground rounded-tl-xs"
                        )}
                      >
                        <p className="whitespace-pre-wrap break-words">
                          {msg.content}
                        </p>
                      </div>

                      {(canPin || canDelete) ? (
                        <div className="flex shrink-0 items-center gap-1 pt-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100">
                          {canPin ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleTogglePin(msg)}
                              aria-label={
                                msg.is_pinned ? "Unpin message" : "Pin message"
                              }
                              title={
                                msg.is_pinned ? "Unpin message" : "Pin message"
                              }
                              className={cn(
                                "inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-muted transition-colors hover:text-brand-maroon cursor-pointer",
                                msg.is_pinned &&
                                  "border-brand-border bg-brand-tint text-brand-maroon"
                              )}
                            >
                              {msg.is_pinned ? (
                                <PinOff className="h-3.5 w-3.5" />
                              ) : (
                                <Pin className="h-3.5 w-3.5" />
                              )}
                            </button>
                          ) : null}

                          {canDelete ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(msg.id)}
                              aria-label="Delete message"
                              title="Delete message"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-muted transition-colors hover:border-danger-border hover:bg-danger-bg hover:text-danger cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Sticky Bottom Composer */}
          <form
            onSubmit={handleFormSubmit}
            className="border-t border-border bg-background p-3 sm:p-4"
          >
            {error ? (
              <div
                role="alert"
                className="mb-2.5 flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg px-3 py-2 text-xs font-medium text-danger"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="flex items-end gap-2.5">
              <div className="flex-1">
                <textarea
                  rows={2}
                  maxLength={1500}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Write a message to the class... (Enter to send, Shift+Enter for new line)"
                  aria-label="Course chat message"
                  className="flex w-full resize-none rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted/70 focus:border-brand-maroon focus:bg-background focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={sending || !draft.trim()}
                className="h-11 px-4"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    <span className="hidden sm:inline">Send</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}

