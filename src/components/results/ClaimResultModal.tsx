"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, GraduationCap, Loader2, X } from "lucide-react";
import { claimPublishedResult } from "@/app/actions/gpa";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { CourseResult } from "@/types/database";

const LEVEL_OPTIONS = [
  "100L",
  "200L",
  "300L",
  "400L",
  "500L",
  "600L",
  "Postgraduate",
] as const;

export interface ClaimResultModalProps {
  courseId: string;
  courseCode: string;
  creditUnits: number;
  defaultLevel?: string | null;
  defaultSemester?: string | null;
  resultRow: CourseResult;
  open: boolean;
  onClose: () => void;
  onClaimed: () => void;
}

/**
 * Modal allowing a student or course rep to claim a published course result into their GPA tracker.
 */
export function ClaimResultModal({
  courseId,
  courseCode,
  creditUnits,
  defaultLevel,
  defaultSemester,
  resultRow,
  open,
  onClose,
  onClaimed,
}: ClaimResultModalProps) {
  const router = useRouter();
  const resolvedDefaultLevel =
    defaultLevel && LEVEL_OPTIONS.includes(defaultLevel as (typeof LEVEL_OPTIONS)[number])
      ? defaultLevel
      : "100L";
  const resolvedDefaultSemester =
    defaultSemester === "Second Semester" ? "Second Semester" : "First Semester";

  const [level, setLevel] = useState<string>(resolvedDefaultLevel);
  const [semester, setSemester] = useState<string>(resolvedDefaultSemester);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = await claimPublishedResult({
        courseResultId: resultRow.id,
        courseId,
        level,
        semester,
      });

      if (!result.ok) {
        setError(result.error ?? "Unable to add result to GPA tracker.");
        return;
      }

      onClaimed();
      onClose();
      router.refresh();
    } catch {
      setError("Unexpected error while claiming result.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="claim-result-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        onClick={() => !loading && onClose()}
        className="fixed inset-0 bg-foreground/40 backdrop-blur-xs"
      />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-border bg-background p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <Badge variant="maroon" className="mb-1.5">
              GPA Tracker
            </Badge>
            <h2
              id="claim-result-title"
              className="font-heading text-lg font-bold text-foreground"
            >
              Add to My Results
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Confirm your level and semester to save this score to your CGPA.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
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

          {/* Read-only result summary */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface p-3.5 text-xs">
            <div>
              <span className="text-muted">Course Code</span>
              <p className="mt-0.5 font-heading text-sm font-bold text-foreground">
                {courseCode}
              </p>
            </div>
            <div>
              <span className="text-muted">Credit Units</span>
              <p className="mt-0.5 text-sm font-semibold text-foreground">
                {creditUnits} {creditUnits === 1 ? "Unit" : "Units"}
              </p>
            </div>
            <div>
              <span className="text-muted">Score &amp; Grade</span>
              <p className="mt-0.5 text-sm font-semibold text-foreground">
                {resultRow.score ?? "—"} &bull; {resultRow.grade ?? "—"}
              </p>
            </div>
            <div>
              <span className="text-muted">Grade Point (GP)</span>
              <p className="mt-0.5 font-mono text-sm font-bold text-brand-maroon">
                {resultRow.grade_point !== null
                  ? Number(resultRow.grade_point).toFixed(1)
                  : "—"}
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="w-full space-y-1.5">
              <label
                htmlFor="claim-level"
                className="block text-sm font-medium text-foreground"
              >
                Level
              </label>
              <select
                id="claim-level"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
              >
                {LEVEL_OPTIONS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>

            <div className="w-full space-y-1.5">
              <label
                htmlFor="claim-semester"
                className="block text-sm font-medium text-foreground"
              >
                Semester
              </label>
              <select
                id="claim-semester"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
              >
                <option value="First Semester">First Semester</option>
                <option value="Second Semester">Second Semester</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
            <Button
              type="button"
              variant="secondary"
              disabled={loading}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <GraduationCap className="h-4 w-4" />
                  Save to GPA Tracker
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

