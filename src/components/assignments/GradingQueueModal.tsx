"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Video,
  X,
} from "lucide-react";
import {
  getAssignmentSubmissions,
  getSignedStorageUrl,
  gradeSubmission,
  type SubmissionWithStudent,
} from "@/app/actions/assignments";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import type { Assignment } from "@/types/database";

export interface GradingQueueModalProps {
  assignment: Assignment;
  courseId: string;
  open: boolean;
  onClose: () => void;
}

type FilterMode = "all" | "ungraded" | "graded";

interface DraftGrade {
  score: string;
  feedback: string;
}

function escapeCsvField(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function formatSubmissionTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Lecturer modal for reviewing student submissions, watching 2-minute defense videos,
 * saving inline grades/feedback, and exporting CSV gradebooks.
 */
export function GradingQueueModal({
  assignment,
  courseId,
  open,
  onClose,
}: GradingQueueModalProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionWithStudent[]>([]);
  const [filter, setFilter] = useState<FilterMode>("all");

  const [drafts, setDrafts] = useState<Record<string, DraftGrade>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const [openingFileKey, setOpeningFileKey] = useState<string | null>(null);
  const [videoPlayer, setVideoPlayer] = useState<{
    studentName: string;
    url: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const result = await getAssignmentSubmissions(assignment.id, courseId);
        if (cancelled) return;

        if (!result.ok || !result.data) {
          setError(result.error ?? "Failed to load submissions.");
          setSubmissions([]);
          return;
        }

        setSubmissions(result.data);
        const initialDrafts: Record<string, DraftGrade> = {};
        result.data.forEach((sub) => {
          initialDrafts[sub.id] = {
            score: sub.score !== null ? String(sub.score) : "",
            feedback: sub.feedback ?? "",
          };
        });
        setDrafts(initialDrafts);
      } catch {
        if (!cancelled) {
          setError("Unable to load submissions right now.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [open, assignment.id, courseId]);

  const counts = useMemo(() => {
    const graded = submissions.filter((s) => s.status === "graded").length;
    return {
      all: submissions.length,
      graded,
      ungraded: submissions.length - graded,
    };
  }, [submissions]);

  const filteredSubmissions = useMemo(() => {
    if (filter === "graded") {
      return submissions.filter((s) => s.status === "graded");
    }
    if (filter === "ungraded") {
      return submissions.filter((s) => s.status !== "graded");
    }
    return submissions;
  }, [submissions, filter]);

  if (!open) {
    return null;
  }

  function updateDraft(submissionId: string, patch: Partial<DraftGrade>) {
    setDrafts((prev) => ({
      ...prev,
      [submissionId]: {
        score: prev[submissionId]?.score ?? "",
        feedback: prev[submissionId]?.feedback ?? "",
        ...patch,
      },
    }));
  }

  async function handleViewDocument(submission: SubmissionWithStudent) {
    if (!submission.file_url) return;
    setError(null);
    setOpeningFileKey(`${submission.id}-doc`);
    try {
      const result = await getSignedStorageUrl(
        "assignments",
        submission.file_url,
        courseId
      );
      if (!result.ok || !result.data?.signedUrl) {
        setError(result.error ?? "Could not generate document link.");
        return;
      }
      window.open(result.data.signedUrl, "_blank", "noopener,noreferrer");
    } finally {
      setOpeningFileKey(null);
    }
  }

  async function handleWatchVideo(submission: SubmissionWithStudent) {
    if (!submission.video_url) return;
    setError(null);
    setOpeningFileKey(`${submission.id}-video`);
    try {
      const result = await getSignedStorageUrl(
        "defense-videos",
        submission.video_url,
        courseId
      );
      if (!result.ok || !result.data?.signedUrl) {
        setError(result.error ?? "Could not load defense video.");
        return;
      }
      setVideoPlayer({
        studentName: submission.student_name,
        url: result.data.signedUrl,
      });
    } finally {
      setOpeningFileKey(null);
    }
  }

  async function handleSaveGrade(submission: SubmissionWithStudent) {
    setError(null);
    const draft = drafts[submission.id] ?? { score: "", feedback: "" };
    const numericScore = Number(draft.score);

    if (
      draft.score.trim() === "" ||
      Number.isNaN(numericScore) ||
      numericScore < 0 ||
      numericScore > 100
    ) {
      setError(
        `Enter a valid score between 0 and 100 for ${submission.student_name}.`
      );
      return;
    }

    setSavingId(submission.id);
    try {
      const result = await gradeSubmission({
        submissionId: submission.id,
        courseId,
        score: numericScore,
        feedback: draft.feedback,
      });

      if (!result.ok || !result.data) {
        setError(result.error ?? "Unable to save grade.");
        return;
      }

      const updated = result.data;
      setSubmissions((prev) =>
        prev.map((item) =>
          item.id === submission.id
            ? {
                ...item,
                score: updated.score,
                feedback: updated.feedback,
                status: updated.status,
              }
            : item
        )
      );
      setSavedId(submission.id);
      window.setTimeout(() => {
        setSavedId((curr) => (curr === submission.id ? null : curr));
      }, 2000);
      router.refresh();
    } catch {
      setError("Unexpected error while saving grade.");
    } finally {
      setSavingId(null);
    }
  }

  function handleExportCsv() {
    const header = ["Matric Number", "Full Name", "Status", "Score", "Feedback"];
    const lines = [header.map(escapeCsvField).join(",")];

    submissions.forEach((sub) => {
      const row = [
        sub.matric_number ?? "—",
        sub.student_name,
        sub.status,
        sub.score !== null ? String(sub.score) : "",
        sub.feedback ?? "",
      ];
      lines.push(row.map(escapeCsvField).join(","));
    });

    const csvBlob = new Blob([lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(csvBlob);
    const link = document.createElement("a");
    const safeTitle = assignment.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    link.href = url;
    link.download = `${safeTitle || "assignment"}-grades.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="grading-queue-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-foreground/45 backdrop-blur-xs"
      />

      <div className="relative z-10 flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 border-b border-border bg-background px-6 py-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="maroon">Grading Queue</Badge>
              <span className="text-xs text-muted">
                {counts.graded} of {counts.all} graded
              </span>
            </div>
            <h2
              id="grading-queue-title"
              className="mt-1 font-heading text-lg font-bold text-foreground"
            >
              {assignment.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={submissions.length === 0}
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Export Grades (CSV)
            </Button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close grading queue"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted transition-colors hover:bg-surface hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-6 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "all", label: `All (${counts.all})` },
                { id: "ungraded", label: `Ungraded (${counts.ungraded})` },
                { id: "graded", label: `Graded (${counts.graded})` },
              ] as const
            ).map((pill) => {
              const active = filter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilter(pill.id)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer",
                    active
                      ? "border-brand-border bg-brand-tint text-brand-maroon"
                      : "border-border bg-background text-muted hover:text-foreground"
                  )}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin text-brand-maroon" />
              Loading student submissions...
            </div>
          ) : filteredSubmissions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-surface px-6 py-12 text-center">
              <FileText className="mx-auto h-6 w-6 text-muted" />
              <p className="mt-2 text-sm font-medium text-foreground">
                {submissions.length === 0
                  ? "No submissions yet"
                  : "No submissions match this filter"}
              </p>
              <p className="mt-1 text-xs text-muted">
                {submissions.length === 0
                  ? "Student uploads will appear here as soon as they submit."
                  : "Switch filter pills above to inspect other submissions."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredSubmissions.map((sub) => {
                const draft = drafts[sub.id] ?? { score: "", feedback: "" };
                const isSaving = savingId === sub.id;
                const isSaved = savedId === sub.id;

                return (
                  <div
                    key={sub.id}
                    className="rounded-xl border border-border bg-background p-4 shadow-2xs"
                  >
                    <div className="flex flex-col justify-between gap-3 border-b border-border pb-3 lg:flex-row lg:items-center">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-heading text-sm font-semibold text-foreground">
                            {sub.student_name}
                          </span>
                          {sub.matric_number ? (
                            <Badge variant="default" className="font-mono">
                              {sub.matric_number}
                            </Badge>
                          ) : null}
                          {sub.level ? (
                            <span className="text-xs text-muted">
                              {sub.level}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                          <span>
                            Submitted {formatSubmissionTime(sub.submitted_at)}
                          </span>
                          <span>&bull;</span>
                          {sub.status === "graded" ? (
                            <Badge variant="success">Graded</Badge>
                          ) : sub.status === "late" ? (
                            <Badge variant="warning">Late</Badge>
                          ) : (
                            <Badge variant="default">Submitted</Badge>
                          )}
                        </div>
                      </div>

                      {/* File & video action buttons */}
                      <div className="flex flex-wrap items-center gap-2">
                        {sub.file_url ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={openingFileKey === `${sub.id}-doc`}
                            onClick={() => handleViewDocument(sub)}
                          >
                            {openingFileKey === `${sub.id}-doc` ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <FileText className="h-3.5 w-3.5" />
                            )}
                            View Document
                            <ExternalLink className="h-3 w-3" />
                          </Button>
                        ) : null}

                        {sub.video_url ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={openingFileKey === `${sub.id}-video`}
                            onClick={() => handleWatchVideo(sub)}
                            className="border-brand-border bg-brand-tint/60 text-brand-maroon hover:bg-brand-tint"
                          >
                            {openingFileKey === `${sub.id}-video` ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Video className="h-3.5 w-3.5" />
                            )}
                            Watch Defense Video
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {/* Inline grading form */}
                    <div className="mt-3 grid gap-3 sm:grid-cols-12 sm:items-end">
                      <div className="sm:col-span-3 space-y-1">
                        <label
                          htmlFor={`score-${sub.id}`}
                          className="block text-xs font-medium text-muted"
                        >
                          Score (0&ndash;100)
                        </label>
                        <input
                          id={`score-${sub.id}`}
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          placeholder="85"
                          value={draft.score}
                          onChange={(e) =>
                            updateDraft(sub.id, { score: e.target.value })
                          }
                          className="flex h-9 w-full rounded-lg border border-border bg-background px-3 text-sm font-semibold text-foreground focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                        />
                      </div>

                      <div className="sm:col-span-6 space-y-1">
                        <label
                          htmlFor={`feedback-${sub.id}`}
                          className="block text-xs font-medium text-muted"
                        >
                          Feedback (optional)
                        </label>
                        <input
                          id={`feedback-${sub.id}`}
                          type="text"
                          placeholder="Clear derivations and well-explained video defense."
                          value={draft.feedback}
                          onChange={(e) =>
                            updateDraft(sub.id, { feedback: e.target.value })
                          }
                          className="flex h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted/70 focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                        />
                      </div>

                      <div className="sm:col-span-3 flex justify-end">
                        <Button
                          type="button"
                          variant={isSaved ? "secondary" : "primary"}
                          size="sm"
                          disabled={isSaving}
                          onClick={() => handleSaveGrade(sub)}
                          className={cn(
                            "w-full sm:w-auto",
                            isSaved &&
                              "border-success-border bg-success-bg text-success"
                          )}
                        >
                          {isSaving ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Saving...
                            </>
                          ) : isSaved ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Saved
                            </>
                          ) : (
                            "Save Grade"
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Inline Video Player Sub-modal */}
      {videoPlayer ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Defense video from ${videoPlayer.studentName}`}
          className="fixed inset-0 z-60 flex items-center justify-center p-4"
        >
          <div
            aria-hidden="true"
            onClick={() => setVideoPlayer(null)}
            className="fixed inset-0 bg-foreground/70"
          />
          <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div className="flex items-center gap-2">
                <Video className="h-4 w-4 text-brand-maroon" />
                <span className="font-heading text-sm font-semibold text-foreground">
                  Defense Video &mdash; {videoPlayer.studentName}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={videoPlayer.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand-maroon hover:underline"
                >
                  Open tab
                  <ExternalLink className="h-3 w-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setVideoPlayer(null)}
                  aria-label="Close video player"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted hover:bg-surface hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="bg-black p-2">
              <video
                src={videoPlayer.url}
                controls
                autoPlay
                muted={false}
                playsInline
                onLoadedMetadata={(e) => {
                  e.currentTarget.muted = false;
                  e.currentTarget.volume = 1;
                }}
                className="max-h-[70vh] w-full rounded-lg"
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

