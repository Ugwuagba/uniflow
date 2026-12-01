"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Plus, X } from "lucide-react";
import { createAssignment } from "@/app/actions/assignments";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export interface CreateAssignmentModalProps {
  courseId: string;
}

function defaultDeadlineValue(): string {
  const date = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  date.setHours(23, 59, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Lecturer modal for creating a new assignment with deadline, late policy, and 2-minute defense toggle.
 */
export function CreateAssignmentModal({
  courseId,
}: CreateAssignmentModalProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [deadlineLocal, setDeadlineLocal] = useState("");
  const [requiresVideoDefense, setRequiresVideoDefense] = useState(false);
  const [allowLate, setAllowLate] = useState(false);

  function closeModal() {
    setOpen(false);
    setError(null);
    setLoading(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsedDate = new Date(deadlineLocal);
    if (!deadlineLocal || Number.isNaN(parsedDate.getTime())) {
      setError("Please choose a valid deadline date and time.");
      return;
    }

    setLoading(true);
    try {
      const formData = new FormData();
      formData.set("title", title);
      formData.set("instructions", instructions);
      formData.set("deadline_at", parsedDate.toISOString());
      formData.set("requires_video_defense", String(requiresVideoDefense));
      formData.set("allow_late", String(allowLate));

      const result = await createAssignment(courseId, formData);
      if (!result.ok) {
        setError(result.error ?? "Unable to create assignment.");
        return;
      }

      setTitle("");
      setInstructions("");
      setDeadlineLocal(defaultDeadlineValue());
      setRequiresVideoDefense(false);
      setAllowLate(false);
      closeModal();
      router.refresh();
    } catch {
      setError("Unexpected error while creating assignment.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button
        variant="primary"
        size="md"
        onClick={() => {
          setDeadlineLocal((prev) => prev || defaultDeadlineValue());
          setOpen(true);
        }}
      >
        <Plus className="h-4 w-4" />
        Create Assignment
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-assignment-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            aria-hidden="true"
            onClick={closeModal}
            className="fixed inset-0 bg-foreground/40 backdrop-blur-xs"
          />

          <div className="relative z-10 w-full max-w-lg rounded-2xl border border-border bg-background p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <h2
                  id="create-assignment-title"
                  className="font-heading text-lg font-bold text-foreground"
                >
                  Create Assignment
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Set clear instructions, a hard cutoff, and optional video
                  defense.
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
                label="Assignment Title"
                name="title"
                placeholder="Lab 4: Truss Deflection Report"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />

              <div className="w-full space-y-1.5">
                <label
                  htmlFor="assignment-instructions"
                  className="block text-sm font-medium text-foreground"
                >
                  Instructions
                </label>
                <textarea
                  id="assignment-instructions"
                  name="instructions"
                  rows={4}
                  placeholder="Include your calculation steps and attach a PDF or scanned handwritten pages..."
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="flex w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted/70 focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                />
              </div>

              <Input
                label="Submission Deadline"
                name="deadline_at"
                type="datetime-local"
                required
                value={deadlineLocal}
                onChange={(e) => setDeadlineLocal(e.target.value)}
              />

              <div className="space-y-3 rounded-xl border border-border bg-surface p-3.5">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={requiresVideoDefense}
                    onChange={(e) => setRequiresVideoDefense(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-border accent-brand-maroon"
                  />
                  <div>
                    <span className="block text-sm font-medium text-foreground">
                      Require 2-Minute Video Defense
                    </span>
                    <span className="block text-xs text-muted">
                      Students must attach a walkthrough video capped at 120
                      seconds.
                    </span>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-3 border-t border-border pt-3">
                  <input
                    type="checkbox"
                    checked={allowLate}
                    onChange={(e) => setAllowLate(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-border accent-brand-maroon"
                  />
                  <div>
                    <span className="block text-sm font-medium text-foreground">
                      Allow Late Submissions
                    </span>
                    <span className="block text-xs text-muted">
                      Accept submissions after deadline and automatically flag
                      them as Late.
                    </span>
                  </div>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
                <Button type="button" variant="secondary" onClick={closeModal}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    "Publish Assignment"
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

