import { Suspense } from "react";
import Link from "next/link";
import { BookOpen, FileCheck2, Users } from "lucide-react";
import { CourseCard } from "@/components/courses/CourseCard";
import { CreateCourseModal } from "@/components/courses/CreateCourseModal";
import { StatCard } from "@/components/courses/StatCard";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import {
  getLecturerDashboardData,
  requireCurrentUserContext,
} from "@/lib/courses/queries";

async function LecturerOverviewContent() {
  const { supabase, user } = await requireCurrentUserContext();
  const { courses, totalStudents, activeAssignments } =
    await getLecturerDashboardData(supabase, user.id);

  return (
    <div className="space-y-8">
      {/* Welcome header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1.5">
          <Badge variant="maroon">
            {user.role === "admin" ? "Admin" : "Lecturer"}
          </Badge>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Welcome back, {user.fullName}
          </h1>
          <p className="text-sm text-muted">{user.department}</p>
        </div>

        <CreateCourseModal />
      </div>

      {/* Quick stats row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Courses"
          value={courses.length}
          helper="Courses you teach"
          icon={BookOpen}
        />
        <StatCard
          label="Total Enrolled Students"
          value={totalStudents}
          helper="Across all courses"
          icon={Users}
        />
        <StatCard
          label="Active Assignments"
          value={activeAssignments}
          helper="Open submission windows"
          icon={FileCheck2}
        />
      </div>

      {/* Created courses grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-heading text-lg font-semibold text-foreground">
            Your Courses
          </h2>
          {courses.length > 0 ? (
            <Link
              href="/lecturer/courses"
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
                No courses created yet
              </h3>
              <p className="mt-1 max-w-sm text-sm text-muted">
                Click &ldquo;Create Course&rdquo; to set up your first class and
                generate a 6-character join code for your students.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {courses.map((course) => (
              <CourseCard key={course.id} course={course} showJoinCode />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function LecturerDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-muted">
          Loading lecturer dashboard...
        </div>
      }
    >
      <LecturerOverviewContent />
    </Suspense>
  );
}
