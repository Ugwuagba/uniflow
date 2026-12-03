"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileText,
  FileVideo,
  Loader2,
  Trash2,
  Upload,
  Video,
} from "lucide-react";
import {
  deleteAssignment,
  getSignedStorageUrl,
} from "@/app/actions/assignments";
import { CreateAssignmentModal } from "@/components/assignments/CreateAssignmentModal";
import { GradingQueueModal } from "@/components/assignments/GradingQueueModal";
import { SubmitAssignmentModal } from "@/components/assignments/SubmitAssignmentModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import type { Assignment, Submission } from "@/types/database";

export interface AssignmentsTabProps {
  courseId: string;
  isLecturer: boolean;
  isCourseRep?: boolean;
  totalEnrolled: number;
  assignments: Assignment[];
  submissionCounts: Record<string, number>;
  mySubmissions: Record<string, Submission>;
}

function getDeadlineBadge(
  deadlineAt: string,
  allowLate: boolean,
  nowMs: number | null
): {
  label: string;
  variant: "default" | "warning" | "danger" | "success";
} {
  if (nowMs === null) {
    return {
      label: formatDeadlineDate(deadlineAt),
      variant: "default",
    };
  }
  const diffMs = new Date(deadlineAt).getTime() - nowMs;
  if (diffMs <= 0) {
    return allowLate
      ? { label: "Past Due (Late Open)", variant: "warning" }
      : { label: "Closed", variant: "danger" };
  }

  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const totalDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (totalHours < 24) {
    const hrs = Math.max(1, totalHours);
    return {
      label: `Due in ${hrs}h`,
      variant: "warning",
    };
  }

  return {
    label: `Due in ${totalDays} ${totalDays === 1 ? "day" : "days"}`,
    variant: totalDays <= 2 ? "warning" : "default",
  };
}

function formatDeadlineDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Assignments workspace tab supporting Lecturer management and Student/Course Rep submissions.
 */
