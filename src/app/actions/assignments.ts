"use server";

import { revalidatePath } from "next/cache";
import { resolveUserRole } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Assignment, Submission } from "@/types/database";

export interface AssignmentActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

const SIGNED_URL_TTL_SECONDS = 600;

function getPrivilegedClientOrNull() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  return createAdminClient();
}

/**
 * Lecturer / Admin: creates an assignment for a course they manage.
 */
export async function createAssignment(
  courseId: string,
  formData: FormData
): Promise<AssignmentActionResult<Assignment>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "You must be signed in." };
  }

  const role = await resolveUserRole(supabase, user);
  if (role !== "lecturer" && role !== "admin") {
    return { ok: false, error: "Only lecturers can create assignments." };
  }

  const { data: course } = await supabase
    .from("courses")
    .select("id, lecturer_id, course_code")
    .eq("id", courseId)
    .maybeSingle();

  if (!course) {
    return { ok: false, error: "Course not found." };
  }

  if (course.lecturer_id !== user.id && role !== "admin") {
    return {
      ok: false,
      error: "You do not have permission to add assignments to this course.",
    };
  }

  const title = String(formData.get("title") ?? "").trim();
  const instructionsRaw = String(formData.get("instructions") ?? "").trim();
  const deadlineRaw = String(formData.get("deadline_at") ?? "").trim();
  const requiresVideoDefense =
    formData.get("requires_video_defense") === "true" ||
    formData.get("requires_video_defense") === "on";
  const allowLate =
    formData.get("allow_late") === "true" ||
    formData.get("allow_late") === "on";

  if (!title || title.length > 180) {
    return { ok: false, error: "Please enter a valid assignment title." };
  }

  const parsedDeadline = new Date(deadlineRaw);
  if (!deadlineRaw || Number.isNaN(parsedDeadline.getTime())) {
    return { ok: false, error: "Please select a valid submission deadline." };
  }

  const { data, error } = await supabase
    .from("assignments")
    .insert({
      course_id: courseId,
      title,
      instructions: instructionsRaw || null,
      deadline_at: parsedDeadline.toISOString(),
      requires_video_defense: requiresVideoDefense,
      allow_late: allowLate,
    })
    .select()
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "Failed to create assignment.",
    };
  }

  const notifyClient = getPrivilegedClientOrNull() ?? supabase;
  const { data: enrollments } = await notifyClient
    .from("enrollments")
    .select("student_id")
    .eq("course_id", courseId);

  const studentIds = Array.from(
    new Set((enrollments ?? []).map((e) => e.student_id))
  );

  if (studentIds.length > 0) {
    await notifyClient.from("notifications").insert(
      studentIds.map((studentId) => ({
        user_id: studentId,
        title: `${course.course_code}: New Assignment`,
        message: `New assignment posted: ${title}`,
        link: `/courses/${courseId}?tab=assignments`,
      }))
    );
  }

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/lecturer");
  revalidatePath("/student");
  revalidatePath("/course-rep");

  return { ok: true, data };
}

/**
 * Lecturer / Admin: deletes an assignment from a course.
 */
export async function deleteAssignment(
  assignmentId: string,
  courseId: string
): Promise<AssignmentActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "You must be signed in." };
  }

  const role = await resolveUserRole(supabase, user);
  if (role !== "lecturer" && role !== "admin") {
    return { ok: false, error: "Only lecturers can delete assignments." };
  }

  const { data: course } = await supabase
    .from("courses")
    .select("id, lecturer_id, course_code")
    .eq("id", courseId)
    .maybeSingle();

  if (!course || (course.lecturer_id !== user.id && role !== "admin")) {
    return {
      ok: false,
      error: "You do not have permission to delete this assignment.",
    };
  }

  const { error } = await supabase
    .from("assignments")
    .delete()
    .eq("id", assignmentId)
    .eq("course_id", courseId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/lecturer");
  revalidatePath("/student");
  revalidatePath("/course-rep");

  return { ok: true };
}

export interface SubmitAssignmentInput {
  assignmentId: string;
  courseId: string;
  filePath: string;
  videoPath?: string | null;
}

/**
 * Enrolled Student / Course Rep: validates deadline & defense requirements and upserts submission.
 */
