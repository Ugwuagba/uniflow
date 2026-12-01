"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CalendarPlus, Loader2, X } from "lucide-react";
import { scheduleLiveSession } from "@/app/actions/live";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export interface ScheduleSessionModalProps {
  courseId: string;
  courseCode: string;
}

function defaultScheduledValue(): string {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  date.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Lecturer modal for scheduling an upcoming LiveKit classroom session.
 */
export function ScheduleSessionModal({
  courseId,
  courseCode,
}: ScheduleSessionModalProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [scheduledLocal, setScheduledLocal] = useState("");

  function closeModal() {
    if (loading) return;
    setOpen(false);
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsedDate = new Date(scheduledLocal);
    if (!scheduledLocal || Number.isNaN(parsedDate.getTime())) {
      setError("Please choose a valid date and time.");
      return;
    }

    setLoading(true);
    try {
      const formData = new FormData();
      formData.set("title", title);
      formData.set("scheduled_at", parsedDate.toISOString());

      const result = await scheduleLiveSession(courseId, formData);
      if (!result.ok) {
        setError(result.error ?? "Unable to schedule live class.");
        return;
      }

      setTitle("");
      setScheduledLocal(defaultScheduledValue());
      setOpen(false);
      router.refresh();
    } catch {
      setError("Unexpected error while scheduling class.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        size="md"
        onClick={() => {
          setScheduledLocal((prev) => prev || defaultScheduledValue());
          setOpen(true);
        }}
      >
        <CalendarPlus className="h-4 w-4 text-brand-maroon" />
        Schedule Class
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="schedule-session-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            aria-hidden="true"
            onClick={closeModal}
            className="fixed inset-0 bg-foreground/40 backdrop-blur-xs"
          />

          <div className="relative z-10 w-full max-w-md rounded-2xl border border-border bg-background p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <h2
                  id="schedule-session-title"
                  className="font-heading text-lg font-bold text-foreground"
                >
                  Schedule Live Class
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Enrolled {courseCode} students will receive an instant
                  notification.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted transition-colors hover:bg-surface hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              <Input
                label="Lecture / Topic Title"
                name="title"
                placeholder="Week 6: Influence Lines & Moving Loads"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />

              <Input
                label="Date & Time"
                name="scheduled_at"
                type="datetime-local"
                required
                value={scheduledLocal}
                onChange={(e) => setScheduledLocal(e.target.value)}
              />

              <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={loading}
                  onClick={closeModal}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Scheduling...
                    </>
                  ) : (
                    "Schedule Class"
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}