export function AssignmentsTab({
  courseId,
  isLecturer,
  isCourseRep = false,
  totalEnrolled,
  assignments,
  submissionCounts,
  mySubmissions,
}: AssignmentsTabProps) {
  const canCreateAssignment = isLecturer || isCourseRep;
  const router = useRouter();
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [activeAssignment, setActiveAssignment] = useState<Assignment | null>(
    null
  );
  const [gradingAssignment, setGradingAssignment] = useState<Assignment | null>(
    null
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openingFileKey, setOpeningFileKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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

  async function handleDelete(assignmentId: string) {
    setActionError(null);
    setDeletingId(assignmentId);
    try {
      const result = await deleteAssignment(assignmentId, courseId);
      if (!result.ok) {
        setActionError(result.error ?? "Failed to delete assignment.");
        return;
      }
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  }

  async function handleOpenSignedFile(
    bucket: "assignments" | "defense-videos",
    filePath: string,
    key: string
  ) {
    setActionError(null);
    setOpeningFileKey(key);
    try {
      const result = await getSignedStorageUrl(bucket, filePath, courseId);
      if (!result.ok || !result.data?.signedUrl) {
        setActionError(result.error ?? "Could not open file.");
        return;
      }
      window.open(result.data.signedUrl, "_blank", "noopener,noreferrer");
    } finally {
      setOpeningFileKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-heading text-lg font-semibold text-foreground">
            Course Assignments
          </h2>
          <p className="text-sm text-muted">
            {isLecturer
              ? "Create assignments, track submission progress, and grade defense videos."
              : isCourseRep
              ? "Post class assignments or submit your own reports and defense videos."
              : "Upload PDF/DOCX reports, scan handwritten notes, or attach 2-minute defense videos."}
          </p>
        </div>

        {canCreateAssignment ? <CreateAssignmentModal courseId={courseId} /> : null}
      </div>

      {actionError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {assignments.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-brand-border bg-brand-tint text-brand-maroon">
              <FileVideo className="h-6 w-6" />
            </div>
            <h3 className="mt-4 font-heading text-base font-semibold text-foreground">
              No assignments posted yet
            </h3>
            <p className="mt-1 max-w-sm text-sm text-muted">
              {canCreateAssignment
                ? 'Click "Create Assignment" to publish your first task or 2-minute video defense.'
                : "Your lecturer or course rep hasn't posted any assignments for this course yet."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {assignments.map((assignment) => {
            const deadline = getDeadlineBadge(
              assignment.deadline_at,
              assignment.allow_late,
              nowMs
            );
            const submission = mySubmissions[assignment.id];
            const submittedCount = submissionCounts[assignment.id] ?? 0;
            const isPastClosed =
              nowMs !== null &&
              nowMs > new Date(assignment.deadline_at).getTime() &&
              !assignment.allow_late;

            return (
              <Card key={assignment.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={deadline.variant}>
                          <CalendarClock className="mr-1 h-3 w-3" />
                          {deadline.label}
                        </Badge>

                        {assignment.requires_video_defense ? (
                          <Badge variant="maroon">
                            <Video className="mr-1 h-3 w-3" />
                            2-Min Video Defense
                          </Badge>
                        ) : null}

                        {assignment.allow_late ? (
                          <Badge variant="default">Late Allowed</Badge>
                        ) : null}
                      </div>

                      <CardTitle className="pt-1">{assignment.title}</CardTitle>
                    </div>

                    {isLecturer ? (
                      <Badge variant="default" className="font-medium">
                        {submittedCount} / {totalEnrolled} submitted
                      </Badge>
                    ) : submission ? (
                      submission.status === "graded" ? (
                        <Badge variant="success">
                          <CheckCircle2 className="mr-1 h-3 w-3" />
                          Graded
                          {submission.score !== null
                            ? ` • ${submission.score}`
                            : ""}
                        </Badge>
                      ) : submission.status === "late" ? (
                        <Badge variant="warning">Late</Badge>
                      ) : (
                        <Badge variant="success">
                          <CheckCircle2 className="mr-1 h-3 w-3" />
                          Submitted
                        </Badge>
                      )
                    ) : (
                      <Badge variant="default">Not Submitted</Badge>
                    )}
                  </div>

                  {assignment.instructions ? (
                    <CardDescription className="pt-2 whitespace-pre-line">
                      {assignment.instructions}
                    </CardDescription>
                  ) : null}

                  {!isLecturer &&
                  submission?.status === "graded" &&
                  submission.feedback ? (
                    <div className="mt-3 rounded-lg border border-success-border bg-success-bg/50 px-3 py-2 text-xs text-success">
                      <span className="font-semibold">Lecturer feedback: </span>
                      <span>{submission.feedback}</span>
                    </div>
                  ) : null}
                </CardHeader>

                <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3.5">
                  <span className="text-xs text-muted">
                    Cutoff: {formatDeadlineDate(assignment.deadline_at)}
                  </span>

                  {isLecturer ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setGradingAssignment(assignment)}
                      >
                        <ClipboardCheck className="h-3.5 w-3.5 text-brand-maroon" />
                        Review &amp; Grade
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={deletingId === assignment.id}
                        onClick={() => handleDelete(assignment.id)}
                        className="text-danger hover:bg-danger-bg hover:text-danger"
                      >
                        {deletingId === assignment.id ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Deleting...
                          </>
                        ) : (
                          <>
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </>
                        )}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {submission?.file_url ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={openingFileKey === `${assignment.id}-doc`}
                          onClick={() =>
                            handleOpenSignedFile(
                              "assignments",
                              submission.file_url as string,
                              `${assignment.id}-doc`
                            )
                          }
                        >
                          {openingFileKey === `${assignment.id}-doc` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <FileText className="h-3.5 w-3.5" />
                          )}
                          View My File
                          <ExternalLink className="h-3 w-3" />
                        </Button>
                      ) : null}

                      {submission?.video_url ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={openingFileKey === `${assignment.id}-video`}
                          onClick={() =>
                            handleOpenSignedFile(
                              "defense-videos",
                              submission.video_url as string,
                              `${assignment.id}-video`
                            )
                          }
                        >
                          {openingFileKey === `${assignment.id}-video` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Video className="h-3.5 w-3.5" />
                          )}
                          View Defense Video
                          <ExternalLink className="h-3 w-3" />
                        </Button>
                      ) : null}

                      <Button
                        type="button"
                        variant={submission ? "secondary" : "primary"}
                        size="sm"
                        disabled={isPastClosed}
                        onClick={() => setActiveAssignment(assignment)}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {isPastClosed
                          ? "Deadline Passed"
                          : submission
                          ? "Update Submission"
                          : "Submit Assignment"}
                      </Button>
                    </div>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {activeAssignment ? (
        <SubmitAssignmentModal
          assignment={activeAssignment}
          courseId={courseId}
          isUpdate={Boolean(mySubmissions[activeAssignment.id])}
          open={Boolean(activeAssignment)}
          onClose={() => setActiveAssignment(null)}
        />
      ) : null}

      {gradingAssignment ? (
        <GradingQueueModal
          assignment={gradingAssignment}
          courseId={courseId}
          open={Boolean(gradingAssignment)}
          onClose={() => setGradingAssignment(null)}
        />
      ) : null}
    </div>
  );
}

