import Link from "next/link";
import {
  ArrowRight,
  Check,
  ClipboardCheck,
  GraduationCap,
  Presentation,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";

interface RoleItem {
  id: string;
  badge: string;
  title: string;
  description: string;
  highlights: string[];
  icon: typeof GraduationCap;
}

const roles: RoleItem[] = [
  {
    id: "for-students",
    badge: "For Students",
    title: "Submit fast, stay ahead, own your grades.",
    description:
      "Submit PDFs, snapped handwritten notes (auto-cleaned to PDF), or 2-minute defense videos. Join low-bandwidth live classes, claim published results in one click, and track CGPA automatically.",
    highlights: [
      "Snap & auto-clean handwritten pages to crisp PDF",
      "Audio-only fallback for low-data live lectures",
      "One-click result claiming with live CGPA math",
    ],
    icon: GraduationCap,
  },
  {
    id: "for-lecturers",
    badge: "For Lecturers",
    title: "Teach and publish without the paperwork.",
    description:
      "Zero paper chaos. Set strict submission cutoffs, host audio/video classes without third-party Zoom links, and snap a photo of a result broadsheet to let AI extract and publish it in seconds.",
    highlights: [
      "Hard timestamp cutoffs with zero excuse drama",
      "Built-in live rooms — no expiring Zoom links",
      "Snap a broadsheet photo for instant AI parsing",
    ],
    icon: Presentation,
  },
  {
    id: "for-course-reps",
    badge: "For Course Reps",
    title: "Keep the whole class synced without burnout.",
    description:
      "End WhatsApp receipt confusion. Let AI audit bank transfer screenshots, block duplicate receipts automatically, and check off physical textbook handovers with instant student confirmation.",
    highlights: [
      "AI transfer audit flags fake or reused receipts",
      "Clean paid lists replace messy group-chat threads",
      "Tap-to-confirm physical textbook handover ledger",
    ],
    icon: ClipboardCheck,
  },
];

/**
 * Three-column role breakdown covering Students, Lecturers, and Course Reps.
 */
export function RoleValueProps() {
  return (
    <section className="border-b border-border bg-surface py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <Badge variant="maroon">Built Around Campus Roles</Badge>
          <h2 className="mt-3 font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            One platform. Zero friction for everyone in the lecture hall.
          </h2>
          <p className="mt-3 text-base text-muted">
            Every role gets tailored tools that replace scattered PDFs,
            expiring meeting links, and chaotic group chats.
          </p>
        </div>

        <div className="mt-12 grid gap-6 lg:grid-cols-3">
          {roles.map((role) => {
            const Icon = role.icon;
            return (
              <Card
                key={role.id}
                id={role.id}
                className="scroll-mt-24 flex flex-col justify-between transition-all hover:border-brand-border hover:shadow-[0_8px_24px_-8px_rgba(139,0,0,0.12)]"
              >
                <div>
                  <CardHeader>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand-border bg-brand-tint text-brand-maroon">
                        <Icon className="h-5 w-5" />
                      </div>
                      <Badge variant="maroon">{role.badge}</Badge>
                    </div>
                    <CardTitle className="pt-4 text-xl">{role.title}</CardTitle>
                    <CardDescription className="pt-1 text-sm leading-relaxed">
                      {role.description}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-2.5 border-t border-border pt-4">
                      {role.highlights.map((point) => (
                        <li
                          key={point}
                          className="flex items-start gap-2.5 text-sm text-foreground"
                        >
                          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand-tint text-brand-maroon">
                            <Check className="h-3 w-3" />
                          </span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </div>

                <CardFooter className="pt-2">
                  <Link
                    href="/signup"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-maroon transition-colors hover:text-brand-maroon-hover"
                  >
                    Start as {role.badge.replace("For ", "")}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}

