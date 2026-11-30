import { Suspense } from "react";
import { StudentOverviewView } from "@/components/courses/StudentOverviewView";

export default function CourseRepDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-muted">
          Loading course rep dashboard...
        </div>
      }
    >
      <StudentOverviewView
        roleLabel="Course Rep"
        coursesHref="/course-rep/courses"
      />
    </Suspense>
  );
}
