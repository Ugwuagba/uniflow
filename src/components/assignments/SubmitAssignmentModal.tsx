"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  Trash2,
  Upload,
  Video,
  X,
} from "lucide-react";
import { submitAssignment } from "@/app/actions/assignments";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  compressAndMergeImagesToPdf,
  formatDurationSeconds,
  validateDefenseVideo,
} from "@/lib/assignments/media";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Assignment } from "@/types/database";

const MAX_DOCUMENT_SIZE_BYTES = 15 * 1024 * 1024;

type DocumentMode = "document" | "scan";

interface ScanPhotoPreview {
  id: string;
  file: File;
  previewUrl: string;
}

export interface SubmitAssignmentModalProps {
  assignment: Assignment;
  courseId: string;
  isUpdate?: boolean;
  open: boolean;
  onClose: () => void;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

/**
 * Student / Course Rep submission modal supporting PDF/DOCX uploads,
 * photo-to-PDF handwritten scan compression, and 120s defense video validation.
 */
export function SubmitAssignmentModal({
  assignment,
  courseId,
  isUpdate = false,
  open,
  onClose,
}: SubmitAssignmentModalProps) {
  const router = useRouter();
  const [mode, setMode] = useState<DocumentMode>("document");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [scanPhotos, setScanPhotos] = useState<ScanPhotoPreview[]>([]);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [checkingVideo, setCheckingVideo] = useState(false);

  const [progressStage, setProgressStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      scanPhotos.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    };
  }, [scanPhotos]);

  if (!open) {
    return null;
  }

  const isSubmitting = progressStage !== null;

  function resetAndClose() {
    if (isSubmitting) return;
    scanPhotos.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    setScanPhotos([]);
    setDocFile(null);
    setVideoFile(null);
    setVideoDuration(null);
    setVideoError(null);
    setError(null);
    onClose();
  }

  function handleDocumentSelect(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setDocFile(null);
      return;
    }

    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      setDocFile(null);
      setError("Document exceeds the 15MB limit. Please compress and retry.");
      return;
    }

    setDocFile(file);
  }

  function handleScanPhotosSelect(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const selected = Array.from(event.target.files ?? []);
    if (selected.length === 0) return;

    const additions: ScanPhotoPreview[] = selected.map((file) => ({
      id: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    setScanPhotos((prev) => [...prev, ...additions]);
    event.target.value = "";
  }

  function removeScanPhoto(id: string) {
    setScanPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }

  async function handleVideoSelect(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    setVideoError(null);
    setVideoDuration(null);

    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setVideoFile(null);
      return;
    }

    setCheckingVideo(true);
    try {
      const validation = await validateDefenseVideo(file);
      if (!validation.valid) {
        setVideoFile(null);
        setVideoDuration(null);
        setVideoError(validation.error ?? "Invalid defense video.");
        return;
      }

      setVideoFile(file);
      setVideoDuration(validation.duration ?? null);
    } finally {
      setCheckingVideo(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (mode === "document" && !docFile) {
      setError("Please select a PDF or DOCX file to upload.");
      return;
    }

    if (mode === "scan" && scanPhotos.length === 0) {
      setError("Please add at least one photo of your handwritten notes.");
      return;
    }

    if (assignment.requires_video_defense && !videoFile) {
      setError(
        "A valid 2-minute defense video is required for this assignment."
      );
      return;
    }

    if (videoError) {
      setError(videoError);
      return;
    }

    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setError("Your session expired. Please log in again.");
        return;
      }

      let fileToUpload: File;
      if (mode === "scan") {
        setProgressStage("Compressing & merging photos...");
        fileToUpload = await compressAndMergeImagesToPdf(
          scanPhotos.map((p) => p.file)
        );
      } else {
        fileToUpload = docFile as File;
      }

      setProgressStage("Uploading files...");
      const timestamp = Date.now();
      const docPath = `${user.id}/${assignment.id}/${timestamp}-${sanitizeFileName(
        fileToUpload.name
      )}`;

      const { error: docUploadError } = await supabase.storage
        .from("assignments")
        .upload(docPath, fileToUpload, {
          contentType: fileToUpload.type || "application/pdf",
          upsert: false,
        });

      if (docUploadError) {
        setError(`Document upload failed: ${docUploadError.message}`);
        return;
      }

      let uploadedVideoPath: string | null = null;
      if (videoFile) {
        const videoPath = `${user.id}/${assignment.id}/${timestamp}-${sanitizeFileName(
          videoFile.name
        )}`;

        const { error: videoUploadError } = await supabase.storage
          .from("defense-videos")
          .upload(videoPath, videoFile, {
            contentType: videoFile.type || "video/mp4",
            upsert: false,
          });

        if (videoUploadError) {
          setError(`Video upload failed: ${videoUploadError.message}`);
          return;
        }
        uploadedVideoPath = videoPath;
      }

      setProgressStage("Saving submission...");
      const result = await submitAssignment({
        assignmentId: assignment.id,
        courseId,
        filePath: docPath,
        videoPath: uploadedVideoPath,
      });

      if (!result.ok) {
        setError(result.error ?? "Failed to save submission.");
        return;
      }

      setProgressStage(null);
      resetAndClose();
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while uploading your submission."
      );
    } finally {
      setProgressStage(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="submit-assignment-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        onClick={resetAndClose}
        className="fixed inset-0 bg-foreground/40 backdrop-blur-xs"
      />

      <div className="relative z-10 max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-background p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <Badge variant="maroon" className="mb-1.5">
              {isUpdate ? "Update Submission" : "Submit Work"}
            </Badge>
            <h2
              id="submit-assignment-title"
              className="font-heading text-lg font-bold text-foreground"
            >
              {assignment.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted transition-colors hover:bg-surface hover:text-foreground disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {/* Document mode tabs */}
          <div className="space-y-3">
            <span className="block text-sm font-medium text-foreground">
              1. Submission Document
            </span>
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-surface p-1">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setMode("document");
                  setError(null);
                }}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer",
                  mode === "document"
                    ? "bg-background text-brand-maroon shadow-xs border border-brand-border"
                    : "text-muted hover:text-foreground"
                )}
              >
                <FileText className="h-3.5 w-3.5" />
                Upload Document
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setMode("scan");
                  setError(null);
                }}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer",
                  mode === "scan"
                    ? "bg-background text-brand-maroon shadow-xs border border-brand-border"
                    : "text-muted hover:text-foreground"
                )}
              >
                <Camera className="h-3.5 w-3.5" />
                Scan Handwritten Notes
              </button>
            </div>

            {mode === "document" ? (
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface px-4 py-6 text-center transition-colors hover:border-brand-maroon">
                <Upload className="h-6 w-6 text-brand-maroon" />
                <span className="mt-2 text-sm font-medium text-foreground">
                  {docFile ? docFile.name : "Choose a PDF or DOCX file"}
                </span>
                <span className="mt-1 text-xs text-muted">
                  {docFile
                    ? `${(docFile.size / (1024 * 1024)).toFixed(2)} MB • Ready to upload`
                    : "PDF, DOC, or DOCX • Max 15MB"}
                </span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  disabled={isSubmitting}
                  onChange={handleDocumentSelect}
                  className="sr-only"
                />
              </label>
            ) : (
              <div className="space-y-3">
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface px-4 py-5 text-center transition-colors hover:border-brand-maroon">
                  <Camera className="h-6 w-6 text-brand-maroon" />
                  <span className="mt-2 text-sm font-medium text-foreground">
                    Select or snap handwritten page photos
                  </span>
                  <span className="mt-1 text-xs text-muted">
                    Photos are automatically compressed and merged into one
                    clean PDF
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={isSubmitting}
                    onChange={handleScanPhotosSelect}
                    className="sr-only"
                  />
                </label>

                {scanPhotos.length > 0 ? (
                  <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                    {scanPhotos.map((photo, index) => (
                      <div
                        key={photo.id}
                        className="group relative overflow-hidden rounded-lg border border-border bg-surface"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo.previewUrl}
                          alt={`Handwritten page ${index + 1}`}
                          className="h-24 w-full object-cover"
                        />
                        <span className="absolute bottom-1 left-1 rounded bg-foreground/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          Pg {index + 1}
                        </span>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => removeScanPhoto(photo.id)}
                          aria-label={`Remove page ${index + 1}`}
                          className="absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-background/90 text-danger shadow-xs hover:bg-danger hover:text-white"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* Conditional 2-Minute Defense Video section */}
          {assignment.requires_video_defense ? (
            <div className="space-y-2.5 rounded-xl border border-brand-border bg-brand-tint/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Video className="h-4 w-4 text-brand-maroon" />
                  2. 2-Minute Defense Video (Required)
                </span>
                <Badge variant="maroon">Max 120s &bull; 50MB</Badge>
              </div>

              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-brand-border bg-background px-4 py-4 text-center transition-colors hover:border-brand-maroon">
                {checkingVideo ? (
                  <span className="inline-flex items-center gap-2 text-xs font-medium text-muted">
                    <Loader2 className="h-4 w-4 animate-spin text-brand-maroon" />
                    Checking video duration...
                  </span>
                ) : (
                  <>
                    <span className="text-sm font-medium text-foreground">
                      {videoFile
                        ? videoFile.name
                        : "Select defense video (MP4 / WebM / MOV)"}
                    </span>
                    <span className="mt-1 text-xs text-muted">
                      Record a quick walkthrough explaining your solution (under
                      2 minutes).
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept="video/*"
                  disabled={isSubmitting || checkingVideo}
                  onChange={handleVideoSelect}
                  className="sr-only"
                />
              </label>

              {videoFile && videoDuration !== null && !videoError ? (
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-success">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {formatDurationSeconds(videoDuration)} &bull; Valid
                </p>
              ) : null}

              {videoError ? (
                <p
                  role="alert"
                  className="flex items-start gap-1.5 text-xs font-medium text-danger"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{videoError}</span>
                </p>
              ) : null}
            </div>
          ) : null}

          {progressStage ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-brand-border bg-brand-tint px-3.5 py-2.5 text-xs font-semibold text-brand-maroon">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>{progressStage}</span>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
            <Button
              type="button"
              variant="secondary"
              disabled={isSubmitting}
              onClick={resetAndClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={isSubmitting || checkingVideo || Boolean(videoError)}
            >
              {isSubmitting
                ? progressStage
                : isUpdate
                ? "Save Updated Submission"
                : "Submit Assignment"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

