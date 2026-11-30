import Link from "next/link";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Megaphone,
  Radio,
  Sparkles,
  TrendingUp,
  Video,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { buttonVariants } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

/**
 * Hero section with primary value proposition, CTAs, and stylized UniFlow mini-dashboard preview.
 */
export function HeroSection() {
  return (
    <section className="relative overflow-hidden border-b border-border bg-background">
      {/* Subtle light-mode backdrop grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(139,0,0,0.06),_transparent_55%)]"
      />

      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-12 lg:gap-10 lg:py-24">
        {/* Left copy & CTAs */}
        <div className="space-y-6 lg:col-span-6">
          <Badge variant="maroon" className="gap-1.5 px-3 py-1">
            <Sparkles className="h-3.5 w-3.5" />
            Built for Modern University Campuses
          </Badge>

          <h1 className="font-heading text-4xl font-bold tracking-tight text-foreground sm:text-5xl sm:leading-[1.1]">
            Remove the friction from university life.
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-muted sm:text-lg">
            Smooth assignment submissions, embedded live classes, AI-powered
            result tracking, and zero-drama textbook ledgers &mdash; all in one
            fast web app.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/signup"
              className={buttonVariants({
                variant: "primary",
                size: "lg",
                className: "w-full sm:w-auto",
              })}
            >
              Create Free Account
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className={buttonVariants({
                variant: "secondary",
                size: "lg",
                className: "w-full sm:w-auto",
              })}
            >
              Log In to Dashboard
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs font-medium text-muted">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-brand-maroon" />
              Low-bandwidth ready
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-brand-maroon" />
              Instant setup per course
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-brand-maroon" />
              No app download needed
            </span>
          </div>
        </div>

        {/* Right stylized mini-dashboard UI mockup */}
        <div className="lg:col-span-6">
          <Card className="overflow-hidden border-border bg-surface/80 p-3 shadow-[0_14px_38px_-12px_rgba(17,24,39,0.12)] sm:p-4">
            {/* Mockup browser chrome */}
            <div className="mb-3 flex items-center justify-between rounded-lg border border-border bg-background px-3.5 py-2">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-border" />
                <span className="h-2.5 w-2.5 rounded-full bg-border" />
                <span className="h-2.5 w-2.5 rounded-full bg-border" />
              </div>
              <span className="font-mono text-[11px] font-medium text-muted">
                app.uniflow.campus/student
              </span>
              <Badge variant="maroon" className="text-[10px]">
                Semester Active
              </Badge>
            </div>

            <div className="space-y-3">
              {/* Broadcast pill */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-border bg-brand-tint px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs font-medium text-brand-maroon">
                  <Megaphone className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    CEE 451 venue moved to LT-2 &amp; stream link opened
                  </span>
                </div>
                <span className="inline-flex items-center rounded-full bg-background px-2.5 py-0.5 text-[11px] font-semibold text-brand-maroon border border-brand-border">
                  Broadcast Sent: In-App &bull; Email &bull; WhatsApp
                </span>
              </div>

              {/* Upcoming live class + CGPA row */}
              <div className="grid gap-3 sm:grid-cols-5">
                <div className="rounded-xl border border-border bg-background p-4 sm:col-span-3">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="maroon" className="gap-1.5">
                      <span className="relative flex h-2 w-2">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-maroon opacity-60" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-maroon" />
                      </span>
                      CEE 451 &bull; Live in 10m
                    </Badge>
                    <Radio className="h-4 w-4 text-brand-maroon" />
                  </div>
                  <p className="mt-3 font-heading text-sm font-semibold text-foreground">
                    Structural Analysis II &mdash; Truss Deflections
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Dr. A. Mensah &bull; Audio-only fallback enabled (18 kbps)
                  </p>
                  <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5 text-xs">
                    <span className="font-medium text-success">
                      84 students in lobby
                    </span>
                    <span className="font-semibold text-brand-maroon">
                      Join Stream &rarr;
                    </span>
                  </div>
                </div>

                {/* CGPA Widget */}
                <div className="flex flex-col justify-between rounded-xl border border-border bg-background p-4 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted">
                      Academic Standing
                    </span>
                    <TrendingUp className="h-4 w-4 text-success" />
                  </div>
                  <div className="my-2">
                    <p className="font-heading text-3xl font-bold tracking-tight text-foreground">
                      4.62
                    </p>
                    <p className="text-xs font-semibold text-brand-maroon">
                      CGPA &bull; First Class
                    </p>
                  </div>
                  <div className="flex items-center justify-between rounded-md bg-surface px-2.5 py-1.5 text-[11px] text-muted">
                    <span>400L First Sem</span>
                    <span className="font-semibold text-success">+0.14</span>
                  </div>
                </div>
              </div>

              {/* Assignment card + Textbook confirmation strip */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-background p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-warning">
                      <Clock className="h-3.5 w-3.5" />
                      Due Today, 11:59 PM
                    </span>
                    <Badge variant="maroon" className="gap-1">
                      <Video className="h-3 w-3" />
                      2-Min Video Defense
                    </Badge>
                  </div>
                  <p className="mt-2.5 font-heading text-sm font-semibold text-foreground">
                    SEN 302 &bull; Architecture Lab 4
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    PDF or cleaned scan + 120s walkthrough uploaded
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-background p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
                      <BookOpenCheck className="h-3.5 w-3.5 text-brand-maroon" />
                      Textbook Ledger
                    </span>
                    <Badge variant="success">Receipt Verified</Badge>
                  </div>
                  <p className="mt-2.5 font-heading text-sm font-semibold text-foreground">
                    MTH 301 Manual &mdash; Paid
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Handover confirmed by Course Rep &bull; #TXB-419
                  </p>
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}

