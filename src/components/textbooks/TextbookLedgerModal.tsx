"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Flag,
  Loader2,
  ReceiptText,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  deletePaymentAttempt,
  getReceiptSignedUrl,
  getTextbookPayments,
  toggleTextbookCollected,
  updatePaymentStatus,
  type TextbookPaymentWithStudent,
} from "@/app/actions/textbooks";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import type { Textbook } from "@/types/database";

export interface TextbookLedgerModalProps {
  textbook: Textbook;
  courseId: string;
  courseCode: string;
  open: boolean;
  onClose: () => void;
}

type FilterPill = "all" | "pending" | "flagged" | "confirmed" | "collected";

function formatNaira(amount: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatPdfCurrency(amount: number): string {
  return `NGN ${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

function sanitizeAscii(text: string): string {
  return text.replace(/[^\x20-\x7E]/g, " ").trim();
}

function truncateText(text: string, maxLength: number): string {
  const clean = sanitizeAscii(text);
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, Math.max(0, maxLength - 3))}...`;
}

function slugifyFilename(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function escapeCsvField(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Course Rep & Lecturer modal for auditing student transfer receipts,
 * confirming paid lists, checking off physical textbook handovers, and exporting CSV/PDF sheets.
 */
export function TextbookLedgerModal({
  textbook,
  courseId,
  courseCode,
  open,
  onClose,
}: TextbookLedgerModalProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payments, setPayments] = useState<TextbookPaymentWithStudent[]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<FilterPill>("all");
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [openingReceiptId, setOpeningReceiptId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const result = await getTextbookPayments(textbook.id, courseId);
        if (cancelled) return;

        if (!result.ok || !result.data) {
          setError(result.error ?? "Failed to load textbook payments.");
          setPayments([]);
          return;
        }
        setPayments(result.data);
      } catch {
        if (!cancelled) {
          setError("Unable to load payment records right now.");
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
  }, [open, textbook.id, courseId]);

  const stats = useMemo(() => {
    let pending = 0;
    let flagged = 0;
    let confirmed = 0;
    let collected = 0;
    let confirmedAmount = 0;

    payments.forEach((p) => {
      if (p.payment_status === "pending") pending += 1;
      if (p.payment_status === "flagged") flagged += 1;
      if (p.payment_status === "confirmed") {
        confirmed += 1;
        confirmedAmount += Number(p.ai_extracted_amount ?? textbook.price);
        if (p.collected) collected += 1;
      }
    });

    return {
      all: payments.length,
      pending,
      flagged,
      confirmed,
      collected,
      confirmedAmount,
    };
  }, [payments, textbook.price]);

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payments.filter((p) => {
      if (filter === "pending" && p.payment_status !== "pending") return false;
      if (filter === "flagged" && p.payment_status !== "flagged") return false;
      if (filter === "confirmed" && p.payment_status !== "confirmed")
        return false;
      if (filter === "collected" && !(p.payment_status === "confirmed" && p.collected))
        return false;

      if (!q) return true;
      return (
        p.student_name.toLowerCase().includes(q) ||
        (p.matric_number ?? "").toLowerCase().includes(q)
      );
    });
  }, [payments, filter, searchQuery]);

  if (!open) {
    return null;
  }

  async function handleViewReceipt(payment: TextbookPaymentWithStudent) {
    setError(null);
    setOpeningReceiptId(payment.id);
    try {
      const result = await getReceiptSignedUrl(payment.receipt_url, courseId);
      if (!result.ok || !result.data?.signedUrl) {
        setError(result.error ?? "Could not open receipt image.");
        return;
      }
      window.open(result.data.signedUrl, "_blank", "noopener,noreferrer");
    } finally {
      setOpeningReceiptId(null);
    }
  }

  async function handleStatusChange(
    payment: TextbookPaymentWithStudent,
    status: "confirmed" | "flagged"
  ) {
    setError(null);
    setBusyPaymentId(payment.id);
    try {
      const result = await updatePaymentStatus({
        paymentId: payment.id,
        courseId,
        status,
      });
      if (!result.ok || !result.data) {
        setError(result.error ?? "Could not update payment status.");
        return;
      }

      const updated = result.data;
      setPayments((prev) =>
        prev.map((row) =>
          row.id === payment.id
            ? {
                ...row,
                payment_status: updated.payment_status,
                confirmed_by: updated.confirmed_by,
                collected: updated.collected,
                collected_at: updated.collected_at,
              }
            : row
        )
      );
      router.refresh();
    } finally {
      setBusyPaymentId(null);
    }
  }

  async function handleToggleCollected(
    payment: TextbookPaymentWithStudent,
    collected: boolean
  ) {
    setError(null);
    setBusyPaymentId(payment.id);
    try {
      const result = await toggleTextbookCollected({
        paymentId: payment.id,
        courseId,
        collected,
      });
      if (!result.ok || !result.data) {
        setError(result.error ?? "Could not update handover status.");
        return;
      }

      const updated = result.data;
      setPayments((prev) =>
        prev.map((row) =>
          row.id === payment.id
            ? {
                ...row,
                collected: updated.collected,
                collected_at: updated.collected_at,
              }
            : row
        )
      );
      router.refresh();
    } finally {
      setBusyPaymentId(null);
    }
  }

  async function handleRemoveAttempt(paymentId: string) {
    setError(null);
    setBusyPaymentId(paymentId);
    try {
      const result = await deletePaymentAttempt(paymentId, courseId);
      if (!result.ok) {
        setError(result.error ?? "Failed to remove flagged payment.");
        return;
      }
      setPayments((prev) => prev.filter((row) => row.id !== paymentId));
      router.refresh();
    } finally {
      setBusyPaymentId(null);
    }
  }

  function handleExportCsv() {
    const header = [
      "Matric Number",
      "Full Name",
      "Level",
      "Amount",
      "Reference",
      "Status",
      "Collected",
      "Handover Date",
    ];
    const lines = [header.map(escapeCsvField).join(",")];

    const exportRows =
      stats.confirmed > 0
        ? payments.filter((p) => p.payment_status === "confirmed")
        : payments;

    exportRows.forEach((p) => {
      const row = [
        p.matric_number ?? "—",
        p.student_name,
        p.level ?? "—",
        p.ai_extracted_amount !== null
          ? String(p.ai_extracted_amount)
          : String(textbook.price),
        p.ai_extracted_ref ?? "Missing Ref",
        p.payment_status,
        p.collected ? "Yes" : "No",
        p.collected_at ? new Date(p.collected_at).toLocaleString() : "",
      ];
      lines.push(row.map(escapeCsvField).join(","));
    });

    const blob = new Blob([lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slugifyFilename(courseCode)}-${slugifyFilename(
      textbook.title
    )}-paid-list.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function handleExportPdf() {
    setError(null);
    setExportingPdf(true);
    try {
      const pdfDoc = await PDFDocument.create();
      const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

      const pageWidth = 595.28; // A4 portrait
      const pageHeight = 841.89;
      const margin = 40;
      const black = rgb(0, 0, 0);
      const gray = rgb(0.35, 0.35, 0.35);
      const lineGray = rgb(0.8, 0.8, 0.8);

      const confirmedList = payments
        .filter((p) => p.payment_status === "confirmed")
        .sort((a, b) =>
          (a.matric_number ?? a.student_name).localeCompare(
            b.matric_number ?? b.student_name
          )
        );

      let page = pdfDoc.addPage([pageWidth, pageHeight]);
      let y = pageHeight - margin;

      const drawHeader = (isContinuation: boolean) => {
        page.drawText(
          `${sanitizeAscii(courseCode)} - Departmental Textbook Handover Sheet`,
          { x: margin, y, size: 14, font: fontBold, color: black }
        );
        y -= 18;
        page.drawText(`Textbook: ${truncateText(textbook.title, 70)}`, {
          x: margin,
          y,
          size: 10,
          font: fontRegular,
          color: black,
        });
        y -= 14;
        page.drawText(
          `Generated: ${sanitizeAscii(
            new Date().toLocaleDateString()
          )} | Unit Price: ${formatPdfCurrency(Number(textbook.price))}${
            isContinuation ? " (cont.)" : ""
          }`,
          { x: margin, y, size: 9, font: fontRegular, color: gray }
        );
        y -= 16;

        if (!isContinuation) {
          page.drawText(
            `Confirmed Paid: ${stats.confirmed}   |   Collected: ${stats.collected} / ${stats.confirmed}   |   Total Confirmed: ${formatPdfCurrency(
              stats.confirmedAmount
            )}`,
            { x: margin, y, size: 9.5, font: fontBold, color: black }
          );
          y -= 18;
        }

        // Table Header
        page.drawLine({
          start: { x: margin, y: y + 10 },
          end: { x: pageWidth - margin, y: y + 10 },
          thickness: 0.75,
          color: black,
        });
        page.drawText("#", { x: margin, y, size: 9, font: fontBold, color: black });
        page.drawText("Matric No.", {
          x: margin + 26,
          y,
          size: 9,
          font: fontBold,
          color: black,
        });
        page.drawText("Full Name", {
          x: margin + 122,
          y,
          size: 9,
          font: fontBold,
          color: black,
        });
        page.drawText("Level", {
          x: margin + 285,
          y,
          size: 9,
          font: fontBold,
          color: black,
        });
        page.drawText("Amount", {
          x: margin + 335,
          y,
          size: 9,
          font: fontBold,
          color: black,
        });
        page.drawText("Handover", {
          x: margin + 425,
          y,
          size: 9,
          font: fontBold,
          color: black,
        });
        y -= 6;
        page.drawLine({
          start: { x: margin, y },
          end: { x: pageWidth - margin, y },
          thickness: 0.75,
          color: black,
        });
        y -= 16;
      };

      drawHeader(false);

      if (confirmedList.length === 0) {
        page.drawText("No confirmed student payments yet.", {
          x: margin,
          y,
          size: 10,
          font: fontRegular,
          color: gray,
        });
      } else {
        confirmedList.forEach((row, index) => {
          if (y < margin + 30) {
            page = pdfDoc.addPage([pageWidth, pageHeight]);
            y = pageHeight - margin;
            drawHeader(true);
          }

          const amountVal = Number(row.ai_extracted_amount ?? textbook.price);
          const handoverText = row.collected ? "[X] Collected" : "[  ] Sign: ____";

          page.drawText(String(index + 1), {
            x: margin,
            y,
            size: 8.5,
            font: fontRegular,
            color: black,
          });
          page.drawText(truncateText(row.matric_number ?? "-", 16), {
            x: margin + 26,
            y,
            size: 8.5,
            font: fontRegular,
            color: black,
          });
          page.drawText(truncateText(row.student_name, 28), {
            x: margin + 122,
            y,
            size: 8.5,
            font: fontRegular,
            color: black,
          });
          page.drawText(truncateText(row.level ?? "-", 8), {
            x: margin + 285,
            y,
            size: 8.5,
            font: fontRegular,
            color: black,
          });
          page.drawText(formatPdfCurrency(amountVal), {
            x: margin + 335,
            y,
            size: 8.5,
            font: fontRegular,
            color: black,
          });
          page.drawText(handoverText, {
            x: margin + 425,
            y,
            size: 8.5,
            font: fontRegular,
            color: black,
          });

          y -= 5;
          page.drawLine({
            start: { x: margin, y },
            end: { x: pageWidth - margin, y },
            thickness: 0.4,
            color: lineGray,
          });
          y -= 15;
        });
      }

      const pdfBytes = await pdfDoc.save();
      const blob = new Blob([new Uint8Array(pdfBytes)], {
        type: "application/pdf",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${slugifyFilename(courseCode)}-${slugifyFilename(
        textbook.title
      )}-handover-sheet.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to generate departmental PDF."
      );
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="textbook-ledger-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-foreground/45 backdrop-blur-xs"
      />

      <div className="relative z-10 flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 border-b border-border bg-background px-6 py-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="maroon">{courseCode}</Badge>
              <span className="text-xs font-medium text-muted">
                Unit Price: {formatNaira(Number(textbook.price))}
              </span>
            </div>
            <h2
              id="textbook-ledger-title"
              className="mt-1 font-heading text-lg font-bold text-foreground"
            >
              {textbook.title} &mdash; Payment &amp; Handover Ledger
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={payments.length === 0}
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={exportingPdf || stats.confirmed === 0}
              onClick={handleExportPdf}
            >
              {exportingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              Export PDF
            </Button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close textbook ledger"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted transition-colors hover:bg-surface hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Top Summary Strip */}
        <div className="grid grid-cols-2 gap-3 border-b border-border bg-surface px-6 py-4 sm:grid-cols-5">
          <div className="rounded-xl border border-border bg-background px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted">Confirmed Paid</p>
            <p className="mt-0.5 font-heading text-xl font-bold text-success">
              {stats.confirmed}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-background px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted">Collected</p>
            <p className="mt-0.5 font-heading text-xl font-bold text-foreground">
              {stats.collected} / {stats.confirmed}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-background px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted">Pending Review</p>
            <p className="mt-0.5 font-heading text-xl font-bold text-warning">
              {stats.pending}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-background px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted">Flagged</p>
            <p className="mt-0.5 font-heading text-xl font-bold text-danger">
              {stats.flagged}
            </p>
          </div>
          <div className="col-span-2 rounded-xl border border-brand-border bg-brand-tint/40 px-3.5 py-2.5 sm:col-span-1">
            <p className="text-[11px] font-medium text-muted">
              Confirmed Value
            </p>
            <p className="mt-0.5 font-heading text-xl font-bold text-brand-maroon">
              {formatNaira(stats.confirmedAmount)}
            </p>
          </div>
        </div>

        {/* Search & Filter Pills */}
        <div className="flex flex-col justify-between gap-3 border-b border-border bg-background px-6 py-3 lg:flex-row lg:items-center">
          <div className="relative flex-1 lg:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student or matric number..."
              aria-label="Search payments"
              className="flex h-9 w-full rounded-lg border border-border bg-surface pl-9 pr-3 text-xs text-foreground placeholder:text-muted/70 focus:border-brand-maroon focus:bg-background focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${stats.all})` },
                { id: "pending", label: `Pending (${stats.pending})` },
                { id: "flagged", label: `Flagged (${stats.flagged})` },
                {
                  id: "confirmed",
                  label: `Paid List (${stats.confirmed})`,
                },
                { id: "collected", label: `Collected (${stats.collected})` },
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

        {/* Table Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {error ? (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin text-brand-maroon" />
              Loading textbook receipts...
            </div>
          ) : filteredPayments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-surface px-6 py-14 text-center">
              <ReceiptText className="mx-auto h-6 w-6 text-muted" />
              <p className="mt-2 text-sm font-medium text-foreground">
                {payments.length === 0
                  ? "No student receipts uploaded yet"
                  : "No payments match this search or filter"}
              </p>
              <p className="mt-1 text-xs text-muted">
                {payments.length === 0
                  ? "Student transfer screenshots and AI audit results will appear here."
                  : "Adjust your search term or filter pill above."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-surface text-xs font-semibold uppercase tracking-wider text-muted">
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">AI Audit</th>
                    <th className="px-4 py-3">Receipt</th>
                    <th className="px-4 py-3">Status &amp; Actions</th>
                    <th className="px-4 py-3">Physical Handover</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-background">
                  {filteredPayments.map((payment) => {
                    const isBusy = busyPaymentId === payment.id;
                    const isConfirmed = payment.payment_status === "confirmed";
                    const isFlagged = payment.payment_status === "flagged";

                    return (
                      <tr
                        key={payment.id}
                        className={cn(
                          "transition-colors hover:bg-surface/60",
                          isFlagged && "bg-danger-bg/20"
                        )}
                      >
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-foreground">
                            {payment.student_name}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                            <span className="font-mono">
                              {payment.matric_number ?? "No Matric"}
                            </span>
                            {payment.level ? (
                              <span>&bull; {payment.level}</span>
                            ) : null}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-xs">
                          <p className="font-semibold text-foreground">
                            {payment.ai_extracted_amount !== null
                              ? formatNaira(Number(payment.ai_extracted_amount))
                              : "—"}
                          </p>
                          {payment.ai_extracted_ref ? (
                            <p className="mt-0.5 font-mono text-[11px] text-muted">
                              {payment.ai_extracted_ref}
                            </p>
                          ) : (
                            <Badge variant="warning" className="mt-1 gap-1 text-[10px]">
                              <AlertTriangle className="h-3 w-3" />
                              Missing / Duplicate Ref
                            </Badge>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={openingReceiptId === payment.id}
                            onClick={() => handleViewReceipt(payment)}
                          >
                            {openingReceiptId === payment.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ExternalLink className="h-3.5 w-3.5" />
                            )}
                            View Receipt
                          </Button>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {isConfirmed ? (
                              <Badge variant="success">Confirmed</Badge>
                            ) : isFlagged ? (
                              <Badge variant="danger">Flagged</Badge>
                            ) : (
                              <Badge variant="warning">Pending</Badge>
                            )}

                            {!isConfirmed ? (
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                disabled={isBusy}
                                onClick={() =>
                                  handleStatusChange(payment, "confirmed")
                                }
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                Confirm
                              </Button>
                            ) : null}

                            {!isFlagged ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isBusy}
                                onClick={() =>
                                  handleStatusChange(payment, "flagged")
                                }
                                className="text-warning hover:bg-warning-bg hover:text-warning"
                              >
                                <Flag className="h-3.5 w-3.5" />
                                Flag
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => handleRemoveAttempt(payment.id)}
                                className="text-danger hover:bg-danger-bg hover:text-danger"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                                Remove
                              </Button>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          {isConfirmed ? (
                            <label className="inline-flex cursor-pointer items-start gap-2.5">
                              <input
                                type="checkbox"
                                checked={payment.collected}
                                disabled={isBusy}
                                onChange={(e) =>
                                  handleToggleCollected(
                                    payment,
                                    e.target.checked
                                  )
                                }
                                className="mt-0.5 h-4 w-4 rounded border-border accent-brand-maroon"
                              />
                              <div className="space-y-0.5">
                                {payment.collected ? (
                                  <>
                                    <Badge variant="success">Collected</Badge>
                                    {payment.collected_at ? (
                                      <p className="text-[11px] text-muted">
                                        {formatDateTime(payment.collected_at)}
                                      </p>
                                    ) : null}
                                  </>
                                ) : (
                                  <span className="text-xs font-medium text-muted">
                                    Mark handed over
                                  </span>
                                )}
                              </div>
                            </label>
                          ) : (
                            <span className="text-xs text-muted">
                              Confirm payment first
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

