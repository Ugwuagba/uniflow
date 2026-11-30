import {
  FileVideo,
  GraduationCap,
  Megaphone,
  Radio,
  ReceiptText,
  ScanText,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";

/**
 * Six-card Core Features Bento Grid with Lucide icons.
 */
export function FeaturesBentoGrid() {
  return (
    <section
      id="features"
      className="scroll-mt-20 border-b border-border bg-background py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <Badge variant="maroon">Core Features</Badge>
            <h2 className="mt-3 font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Everything a semester demands, engineered for speed.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-muted">
            Purpose-built workflows for assignments, live lectures, broadsheet
            grading, GPA tracking, textbook payments, and urgent updates.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-6">
          {/* 1. Smart Assignments & 2-Min Defenses */}
          <Card className="lg:col-span-3 transition-colors hover:border-brand-border">
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-brand-border bg-brand-tint text-brand-maroon">
                  <FileVideo className="h-5 w-5" />
                </div>
                <Badge variant="default">120s Cap</Badge>
              </div>
              <CardTitle className="pt-3">
                Smart Assignments &amp; 2-Min Defenses
              </CardTitle>
              <CardDescription>
                Accept PDF, DOCX, and auto-cleaned handwritten scans alongside
                capped 120-second video defenses to verify student work fast.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {["PDF & DOCX", "Handwritten Scan Cleanup", "120s Video Cap", "Cutoff Lock"].map(
                  (tag) => (
                    <span
                      key={tag}
                      className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground"
                    >
                      {tag}
                    </span>
                  )
                )}
              </div>
            </CardContent>
          </Card>

          {/* 2. Embedded Live Classrooms */}
          <Card className="lg:col-span-3 transition-colors hover:border-brand-border">
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-brand-border bg-brand-tint text-brand-maroon">
                  <Radio className="h-5 w-5" />
                </div>
                <Badge variant="success">Low-Bandwidth Mode</Badge>
              </div>
              <CardTitle className="pt-3">Embedded Live Classrooms</CardTitle>
              <CardDescription>
                Crystal-clear audio/video and screen sharing right inside your
                course workspace, with instant audio-only fallback on weak campus
                networks.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {["No Third-Party Links", "Screen Share", "Audio-Only Mode", "Auto Attendance"].map(
                  (tag) => (
                    <span
                      key={tag}
                      className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground"
                    >
                      {tag}
                    </span>
                  )
                )}
              </div>
            </CardContent>
          </Card>

          {/* 3. AI Broadsheet-to-Digital Results */}
          <Card className="lg:col-span-2 transition-colors hover:border-brand-border">
            <CardHeader>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-brand-border bg-brand-tint text-brand-maroon">
                <ScanText className="h-5 w-5" />
              </div>
              <CardTitle className="pt-3">
                AI Broadsheet-to-Digital Results
              </CardTitle>
              <CardDescription>
                Snap a photo of a printed or handwritten result sheet &rarr; AI
                parses matric numbers and scores &rarr; 1-click publish to the
                class.
              </CardDescription>
            </CardHeader>
          </Card>

          {/* 4. Personal GPA & CGPA Tracker */}
          <Card className="lg:col-span-2 transition-colors hover:border-brand-border">
            <CardHeader>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-brand-border bg-brand-tint text-brand-maroon">
                <GraduationCap className="h-5 w-5" />
              </div>
              <CardTitle className="pt-3">
                Personal GPA &amp; CGPA Tracker
              </CardTitle>
              <CardDescription>
                Claim published course scores organized by Level &amp; Semester
                and watch your weighted GPA and cumulative CGPA update
                instantly.
              </CardDescription>
            </CardHeader>
          </Card>

          {/* 5. AI Receipt Auditor & Textbook Ledger */}
          <Card className="lg:col-span-2 transition-colors hover:border-brand-border">
            <CardHeader>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-brand-border bg-brand-tint text-brand-maroon">
                <ReceiptText className="h-5 w-5" />
              </div>
              <CardTitle className="pt-3">
                AI Receipt Auditor &amp; Textbook Ledger
              </CardTitle>
              <CardDescription>
                Auto-verify bank transfer screenshots, block duplicate uploads,
                maintain clean paid lists, and check off physical handovers.
              </CardDescription>
            </CardHeader>
          </Card>

          {/* 6. Multi-Channel Broadcasts */}
          <Card className="md:col-span-2 lg:col-span-6 transition-colors hover:border-brand-border">
            <div className="flex flex-col justify-between gap-6 p-6 md:flex-row md:items-center">
              <div className="flex max-w-2xl items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-border bg-brand-tint text-brand-maroon">
                  <Megaphone className="h-5 w-5" />
                </div>
                <div>
                  <CardTitle>Multi-Channel Broadcasts</CardTitle>
                  <CardDescription className="mt-1.5">
                    Push urgent venue changes, deadline reminders, and live
                    class alerts simultaneously to In-App, Email, and WhatsApp
                    &mdash; so nobody misses an update.
                  </CardDescription>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Badge variant="maroon" className="px-3 py-1">
                  In-App Alert
                </Badge>
                <Badge variant="default" className="px-3 py-1 text-foreground">
                  Email Digest
                </Badge>
                <Badge variant="success" className="px-3 py-1">
                  WhatsApp Dispatch
                </Badge>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}

