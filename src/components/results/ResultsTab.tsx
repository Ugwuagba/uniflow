"use client";

import {
  useMemo,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  GraduationCap,
  Loader2,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import {
  addManualResultRow,
  deleteCourseResultRow,
  deleteResultBatch,
  publishResultBatch,
  updateCourseResultRow,
} from "@/app/actions/results";
import { ClaimResultModal } from "@/components/results/ClaimResultModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { calculateGradeFromScore } from "@/lib/results/grading";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { CourseResult, ResultBatch } from "@/types/database";

export interface ResultsTabProps {
  courseId: string;
  courseCode: string;
  creditUnits: number;
  courseSemester: string;
  isLecturer: boolean;
  studentMatricNumber: string | null;
  studentLevel: string | null;
  alreadyClaimedCourse: boolean;
  batches: ResultBatch[];
  results: CourseResult[];
}

interface RowDraft {
  matric_number: string;
  student_name_raw: string;
  score: string;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function formatBatchDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function BatchStatusBadge({ status }: { status: ResultBatch["status"] }) {
  if (status === "published") {
    return <Badge variant="success">Published</Badge>;
  }
  if (status === "review") {
    return <Badge variant="warning">In Review</Badge>;
  }
  return <Badge variant="maroon">Parsing</Badge>;
}

/**
 * Course Workspace Results tab: AI broadsheet upload & review for Lecturers,
 * searchable published results & GPA claim preview for Students/Course Reps.
 */
export function ResultsTab({
  courseId,
  courseCode,
  creditUnits,
  courseSemester,
  isLecturer,
  studentMatricNumber,
  studentLevel,
  alreadyClaimedCourse,
  batches,
  results,
}: ResultsTabProps) {
  const router = useRouter();

  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(
    batches[0]?.id ?? null
  );
  const [dragging, setDragging] = useState(false);
  const [uploadStage, setUploadStage] = useState<string | null>(null);
  const [reviewFlaggedMatrics, setReviewFlaggedMatrics] = useState<string[]>(
    []
  );

  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [rowDrafts, setRowDrafts] = useState<Record<string, RowDraft>>({});
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [savedRowId, setSavedRowId] = useState<string | null>(null);
  const [deletingRowId, setDeletingRowId] = useState<string | null>(null);
  const [deletingBatchId, setDeletingBatchId] = useState<string | null>(null);
  const [publishingBatchId, setPublishingBatchId] = useState<string | null>(
    null
  );

  const [showAddRow, setShowAddRow] = useState(false);
  const [newMatric, setNewMatric] = useState("");
  const [newName, setNewName] = useState("");
  const [newScore, setNewScore] = useState("");
  const [addingRow, setAddingRow] = useState(false);

  const [studentQuery, setStudentQuery] = useState("");
  const [claimingRow, setClaimingRow] = useState<CourseResult | null>(null);
  const [claimedInSession, setClaimedInSession] = useState(false);

  const isCourseClaimed = alreadyClaimedCourse || claimedInSession;
  const normalizedStudentMatric =
    studentMatricNumber?.trim().toUpperCase() ?? null;

  const activeBatch = useMemo(() => {
    if (batches.length === 0) return null;
    return batches.find((b) => b.id === selectedBatchId) ?? batches[0];
  }, [batches, selectedBatchId]);

  const rowCountsByBatch = useMemo(() => {
    const map = new Map<string, number>();
    results.forEach((r) => {
      map.set(r.batch_id, (map.get(r.batch_id) ?? 0) + 1);
    });
    return map;
  }, [results]);

  const activeBatchRows = useMemo(() => {
    if (!activeBatch) return [];
    return results.filter((r) => r.batch_id === activeBatch.id);
  }, [activeBatch, results]);

  const filteredStudentRows = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    const matching = !q
      ? activeBatchRows
      : activeBatchRows.filter(
          (row) =>
            row.matric_number.toLowerCase().includes(q) ||
            (row.student_name_raw ?? "").toLowerCase().includes(q)
        );

    if (!normalizedStudentMatric) return matching;

    return [...matching].sort((a, b) => {
      const aMine =
        a.matric_number.trim().toUpperCase() === normalizedStudentMatric;
      const bMine =
        b.matric_number.trim().toUpperCase() === normalizedStudentMatric;
      if (aMine === bMine) return 0;
      return aMine ? -1 : 1;
    });
  }, [activeBatchRows, studentQuery, normalizedStudentMatric]);

  const flaggedMatricSet = useMemo(
    () => new Set(reviewFlaggedMatrics),
    [reviewFlaggedMatrics]
  );

  async function processBroadsheetFile(file: File) {
    setError(null);
    setSuccessMsg(null);

    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setError("Your session expired. Please log in again.");
        return;
      }

      setUploadStage("Uploading broadsheet...");
      const filePath = `${user.id}/${courseId}/${Date.now()}-${sanitizeFileName(
        file.name
      )}`;

      const { error: uploadError } = await supabase.storage
        .from("result-broadsheets")
        .upload(filePath, file, {
          contentType: file.type || "application/octet-stream",
          upsert: false,
        });

      if (uploadError) {
        setError(`Upload failed: ${uploadError.message}`);
        return;
      }

      setUploadStage("AI is extracting student scores...");
      const response = await fetch("/api/results/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId,
          filePath,
          mimeType: file.type || "",
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        batchId?: string;
        count?: number;
        reviewMatricNumbers?: string[];
        error?: string;
      } | null;

      if (!response.ok || !payload?.batchId) {
        setError(
          payload?.error ?? "Failed to extract scores from broadsheet."
        );
        return;
      }

      setReviewFlaggedMatrics(payload.reviewMatricNumbers ?? []);
      setSelectedBatchId(payload.batchId);
      setSuccessMsg(
        `Extracted ${payload.count ?? 0} student rows. Review below and publish when ready.`
      );
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unexpected error while uploading broadsheet."
      );
    } finally {
      setUploadStage(null);
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) {
      void processBroadsheetFile(file);
    }
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (uploadStage) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processBroadsheetFile(file);
    }
  }

  function getDraftForRow(row: CourseResult): RowDraft {
    return (
      rowDrafts[row.id] ?? {
        matric_number: row.matric_number,
        student_name_raw: row.student_name_raw ?? "",
        score: row.score !== null ? String(row.score) : "0",
      }
    );
  }

  function updateRowDraft(
    row: CourseResult,
    patch: Partial<RowDraft>
  ) {
    const current = getDraftForRow(row);
    setRowDrafts((prev) => ({
      ...prev,
      [row.id]: { ...current, ...patch },
    }));
  }

  function isRowDirty(row: CourseResult): boolean {
    const draft = rowDrafts[row.id];
    if (!draft) return false;
    return (
      draft.matric_number.trim().toUpperCase() !== row.matric_number ||
      draft.student_name_raw.trim() !== (row.student_name_raw ?? "") ||
      Number(draft.score) !== Number(row.score ?? 0)
    );
  }

  async function handleSaveRow(row: CourseResult) {
    const draft = getDraftForRow(row);
    const numericScore = Number(draft.score);
    if (
      draft.score.trim() === "" ||
      Number.isNaN(numericScore) ||
      numericScore < 0 ||
      numericScore > 100
    ) {
      setError(`Score for ${draft.matric_number} must be between 0 and 100.`);
      return;
    }

    setError(null);
    setSavingRowId(row.id);
    try {
      const result = await updateCourseResultRow({
        resultId: row.id,
        courseId,
        matric_number: draft.matric_number,
        student_name_raw: draft.student_name_raw,
        score: numericScore,
      });

      if (!result.ok) {
        setError(result.error ?? "Failed to update row.");
        return;
      }

      setRowDrafts((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      setSavedRowId(row.id);
      window.setTimeout(() => {
        setSavedRowId((curr) => (curr === row.id ? null : curr));
      }, 1500);
      router.refresh();
    } finally {
      setSavingRowId(null);
    }
  }

  async function handleDeleteRow(resultId: string) {
    setError(null);
    setDeletingRowId(resultId);
    try {
      const result = await deleteCourseResultRow(resultId, courseId);
      if (!result.ok) {
        setError(result.error ?? "Failed to delete result row.");
        return;
      }
      router.refresh();
    } finally {
      setDeletingRowId(null);
    }
  }

  async function handleAddManualRow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeBatch) return;
    setError(null);

    const numericScore = Number(newScore);
    if (
      !newMatric.trim() ||
      newScore.trim() === "" ||
      Number.isNaN(numericScore) ||
      numericScore < 0 ||
      numericScore > 100
    ) {
      setError("Enter a valid matric number and score (0–100).");
      return;
    }

    setAddingRow(true);
    try {
      const result = await addManualResultRow({
        batchId: activeBatch.id,
        courseId,
        matric_number: newMatric,
        student_name_raw: newName,
        score: numericScore,
      });

      if (!result.ok) {
        setError(result.error ?? "Could not add student row.");
        return;
      }

      setNewMatric("");
      setNewName("");
      setNewScore("");
      setShowAddRow(false);
      router.refresh();
    } finally {
      setAddingRow(false);
    }
  }

  async function handlePublishBatch(batchId: string) {
    setError(null);
    setSuccessMsg(null);
    setPublishingBatchId(batchId);
    try {
      const result = await publishResultBatch(batchId, courseId);
      if (!result.ok) {
        setError(result.error ?? "Failed to publish results.");
        return;
      }
      setSuccessMsg(
        "Results published! All enrolled students have been notified."
      );
      router.refresh();
    } finally {
      setPublishingBatchId(null);
    }
  }

  async function handleDeleteBatch(batchId: string) {
    setError(null);
    setSuccessMsg(null);
    setDeletingBatchId(batchId);
    try {
      const result = await deleteResultBatch(batchId, courseId);
      if (!result.ok) {
        setError(result.error ?? "Failed to delete result batch.");
        return;
      }
      if (selectedBatchId === batchId) {
        setSelectedBatchId(null);
      }
      router.refresh();
    } finally {
      setDeletingBatchId(null);
    }
  }

  // Student / Course Rep View
  if (!isLecturer) {
    if (batches.length === 0) {
      return (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-brand-border bg-brand-tint text-brand-maroon">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <h3 className="mt-4 font-heading text-base font-semibold text-foreground">
              No published results yet
            </h3>
            <p className="mt-1 max-w-sm text-sm text-muted">
              Once your lecturer scans and publishes the course broadsheet,
              scores will appear here.
            </p>
          </CardContent>
        </Card>
      );
    }

    return (
      <div className="space-y-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-heading text-lg font-semibold text-foreground">
              Published Course Results
            </h2>
            <p className="text-sm text-muted">
              Search by matric number or student name to view your published
              score.
            </p>
          </div>

          {batches.length > 1 ? (
            <select
              value={activeBatch?.id ?? ""}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              aria-label="Select published result batch"
              className="flex h-9 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground focus:border-brand-maroon focus:outline-none"
            >
              {batches.map((b, idx) => (
                <option key={b.id} value={b.id}>
                  Batch {batches.length - idx} &bull;{" "}
                  {formatBatchDate(b.published_at ?? b.created_at)}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={studentQuery}
            onChange={(e) => setStudentQuery(e.target.value)}
            placeholder="Search matric number or name..."
            aria-label="Search published results"
            className="flex h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3.5 text-sm text-foreground placeholder:text-muted/70 focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
          />
        </div>

        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-surface text-xs font-semibold uppercase tracking-wider text-muted">
                  <th className="px-4 py-3">Matric Number</th>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Grade</th>
                  <th className="px-4 py-3">GP</th>
                  <th className="px-4 py-3 text-right">GPA Tracker</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-background">
                {filteredStudentRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-sm text-muted"
                    >
                      No published results match &ldquo;{studentQuery}&rdquo;.
                    </td>
                  </tr>
                ) : (
                  filteredStudentRows.map((row) => {
                    const isOwnRow =
                      Boolean(normalizedStudentMatric) &&
                      row.matric_number.trim().toUpperCase() ===
                        normalizedStudentMatric;

                    return (
                      <tr
                        key={row.id}
                        className={cn(
                          "transition-colors",
                          isOwnRow
                            ? "bg-brand-tint/80 hover:bg-brand-tint"
                            : "hover:bg-surface/60"
                        )}
                      >
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{row.matric_number}</span>
                            {isOwnRow ? (
                              <Badge variant="maroon" className="text-[10px]">
                                Your Result
                              </Badge>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-foreground">
                          {row.student_name_raw ?? "—"}
                        </td>
                        <td className="px-4 py-3 font-semibold text-foreground">
                          {row.score ?? "—"}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              row.grade === "F"
                                ? "danger"
                                : row.grade === "A"
                                ? "success"
                                : "default"
                            }
                          >
                            {row.grade ?? "—"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted">
                          {row.grade_point !== null
                            ? Number(row.grade_point).toFixed(1)
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isOwnRow && isCourseClaimed ? (
                            <Badge variant="success" className="gap-1">
                              <CheckCircle2 className="h-3 w-3" />
                              Claimed
                            </Badge>
                          ) : (
                            <Button
                              type="button"
                              variant={isOwnRow ? "primary" : "secondary"}
                              size="sm"
                              onClick={() => setClaimingRow(row)}
                            >
                              <GraduationCap className="h-3.5 w-3.5" />
                              Add to My Results
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {claimingRow ? (
          <ClaimResultModal
            courseId={courseId}
            courseCode={courseCode}
            creditUnits={creditUnits}
            defaultLevel={studentLevel}
            defaultSemester={courseSemester}
            resultRow={claimingRow}
            open={Boolean(claimingRow)}
            onClose={() => setClaimingRow(null)}
            onClaimed={() => setClaimedInSession(true)}
          />
        ) : null}
      </div>
    );
  }

  // Lecturer View
  return (
    <div className="space-y-6">
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {successMsg ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-success-border bg-success-bg px-3.5 py-2.5 text-xs font-medium text-success"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      ) : null}

      {/* Upload Broadsheet Panel */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-brand-maroon" />
                AI Broadsheet-to-Digital Scanner
              </CardTitle>
              <CardDescription className="mt-1">
                Snap a photo of a handwritten or printed broadsheet, or upload
                PDF / CSV / Excel. Gemini AI extracts matric numbers and scores
                into an editable verification table.
              </CardDescription>
            </div>
            <Badge variant="maroon">5.0 Grading Scale</Badge>
          </div>
        </CardHeader>

        <CardContent>
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors",
              dragging
                ? "border-brand-maroon bg-brand-tint/60"
                : "border-border bg-surface hover:border-brand-maroon"
            )}
          >
            {uploadStage ? (
              <div className="flex flex-col items-center gap-2">
                <Loader2 className="h-7 w-7 animate-spin text-brand-maroon" />
                <p className="text-sm font-semibold text-brand-maroon">
                  {uploadStage}
                </p>
                <p className="text-xs text-muted">
                  This usually takes a few seconds...
                </p>
              </div>
            ) : (
              <>
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-brand-border bg-brand-tint text-brand-maroon">
                  <UploadCloud className="h-5 w-5" />
                </div>
                <p className="mt-3 text-sm font-semibold text-foreground">
                  Drop a broadsheet here or click to browse
                </p>
                <p className="mt-1 text-xs text-muted">
                  Supports JPG, PNG, WebP, PDF, CSV, and Excel (.xlsx / .xls)
                </p>
              </>
            )}

            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf,.csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={Boolean(uploadStage)}
              onChange={handleFileInput}
              className="sr-only"
            />
          </label>
        </CardContent>
      </Card>

      {/* Batch Selector / List */}
      {batches.length > 0 ? (
        <div className="space-y-3">
          <h3 className="font-heading text-sm font-semibold uppercase tracking-wider text-muted">
            Uploaded Result Batches ({batches.length})
          </h3>

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {batches.map((batch, index) => {
              const isSelected = activeBatch?.id === batch.id;
              const rowCount = rowCountsByBatch.get(batch.id) ?? 0;

              return (
                <div
                  key={batch.id}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-xl border p-3.5 transition-all",
                    isSelected
                      ? "border-brand-maroon bg-brand-tint/40 shadow-xs"
                      : "border-border bg-background hover:border-brand-border"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedBatchId(batch.id)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-heading text-sm font-semibold text-foreground">
                        Batch #{batches.length - index}
                      </span>
                      <BatchStatusBadge status={batch.status} />
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {rowCount} {rowCount === 1 ? "student" : "students"} &bull;{" "}
                      {formatBatchDate(batch.created_at)}
                    </p>
                  </button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={deletingBatchId === batch.id}
                    onClick={() => handleDeleteBatch(batch.id)}
                    aria-label="Delete result batch"
                    className="shrink-0 text-danger hover:bg-danger-bg hover:text-danger"
                  >
                    {deletingBatchId === batch.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Editable Verification Table */}
      {activeBatch ? (
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-col justify-between gap-4 border-b border-border bg-background sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <CardTitle>Verification Table</CardTitle>
                <BatchStatusBadge status={activeBatch.status} />
              </div>
              <CardDescription>
                Verify matric numbers and scores inline, then publish to make
                grades visible to students.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowAddRow((prev) => !prev)}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Student Row
              </Button>

              {activeBatch.status === "review" ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={
                    publishingBatchId === activeBatch.id ||
                    activeBatchRows.length === 0
                  }
                  onClick={() => handlePublishBatch(activeBatch.id)}
                >
                  {publishingBatchId === activeBatch.id ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Publishing...
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      Publish Results to Class
                    </>
                  )}
                </Button>
              ) : null}
            </div>
          </CardHeader>

          {showAddRow ? (
            <form
              onSubmit={handleAddManualRow}
              className="grid gap-3 border-b border-border bg-surface px-6 py-4 sm:grid-cols-12 sm:items-end"
            >
              <div className="sm:col-span-3 space-y-1">
                <label className="block text-xs font-medium text-muted">
                  Matric Number
                </label>
                <input
                  type="text"
                  required
                  placeholder="CEG/2022/0142"
                  value={newMatric}
                  onChange={(e) => setNewMatric(e.target.value.toUpperCase())}
                  className="flex h-9 w-full rounded-lg border border-border bg-background px-3 font-mono text-xs text-foreground focus:border-brand-maroon focus:outline-none"
                />
              </div>

              <div className="sm:col-span-5 space-y-1">
                <label className="block text-xs font-medium text-muted">
                  Student Name
                </label>
                <input
                  type="text"
                  placeholder="Adaeze Okafor"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:border-brand-maroon focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label className="block text-xs font-medium text-muted">
                  Score (0&ndash;100)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  required
                  placeholder="78"
                  value={newScore}
                  onChange={(e) => setNewScore(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:border-brand-maroon focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={addingRow}
                  className="w-full"
                >
                  {addingRow ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    "Add Row"
                  )}
                </Button>
              </div>
            </form>
          ) : null}

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-surface text-xs font-semibold uppercase tracking-wider text-muted">
                  <th className="px-4 py-3">Matric Number</th>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3 w-28">Score</th>
                  <th className="px-4 py-3">Grade</th>
                  <th className="px-4 py-3">GP</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-background">
                {activeBatchRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-sm text-muted"
                    >
                      No rows in this batch. Click &ldquo;Add Student Row&rdquo;
                      above to add one manually.
                    </td>
                  </tr>
                ) : (
                  activeBatchRows.map((row) => {
                    const draft = getDraftForRow(row);
                    const dirty = isRowDirty(row);
                    const previewCalc = calculateGradeFromScore(
                      Number(draft.score)
                    );
                    const needsReview = flaggedMatricSet.has(row.matric_number);

                    return (
                      <tr
                        key={row.id}
                        className={cn(
                          "transition-colors hover:bg-surface/50",
                          needsReview && "bg-warning-bg/25"
                        )}
                      >
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={draft.matric_number}
                              onChange={(e) =>
                                updateRowDraft(row, {
                                  matric_number: e.target.value.toUpperCase(),
                                })
                              }
                              aria-label="Matric number"
                              className="h-8 w-36 rounded-md border border-border bg-background px-2.5 font-mono text-xs font-semibold text-foreground focus:border-brand-maroon focus:outline-none"
                            />
                            {needsReview ? (
                              <Badge variant="warning" className="text-[10px]">
                                Review
                              </Badge>
                            ) : null}
                          </div>
                        </td>

                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            value={draft.student_name_raw}
                            onChange={(e) =>
                              updateRowDraft(row, {
                                student_name_raw: e.target.value,
                              })
                            }
                            placeholder="Student name"
                            aria-label="Student name"
                            className="h-8 w-full min-w-44 rounded-md border border-border bg-background px-2.5 text-sm text-foreground focus:border-brand-maroon focus:outline-none"
                          />
                        </td>

                        <td className="px-4 py-2.5">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={draft.score}
                            onChange={(e) =>
                              updateRowDraft(row, { score: e.target.value })
                            }
                            aria-label="Score"
                            className="h-8 w-20 rounded-md border border-border bg-background px-2.5 text-sm font-semibold text-foreground focus:border-brand-maroon focus:outline-none"
                          />
                        </td>

                        <td className="px-4 py-2.5">
                          <Badge
                            variant={
                              previewCalc.grade === "F"
                                ? "danger"
                                : previewCalc.grade === "A"
                                ? "success"
                                : "default"
                            }
                          >
                            {previewCalc.grade}
                          </Badge>
                        </td>

                        <td className="px-4 py-2.5 font-mono text-xs text-muted">
                          {previewCalc.grade_point.toFixed(1)}
                        </td>

                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {dirty ? (
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                disabled={savingRowId === row.id}
                                onClick={() => handleSaveRow(row)}
                              >
                                {savingRowId === row.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  "Save"
                                )}
                              </Button>
                            ) : savedRowId === row.id ? (
                              <span className="inline-flex items-center gap-1 px-2 text-xs font-semibold text-success">
                                <Check className="h-3.5 w-3.5" />
                                Saved
                              </span>
                            ) : null}

                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={deletingRowId === row.id}
                              onClick={() => handleDeleteRow(row.id)}
                              aria-label="Delete result row"
                              className="text-danger hover:bg-danger-bg hover:text-danger"
                            >
                              {deletingRowId === row.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

