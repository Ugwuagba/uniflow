"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookMarked,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  ExternalLink,
  Loader2,
  ReceiptText,
  Trash2,
  Upload,
} from "lucide-react";
import {
  deleteTextbook,
  getReceiptSignedUrl,
} from "@/app/actions/textbooks";
import { CreateTextbookModal } from "@/components/textbooks/CreateTextbookModal";
import { TextbookLedgerModal } from "@/components/textbooks/TextbookLedgerModal";
import { UploadReceiptModal } from "@/components/textbooks/UploadReceiptModal";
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
import type { Textbook, TextbookPayment } from "@/types/database";

export interface TextbooksTabProps {
  courseId: string;
  courseCode: string;
  canManageTextbooks: boolean;
  isLecturer?: boolean;
  textbooks: Textbook[];
  payments: TextbookPayment[];
}

function formatNaira(amount: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

function getStudentPaymentBadge(payment: TextbookPayment | undefined) {
  if (!payment) {
    return <Badge variant="default">Not Paid</Badge>;
  }
  if (payment.collected) {
    return (
      <Badge variant="success" className="gap-1">
        <CheckCircle2 className="h-3 w-3" />
        Collected
      </Badge>
    );
  }
  if (payment.payment_status === "confirmed") {
    return (
      <Badge variant="success" className="gap-1">
        <CheckCircle2 className="h-3 w-3" />
        Confirmed
      </Badge>
    );
  }
  if (payment.payment_status === "flagged") {
    return (
      <Badge variant="danger">Flagged &mdash; Contact Course Rep</Badge>
    );
  }
  return <Badge variant="warning">Pending Verification</Badge>;
}

/**
 * Course Workspace Textbooks tab: Course Rep/Lecturer textbook management
 * and Student transfer receipt upload with Gemini AI audit status.
 */
export function TextbooksTab({
  courseId,
  courseCode,
  canManageTextbooks,
  isLecturer = false,
  textbooks,
  payments,
}: TextbooksTabProps) {
  const router = useRouter();
  const [uploadTextbook, setUploadTextbook] = useState<Textbook | null>(null);
  const [ledgerTextbook, setLedgerTextbook] = useState<Textbook | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openingReceiptId, setOpeningReceiptId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const staffCountsByTextbook = useMemo(() => {
    const map = new Map<
      string,
      { pending: number; flagged: number; confirmed: number; collected: number }
    >();
    payments.forEach((p) => {
      const counts = map.get(p.textbook_id) ?? {
        pending: 0,
        flagged: 0,
        confirmed: 0,
        collected: 0,
      };
      if (p.payment_status === "pending") counts.pending += 1;
      if (p.payment_status === "flagged") counts.flagged += 1;
      if (p.payment_status === "confirmed") counts.confirmed += 1;
      if (p.collected) counts.collected += 1;
      map.set(p.textbook_id, counts);
    });
    return map;
  }, [payments]);

  // For students, pick the highest-priority / latest payment per textbook.
  const studentPaymentByTextbook = useMemo(() => {
    const map = new Map<string, TextbookPayment>();
    const priority: Record<TextbookPayment["payment_status"], number> = {
      confirmed: 3,
      pending: 2,
      flagged: 1,
    };
    payments.forEach((p) => {
      const existing = map.get(p.textbook_id);
      if (!existing) {
        map.set(p.textbook_id, p);
        return;
      }
      if (priority[p.payment_status] > priority[existing.payment_status]) {
        map.set(p.textbook_id, p);
      }
    });
    return map;
  }, [payments]);

  async function handleCopyDetails(textbook: Textbook) {
    try {
      await navigator.clipboard.writeText(textbook.payment_details);
      setCopiedId(textbook.id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === textbook.id ? null : curr));
      }, 1800);
    } catch {
      // Clipboard denied silently
    }
  }

  async function handleDeleteTextbook(textbookId: string) {
    setError(null);
    setDeletingId(textbookId);
    try {
      const result = await deleteTextbook(textbookId, courseId);
      if (!result.ok) {
        setError(result.error ?? "Failed to delete textbook listing.");
        return;
      }
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  }

  async function handleViewReceipt(payment: TextbookPayment) {
    setError(null);
    setOpeningReceiptId(payment.id);
    try {
      const result = await getReceiptSignedUrl(payment.receipt_url, courseId);
      if (!result.ok || !result.data?.signedUrl) {
        setError(result.error ?? "Unable to open receipt.");
        return;
      }
      window.open(result.data.signedUrl, "_blank", "noopener,noreferrer");
    } finally {
      setOpeningReceiptId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-heading text-lg font-semibold text-foreground">
            Course Textbooks &amp; Manuals
          </h2>
          <p className="text-sm text-muted">
            {canManageTextbooks
              ? "Publish textbook prices, bank details, and verify AI-audited payment receipts."
              : isLecturer
              ? "Read-only summary of textbooks listed by your Course Reps and student payment counts."
              : "Transfer to the listed account and upload your receipt screenshot for instant AI verification."}
          </p>
        </div>

        {canManageTextbooks ? (
          <CreateTextbookModal courseId={courseId} />
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {textbooks.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-brand-border bg-brand-tint text-brand-maroon">
              <BookMarked className="h-6 w-6" />
            </div>
            <h3 className="mt-4 font-heading text-base font-semibold text-foreground">
              No textbooks listed yet
            </h3>
            <p className="mt-1 max-w-sm text-sm text-muted">
              {canManageTextbooks
                ? 'Click "Add Textbook" to list a course manual and bank transfer details.'
                : isLecturer
                ? "Your department Course Reps have not listed any textbooks for this course yet."
                : "Your Course Rep has not posted any textbooks for this course yet."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {textbooks.map((book) => {
            const staffCounts = staffCountsByTextbook.get(book.id) ?? {
              pending: 0,
              flagged: 0,
              confirmed: 0,
              collected: 0,
            };
            const myPayment = studentPaymentByTextbook.get(book.id);
            const canUploadReceipt =
              !myPayment || myPayment.payment_status === "flagged";

            return (
              <Card key={book.id} className="flex flex-col justify-between">
                <div>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <Badge variant="maroon" className="text-sm font-bold">
                        {formatNaira(Number(book.price))}
                      </Badge>
                      {!canManageTextbooks && !isLecturer
                        ? getStudentPaymentBadge(myPayment)
                        : isLecturer
                        ? <Badge variant="default">Read-Only Summary</Badge>
                        : null}
                    </div>
                    <CardTitle className="pt-2">{book.title}</CardTitle>
                    <CardDescription className="text-xs">
                      Bank Transfer Details
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    <div className="rounded-xl border border-border bg-surface p-3.5 text-xs text-foreground">
                      <p className="whitespace-pre-line leading-relaxed">
                        {book.payment_details}
                      </p>
                    </div>

                    {canManageTextbooks || isLecturer ? (
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="warning">
                          Pending: {staffCounts.pending}
                        </Badge>
                        <Badge variant="danger">
                          Flagged: {staffCounts.flagged}
                        </Badge>
                        <Badge variant="success">
                          Confirmed: {staffCounts.confirmed}
                        </Badge>
                        <Badge variant="default">
                          Collected: {staffCounts.collected}
                        </Badge>
                      </div>
                    ) : myPayment ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs">
                        <div className="space-y-0.5">
                          <p className="font-medium text-foreground">
                            AI Detected:{" "}
                            {myPayment.ai_extracted_amount !== null
                              ? formatNaira(Number(myPayment.ai_extracted_amount))
                              : "—"}
                          </p>
                          <p className="font-mono text-[11px] text-muted">
                            Ref:{" "}
                            {myPayment.ai_extracted_ref ??
                              "Flagged / No unique ref"}
                          </p>
                        </div>
                        <ReceiptText className="h-4 w-4 text-brand-maroon shrink-0" />
                      </div>
                    ) : null}
                  </CardContent>
                </div>

                <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3.5">
                  {canManageTextbooks ? (
                    <>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => setLedgerTextbook(book)}
                      >
                        <ClipboardList className="h-3.5 w-3.5" />
                        Manage Payments &amp; Handover
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={deletingId === book.id}
                        onClick={() => handleDeleteTextbook(book.id)}
                        className="text-danger hover:bg-danger-bg hover:text-danger"
                      >
                        {deletingId === book.id ? (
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
                    </>
                  ) : isLecturer ? (
                    <span className="text-xs text-muted">
                      Managed by Department &amp; Level Course Reps
                    </span>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => handleCopyDetails(book)}
                      >
                        {copiedId === book.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-success" />
                            Copied!
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy Details
                          </>
                        )}
                      </Button>

                      <div className="flex flex-wrap items-center gap-2">
                        {myPayment ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={openingReceiptId === myPayment.id}
                            onClick={() => handleViewReceipt(myPayment)}
                          >
                            {openingReceiptId === myPayment.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ExternalLink className="h-3.5 w-3.5" />
                            )}
                            View My Receipt
                          </Button>
                        ) : null}

                        {canUploadReceipt ? (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => setUploadTextbook(book)}
                          >
                            <Upload className="h-3.5 w-3.5" />
                            {myPayment
                              ? "Re-upload Receipt"
                              : "Upload Payment Receipt"}
                          </Button>
                        ) : null}
                      </div>
                    </>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {uploadTextbook ? (
        <UploadReceiptModal
          textbook={uploadTextbook}
          courseId={courseId}
          open={Boolean(uploadTextbook)}
          onClose={() => setUploadTextbook(null)}
        />
      ) : null}

      {ledgerTextbook ? (
        <TextbookLedgerModal
          textbook={ledgerTextbook}
          courseId={courseId}
          courseCode={courseCode}
          open={Boolean(ledgerTextbook)}
          onClose={() => setLedgerTextbook(null)}
        />
      ) : null}
    </div>
  );
}

