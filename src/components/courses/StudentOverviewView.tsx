import Link from "next/link";
import { BookOpen, Clock, GraduationCap } from "lucide-react";
import { CourseCard } from "@/components/courses/CourseCard";
import { JoinCourseModal } from "@/components/courses/JoinCourseModal";
import { StatCard } from "@/components/courses/StatCard";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import {
  formatRepRankLabel,
  isUserCourseRepForCourse,
} from "@/lib/constants/academics";
import {
  getStudentDashboardData,
  requireCurrentUserContext,
} from "@/lib/courses/queries";

export interface StudentOverviewViewProps {
  roleLabel: "Student" | "Course Rep";
  coursesHref: "/student/courses" | "/course-rep/courses";
}

/**
 * Shared overview view for Student and Course Rep home dashboards.
 */
export async function StudentOverviewView({
  roleLabel,
  coursesHref,
}: StudentOverviewViewProps) {
  const { supabase, user } = await requireCurrentUserContext();
  const { courses, pendingAssignments, cgpa, cgpaStanding } =
    await getStudentDashboardData(supabase, user.id);

  return (
    <div className="space-y-8">
      {/* Welcome header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="maroon">
              {user.role === "course_rep"
                ? formatRepRankLabel(user.repRank)
                : roleLabel}
            </Badge>
            {user.matricNumber ? (
              <Badge variant="default" className="font-mono">
                {user.matricNumber}
              </Badge>
            ) : null}
            {user.level ? <Badge variant="default">{user.level}</Badge> : null}
          </div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Welcome back, {user.fullName}
          </h1>
          <p className="text-sm text-muted">{user.department}</p>
        </div>

        <JoinCourseModal />
      </div>

      {/* Quick stats row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Enrolled Courses"
          value={courses.length}
          helper="Active this session"
          icon={BookOpen}
        />
        <StatCard
          label="Pending Assignments"
          value={pendingAssignments}
          helper="Upcoming submission cutoffs"
          icon={Clock}
        />
        <StatCard
          label="Current CGPA"
          value={cgpa !== null ? cgpa.toFixed(2) : "—"}
          helper={
            cgpaStanding
              ? `${cgpaStanding} • Open tracker →`
              : "Claim results or add grades →"
          }
          icon={GraduationCap}
          href="/student/gpa"
        />
      </div>

      {/* Enrolled courses grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-heading text-lg font-semibold text-foreground">
            Your Courses
          </h2>
          {courses.length > 0 ? (
            <Link
              href={coursesHref}
              className="text-xs font-semibold text-brand-maroon hover:underline"
            >
              View full directory &rarr;
            </Link>
          ) : null}
        </div>

        {courses.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-brand-border bg-brand-tint text-brand-maroon">
                <BookOpen className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-heading text-base font-semibold text-foreground">
                No courses joined yet
              </h3>
              <p className="mt-1 max-w-sm text-sm text-muted">
                Ask your lecturer for a 6-character join code and click
                &ldquo;Join Course&rdquo; to enter your class workspace.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {courses.map((course) => (
              <CourseCard
                key={course.id}
                course={course}
                showJoinCode={isUserCourseRepForCourse(user, course)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

