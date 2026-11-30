"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Plus, X } from "lucide-react";
import { joinCourseByCode } from "@/app/actions/courses";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

/**
 * Student / Course Rep modal trigger and form for enrolling in a course via 6-character join code.
 */
export function JoinCourseModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resetAndClose() {
    setOpen(false);
    setError(null);
    setLoading(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = await joinCourseByCode(joinCode);
      if (!result.ok) {
        setError(result.error ?? "Unable to join course.");
        return;
      }

      setJoinCode("");
      resetAndClose();
      router.refresh();
    } catch {
      setError("Unexpected error while joining course.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button variant="primary" size="md" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Join Course
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="join-course-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            aria-hidden="true"
            onClick={resetAndClose}
            className="fixed inset-0 bg-foreground/40 backdrop-blur-xs"
          />

          <div className="relative z-10 w-full max-w-md rounded-2xl border border-border bg-background p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <h2
                  id="join-course-title"
                  className="font-heading text-lg font-bold text-foreground"
                >
                  Join a Course
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Enter the 6-character code shared by your lecturer.
                </p>
              </div>
              <button
                type="button"
                onClick={resetAndClose}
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
                label="6-Character Join Code"
                name="join_code"
                placeholder="UF8X2K"
                maxLength={6}
                required
                value={joinCode}
                onChange={(e) =>
                  setJoinCode(
                    e.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase()
                  )
                }
                className="font-mono text-base font-semibold tracking-widest uppercase"
                hint="Example: UF8X2K"
              />

              <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={resetAndClose}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Joining...
                    </>
                  ) : (
                    "Join Course"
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

