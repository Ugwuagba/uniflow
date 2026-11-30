import { Suspense } from "react";
import { StudentOverviewView } from "@/components/courses/StudentOverviewView";

export default function StudentDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-muted">
          Loading student dashboard...
        </div>
      }
    >
      <StudentOverviewView
        roleLabel="Student"
        coursesHref="/student/courses"
      />
    </Suspense>
  );
}
