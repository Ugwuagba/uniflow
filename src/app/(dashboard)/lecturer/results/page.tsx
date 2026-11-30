import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, FileSpreadsheet } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import { requireCurrentUserContext } from "@/lib/courses/queries";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

async function LecturerResultsOverviewContent() {
  const { supabase, user } = await requireCurrentUserContext();

  const { data: courses } = await supabase
    .from("courses")
    .select("id, course_code, title")
    .eq("lecturer_id", user.id)
    .order("created_at", { ascending: false });

  const courseList = courses ?? [];
  const courseIds = courseList.map((c) => c.id);
  const courseMap = new Map(courseList.map((c) => [c.id, c]));

  const { data: batchesData } =
    courseIds.length > 0
      ? await supabase
          .from("result_batches")
          .select("*")
          .in("course_id", courseIds)
          .order("created_at", { ascending: false })
      : { data: [] };

  const batches = batchesData ?? [];
  const batchIds = batches.map((b) => b.id);

  const countMap = new Map<string, number>();
  if (batchIds.length > 0) {
    const { data: resultsData } = await supabase
      .from("course_results")
      .select("batch_id")
      .in("batch_id", batchIds);

    (resultsData ?? []).forEach((row) => {
      countMap.set(row.batch_id, (countMap.get(row.batch_id) ?? 0) + 1);
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Badge variant="maroon">AI Broadsheet Results</Badge>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Course Result Batches
        </h1>
        <p className="text-sm text-muted">
          Track uploaded broadsheets across all your courses and open any
          course workspace to scan, edit, or publish scores.
        </p>
      </div>

      {batches.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-brand-border bg-brand-tint text-brand-maroon">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <h2 className="mt-4 font-heading text-base font-semibold text-foreground">
              No result batches uploaded yet
            </h2>
            <p className="mt-1 max-w-md text-sm text-muted">
              Open any of your courses and switch to the Results tab to scan a
              broadsheet photo, PDF, CSV, or Excel sheet.
            </p>
            <Link
              href="/lecturer/courses"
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
                  <th className="px-5 py-3">Course</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Student Count</th>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-background">
                {batches.map((batch) => {
                  const course = courseMap.get(batch.course_id);
                  const count = countMap.get(batch.id) ?? 0;

                  return (
                    <tr key={batch.id} className="hover:bg-surface/60">
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="maroon">
                            {course?.course_code ?? "Course"}
                          </Badge>
                          <span className="font-medium text-foreground">
                            {course?.title ?? "Untitled Course"}
                          </span>
                        </div>
                      </td>

                      <td className="px-5 py-3.5">
                        {batch.status === "published" ? (
                          <Badge variant="success">Published</Badge>
                        ) : batch.status === "review" ? (
                          <Badge variant="warning">In Review</Badge>
                        ) : (
                          <Badge variant="maroon">Parsing</Badge>
                        )}
                      </td>

                      <td className="px-5 py-3.5 text-xs font-medium text-foreground">
                        {count} {count === 1 ? "student" : "students"}
                      </td>

                      <td className="px-5 py-3.5 text-xs text-muted">
                        {formatDate(batch.published_at ?? batch.created_at)}
                      </td>

                      <td className="px-5 py-3.5 text-right">
                        <Link
                          href={`/courses/${batch.course_id}?tab=results`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-maroon hover:underline"
                        >
                          Open Results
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

export default function LecturerResultsPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-muted">
          Loading result batches...
        </div>
      }
    >
      <LecturerResultsOverviewContent />
    </Suspense>
  );
}
