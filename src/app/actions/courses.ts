"use server";

import { randomInt, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { resolveUserRole } from "@/lib/auth/roles";
import { sendCourseNotifications } from "@/lib/notifications/send";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Course } from "@/types/database";

export interface CourseActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

const JOIN_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const VALID_SEMESTERS = new Set(["First Semester", "Second Semester"]);

function generateJoinCode(): string {
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += JOIN_CODE_CHARS[randomInt(0, JOIN_CODE_CHARS.length)];
  }
  return code;
}

function getPrivilegedClientOrNull() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  return createAdminClient();
}

/**
 * Lecturer-only: creates a new course with an auto-generated 6-character uppercase join code.
 */
export async function createCourse(
  formData: FormData
): Promise<CourseActionResult<Course>> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: "You must be signed in to create a course." };
  }

  const role = await resolveUserRole(supabase, user);
  if (role !== "lecturer" && role !== "admin") {
    return { ok: false, error: "Only lecturers can create courses." };
  }

  const courseCode = String(formData.get("course_code") ?? "")
    .trim()
    .toUpperCase();
  const title = String(formData.get("title") ?? "").trim();
  const creditUnitsRaw = Number(formData.get("credit_units"));
  const semester = String(formData.get("semester") ?? "").trim();
  const session = String(formData.get("session") ?? "").trim();

  if (!courseCode || courseCode.length > 24) {
    return {
      ok: false,
      error: "Please enter a valid course code (e.g., CEE 451).",
    };
  }

  if (!title || title.length > 140) {
    return { ok: false, error: "Please enter a valid course title." };
  }

  if (
    !Number.isInteger(creditUnitsRaw) ||
    creditUnitsRaw < 1 ||
    creditUnitsRaw > 6
  ) {
    return {
      ok: false,
      error: "Credit units must be a whole number between 1 and 6.",
    };
  }

  if (!VALID_SEMESTERS.has(semester)) {
    return {
      ok: false,
      error: 'Semester must be "First Semester" or "Second Semester".',
    };
  }

  if (!session || session.length > 32) {
    return {
      ok: false,
      error: "Please enter an academic session (e.g., 2025/2026).",
    };
  }

  const adminClient = getPrivilegedClientOrNull();
  if (adminClient) {
    const { data: existingProfile } = await adminClient
      .from("users")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();

    if (!existingProfile) {
      const meta = user.user_metadata ?? {};
      const fullName =
        (typeof meta.full_name === "string" && meta.full_name.trim()) ||
        user.email?.split("@")[0] ||
        "UniFlow Lecturer";

      await adminClient.from("users").insert({
        id: user.id,
        full_name: fullName,
        email: user.email ?? "",
        role,
        phone_whatsapp:
          typeof meta.phone_whatsapp === "string" ? meta.phone_whatsapp : null,
        department:
          typeof meta.department === "string" ? meta.department : null,
        matric_number: null,
        level: null,
      });
    }
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const courseId = randomUUID();
    const joinCode = generateJoinCode();
    const coursePayload = {
      id: courseId,
      course_code: courseCode,
      title,
      credit_units: creditUnitsRaw,
      join_code: joinCode,
      lecturer_id: user.id,
      semester,
      session,
    };

    // Insert without .select() so Postgres does not evaluate SELECT RLS (is_course_member)
    // via RETURNING * before the new course row is visible to the helper function.
    let { error } = await supabase.from("courses").insert(coursePayload);

    if (error?.code === "42501" && adminClient) {
      const retry = await adminClient.from("courses").insert(coursePayload);
      error = retry.error;
    }

    if (!error) {
      const readClient = adminClient ?? supabase;
      const { data: createdCourse, error: fetchError } = await readClient
        .from("courses")
        .select("*")
        .eq("id", courseId)
        .single();

      if (fetchError || !createdCourse) {
        return {
          ok: false,
          error: fetchError?.message ?? "Course created but could not be loaded.",
        };
      }

      revalidatePath("/lecturer");
      revalidatePath("/lecturer/courses");
      return { ok: true, data: createdCourse };
    }

    if (error.code !== "23505") {
      return {
        ok: false,
        error: error.message ?? "Failed to create course.",
      };
    }
  }

  return {
    ok: false,
    error: "Could not generate a unique join code. Please try again.",
  };
}

/**
 * Student / Course Rep: enrolls the current user into a course using its 6-character join code.
 */
