"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Plus, X } from "lucide-react";
import { addManualGpaRecord } from "@/app/actions/gpa";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  calculateGradeFromScore,
  gradeToGradePoint,
  type LetterGrade,
} from "@/lib/results/grading";
import { cn } from "@/lib/utils";

const LEVEL_OPTIONS = [
  "100L",
  "200L",
  "300L",
  "400L",
  "500L",
  "600L",
  "Postgraduate",
] as const;

const GRADE_OPTIONS: LetterGrade[] = ["A", "B", "C", "D", "E", "F"];

export interface AddManualResultModalProps {
  defaultLevel?: string | null;
}

/**
 * Modal for students and course reps to manually log past or external course grades.
 */
export function AddManualResultModal({
  defaultLevel,
}: AddManualResultModalProps) {
  const router = useRouter();
  const initialLevel =
    defaultLevel &&
    LEVEL_OPTIONS.includes(defaultLevel as (typeof LEVEL_OPTIONS)[number])
      ? defaultLevel
      : "100L";

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [courseCode, setCourseCode] = useState("");
  const [creditUnits, setCreditUnits] = useState("3");
  const [level, setLevel] = useState<string>(initialLevel);
  const [semester, setSemester] = useState<"First Semester" | "Second Semester">(
    "First Semester"
  );
  const [entryMode, setEntryMode] = useState<"score" | "grade">("score");
  const [score, setScore] = useState("");
  const [grade, setGrade] = useState<LetterGrade>("A");

  function closeModal() {
    if (loading) return;
    setOpen(false);
    setError(null);
  }

  const previewSummary =
    entryMode === "score"
      ? score.trim() !== "" && !Number.isNaN(Number(score))
        ? calculateGradeFromScore(Number(score))
        : null
      : {
          grade,
          grade_point: gradeToGradePoint(grade) ?? 0,
        };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    const formData = new FormData();
    formData.set("course_code", courseCode);
    formData.set("credit_units", creditUnits);
    formData.set("level", level);
    formData.set("semester", semester);
    if (entryMode === "score") {
      formData.set("score", score);
    } else {
      formData.set("grade", grade);
    }

    try {
      const result = await addManualGpaRecord(formData);
      if (!result.ok) {
        setError(result.error ?? "Unable to save manual grade.");
        return;
      }

      setCourseCode("");
      setScore("");
      setGrade("A");
      setOpen(false);
      router.refresh();
    } catch {
      setError("Unexpected error while saving result.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button variant="primary" size="md" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Add Manual Result
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-manual-result-title"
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
                  id="add-manual-result-title"
                  className="font-heading text-lg font-bold text-foreground"
                >
                  Add Past or External Course Result
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Log any previous semester course to compute your cumulative
                  CGPA.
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

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Course Code"
                  name="course_code"
                  placeholder="MTH 101"
                  required
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value.toUpperCase())}
                />

                <div className="w-full space-y-1.5">
                  <label
                    htmlFor="manual-credit-units"
                    className="block text-sm font-medium text-foreground"
                  >
                    Credit Units
                  </label>
                  <select
                    id="manual-credit-units"
                    value={creditUnits}
                    onChange={(e) => setCreditUnits(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                  >
                    {[1, 2, 3, 4, 5, 6].map((unit) => (
                      <option key={unit} value={unit}>
                        {unit} {unit === 1 ? "Unit" : "Units"}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="w-full space-y-1.5">
                  <label
                    htmlFor="manual-level"
                    className="block text-sm font-medium text-foreground"
                  >
                    Level
                  </label>
                  <select
                    id="manual-level"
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
                    htmlFor="manual-semester"
                    className="block text-sm font-medium text-foreground"
                  >
                    Semester
                  </label>
                  <select
                    id="manual-semester"
                    value={semester}
                    onChange={(e) =>
                      setSemester(
                        e.target.value as "First Semester" | "Second Semester"
                      )
                    }
                    className="flex h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                  >
                    <option value="First Semester">First Semester</option>
                    <option value="Second Semester">Second Semester</option>
                  </select>
                </div>
              </div>

              {/* Score or Grade mode */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-surface p-1">
                  <button
                    type="button"
                    onClick={() => setEntryMode("score")}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                      entryMode === "score"
                        ? "border border-brand-border bg-background text-brand-maroon shadow-xs"
                        : "text-muted hover:text-foreground"
                    )}
                  >
                    Enter Score (0&ndash;100)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode("grade")}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                      entryMode === "grade"
                        ? "border border-brand-border bg-background text-brand-maroon shadow-xs"
                        : "text-muted hover:text-foreground"
                    )}
                  >
                    Pick Letter Grade (A&ndash;F)
                  </button>
                </div>

                {entryMode === "score" ? (
                  <Input
                    label="Score (0–100)"
                    name="score"
                    type="number"
                    min={0}
                    max={100}
                    required
                    placeholder="76"
                    value={score}
                    onChange={(e) => setScore(e.target.value)}
                  />
                ) : (
                  <div className="w-full space-y-1.5">
                    <label
                      htmlFor="manual-grade"
                      className="block text-sm font-medium text-foreground"
                    >
                      Letter Grade
                    </label>
                    <select
                      id="manual-grade"
                      value={grade}
                      onChange={(e) => setGrade(e.target.value as LetterGrade)}
                      className="flex h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                    >
                      {GRADE_OPTIONS.map((g) => (
                        <option key={g} value={g}>
                          {g} ({(gradeToGradePoint(g) ?? 0).toFixed(1)} GP)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {previewSummary ? (
                  <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3.5 py-2 text-xs">
                    <span className="text-muted">Converted Grade:</span>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          previewSummary.grade === "F"
                            ? "danger"
                            : previewSummary.grade === "A"
                            ? "success"
                            : "maroon"
                        }
                      >
                        Grade {previewSummary.grade}
                      </Badge>
                      <span className="font-mono font-semibold text-foreground">
                        {previewSummary.grade_point.toFixed(1)} GP
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>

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
                      Saving...
                    </>
                  ) : (
                    "Save Result"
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

