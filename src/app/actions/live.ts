"use server";

import { revalidatePath } from "next/cache";
import { resolveUserRole } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { LiveSession } from "@/types/database";

export interface LiveActionResult<T = undefined> {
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
      error: "Only lecturers can schedule or host live classes.",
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
      error: "You do not have permission to manage live sessions for this course.",
    };
  }

  return { ok: true as const, supabase, user, course };
}

async function notifyEnrolledStudents(
  supabase: Awaited<ReturnType<typeof createClient>>,
  courseId: string,
  title: string,
  message: string
) {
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
        title,
        message,
        link: `/courses/${courseId}?tab=live`,
      }))
    );
  }
}

/**
 * Lecturer / Admin: schedules an upcoming live classroom session and notifies enrolled students.
 */
export async function scheduleLiveSession(
  courseId: string,
  formData: FormData
): Promise<LiveActionResult<LiveSession>> {
  const auth = await authorizeCourseLecturer(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const title = String(formData.get("title") ?? "").trim();
  const scheduledRaw = String(formData.get("scheduled_at") ?? "").trim();

  if (!title || title.length > 180) {
    return { ok: false, error: "Please enter a valid live session title." };
  }

  const parsedDate = new Date(scheduledRaw);
  if (!scheduledRaw || Number.isNaN(parsedDate.getTime())) {
    return { ok: false, error: "Please select a valid date and time." };
  }

  const livekitRoomId = `uniflow-${courseId.slice(0, 8)}-${Date.now()}`;

  const { data, error } = await auth.supabase
    .from("live_sessions")
    .insert({
      course_id: courseId,
      host_id: auth.user.id,
      livekit_room_id: livekitRoomId,
      title,
      scheduled_at: parsedDate.toISOString(),
      status: "scheduled",
    })
    .select()
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "Failed to schedule live class.",
    };
  }

  await notifyEnrolledStudents(
    auth.supabase,
    courseId,
    `${auth.course.course_code}: Live Class Scheduled`,
    `New live class scheduled for ${auth.course.course_code}: ${title}`
  );

  revalidatePath(`/courses/${courseId}`);
  return { ok: true, data };
}

/**
 * Lecturer / Admin: creates and starts a live classroom session immediately.
 */
export async function startLiveSessionNow(
  courseId: string,
  title?: string
): Promise<LiveActionResult<LiveSession>> {
  const auth = await authorizeCourseLecturer(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const resolvedTitle =
    title?.trim() || `${auth.course.course_code} Live Lecture`;
  const livekitRoomId = `uniflow-${courseId.slice(0, 8)}-${Date.now()}`;

  const { data, error } = await auth.supabase
    .from("live_sessions")
    .insert({
      course_id: courseId,
      host_id: auth.user.id,
      livekit_room_id: livekitRoomId,
      title: resolvedTitle,
      scheduled_at: new Date().toISOString(),
      status: "live",
    })
    .select()
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "Failed to start live session.",
    };
  }

  await notifyEnrolledStudents(
    auth.supabase,
    courseId,
    `${auth.course.course_code} is LIVE`,
    `${auth.course.course_code} is LIVE now — join the classroom!`
  );

  revalidatePath(`/courses/${courseId}`);
  return { ok: true, data };
}

/**
 * Lecturer / Admin: transitions a live session to 'live' or 'ended' and notifies students when live.
 */
export async function updateLiveSessionStatus(
  sessionId: string,
  courseId: string,
  status: "live" | "ended"
): Promise<LiveActionResult<LiveSession>> {
  const auth = await authorizeCourseLecturer(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const { data, error } = await auth.supabase
    .from("live_sessions")
    .update({ status })
    .eq("id", sessionId)
    .eq("course_id", courseId)
    .select()
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "Failed to update live session status.",
    };
  }

  if (status === "live") {
    await notifyEnrolledStudents(
      auth.supabase,
      courseId,
      `${auth.course.course_code} is LIVE`,
      `${auth.course.course_code} is LIVE now — join the classroom!`
    );
  }

  revalidatePath(`/courses/${courseId}`);
  return { ok: true, data };
}

/**
 * Lecturer / Admin: deletes a scheduled or ended live session.
 */
export async function deleteLiveSession(
  sessionId: string,
  courseId: string
): Promise<LiveActionResult> {
  const auth = await authorizeCourseLecturer(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const { error } = await auth.supabase
    .from("live_sessions")
    .delete()
    .eq("id", sessionId)
    .eq("course_id", courseId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/courses/${courseId}`);
  return { ok: true };
}

