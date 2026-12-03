export const DEPARTMENTS = [
  "Computer Engineering",
  "Electrical & Electronic Engineering",
  "Mechanical Engineering",
  "Chemical Engineering",
  "Civil Engineering",
  "Petroleum Engineering",
  "Agricultural & Bioresources Engineering",
  "Metallurgical & Materials Engineering",
  "Computer Science",
  "Other",
] as const;

export const LEVELS = ["100L", "200L", "300L", "400L", "500L"] as const;

export const REP_RANKS = ["main", "assistant"] as const;

export type DepartmentOption = (typeof DEPARTMENTS)[number];
export type AcademicLevel = (typeof LEVELS)[number];
export type RepRank = (typeof REP_RANKS)[number];

/**
 * Normalizes an arbitrary rep rank string into "main" | "assistant" | null.
 */
export function normalizeRepRank(rank?: string | null): RepRank | null {
  const normalized = rank?.trim().toLowerCase();
  if (normalized === "main" || normalized === "assistant") {
    return normalized;
  }
  return null;
}

/**
 * Formats a rep rank into a human-readable label.
 */
export function formatRepRankLabel(rank?: string | null): string {
  const normalized = normalizeRepRank(rank);
  if (normalized === "main") return "Main Course Rep";
  if (normalized === "assistant") return "Assistant Course Rep";
  return "Course Rep";
}

/**
 * Normalizes a department or level string for case-insensitive trimmed comparisons.
 */
export function normalizeAcademicField(value?: string | null): string {
  return value?.trim().toLowerCase() ?? "";
}

/**
 * Checks whether a user's department and level match a course's department and level.
 */
export function matchesCourseDepartmentLevel(
  userDepartment?: string | null,
  userLevel?: string | null,
  courseDepartment?: string | null,
  courseLevel?: string | null
): boolean {
  const uDept = normalizeAcademicField(userDepartment);
  const uLvl = normalizeAcademicField(userLevel);
  const cDept = normalizeAcademicField(courseDepartment);
  const cLvl = normalizeAcademicField(courseLevel);

  return Boolean(uDept && uLvl && cDept && cLvl && uDept === cDept && uLvl === cLvl);
}

/**
 * Determines dynamically whether a user acts as Course Rep for a given course.
 */
export function isUserCourseRepForCourse(
  user: {
    id: string;
    role: string;
    department?: string | null;
    level?: string | null;
  },
  course: {
    department?: string | null;
    level?: string | null;
    course_rep_id?: string | null;
  }
): boolean {
  if (user.role === "course_rep") {
    if (
      matchesCourseDepartmentLevel(
        user.department,
        user.level,
        course.department,
        course.level
      )
    ) {
      return true;
    }
  }

  return Boolean(course.course_rep_id && course.course_rep_id === user.id);
}