export async function submitAssignment(
  input: SubmitAssignmentInput
): Promise<AssignmentActionResult<Submission>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "You must be signed in to submit work." };
  }

  const [{ data: course }, { data: enrollment }] = await Promise.all([
    supabase
      .from("courses")
      .select("id, course_rep_id, lecturer_id, course_code")
      .eq("id", input.courseId)
      .maybeSingle(),
    supabase
      .from("enrollments")
      .select("id")
      .eq("course_id", input.courseId)
      .eq("student_id", user.id)
      .maybeSingle(),
  ]);

  const isEnrolled = Boolean(enrollment) || course?.course_rep_id === user.id;
  if (!course || !isEnrolled) {
    return {
      ok: false,
      error: "You must be enrolled in this course to submit assignments.",
    };
  }

  const { data: assignment } = await supabase
    .from("assignments")
    .select("*")
    .eq("id", input.assignmentId)
    .eq("course_id", input.courseId)
    .maybeSingle();

  if (!assignment) {
    return { ok: false, error: "Assignment not found for this course." };
  }

  const trimmedFilePath = input.filePath.trim();
  if (!trimmedFilePath) {
    return { ok: false, error: "A submission document file is required." };
  }

  const trimmedVideoPath = input.videoPath?.trim() || null;
  if (assignment.requires_video_defense && !trimmedVideoPath) {
    return {
      ok: false,
      error: "This assignment requires a 2-minute video defense.",
    };
  }

  const isPastDeadline = Date.now() > new Date(assignment.deadline_at).getTime();
  if (isPastDeadline && !assignment.allow_late) {
    return { ok: false, error: "Submission deadline has passed" };
  }

  const status = isPastDeadline ? "late" : "submitted";

  const { data, error } = await supabase
    .from("submissions")
    .upsert(
      {
        assignment_id: assignment.id,
        student_id: user.id,
        file_url: trimmedFilePath,
        video_url: trimmedVideoPath,
        status,
        submitted_at: new Date().toISOString(),
      },
      { onConflict: "assignment_id,student_id" }
    )
    .select()
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "Failed to save submission.",
    };
  }

  const adminClient = getPrivilegedClientOrNull();
  if (adminClient && course.lecturer_id !== user.id) {
    await adminClient.from("notifications").insert({
      user_id: course.lecturer_id,
      title: `${course.course_code}: Assignment Submitted`,
      message: `A student submitted "${assignment.title}"${status === "late" ? " (late)" : ""}.`,
      link: `/courses/${input.courseId}?tab=assignments`,
    });
  }

  revalidatePath(`/courses/${input.courseId}`);
  revalidatePath("/student");
  revalidatePath("/course-rep");
  revalidatePath("/lecturer");

  return { ok: true, data };
}

/**
 * Generates a 10-minute signed URL for private assignment documents or defense videos.
 */
export async function getSignedStorageUrl(
  bucket: "assignments" | "defense-videos",
  filePath: string,
  courseId: string
): Promise<AssignmentActionResult<{ signedUrl: string }>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "You must be signed in to view files." };
  }

  if (!filePath || filePath.includes("..")) {
    return { ok: false, error: "Invalid file path." };
  }

  const role = await resolveUserRole(supabase, user);
  const [{ data: course }, { data: enrollment }] = await Promise.all([
    supabase
      .from("courses")
      .select("id, lecturer_id, course_rep_id")
      .eq("id", courseId)
      .maybeSingle(),
    supabase
      .from("enrollments")
      .select("id")
      .eq("course_id", courseId)
      .eq("student_id", user.id)
      .maybeSingle(),
  ]);

  if (!course) {
    return { ok: false, error: "Course not found." };
  }

  const isLecturer = course.lecturer_id === user.id || role === "admin";
  const isMember =
    isLecturer || course.course_rep_id === user.id || Boolean(enrollment);

  if (!isMember) {
    return {
      ok: false,
      error: "You do not have access to files in this course.",
    };
  }

  const isOwnFile = filePath.startsWith(`${user.id}/`);
  if (!isOwnFile && !isLecturer) {
    return {
      ok: false,
      error: "You can only access your own submission files.",
    };
  }

  const storageClient =
    isOwnFile ? supabase : (getPrivilegedClientOrNull() ?? supabase);

  const { data, error } = await storageClient.storage
    .from(bucket)
    .createSignedUrl(filePath, SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    return {
      ok: false,
      error: error?.message ?? "Unable to generate a secure file link.",
    };
  }

  return { ok: true, data: { signedUrl: data.signedUrl } };
}

