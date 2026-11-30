import { Suspense } from "react";
import { RoleCoursesView } from "@/components/courses/RoleCoursesView";

export default function LecturerCoursesPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-muted">Loading courses...</div>
      }
    >
      <RoleCoursesView mode="lecturer" />
    </Suspense>
  );
}

