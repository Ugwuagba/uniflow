"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Plus, X } from "lucide-react";
import { createTextbook } from "@/app/actions/textbooks";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export interface CreateTextbookModalProps {
  courseId: string;
}

/**
 * Course Rep / Lecturer modal for adding a course textbook listing and bank payment details.
 */
export function CreateTextbookModal({ courseId }: CreateTextbookModalProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [paymentDetails, setPaymentDetails] = useState("");

  function closeModal() {
    if (loading) return;
    setOpen(false);
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    const formData = new FormData();
    formData.set("title", title);
    formData.set("price", price);
    formData.set("payment_details", paymentDetails);

    try {
      const result = await createTextbook(courseId, formData);
      if (!result.ok) {
        setError(result.error ?? "Unable to create textbook listing.");
        return;
      }

      setTitle("");
      setPrice("");
      setPaymentDetails("");
      setOpen(false);
      router.refresh();
    } catch {
      setError("Unexpected error while adding textbook.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button variant="primary" size="md" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" />
        Add Textbook
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-textbook-title"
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
                  id="create-textbook-title"
                  className="font-heading text-lg font-bold text-foreground"
                >
                  Add Course Textbook
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Students will transfer to these details and upload receipts for
                  AI verification.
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

              <Input
                label="Textbook / Manual Title"
                name="title"
                placeholder="CEE 451 Structural Analysis Lab Manual"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />

              <Input
                label="Price (₦)"
                name="price"
                type="number"
                min={1}
                step="0.01"
                placeholder="3500"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />

              <div className="w-full space-y-1.5">
                <label
                  htmlFor="textbook-payment-details"
                  className="block text-sm font-medium text-foreground"
                >
                  Payment Details
                </label>
                <textarea
                  id="textbook-payment-details"
                  name="payment_details"
                  rows={3}
                  required
                  placeholder="Bank: GTBank&#10;Account Number: 0123456789&#10;Account Name: Chidi Nwosu (Course Rep)"
                  value={paymentDetails}
                  onChange={(e) => setPaymentDetails(e.target.value)}
                  className="flex w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted/70 focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
                />
                <p className="text-xs text-muted">
                  Include bank name, account number, and account name.
                </p>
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
                    "Publish Textbook"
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

