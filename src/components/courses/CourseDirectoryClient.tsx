"use client";

import { useMemo, useState } from "react";
import { BookOpen, Search } from "lucide-react";
import { CourseCard } from "@/components/courses/CourseCard";
import { Card, CardContent } from "@/components/ui/Card";
import type { CourseWithCounts } from "@/lib/courses/queries";

export interface CourseDirectoryClientProps {
  courses: CourseWithCounts[];
  showJoinCode?: boolean;
  emptyHeading: string;
  emptyDescription: string;
}

/**
 * Filterable and searchable grid of courses for role course directories.
 */
export function CourseDirectoryClient({
  courses,
  showJoinCode = false,
  emptyHeading,
  emptyDescription,
}: CourseDirectoryClientProps) {
  const [query, setQuery] = useState("");
  const [semesterFilter, setSemesterFilter] = useState<string>("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return courses.filter((course) => {
      const matchesSemester =
        semesterFilter === "all" || course.semester === semesterFilter;
      const matchesQuery =
        !q ||
        course.course_code.toLowerCase().includes(q) ||
        course.title.toLowerCase().includes(q) ||
        course.session.toLowerCase().includes(q);
      return matchesSemester && matchesQuery;
    });
  }, [courses, query, semesterFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by code, title, or session..."
            aria-label="Search courses"
            className="flex h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3.5 text-sm text-foreground placeholder:text-muted/70 focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
          />
        </div>

        <select
          value={semesterFilter}
          onChange={(e) => setSemesterFilter(e.target.value)}
          aria-label="Filter by semester"
          className="flex h-10 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/20"
        >
          <option value="all">All Semesters</option>
          <option value="First Semester">First Semester</option>
          <option value="Second Semester">Second Semester</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-brand-border bg-brand-tint text-brand-maroon">
              <BookOpen className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-heading text-base font-semibold text-foreground">
              {courses.length === 0 ? emptyHeading : "No matching courses"}
            </h3>
            <p className="mt-1 max-w-sm text-sm text-muted">
              {courses.length === 0
                ? emptyDescription
                : "Try clearing your search query or switching the semester filter."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((course) => (
            <CourseCard
              key={course.id}
              course={course}
              showJoinCode={showJoinCode}
            />
          ))}
        </div>
      )}
    </div>
  );
}

