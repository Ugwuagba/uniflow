"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, ChevronRight, Circle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Notification } from "@/types/database";

export interface CourseLinkOption {
  id: string;
  course_code: string;
}

export interface ResolvableNotification extends Notification {
  type?: string | null;
  course_id?: string | null;
}

export interface NotificationBellProps {
  userId: string;
  initialNotifications: Notification[];
  courseLinks?: CourseLinkOption[];
  fallbackHref?: string;
  align?: "left" | "right";
}

type CourseTabSlug =
  | "overview"
  | "assignments"
  | "live"
  | "results"
  | "textbooks"
  | "chat";

function inferNotificationTab(
  notification: ResolvableNotification
): CourseTabSlug | null {
  const haystack = [
    notification.type ?? "",
    notification.title ?? "",
    notification.message ?? "",
  ]
    .join(" ")
    .toLowerCase();

  if (/\b(broadcast|chat|announcement|pinned)\b/.test(haystack)) {
    return "chat";
  }
  if (/\b(textbook|textbooks|receipt|handover|paid list)\b/.test(haystack)) {
    return "textbooks";
  }
  if (/\b(live|livekit|classroom)\b/.test(haystack)) {
    return "live";
  }
  if (/\b(result|results|broadsheet)\b/.test(haystack)) {
    return "results";
  }
  if (/\b(graded|assignment|assignments|submission|submitted|deadline)\b/.test(haystack)) {
    return "assignments";
  }
  if (/\b(course rep|assigned)\b/.test(haystack)) {
    return "overview";
  }

  return null;
}

function matchCourseIdFromText(
  notification: ResolvableNotification,
  courseLinks: CourseLinkOption[]
): string | null {
  if (courseLinks.length === 0) return null;

  const text = `${notification.title ?? ""} ${notification.message ?? ""}`;
  const normalizedText = text.toUpperCase();
  const compactText = normalizedText.replace(/[^A-Z0-9]/g, "");

  const sorted = [...courseLinks].sort(
    (a, b) => b.course_code.length - a.course_code.length
  );

  for (const course of sorted) {
    const code = course.course_code.trim().toUpperCase();
    if (!code) continue;
    if (normalizedText.includes(code)) {
      return course.id;
    }
    const compactCode = code.replace(/[^A-Z0-9]/g, "");
    if (compactCode.length >= 4 && compactText.includes(compactCode)) {
      return course.id;
    }
  }

  return null;
}

/**
 * Resolves a notification to its deep-link destination, preserving explicit links and inferring
 * missing course tab parameters or course IDs from notification metadata and course codes.
 */
export function resolveNotificationHref(
  notification: ResolvableNotification,
  options?: {
    courseLinks?: CourseLinkOption[];
    fallbackHref?: string;
  }
): string {
  const fallbackHref = options?.fallbackHref ?? "/student";
  const courseLinks = options?.courseLinks ?? [];
  const rawLink = notification.link?.trim();

  if (rawLink) {
    if (rawLink.startsWith("/courses/") && !rawLink.includes("tab=")) {
      const inferredTab = inferNotificationTab(notification);
      if (inferredTab) {
        const separator = rawLink.includes("?") ? "&" : "?";
        return `${rawLink}${separator}tab=${inferredTab}`;
      }
    }
    return rawLink;
  }

  const courseId =
    notification.course_id?.trim() ||
    matchCourseIdFromText(notification, courseLinks);

  if (courseId) {
    const inferredTab = inferNotificationTab(notification);
    return inferredTab
      ? `/courses/${courseId}?tab=${inferredTab}`
      : `/courses/${courseId}`;
  }

  return fallbackHref;
}

function formatNotifTime(iso: string, nowMs: number | null): string {
  if (nowMs === null) {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  }
  const diffSec = Math.floor(
    (nowMs - new Date(iso).getTime()) / 1000
  );
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

/**
 * Live Supabase Realtime in-app notification bell with dropdown and mark-as-read actions.
 */
export function NotificationBell({
  userId,
  initialNotifications,
  courseLinks = [],
  fallbackHref = "/student",
  align = "right",
}: NotificationBellProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [notifications, setNotifications] =
    useState<Notification[]>(initialNotifications);
  const [markingAll, setMarkingAll] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const supabase = createClient();
    const instanceId = Math.random().toString(36).slice(2);

    const channel = supabase
      .channel(`user-notifications-${userId}-${instanceId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const incoming = payload.new as Notification;
          setNotifications((prev) => {
            if (prev.some((n) => n.id === incoming.id)) return prev;
            return [incoming, ...prev].slice(0, 15);
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const updated = payload.new as Notification;
          setNotifications((prev) =>
            prev.map((n) => (n.id === updated.id ? updated : n))
          );
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  useEffect(() => {
    if (!open) return;

    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  function handleNotificationClick(notification: Notification) {
    if (!notification.is_read) {
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === notification.id ? { ...n, is_read: true } : n
        )
      );
      const supabase = createClient();
      void supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("id", notification.id)
        .eq("user_id", userId);
    }

    const targetHref = resolveNotificationHref(notification, {
      courseLinks,
      fallbackHref,
    });

    setOpen(false);
    router.push(targetHref);
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      const supabase = createClient();
      await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("user_id", userId)
        .eq("is_read", false);
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={`Notifications (${unreadCount} unread)`}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors hover:bg-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-maroon"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="region"
          aria-label="Notifications list"
          className={cn(
            "absolute top-11 z-50 w-80 max-w-[90vw] overflow-hidden rounded-xl border border-border bg-background shadow-xl",
            align === "left" ? "left-0" : "right-0"
          )}
        >
          <div className="flex items-center justify-between border-b border-border bg-surface px-4 py-2.5">
            <span className="font-heading text-xs font-bold uppercase tracking-wider text-foreground">
              Notifications
            </span>
            {unreadCount > 0 ? (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-maroon hover:underline cursor-pointer disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all as read
              </button>
            ) : (
              <span className="text-[11px] text-muted">All caught up</span>
            )}
          </div>

          <div className="max-h-80 divide-y divide-border overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-muted">
                No notifications yet. Class alerts, grades, and textbook updates
                will appear here live.
              </div>
            ) : (
              notifications.map((notif) => (
                <button
                  key={notif.id}
                  type="button"
                  onClick={() => handleNotificationClick(notif)}
                  className={cn(
                    "group flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-surface cursor-pointer focus-visible:outline-none focus-visible:bg-surface",
                    !notif.is_read && "bg-brand-tint/60"
                  )}
                >
                  <span className="mt-1.5 shrink-0">
                    {notif.is_read ? (
                      <Circle className="h-2 w-2 text-border" />
                    ) : (
                      <span className="block h-2 w-2 rounded-full bg-brand-maroon" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="truncate text-xs font-semibold text-foreground group-hover:text-brand-maroon">
                      {notif.title}
                    </p>
                    <p className="line-clamp-2 text-xs text-muted">
                      {notif.message}
                    </p>
                    <p className="text-[10px] text-muted">
                      {formatNotifTime(notif.created_at, nowMs)}
                    </p>
                  </div>
                  <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-muted opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-maroon group-hover:opacity-100" />
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