export async function joinCourseByCode(
  joinCode: string
): Promise<CourseActionResult<{ courseId: string; courseCode: string; title: string }>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "You must be signed in to join a course." };
  }

  const role = await resolveUserRole(supabase, user);
  if (role !== "student" && role !== "course_rep") {
    return {
      ok: false,
      error: "Only students and course reps can enroll using a join code.",
    };
  }

  const normalizedCode = joinCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(normalizedCode)) {
    return {
      ok: false,
      error: "Join code must be 6 letters or numbers (e.g., UF8X2K).",
    };
  }

  const lookupClient = getPrivilegedClientOrNull() ?? supabase;
  const { data: course, error: lookupError } = await lookupClient
    .from("courses")
    .select("id, course_code, title, lecturer_id")
    .eq("join_code", normalizedCode)
    .maybeSingle();

  if (lookupError) {
    return {
      ok: false,
      error: "Unable to verify join code right now. Please try again.",
    };
  }

  if (!course) {
    return {
      ok: false,
      error: "Invalid join code. Confirm the 6-character code with your lecturer.",
    };
  }

  if (course.lecturer_id === user.id) {
    return {
      ok: false,
      error: "You are already the lecturer for this course.",
    };
  }

  const { data: existing } = await supabase
    .from("enrollments")
    .select("id")
    .eq("course_id", course.id)
    .eq("student_id", user.id)
    .maybeSingle();

  if (existing) {
    return {
      ok: false,
      error: `You are already enrolled in ${course.course_code}.`,
    };
  }

  const { error: enrollError } = await supabase.from("enrollments").insert({
    course_id: course.id,
    student_id: user.id,
  });

  if (enrollError) {
    if (enrollError.code === "23505") {
      return {
        ok: false,
        error: `You are already enrolled in ${course.course_code}.`,
      };
    }
    return { ok: false, error: enrollError.message };
  }

  revalidatePath("/student");
  revalidatePath("/student/courses");
  revalidatePath("/course-rep");
  revalidatePath("/course-rep/courses");
  revalidatePath(`/courses/${course.id}`);

  return {
    ok: true,
    data: {
      courseId: course.id,
      courseCode: course.course_code,
      title: course.title,
    },
  };
}

/**
 * Lecturer-only: assigns an enrolled student as the course's Course Rep and updates role access.
 */
export async function assignCourseRep(
  courseId: string,
  studentId: string
): Promise<CourseActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "You must be signed in." };
  }

  const callerRole = await resolveUserRole(supabase, user);
  if (callerRole !== "lecturer" && callerRole !== "admin") {
    return {
      ok: false,
      error: "Only the course lecturer can assign a Course Rep.",
    };
  }

  const { data: course } = await supabase
    .from("courses")
    .select("id, lecturer_id, course_rep_id, course_code, title")
    .eq("id", courseId)
    .maybeSingle();

  if (!course) {
    return { ok: false, error: "Course not found." };
  }

  if (course.lecturer_id !== user.id && callerRole !== "admin") {
    return {
      ok: false,
      error: "You do not have permission to manage this course.",
    };
  }

  const { data: enrollment } = await supabase
    .from("enrollments")
    .select("id")
    .eq("course_id", courseId)
    .eq("student_id", studentId)
    .maybeSingle();

  if (!enrollment) {
    return {
      ok: false,
      error: "Only an enrolled student can be assigned as Course Rep.",
    };
  }

  const previousRepId = course.course_rep_id;
  const { error: updateCourseError } = await supabase
    .from("courses")
    .update({ course_rep_id: studentId })
    .eq("id", courseId);

  if (updateCourseError) {
    return { ok: false, error: updateCourseError.message };
  }

  const adminClient = getPrivilegedClientOrNull();
  if (adminClient) {
    const { data: targetUser } = await adminClient
      .from("users")
      .select("role")
      .eq("id", studentId)
      .maybeSingle();

    if (targetUser?.role === "student") {
      await adminClient
        .from("users")
        .update({ role: "course_rep" })
        .eq("id", studentId);
    }

    if (previousRepId && previousRepId !== studentId) {
      const { count } = await adminClient
        .from("courses")
        .select("id", { count: "exact", head: true })
        .eq("course_rep_id", previousRepId);

      if ((count ?? 0) === 0) {
        const { data: prevUser } = await adminClient
          .from("users")
          .select("role")
          .eq("id", previousRepId)
          .maybeSingle();

        if (prevUser?.role === "course_rep") {
          await adminClient
            .from("users")
            .update({ role: "student" })
            .eq("id", previousRepId);
        }
      }
    }
  }

  await sendCourseNotifications({
    supabase,
    userIds: [studentId],
    title: `${course.course_code}: Assigned as Course Rep`,
    message: `You have been assigned as Course Rep for ${course.course_code} (${course.title}).`,
    link: `/courses/${courseId}?tab=overview`,
    excludeUserId: user.id,
  });

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/lecturer");
  revalidatePath("/lecturer/courses");
  revalidatePath("/student");
  revalidatePath("/course-rep");

  return { ok: true };
}

