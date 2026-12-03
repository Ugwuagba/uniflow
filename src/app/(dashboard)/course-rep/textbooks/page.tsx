import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, BookMarked, Info } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { buttonVariants } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { isUserCourseRepForCourse } from "@/lib/constants/academics";
import { requireCurrentUserContext } from "@/lib/courses/queries";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Course, TextbookPayment } from "@/types/database";

function formatNaira(amount: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

async function CourseRepTextbooksContent() {
  const { supabase, user } = await requireCurrentUserContext();
  const dbClient = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createAdminClient()
    : supabase;

  const { data: allCoursesData } = await dbClient
    .from("courses")
    .select("*")
    .order("created_at", { ascending: false });

  const repCourses = (allCoursesData ?? []).filter((course) =>
    isUserCourseRepForCourse(user, course)
  );

  let isFallbackEnrolled = false;
  let targetCourses: Course[] = repCourses;

  if (repCourses.length === 0) {
    isFallbackEnrolled = true;
    const { data: enrollments } = await supabase
      .from("enrollments")
      .select("course_id")
      .eq("student_id", user.id);

    const enrolledIds = (enrollments ?? []).map((e) => e.course_id);
    if (enrolledIds.length > 0) {
      const { data: enrolledCourses } = await dbClient
        .from("courses")
        .select("*")
        .in("id", enrolledIds)
        .order("created_at", { ascending: false });
      targetCourses = enrolledCourses ?? [];
    }
  }

  const courseIds = targetCourses.map((c) => c.id);
  const courseMap = new Map(targetCourses.map((c) => [c.id, c]));

  const { data: textbooksData } =
    courseIds.length > 0
      ? await dbClient
          .from("textbooks")
          .select("*")
          .in("course_id", courseIds)
          .order("created_at", { ascending: false })
      : { data: [] };

  const textbooks = textbooksData ?? [];
  const textbookIds = textbooks.map((t) => t.id);

  let payments: TextbookPayment[] = [];
  if (textbookIds.length > 0) {
    const { data: paymentsData } = await dbClient
      .from("textbook_payments")
      .select("*")
      .in("textbook_id", textbookIds);
    payments = paymentsData ?? [];
  }

  const countsMap = new Map<
    string,
    { pending: number; flagged: number; confirmed: number; collected: number }
  >();
  payments.forEach((p) => {
    const c = countsMap.get(p.textbook_id) ?? {
      pending: 0,
      flagged: 0,
      confirmed: 0,
      collected: 0,
    };
    if (p.payment_status === "pending") c.pending += 1;
    if (p.payment_status === "flagged") c.flagged += 1;
    if (p.payment_status === "confirmed") {
      c.confirmed += 1;
      if (p.collected) c.collected += 1;
    }
    countsMap.set(p.textbook_id, c);
  });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Badge variant="maroon">Textbook Ledger</Badge>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Course Rep Textbook Ledger
        </h1>
        <p className="text-sm text-muted">
          Monitor AI-audited transfer receipts, confirm paid lists, and check
          off physical textbook handovers across your courses.
        </p>
      </div>

      {isFallbackEnrolled ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-brand-border bg-brand-tint/60 p-4 text-xs text-brand-maroon">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            No courses currently match your department ({user.department}) and
            level ({user.level ?? "Unset"}). Showing textbooks from your enrolled
            courses.
          </span>
        </div>
      ) : null}

      {textbooks.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-brand-border bg-brand-tint text-brand-maroon">
              <BookMarked className="h-6 w-6" />
            </div>
            <h2 className="mt-4 font-heading text-base font-semibold text-foreground">
              No textbooks listed across your courses yet
            </h2>
            <p className="mt-1 max-w-md text-sm text-muted">
              Open a course where you are assigned as Course Rep and switch to
              the Textbooks tab to create a listing and track receipts.
            </p>
            <Link
              href="/course-rep/courses"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-maroon hover:underline"
            >
              Go to My Courses
              <ArrowRight className="h-4 w-4" />
            </Link>
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-surface text-xs font-semibold uppercase tracking-wider text-muted">
                  <th className="px-5 py-3">Course &amp; Textbook</th>
                  <th className="px-5 py-3">Price</th>
                  <th className="px-5 py-3">Alerts</th>
                  <th className="px-5 py-3">Handover Progress</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-background">
                {textbooks.map((book) => {
                  const course = courseMap.get(book.course_id);
                  const stats = countsMap.get(book.id) ?? {
                    pending: 0,
                    flagged: 0,
                    confirmed: 0,
                    collected: 0,
                  };

                  return (
                    <tr key={book.id} className="hover:bg-surface/60">
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="maroon">
                            {course?.course_code ?? "Course"}
                          </Badge>
                          <span className="font-semibold text-foreground">
                            {book.title}
                          </span>
                        </div>
                      </td>

                      <td className="px-5 py-3.5 font-semibold text-foreground">
                        {formatNaira(Number(book.price))}
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {stats.pending > 0 ? (
                            <Badge variant="warning">
                              Pending: {stats.pending}
                            </Badge>
                          ) : null}
                          {stats.flagged > 0 ? (
                            <Badge variant="danger">
                              Flagged: {stats.flagged}
                            </Badge>
                          ) : null}
                          {stats.pending === 0 && stats.flagged === 0 ? (
                            <span className="text-xs text-muted">
                              All clear
                            </span>
                          ) : null}
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="success">
                            Confirmed: {stats.confirmed}
                          </Badge>
                          <span className="text-muted">
                            Collected: {stats.collected} / {stats.confirmed}
                          </span>
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-right">
                        <Link
                          href={`/courses/${book.course_id}?tab=textbooks`}
                          className={buttonVariants({
                            variant: "secondary",
                            size: "sm",
                          })}
                        >
                          Open Ledger
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

export default function CourseRepTextbooksPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-muted">
          Loading textbook ledger...
        </div>
      }
    >
      <CourseRepTextbooksContent />
    </Suspense>
  );
}
