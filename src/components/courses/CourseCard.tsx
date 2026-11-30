import Link from "next/link";
import { ArrowRight, Calendar, Users } from "lucide-react";
import { CopyJoinCodeButton } from "@/components/courses/CopyJoinCodeButton";
import { Badge } from "@/components/ui/Badge";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import type { CourseWithCounts } from "@/lib/courses/queries";

export interface CourseCardProps {
  course: CourseWithCounts;
  showJoinCode?: boolean;
}

/**
 * Reusable course card linking to /courses/[id] with optional copyable join code.
 */
export function CourseCard({ course, showJoinCode = false }: CourseCardProps) {
  return (
    <Card className="flex flex-col justify-between transition-all hover:border-brand-border hover:shadow-[0_6px_20px_-6px_rgba(139,0,0,0.12)]">
      <div>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="maroon">{course.course_code}</Badge>
            <Badge variant="default">
              {course.credit_units}{" "}
              {course.credit_units === 1 ? "Unit" : "Units"}
            </Badge>
          </div>

          <Link
            href={`/courses/${course.id}`}
            className="group mt-2 block focus-visible:outline-none"
          >
            <CardTitle className="transition-colors group-hover:text-brand-maroon">
              {course.title}
            </CardTitle>
          </Link>
        </CardHeader>

        <CardContent className="space-y-2 pb-4 text-xs text-muted">
          <div className="flex items-center gap-2">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-muted" />
            <span>
              {course.semester} &bull; {course.session}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Users className="h-3.5 w-3.5 shrink-0 text-muted" />
            <span>
              {course.enrolledCount}{" "}
              {course.enrolledCount === 1 ? "student" : "students"} enrolled
            </span>
          </div>

          {course.lecturerName ? (
            <p className="pt-0.5 text-xs text-muted">
              Lecturer:{" "}
              <span className="font-medium text-foreground">
                {course.lecturerName}
              </span>
            </p>
          ) : null}
        </CardContent>
      </div>

      <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3.5">
        {showJoinCode ? (
          <CopyJoinCodeButton joinCode={course.join_code} />
        ) : (
          <span className="text-xs font-medium text-muted">
            Course Workspace
          </span>
        )}

        <Link
          href={`/courses/${course.id}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-maroon transition-colors hover:text-brand-maroon-hover"
        >
          Open
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </CardFooter>
    </Card>
  );
}

