"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  ReceiptText,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { createClient } from "@/lib/supabase/client";
import type { Textbook } from "@/types/database";

const MAX_RECEIPT_SIZE_BYTES = 10 * 1024 * 1024;

interface AuditResultPayload {
  sender_name: string;
  amount: number;
  transaction_reference: string;
  isDuplicate: boolean;
  isUnderpaid: boolean;
  status: "pending" | "flagged";
}

export interface UploadReceiptModalProps {
  textbook: Textbook;
  courseId: string;
  open: boolean;
  onClose: () => void;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function formatNaira(amount: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Student modal for uploading a bank transfer screenshot and running Gemini AI receipt verification.
 */
export function UploadReceiptModal({
  textbook,
  courseId,
  open,
  onClose,
}: UploadReceiptModalProps) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [progressStage, setProgressStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [auditResult, setAuditResult] = useState<AuditResultPayload | null>(
    null
  );

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!open) {
    return null;
  }

  const isProcessing = progressStage !== null;

  function handleClose() {
    if (isProcessing) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setError(null);
    setAuditResult(null);
    onClose();
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    setAuditResult(null);
    const selected = event.target.files?.[0] ?? null;

    if (!selected) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setFile(null);
      setPreviewUrl(null);
      return;
    }

    if (selected.size > MAX_RECEIPT_SIZE_BYTES) {
      setError("Receipt image must be 10MB or smaller.");
      return;
    }

    if (selected.type && !selected.type.startsWith("image/")) {
      setError("Please select an image screenshot (JPG, PNG, or WebP).");
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError("Please select a bank transfer receipt screenshot.");
      return;
    }

    setError(null);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setError("Your session expired. Please log in again.");
        return;
      }

      setProgressStage("Uploading receipt...");
      const filePath = `${user.id}/${textbook.id}/${Date.now()}-${sanitizeFileName(
        file.name
      )}`;

      const { error: uploadError } = await supabase.storage
        .from("textbook-receipts")
        .upload(filePath, file, {
          contentType: file.type || "image/jpeg",
          upsert: false,
        });

      if (uploadError) {
        setError(`Upload failed: ${uploadError.message}`);
        return;
      }

      setProgressStage("AI is auditing payment details...");
      const response = await fetch("/api/textbooks/audit-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          textbookId: textbook.id,
          courseId,
          filePath,
          mimeType: file.type || "",
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        audit?: AuditResultPayload;
        error?: string;
      } | null;

      if (!response.ok || !payload?.audit) {
        setError(payload?.error ?? "Failed to audit payment receipt.");
        return;
      }

      setAuditResult(payload.audit);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unexpected error while uploading receipt."
      );
    } finally {
      setProgressStage(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-receipt-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        onClick={handleClose}
        className="fixed inset-0 bg-foreground/40 backdrop-blur-xs"
      />

      <div className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-background p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <Badge variant="maroon" className="mb-1.5">
              AI Receipt Auditor
            </Badge>
            <h2
              id="upload-receipt-title"
              className="font-heading text-lg font-bold text-foreground"
            >
              {textbook.title}
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Expected Amount:{" "}
              <strong className="font-semibold text-foreground">
                {formatNaira(Number(textbook.price))}
              </strong>
            </p>
          </div>
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleClose}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted transition-colors hover:bg-surface hover:text-foreground disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {auditResult ? (
          <div className="mt-5 space-y-4">
            <div
              className={
                auditResult.status === "flagged"
                  ? "flex items-start gap-3 rounded-xl border border-warning-border bg-warning-bg p-4 text-xs text-warning"
                  : "flex items-start gap-3 rounded-xl border border-success-border bg-success-bg p-4 text-xs text-success"
              }
            >
              {auditResult.status === "flagged" ? (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              )}
              <div className="space-y-1">
                <p className="text-sm font-semibold">
                  {auditResult.status === "flagged"
                    ? "Receipt Flagged for Review"
                    : "Receipt Audited & Queued for Confirmation"}
                </p>
                <p>
                  {auditResult.isDuplicate
                    ? "This transaction reference has already been submitted. Please contact your Course Rep."
                    : auditResult.isUnderpaid
                    ? `Extracted amount (${formatNaira(
                        auditResult.amount
                      )}) is less than ${formatNaira(Number(textbook.price))}.`
                    : auditResult.status === "flagged"
                    ? "Some receipt details could not be verified with high confidence. Your Course Rep will review it."
                    : "Your receipt looks valid and has been sent to the Course Rep for final confirmation."}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface p-3.5 text-xs">
              <div>
                <span className="text-muted">Extracted Sender</span>
                <p className="mt-0.5 font-semibold text-foreground">
                  {auditResult.sender_name || "—"}
                </p>
              </div>
              <div>
                <span className="text-muted">Extracted Amount</span>
                <p className="mt-0.5 font-semibold text-foreground">
                  {formatNaira(auditResult.amount)}
                </p>
              </div>
              <div className="col-span-2">
                <span className="text-muted">Transaction Reference</span>
                <p className="mt-0.5 font-mono text-xs font-semibold text-foreground">
                  {auditResult.transaction_reference || "Not detected"}
                </p>
              </div>
            </div>

            <div className="flex justify-end border-t border-border pt-4">
              <Button variant="primary" onClick={handleClose}>
                Done
              </Button>
            </div>
          </div>
        ) : (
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

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-surface px-4 py-6 text-center transition-colors hover:border-brand-maroon">
              {previewUrl ? (
                <div className="w-full space-y-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Receipt preview"
                    className="mx-auto max-h-56 rounded-lg border border-border object-contain"
                  />
                  <p className="text-xs font-medium text-muted">
                    {file?.name} &bull; Click to change image
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex h-11 w-11 items-center justify-center rounded-full border border-brand-border bg-brand-tint text-brand-maroon">
                    <ImagePlus className="h-5 w-5" />
                  </div>
                  <span className="mt-3 text-sm font-semibold text-foreground">
                    Select bank transfer receipt screenshot
                  </span>
                  <span className="mt-1 text-xs text-muted">
                    JPG, PNG, or WebP &bull; Max 10MB
                  </span>
                </>
              )}

              <input
                type="file"
                accept="image/*"
                disabled={isProcessing}
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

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
                disabled={isProcessing}
                onClick={handleClose}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={isProcessing || !file}
              >
                {isProcessing ? (
                  progressStage
                ) : (
                  <>
                    <ReceiptText className="h-4 w-4" />
                    Upload &amp; Verify Receipt
                  </>
                )}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