export interface SubmissionWithStudent extends Submission {
  student_name: string;
  matric_number: string | null;
  level: string | null;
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
      error: "Only lecturers can review and grade submissions.",
    };
  }

  const { data: course } = await supabase
    .from("courses")
    .select("id, lecturer_id, course_code")
    .eq("id", courseId)
    .maybeSingle();

  if (!course || (course.lecturer_id !== user.id && role !== "admin")) {
    return {
      ok: false as const,
      error: "You do not have permission to manage this course.",
    };
  }

  return { ok: true as const, supabase, user, course };
}

/**
 * Lecturer / Admin: returns all submissions for an assignment joined with student profile details.
 */
export async function getAssignmentSubmissions(
  assignmentId: string,
  courseId: string
): Promise<AssignmentActionResult<SubmissionWithStudent[]>> {
  const auth = await authorizeCourseLecturer(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const { data: assignment } = await auth.supabase
    .from("assignments")
    .select("id")
    .eq("id", assignmentId)
    .eq("course_id", courseId)
    .maybeSingle();

  if (!assignment) {
    return { ok: false, error: "Assignment not found for this course." };
  }

  const readClient = getPrivilegedClientOrNull() ?? auth.supabase;
  const { data: submissions, error } = await readClient
    .from("submissions")
    .select("*")
    .eq("assignment_id", assignmentId)
    .order("submitted_at", { ascending: true });

  if (error) {
    return { ok: false, error: error.message };
  }

  const rows = submissions ?? [];
  if (rows.length === 0) {
    return { ok: true, data: [] };
  }

  const studentIds = Array.from(new Set(rows.map((s) => s.student_id)));
  const { data: students } = await readClient
    .from("users")
    .select("id, full_name, matric_number, level")
    .in("id", studentIds);

  const studentMap = new Map<
    string,
    { full_name: string; matric_number: string | null; level: string | null }
  >();
  (students ?? []).forEach((st) => {
    studentMap.set(st.id, {
      full_name: st.full_name,
      matric_number: st.matric_number,
      level: st.level,
    });
  });

  const enriched: SubmissionWithStudent[] = rows.map((sub) => {
    const profile = studentMap.get(sub.student_id);
    return {
      ...sub,
      student_name: profile?.full_name ?? "Enrolled Student",
      matric_number: profile?.matric_number ?? null,
      level: profile?.level ?? null,
    };
  });

  return { ok: true, data: enriched };
}

export interface GradeSubmissionInput {
  submissionId: string;
  courseId: string;
  score: number;
  feedback?: string;
}

/**
 * Lecturer / Admin: grades a student submission (0-100), marks it graded, and sends an in-app notification.
 */
export async function gradeSubmission(
  input: GradeSubmissionInput
): Promise<AssignmentActionResult<Submission>> {
  const auth = await authorizeCourseLecturer(input.courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  if (
    typeof input.score !== "number" ||
    Number.isNaN(input.score) ||
    input.score < 0 ||
    input.score > 100
  ) {
    return { ok: false, error: "Score must be a number between 0 and 100." };
  }

  const roundedScore = Math.round(input.score * 100) / 100;
  const trimmedFeedback = input.feedback?.trim() || null;

  const { data: existing } = await auth.supabase
    .from("submissions")
    .select("id, assignment_id, student_id")
    .eq("id", input.submissionId)
    .maybeSingle();

  if (!existing) {
    return { ok: false, error: "Submission not found." };
  }

  const { data: assignment } = await auth.supabase
    .from("assignments")
    .select("id, title, course_id")
    .eq("id", existing.assignment_id)
    .eq("course_id", input.courseId)
    .maybeSingle();

  if (!assignment) {
    return {
      ok: false,
      error: "Submission does not belong to this course.",
    };
  }

  const { data: updated, error: updateError } = await auth.supabase
    .from("submissions")
    .update({
      score: roundedScore,
      feedback: trimmedFeedback,
      status: "graded",
    })
    .eq("id", existing.id)
    .select()
    .single();

  if (updateError || !updated) {
    return {
      ok: false,
      error: updateError?.message ?? "Failed to save grade.",
    };
  }

  // Insert in-app notification for the student using privileged client to bypass user-scoped RLS.
  const notifyClient = getPrivilegedClientOrNull() ?? auth.supabase;
  await notifyClient.from("notifications").insert({
    user_id: existing.student_id,
    title: `${auth.course.course_code}: ${assignment.title}`,
    message: `Your assignment has been graded: ${roundedScore}/100`,
    link: `/courses/${input.courseId}?tab=assignments`,
  });

  revalidatePath(`/courses/${input.courseId}`);
  revalidatePath("/student");
  revalidatePath("/course-rep");

  return { ok: true, data: updated };
}


