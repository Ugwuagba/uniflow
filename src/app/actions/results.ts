"use server";

import { revalidatePath } from "next/cache";
import { resolveUserRole } from "@/lib/auth/roles";
import { calculateGradeFromScore } from "@/lib/results/grading";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { CourseResult } from "@/types/database";

export interface ResultActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

function getPrivilegedClientOrNull() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  return createAdminClient();
}

async function authorizeCourseLecturer(courseId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false as const, error: "You must be signed in." };
  }

  const role = await resolveUserRole(supabase, user);
  if (role !== "lecturer" && role !== "admin") {
    return {
      ok: false as const,
      error: "Only lecturers can manage course results.",
    };
  }

  const { data: course } = await supabase
    .from("courses")
    .select("id, lecturer_id, course_code, title")
    .eq("id", courseId)
    .maybeSingle();

  if (!course || (course.lecturer_id !== user.id && role !== "admin")) {
    return {
      ok: false as const,
      error: "You do not have permission to manage results for this course.",
    };
  }

  return { ok: true as const, supabase, user, course };
}

function validateScoreInput(score: number): boolean {
  return (
    typeof score === "number" &&
    Number.isFinite(score) &&
    score >= 0 &&
    score <= 100
  );
}

/**
 * Lecturer / Admin: updates a parsed result row and recomputes grade + grade_point.
 */
export async function updateCourseResultRow(input: {
  resultId: string;
  courseId: string;
  matric_number: string;
  student_name_raw: string;
  score: number;
}): Promise<ResultActionResult<CourseResult>> {
  const auth = await authorizeCourseLecturer(input.courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const matric = input.matric_number.trim().toUpperCase();
  if (!matric) {
    return { ok: false, error: "Matric number is required." };
  }

  if (!validateScoreInput(input.score)) {
    return { ok: false, error: "Score must be between 0 and 100." };
  }

  const calc = calculateGradeFromScore(input.score);
  const { data, error } = await auth.supabase
    .from("course_results")
    .update({
      matric_number: matric,
      student_name_raw: input.student_name_raw.trim() || null,
      score: calc.score,
      grade: calc.grade,
      grade_point: calc.grade_point,
    })
    .eq("id", input.resultId)
    .eq("course_id", input.courseId)
    .select()
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "Failed to update result row.",
    };
  }

  revalidatePath(`/courses/${input.courseId}`);
  revalidatePath("/lecturer/results");
  return { ok: true, data };
}

/**
 * Lecturer / Admin: adds a manual student result row to an existing batch.
 */
export async function addManualResultRow(input: {
  batchId: string;
  courseId: string;
  matric_number: string;
  student_name_raw: string;
  score: number;
}): Promise<ResultActionResult<CourseResult>> {
  const auth = await authorizeCourseLecturer(input.courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const { data: batch } = await auth.supabase
    .from("result_batches")
    .select("id")
    .eq("id", input.batchId)
    .eq("course_id", input.courseId)
    .maybeSingle();

  if (!batch) {
    return { ok: false, error: "Result batch not found for this course." };
  }

  const matric = input.matric_number.trim().toUpperCase();
  if (!matric) {
    return { ok: false, error: "Matric number is required." };
  }

  if (!validateScoreInput(input.score)) {
    return { ok: false, error: "Score must be between 0 and 100." };
  }

  const calc = calculateGradeFromScore(input.score);
  const { data, error } = await auth.supabase
    .from("course_results")
    .insert({
      batch_id: input.batchId,
      course_id: input.courseId,
      matric_number: matric,
      student_name_raw: input.student_name_raw.trim() || null,
      score: calc.score,
      grade: calc.grade,
      grade_point: calc.grade_point,
    })
    .select()
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "Failed to add student result row.",
    };
  }

  revalidatePath(`/courses/${input.courseId}`);
  revalidatePath("/lecturer/results");
  return { ok: true, data };
}

/**
 * Lecturer / Admin: deletes a single result row.
 */
export async function deleteCourseResultRow(
  resultId: string,
  courseId: string
): Promise<ResultActionResult> {
  const auth = await authorizeCourseLecturer(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const { error } = await auth.supabase
    .from("course_results")
    .delete()
    .eq("id", resultId)
    .eq("course_id", courseId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/lecturer/results");
  return { ok: true };
}

/**
 * Lecturer / Admin: publishes a reviewed result batch to enrolled students and notifies them.
 */
export async function publishResultBatch(
  batchId: string,
  courseId: string
): Promise<ResultActionResult> {
  const auth = await authorizeCourseLecturer(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const { count } = await auth.supabase
    .from("course_results")
    .select("id", { count: "exact", head: true })
    .eq("batch_id", batchId)
    .eq("course_id", courseId);

  if ((count ?? 0) === 0) {
    return {
      ok: false,
      error: "Cannot publish an empty batch. Add at least one student row.",
    };
  }

  const { error: publishError } = await auth.supabase
    .from("result_batches")
    .update({
      status: "published",
      published_at: new Date().toISOString(),
    })
    .eq("id", batchId)
    .eq("course_id", courseId);

  if (publishError) {
    return { ok: false, error: publishError.message };
  }

  // Notify all enrolled students in this course.
  const adminOrUserClient = getPrivilegedClientOrNull() ?? auth.supabase;
  const { data: enrollments } = await adminOrUserClient
    .from("enrollments")
    .select("student_id")
    .eq("course_id", courseId);

  const studentIds = Array.from(
    new Set((enrollments ?? []).map((e) => e.student_id))
  );

  if (studentIds.length > 0) {
    await adminOrUserClient.from("notifications").insert(
      studentIds.map((studentId) => ({
        user_id: studentId,
        title: `${auth.course.course_code} Results Published`,
        message: `Results for ${auth.course.course_code} have been published`,
        link: `/courses/${courseId}?tab=results`,
      }))
    );
  }

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/lecturer/results");
  revalidatePath("/student");
  revalidatePath("/course-rep");
  return { ok: true };
}

/**
 * Lecturer / Admin: deletes a result batch and cascades its extracted rows.
 */
export async function deleteResultBatch(
  batchId: string,
  courseId: string
): Promise<ResultActionResult> {
  const auth = await authorizeCourseLecturer(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const { error } = await auth.supabase
    .from("result_batches")
    .delete()
    .eq("id", batchId)
    .eq("course_id", courseId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/lecturer/results");
  return { ok: true };
}

