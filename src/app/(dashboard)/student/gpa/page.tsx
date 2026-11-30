import { Suspense } from "react";
import { GpaDashboardClient } from "@/components/results/GpaDashboardClient";
import { requireCurrentUserContext } from "@/lib/courses/queries";

async function StudentGpaContent() {
  const { supabase, user } = await requireCurrentUserContext();

  const { data: records } = await supabase
    .from("student_gpa_records")
    .select("*")
    .eq("student_id", user.id)
    .order("created_at", { ascending: false });

  const coursesHref =
    user.role === "course_rep" ? "/course-rep/courses" : "/student/courses";

  return (
    <GpaDashboardClient
      records={records ?? []}
      defaultLevel={user.level}
      coursesHref={coursesHref}
    />
  );
}

export default function StudentGpaPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-muted">
          Loading your GPA tracker...
        </div>
      }
    >
      <StudentGpaContent />
    </Suspense>
  );
}
