"use server";

import { revalidatePath } from "next/cache";
import { resolveUserRole } from "@/lib/auth/roles";
import {
  calculateGradeFromScore,
  gradeToGradePoint,
} from "@/lib/results/grading";
import { createClient } from "@/lib/supabase/server";
import type { StudentGpaRecord } from "@/types/database";

export interface GpaActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

const VALID_SEMESTERS = new Set(["First Semester", "Second Semester"]);

async function authorizeStudentOrRep() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false as const, error: "You must be signed in." };
  }

  const role = await resolveUserRole(supabase, user);
  if (role !== "student" && role !== "course_rep") {
    return {
      ok: false as const,
      error: "Only students and course reps can manage a GPA tracker.",
    };
  }

  return { ok: true as const, supabase, user, role };
}

/**
 * Student / Course Rep: claims a published course result into student_gpa_records.
 */
export async function claimPublishedResult(input: {
  courseResultId: string;
  courseId: string;
  level: string;
  semester: string;
}): Promise<GpaActionResult<StudentGpaRecord>> {
  const auth = await authorizeStudentOrRep();
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const level = input.level.trim();
  const semester = input.semester.trim();

  if (!level) {
    return { ok: false, error: "Please select a level (e.g., 300L)." };
  }
  if (!VALID_SEMESTERS.has(semester)) {
    return {
      ok: false,
      error: 'Semester must be "First Semester" or "Second Semester".',
    };
  }

  const [{ data: course }, { data: enrollment }] = await Promise.all([
    auth.supabase
      .from("courses")
      .select("id, course_code, credit_units, course_rep_id")
      .eq("id", input.courseId)
      .maybeSingle(),
    auth.supabase
      .from("enrollments")
      .select("id")
      .eq("course_id", input.courseId)
      .eq("student_id", auth.user.id)
      .maybeSingle(),
  ]);

  if (!course) {
    return { ok: false, error: "Course not found." };
  }

  const isEnrolled =
    Boolean(enrollment) || course.course_rep_id === auth.user.id;
  if (!isEnrolled) {
    return {
      ok: false,
      error: "You must be enrolled in this course to claim a result.",
    };
  }

  const { data: resultRow } = await auth.supabase
    .from("course_results")
    .select("id, batch_id, grade_point, score")
    .eq("id", input.courseResultId)
    .eq("course_id", input.courseId)
    .maybeSingle();

  if (!resultRow) {
    return { ok: false, error: "Published result row not found." };
  }

  const { data: batch } = await auth.supabase
    .from("result_batches")
    .select("id, status")
    .eq("id", resultRow.batch_id)
    .maybeSingle();

  if (!batch || batch.status !== "published") {
    return {
      ok: false,
      error: "This result batch has not been published yet.",
    };
  }

  const normalizedCourseCode = course.course_code.trim().toUpperCase();

  const { data: existing } = await auth.supabase
    .from("student_gpa_records")
    .select("id")
    .eq("student_id", auth.user.id)
    .eq("course_code", normalizedCourseCode)
    .eq("level", level)
    .eq("semester", semester)
    .maybeSingle();

  if (existing) {
    return { ok: false, error: "Already added to your GPA tracker" };
  }

  const gradePoint =
    resultRow.grade_point !== null
      ? Number(resultRow.grade_point)
      : calculateGradeFromScore(Number(resultRow.score ?? 0)).grade_point;

  const { data: inserted, error: insertError } = await auth.supabase
    .from("student_gpa_records")
    .insert({
      student_id: auth.user.id,
      course_code: normalizedCourseCode,
      credit_units: course.credit_units,
      grade_point: gradePoint,
      level,
      semester,
      source: "claimed",
    })
    .select()
    .single();

  if (insertError || !inserted) {
    return {
      ok: false,
      error: insertError?.message ?? "Could not add result to GPA tracker.",
    };
  }

  revalidatePath("/student/gpa");
  revalidatePath("/student");
  revalidatePath("/course-rep");
  revalidatePath(`/courses/${input.courseId}`);

  return { ok: true, data: inserted };
}

/**
 * Student / Course Rep: manually logs a past or external course grade into student_gpa_records.
 */
export async function addManualGpaRecord(
  formData: FormData
): Promise<GpaActionResult<StudentGpaRecord>> {
  const auth = await authorizeStudentOrRep();
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const courseCode = String(formData.get("course_code") ?? "")
    .trim()
    .toUpperCase();
  const creditUnitsRaw = Number(formData.get("credit_units"));
  const level = String(formData.get("level") ?? "").trim();
  const semester = String(formData.get("semester") ?? "").trim();
  const scoreRaw = String(formData.get("score") ?? "").trim();
  const gradeRaw = String(formData.get("grade") ?? "").trim();

  if (!courseCode || courseCode.length > 24) {
    return {
      ok: false,
      error: "Enter a valid course code (e.g., MTH 101).",
    };
  }

  if (
    !Number.isInteger(creditUnitsRaw) ||
    creditUnitsRaw < 1 ||
    creditUnitsRaw > 6
  ) {
    return {
      ok: false,
      error: "Credit units must be between 1 and 6.",
    };
  }

  if (!level) {
    return { ok: false, error: "Please select a level." };
  }

  if (!VALID_SEMESTERS.has(semester)) {
    return {
      ok: false,
      error: 'Semester must be "First Semester" or "Second Semester".',
    };
  }

  let resolvedGradePoint: number | null = null;
  if (scoreRaw !== "") {
    const numericScore = Number(scoreRaw);
    if (Number.isNaN(numericScore) || numericScore < 0 || numericScore > 100) {
      return { ok: false, error: "Score must be between 0 and 100." };
    }
    resolvedGradePoint = calculateGradeFromScore(numericScore).grade_point;
  } else if (gradeRaw !== "") {
    resolvedGradePoint = gradeToGradePoint(gradeRaw);
    if (resolvedGradePoint === null) {
      return { ok: false, error: "Grade must be A, B, C, D, E, or F." };
    }
  } else {
    return {
      ok: false,
      error: "Provide either a numeric score (0–100) or a letter grade (A–F).",
    };
  }

  const { data: existing } = await auth.supabase
    .from("student_gpa_records")
    .select("id")
    .eq("student_id", auth.user.id)
    .eq("course_code", courseCode)
    .eq("level", level)
    .eq("semester", semester)
    .maybeSingle();

  if (existing) {
    return { ok: false, error: "Already added to your GPA tracker" };
  }

  const { data: inserted, error: insertError } = await auth.supabase
    .from("student_gpa_records")
    .insert({
      student_id: auth.user.id,
      course_code: courseCode,
      credit_units: creditUnitsRaw,
      grade_point: resolvedGradePoint,
      level,
      semester,
      source: "manual",
    })
    .select()
    .single();

  if (insertError || !inserted) {
    return {
      ok: false,
      error: insertError?.message ?? "Failed to save GPA record.",
    };
  }

  revalidatePath("/student/gpa");
  revalidatePath("/student");
  revalidatePath("/course-rep");

  return { ok: true, data: inserted };
}

/**
 * Student / Course Rep: deletes an owned GPA record.
 */
export async function deleteGpaRecord(
  recordId: string
): Promise<GpaActionResult> {
  const auth = await authorizeStudentOrRep();
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const { error } = await auth.supabase
    .from("student_gpa_records")
    .delete()
    .eq("id", recordId)
    .eq("student_id", auth.user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/student/gpa");
  revalidatePath("/student");
  revalidatePath("/course-rep");

  return { ok: true };
}

