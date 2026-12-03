import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";

function getPrivilegedClientOrNull(): SupabaseClient<Database> | null {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  return createAdminClient();
}

export interface SendCourseNotificationsInput {
  supabase: SupabaseClient<Database>;
  userIds: string[];
  title: string;
  message: string;
  link: string;
  excludeUserId?: string;
}

/**
 * Inserts in-app notifications for one or more users using the privileged client
 * when available, falling back to the caller's Supabase client.
 */
export async function sendCourseNotifications({
  supabase,
  userIds,
  title,
  message,
  link,
  excludeUserId,
}: SendCourseNotificationsInput): Promise<void> {
  const uniqueRecipientIds = Array.from(
    new Set(
      userIds
        .map((id) => id.trim())
        .filter((id) => Boolean(id) && id !== excludeUserId)
    )
  );

  if (uniqueRecipientIds.length === 0) {
    return;
  }

  const notifyClient = getPrivilegedClientOrNull() ?? supabase;
  const { error } = await notifyClient.from("notifications").insert(
    uniqueRecipientIds.map((userId) => ({
      user_id: userId,
      title,
      message,
      link,
    }))
  );

  if (error) {
    console.error("[sendCourseNotifications] Failed to insert notifications:", error.message);
  }
}

export interface NotifyEnrolledCourseStudentsInput {
  supabase: SupabaseClient<Database>;
  courseId: string;
  title: string;
  message: string;
  link: string;
  excludeUserId?: string;
}

/**
 * Queries enrolled students for a course and dispatches deep-linked in-app notifications.
 */
export async function notifyEnrolledCourseStudents({
  supabase,
  courseId,
  title,
  message,
  link,
  excludeUserId,
}: NotifyEnrolledCourseStudentsInput): Promise<void> {
  const readClient = getPrivilegedClientOrNull() ?? supabase;
  const { data: enrollments, error } = await readClient
    .from("enrollments")
    .select("student_id")
    .eq("course_id", courseId);

  if (error) {
    console.error(
      "[notifyEnrolledCourseStudents] Failed to fetch enrollments:",
      error.message
    );
    return;
  }

  const studentIds = (enrollments ?? []).map((row) => row.student_id);
  await sendCourseNotifications({
    supabase,
    userIds: studentIds,
    title,
    message,
    link,
    excludeUserId,
  });
}
