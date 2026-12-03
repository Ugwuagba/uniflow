"use server";

import { resolveUserRole } from "@/lib/auth/roles";
import { isUserCourseRepForCourse } from "@/lib/constants/academics";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { CourseMessage, UserRole } from "@/types/database";

export interface ChatActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

export interface CourseMessageWithSender extends CourseMessage {
  sender_name: string;
  sender_role: UserRole;
}

const MAX_MESSAGE_LENGTH = 1500;

async function authorizeCourseMember(courseId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false as const, error: "You must be signed in." };
  }

  const dbClient = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createAdminClient()
    : supabase;

  const [role, { data: userProfile }, { data: course }, { data: enrollment }] =
    await Promise.all([
      resolveUserRole(supabase, user),
      dbClient
        .from("users")
        .select("department, level")
        .eq("id", user.id)
        .maybeSingle(),
      dbClient
        .from("courses")
        .select("id, lecturer_id, course_rep_id, department, level")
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
    return { ok: false as const, error: "Course not found." };
  }

  const meta = user.user_metadata ?? {};
  const isLecturer = course.lecturer_id === user.id || role === "admin";
  const isCourseRep = isUserCourseRepForCourse(
    {
      id: user.id,
      role,
      department:
        userProfile?.department ??
        (typeof meta.department === "string" ? meta.department : null),
      level:
        userProfile?.level ??
        (typeof meta.level === "string" ? meta.level : null),
    },
    course
  );
  const isMember = isLecturer || isCourseRep || Boolean(enrollment);

  if (!isMember) {
    return {
      ok: false as const,
      error: "You do not have access to this course chat.",
    };
  }

  return {
    ok: true as const,
    supabase,
    dbClient,
    user,
    role,
    course,
    isLecturer,
    isCourseRep,
  };
}

/**
 * Course Member: sends a trimmed message (1-1500 chars) to the course discussion.
 */
export async function sendCourseMessage(
  courseId: string,
  content: string
): Promise<ChatActionResult<CourseMessageWithSender>> {
  const auth = await authorizeCourseMember(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  if (
    auth.role === "lecturer" ||
    auth.course.lecturer_id === auth.user.id
  ) {
    return {
      ok: false,
      error:
        "Course Discussion is restricted to students and course reps. Use Urgent Broadcasts instead.",
    };
  }

  const trimmed = content.trim();
  if (!trimmed) {
    return { ok: false, error: "Message cannot be empty." };
  }

  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    return {
      ok: false,
      error: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
    };
  }

  const { data: inserted, error } = await auth.supabase
    .from("course_messages")
    .insert({
      course_id: courseId,
      sender_id: auth.user.id,
      content: trimmed,
    })
    .select()
    .single();

  if (error || !inserted) {
    return {
      ok: false,
      error: error?.message ?? "Failed to send message.",
    };
  }

  const { data: profile } = await auth.supabase
    .from("users")
    .select("full_name, role")
    .eq("id", auth.user.id)
    .maybeSingle();

  const resolvedSenderRole: UserRole =
    auth.course.lecturer_id === auth.user.id
      ? "lecturer"
      : auth.isCourseRep
      ? "course_rep"
      : (profile?.role ?? auth.role);

  const metadataName =
    typeof auth.user.user_metadata?.full_name === "string"
      ? auth.user.user_metadata.full_name
      : null;

  return {
    ok: true,
    data: {
      ...inserted,
      sender_name:
        profile?.full_name ?? metadataName ?? auth.user.email ?? "UniFlow User",
      sender_role: resolvedSenderRole,
    },
  };
}

/**
 * Lecturer or Course Rep: pins or unpins a course message.
 */
export async function togglePinMessage(
  messageId: string,
  courseId: string,
  isPinned: boolean
): Promise<ChatActionResult<CourseMessage>> {
  const auth = await authorizeCourseMember(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  if (!auth.isLecturer && !auth.isCourseRep) {
    return {
      ok: false,
      error: "Only the lecturer or course rep can pin messages.",
    };
  }

  const { data, error } = await auth.dbClient
    .from("course_messages")
    .update({ is_pinned: isPinned })
    .eq("id", messageId)
    .eq("course_id", courseId)
    .select()
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "Failed to update pin state.",
    };
  }

  return { ok: true, data };
}

/**
 * Sender, Lecturer, or Admin: deletes a course message.
 */
export async function deleteCourseMessage(
  messageId: string,
  courseId: string
): Promise<ChatActionResult> {
  const auth = await authorizeCourseMember(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const { data: message } = await auth.supabase
    .from("course_messages")
    .select("id, sender_id")
    .eq("id", messageId)
    .eq("course_id", courseId)
    .maybeSingle();

  if (!message) {
    return { ok: false, error: "Message not found." };
  }

  if (message.sender_id !== auth.user.id && !auth.isLecturer) {
    return {
      ok: false,
      error: "You do not have permission to delete this message.",
    };
  }

  const { error } = await auth.supabase
    .from("course_messages")
    .delete()
    .eq("id", messageId)
    .eq("course_id", courseId);

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

