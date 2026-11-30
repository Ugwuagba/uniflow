import type { BadgeVariant } from "@/components/ui/Badge";
import type { StudentGpaRecord } from "@/types/database";

export interface GpaSummary {
  gpa: number;
  totalUnits: number;
  totalPoints: number;
}

export interface AcademicStanding {
  label: string;
  variant: BadgeVariant;
}

export interface SemesterGpaGroup {
  key: string;
  level: string;
  semester: string;
  gpa: number;
  totalUnits: number;
  totalPoints: number;
  records: StudentGpaRecord[];
}

const LEVEL_ORDER: Record<string, number> = {
  "100L": 1,
  "200L": 2,
  "300L": 3,
  "400L": 4,
  "500L": 5,
  "600L": 6,
  Postgraduate: 7,
};

const SEMESTER_ORDER: Record<string, number> = {
  "First Semester": 1,
  "Second Semester": 2,
};

/**
 * Computes weighted GPA = totalPoints / totalUnits (0.00 if totalUnits is 0), rounded to 2 decimals.
 */
export function calculateGpa(
  records: Array<{ credit_units: number; grade_point: number }>
): GpaSummary {
  let totalUnits = 0;
  let totalPoints = 0;

  for (const record of records) {
    const units = Number(record.credit_units) || 0;
    const gp = Number(record.grade_point) || 0;
    if (units > 0) {
      totalUnits += units;
      totalPoints += units * gp;
    }
  }

  const gpa =
    totalUnits > 0 ? Math.round((totalPoints / totalUnits) * 100) / 100 : 0;

  return {
    gpa,
    totalUnits,
    totalPoints: Math.round(totalPoints * 100) / 100,
  };
}

/**
 * Returns the 5.0-scale academic standing label and Badge variant for a CGPA.
 */
export function getAcademicStanding(cgpa: number): AcademicStanding {
  if (cgpa >= 4.5) {
    return { label: "First Class", variant: "success" };
  }
  if (cgpa >= 3.5) {
    return { label: "Second Class Upper", variant: "maroon" };
  }
  if (cgpa >= 2.4) {
    return { label: "Second Class Lower", variant: "default" };
  }
  if (cgpa >= 1.5) {
    return { label: "Third Class", variant: "warning" };
  }
  return { label: "Pass / Probation", variant: "danger" };
}

/**
 * Groups GPA records cleanly by level and semester, sorted chronologically with per-semester GPA.
 */
export function groupRecordsByLevelAndSemester(
  records: StudentGpaRecord[]
): SemesterGpaGroup[] {
  const buckets = new Map<string, StudentGpaRecord[]>();

  for (const record of records) {
    const key = `${record.level}::${record.semester}`;
    const list = buckets.get(key) ?? [];
    list.push(record);
    buckets.set(key, list);
  }

  const groups: SemesterGpaGroup[] = [];
  for (const [key, groupRecords] of buckets.entries()) {
    const [level, semester] = key.split("::");
    const summary = calculateGpa(groupRecords);
    const sortedRows = [...groupRecords].sort((a, b) =>
      a.course_code.localeCompare(b.course_code)
    );
    groups.push({
      key,
      level,
      semester,
      gpa: summary.gpa,
      totalUnits: summary.totalUnits,
      totalPoints: summary.totalPoints,
      records: sortedRows,
    });
  }

  return groups.sort((a, b) => {
    const levelDiff =
      (LEVEL_ORDER[a.level] ?? 99) - (LEVEL_ORDER[b.level] ?? 99);
    if (levelDiff !== 0) return levelDiff;

    const levelStrDiff = a.level.localeCompare(b.level);
    if (levelStrDiff !== 0 && !LEVEL_ORDER[a.level] && !LEVEL_ORDER[b.level]) {
      return levelStrDiff;
    }

    return (
      (SEMESTER_ORDER[a.semester] ?? 99) - (SEMESTER_ORDER[b.semester] ?? 99)
    );
  });
}

