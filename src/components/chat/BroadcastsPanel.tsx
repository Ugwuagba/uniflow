"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BellRing,
  Check,
  CheckCircle2,
  Loader2,
  Mail,
  Megaphone,
  MessageCircle,
  Send,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import type { Broadcast, BroadcastChannel, UserRole } from "@/types/database";

export interface BroadcastDeliveryCounts {
  queued: number;
  sent: number;
  failed: number;
}

export interface BroadcastHistoryItem extends Broadcast {
  sender_name: string;
  sender_role: UserRole;
  deliverySummary: Record<BroadcastChannel, BroadcastDeliveryCounts>;
}

export interface BroadcastsPanelProps {
  courseId: string;
  canSendBroadcasts: boolean;
  broadcasts: BroadcastHistoryItem[];
}

const CHANNEL_OPTIONS: {
  id: BroadcastChannel;
  label: string;
  icon: typeof BellRing;
}[] = [
  { id: "in_app", label: "In-App", icon: BellRing },
  { id: "email", label: "Email", icon: Mail },
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle },
];

const CHANNEL_LABELS: Record<BroadcastChannel, string> = {
  in_app: "In-App",
  email: "Email",
  whatsapp: "WhatsApp",
};

function formatBroadcastTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Multi-channel broadcast composer (Lecturer/Course Rep) and course broadcast history feed.
 */
export function BroadcastsPanel({
  courseId,
  canSendBroadcasts,
  broadcasts,
}: BroadcastsPanelProps) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [channels, setChannels] = useState<BroadcastChannel[]>(["in_app"]);

  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    text: string;
    warnings: string[];
  } | null>(null);

  function toggleChannel(channel: BroadcastChannel) {
    setChannels((prev) =>
      prev.includes(channel)
        ? prev.filter((c) => c !== channel)
        : [...prev, channel]
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setConfirmation(null);

    if (!title.trim() || !message.trim()) {
      setError("Please enter both a broadcast title and message.");
      return;
    }

    if (channels.length === 0) {
      setError("Select at least one channel (In-App, Email, or WhatsApp).");
      return;
    }

    setSending(true);
    try {
      const response = await fetch("/api/broadcasts/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId,
          title: title.trim(),
          message: message.trim(),
          channels,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        broadcastId?: string;
        recipientCount?: number;
        warnings?: string[];
        error?: string;
      } | null;

      if (!response.ok || !payload?.broadcastId) {
        setError(payload?.error ?? "Failed to send broadcast.");
        return;
      }

      const count = payload.recipientCount ?? 0;
      setTitle("");
      setMessage("");
      setConfirmation({
        text: `Broadcast sent! Reached ${count} enrolled ${
          count === 1 ? "student" : "students"
        }.`,
        warnings: payload.warnings ?? [],
      });
      router.refresh();
    } catch {
      setError("Network error while dispatching broadcast.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Staff Composer */}
      {canSendBroadcasts ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-brand-maroon" />
              New Urgent Broadcast
            </CardTitle>
            <CardDescription>
              Push class updates simultaneously to In-App Notifications, Email,
              and WhatsApp.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              {confirmation ? (
                <div
                  role="status"
                  className="space-y-1.5 rounded-lg border border-success-border bg-success-bg px-3.5 py-2.5 text-xs font-medium text-success"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{confirmation.text}</span>
                  </div>
                  {confirmation.warnings.map((w) => (
                    <p key={w} className="pl-6 text-[11px] text-warning">
                      Note: {w}
                    </p>
                  ))}
                </div>
              ) : null}

              <Input
                label="Broadcast Title"
                name="title"
                placeholder="Venue moved to LT-2 for today's 10 AM class"
                required
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />

              <div className="w-full space-y-1.5">
                <label
                  htmlFor="broadcast-message"
                  className="block text-sm font-medium text-foreground"
                >
                  Message
                </label>
                <textarea
                  id="broadcast-message"
                  rows={3}
                  required
                  maxLength={2000}
                  placeholder="Please bring your lab manual and calculator. Live stream link is also open in the Live Class tab."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="flex w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted/70 focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                />
              </div>

              <div className="space-y-2">
                <span className="block text-sm font-medium text-foreground">
                  Delivery Channels
                </span>
                <div className="flex flex-wrap gap-2">
                  {CHANNEL_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = channels.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleChannel(opt.id)}
                        aria-pressed={active}
                        className={cn(
                          "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                          active
                            ? "border-brand-maroon bg-brand-tint text-brand-maroon"
                            : "border-border bg-background text-muted hover:bg-surface hover:text-foreground"
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{opt.label}</span>
                        {active ? <Check className="h-3 w-3" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end border-t border-border pt-4">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={sending}
                >
                  {sending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Dispatching...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      Send Broadcast
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Broadcast History Feed */}
      <div className="space-y-3">
        <h3 className="font-heading text-sm font-semibold uppercase tracking-wider text-muted">
          Broadcast History ({broadcasts.length})
        </h3>

        {broadcasts.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-brand-border bg-brand-tint text-brand-maroon">
                <Megaphone className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-semibold text-foreground">
                No urgent broadcasts yet
              </p>
              <p className="mt-1 max-w-sm text-xs text-muted">
                {canSendBroadcasts
                  ? "Use the composer above to push urgent updates across In-App, Email, and WhatsApp."
                  : "Urgent class announcements from your lecturer or course rep will appear here."}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {broadcasts.map((item) => {
              const totals = (
                Object.values(
                  item.deliverySummary
                ) as BroadcastDeliveryCounts[]
              ).reduce(
                (acc, c) => ({
                  sent: acc.sent + c.sent,
                  queued: acc.queued + c.queued,
                  failed: acc.failed + c.failed,
                }),
                { sent: 0, queued: 0, failed: 0 }
              );

              return (
                <Card key={item.id}>
                  <CardContent className="space-y-3 p-5">
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-heading text-base font-semibold text-foreground">
                            {item.title}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                          <span className="font-medium text-foreground">
                            {item.sender_name}
                          </span>
                          {item.sender_role === "lecturer" ||
                          item.sender_role === "admin" ? (
                            <Badge variant="maroon" className="text-[10px]">
                              Lecturer
                            </Badge>
                          ) : item.sender_role === "course_rep" ? (
                            <span className="inline-flex items-center rounded-full border border-foreground bg-foreground px-2 py-0 text-[10px] font-medium leading-tight text-background">
                              Course Rep
                            </span>
                          ) : null}
                          <span>&bull;</span>
                          <span>{formatBroadcastTime(item.created_at)}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.channels.map((ch) => (
                          <Badge key={ch} variant="default">
                            {CHANNEL_LABELS[ch] ?? ch}
                          </Badge>
                        ))}
                      </div>
                    </div>

                    <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">
                      {item.message}
                    </p>

                    {canSendBroadcasts ? (
                      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs">
                        <span className="font-semibold text-success">
                          {totals.sent} Sent
                        </span>
                        {totals.queued > 0 ? (
                          <span className="text-warning">
                            &bull; {totals.queued} Queued
                          </span>
                        ) : null}
                        <span
                          className={
                            totals.failed > 0 ? "text-danger" : "text-muted"
                          }
                        >
                          &bull; {totals.failed} Failed
                        </span>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

