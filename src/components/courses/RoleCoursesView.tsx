import { CreateCourseModal } from "@/components/courses/CreateCourseModal";
import { CourseDirectoryClient } from "@/components/courses/CourseDirectoryClient";
import { JoinCourseModal } from "@/components/courses/JoinCourseModal";
import {
  getLecturerDashboardData,
  getStudentDashboardData,
  requireCurrentUserContext,
} from "@/lib/courses/queries";

export interface RoleCoursesViewProps {
  mode: "lecturer" | "student";
}

/**
 * Shared server view rendering the searchable course directory for lecturers, students, and course reps.
 */
export async function RoleCoursesView({ mode }: RoleCoursesViewProps) {
  const { supabase, user } = await requireCurrentUserContext();

  if (mode === "lecturer") {
    const { courses } = await getLecturerDashboardData(supabase, user.id);
    return (
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
              My Courses
            </h1>
            <p className="mt-1 text-sm text-muted">
              Manage your created courses, share join codes, and open class
              workspaces.
            </p>
          </div>
          <CreateCourseModal />
        </div>

        <CourseDirectoryClient
          courses={courses}
          showJoinCode
          emptyHeading="No courses created yet"
          emptyDescription='Click "Create Course" to generate a join code for your students.'
        />
      </div>
    );
  }

  const { courses } = await getStudentDashboardData(supabase, user.id);
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            My Courses
          </h1>
          <p className="mt-1 text-sm text-muted">
            Browse all courses you are enrolled in or join a new class by code.
          </p>
        </div>
        <JoinCourseModal />
      </div>

      <CourseDirectoryClient
        courses={courses}
        emptyHeading="No enrolled courses yet"
        emptyDescription='Click "Join Course" and enter the 6-character code from your lecturer.'
      />
    </div>
  );
}

