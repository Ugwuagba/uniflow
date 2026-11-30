import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/Button";

/**
 * Light-maroon tinted conversion banner before the footer.
 */
export function CtaBanner() {
  return (
    <section className="bg-background py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-8 rounded-2xl border border-brand-border bg-brand-tint p-8 sm:p-12 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-2.5">
            <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Ready to run your courses without the chaos?
            </h2>
            <p className="text-base text-muted">
              Start with a single course today &mdash; no institutional red tape
              required.
            </p>
          </div>

          <Link
            href="/signup"
            className={buttonVariants({
              variant: "primary",
              size: "lg",
              className: "shrink-0",
            })}
          >
            Get Started with UniFlow
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}

