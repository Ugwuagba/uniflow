"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  GraduationCap,
  Layers,
  Loader2,
  Trash2,
} from "lucide-react";
import { deleteGpaRecord } from "@/app/actions/gpa";
import { StatCard } from "@/components/courses/StatCard";
import { AddManualResultModal } from "@/components/results/AddManualResultModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import {
  calculateGpa,
  getAcademicStanding,
  groupRecordsByLevelAndSemester,
} from "@/lib/results/gpa";
import { gradePointToLetter } from "@/lib/results/grading";
import { cn } from "@/lib/utils";
import type { StudentGpaRecord } from "@/types/database";

export interface GpaDashboardClientProps {
  records: StudentGpaRecord[];
  defaultLevel?: string | null;
  coursesHref: "/student/courses" | "/course-rep/courses";
}

/**
 * Interactive Student GPA / CGPA Tracker dashboard with level/semester breakdown and manual entry.
 */
export function GpaDashboardClient({
  records,
  defaultLevel,
  coursesHref,
}: GpaDashboardClientProps) {
  const router = useRouter();
  const [selectedLevel, setSelectedLevel] = useState<string>("all");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const overall = useMemo(() => calculateGpa(records), [records]);
  const standing = useMemo(
    () => getAcademicStanding(overall.gpa),
    [overall.gpa]
  );

  const groupedAll = useMemo(
    () => groupRecordsByLevelAndSemester(records),
    [records]
  );

  const availableLevels = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    groupedAll.forEach((group) => {
      if (!seen.has(group.level)) {
        seen.add(group.level);
        list.push(group.level);
      }
    });
    return list;
  }, [groupedAll]);

  const filteredGroups = useMemo(() => {
    if (selectedLevel === "all") return groupedAll;
    return groupedAll.filter((group) => group.level === selectedLevel);
  }, [groupedAll, selectedLevel]);

  async function handleDelete(recordId: string) {
    setError(null);
    setDeletingId(recordId);
    try {
      const result = await deleteGpaRecord(recordId);
      if (!result.ok) {
        setError(result.error ?? "Failed to delete GPA record.");
        return;
      }
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <Badge variant="maroon">5.0 Grading Scale</Badge>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Personal GPA &amp; CGPA Tracker
          </h1>
          <p className="text-sm text-muted">
            Claim published scores from your courses or add past semesters to
            track your academic standing.
          </p>
        </div>

        <AddManualResultModal defaultLevel={defaultLevel} />
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Top Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="border-brand-border bg-brand-tint/35">
          <CardContent className="flex items-start justify-between gap-4 p-5">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted">
                Cumulative GPA (CGPA)
              </p>
              <div className="flex items-baseline gap-1.5">
                <span className="font-heading text-3xl font-bold tracking-tight text-foreground">
                  {records.length > 0 ? overall.gpa.toFixed(2) : "0.00"}
                </span>
                <span className="text-xs font-semibold text-muted">
                  / 5.00
                </span>
              </div>
              {records.length > 0 ? (
                <Badge variant={standing.variant}>{standing.label}</Badge>
              ) : (
                <p className="text-xs text-muted">No courses recorded yet</p>
              )}
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-border bg-background text-brand-maroon">
              <GraduationCap className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <StatCard
          label="Total Credit Units Earned"
          value={overall.totalUnits}
          helper={`${overall.totalPoints.toFixed(1)} total grade points`}
          icon={Layers}
        />

        <StatCard
          label="Courses Tracked"
          value={records.length}
          helper={
            availableLevels.length > 0
              ? `Across ${availableLevels.length} ${
                  availableLevels.length === 1 ? "level" : "levels"
                }`
              : "Claim or add courses"
          }
          icon={BookOpen}
        />
      </div>

      {/* Empty State vs Level Tabs + Breakdown */}
      {records.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-brand-border bg-brand-tint text-brand-maroon">
              <GraduationCap className="h-6 w-6" />
            </div>
            <h2 className="mt-4 font-heading text-lg font-semibold text-foreground">
              Your GPA ledger is empty
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-muted">
              Open any course&apos;s <strong>Results</strong> tab and click{" "}
              <strong>Add to My Results</strong> on published broadsheets, or
              click <strong>Add Manual Result</strong> above to log previous
              semesters.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={coursesHref}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-maroon hover:underline"
              >
                Browse My Courses
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Level Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
            <button
              type="button"
              onClick={() => setSelectedLevel("all")}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                selectedLevel === "all"
                  ? "border-brand-border bg-brand-tint text-brand-maroon"
                  : "border-border bg-background text-muted hover:text-foreground"
              )}
            >
              All Levels ({records.length})
            </button>

            {availableLevels.map((lvl) => {
              const count = records.filter((r) => r.level === lvl).length;
              const active = selectedLevel === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSelectedLevel(lvl)}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                    active
                      ? "border-brand-border bg-brand-tint text-brand-maroon"
                      : "border-border bg-background text-muted hover:text-foreground"
                  )}
                >
                  {lvl} ({count})
                </button>
              );
            })}
          </div>

          {/* Semester Breakdown Cards */}
          <div className="space-y-5">
            {filteredGroups.map((group) => (
              <Card key={group.key} className="overflow-hidden">
                <CardHeader className="flex flex-col justify-between gap-3 border-b border-border bg-surface/60 py-4 sm:flex-row sm:items-center">
                  <CardTitle className="text-base">
                    {group.level} &bull; {group.semester}
                  </CardTitle>

                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="default">
                      {group.totalUnits}{" "}
                      {group.totalUnits === 1 ? "Unit" : "Units"}
                    </Badge>
                    <Badge variant="maroon">
                      GPA: {group.gpa.toFixed(2)}
                    </Badge>
                  </div>
                </CardHeader>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-border bg-background text-xs font-semibold uppercase tracking-wider text-muted">
                        <th className="px-5 py-3">Course Code</th>
                        <th className="px-5 py-3">Units</th>
                        <th className="px-5 py-3">Grade</th>
                        <th className="px-5 py-3">GP</th>
                        <th className="px-5 py-3">Source</th>
                        <th className="px-5 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-background">
                      {group.records.map((row) => {
                        const letter = gradePointToLetter(
                          Number(row.grade_point)
                        );
                        return (
                          <tr key={row.id} className="hover:bg-surface/50">
                            <td className="px-5 py-3 font-heading text-sm font-semibold text-foreground">
                              {row.course_code}
                            </td>
                            <td className="px-5 py-3 text-sm text-foreground">
                              {row.credit_units}
                            </td>
                            <td className="px-5 py-3">
                              <Badge
                                variant={
                                  letter === "F"
                                    ? "danger"
                                    : letter === "A"
                                    ? "success"
                                    : "default"
                                }
                              >
                                {letter}
                              </Badge>
                            </td>
                            <td className="px-5 py-3 font-mono text-xs font-semibold text-foreground">
                              {Number(row.grade_point).toFixed(1)}
                            </td>
                            <td className="px-5 py-3">
                              <Badge
                                variant={
                                  row.source === "claimed"
                                    ? "maroon"
                                    : "default"
                                }
                              >
                                {row.source === "claimed" ? "Claimed" : "Manual"}
                              </Badge>
                            </td>
                            <td className="px-5 py-3 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={deletingId === row.id}
                                onClick={() => handleDelete(row.id)}
                                aria-label={`Delete ${row.course_code}`}
                                className="text-danger hover:bg-danger-bg hover:text-danger"
                              >
                                {deletingId === row.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

