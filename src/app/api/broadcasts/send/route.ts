import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { resolveUserRole } from "@/lib/auth/roles";
import { isUserCourseRepForCourse } from "@/lib/constants/academics";
import {
  getBroadcastQueue,
  type BroadcastJobData,
} from "@/lib/broadcasts/queue";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { BroadcastChannel } from "@/types/database";

const VALID_CHANNELS = new Set<BroadcastChannel>([
  "in_app",
  "email",
  "whatsapp",
]);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getPrivilegedClientOrNull() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  return createAdminClient();
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      courseId?: string;
      title?: string;
      message?: string;
      channels?: string[];
    } | null;

    const courseId = body?.courseId?.trim();
    const title = body?.title?.trim() ?? "";
    const message = body?.message?.trim() ?? "";
    const requestedChannels = Array.isArray(body?.channels)
      ? Array.from(
          new Set(
            body.channels.filter((c): c is BroadcastChannel =>
              VALID_CHANNELS.has(c as BroadcastChannel)
            )
          )
        )
      : [];

    if (!courseId) {
      return NextResponse.json(
        { error: "Missing courseId." },
        { status: 400 }
      );
    }

    if (!title || title.length > 160) {
      return NextResponse.json(
        { error: "Please enter a broadcast title (1–160 characters)." },
        { status: 400 }
      );
    }

    if (!message || message.length > 2000) {
      return NextResponse.json(
        { error: "Please enter a broadcast message (1–2000 characters)." },
        { status: 400 }
      );
    }

    if (requestedChannels.length === 0) {
      return NextResponse.json(
        { error: "Select at least one delivery channel." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "You must be signed in." },
        { status: 401 }
      );
    }

    const dbClient = getPrivilegedClientOrNull() ?? supabase;
    const [role, { data: userProfile }, { data: course }] = await Promise.all([
      resolveUserRole(supabase, user),
      dbClient
        .from("users")
        .select("department, level")
        .eq("id", user.id)
        .maybeSingle(),
      dbClient
        .from("courses")
        .select("id, course_code, title, lecturer_id, course_rep_id, department, level")
        .eq("id", courseId)
        .maybeSingle(),
    ]);

    if (!course) {
      return NextResponse.json(
        { error: "Course not found." },
        { status: 404 }
      );
    }

    const meta = user.user_metadata ?? {};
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

    const isStaff =
      course.lecturer_id === user.id || isCourseRep || role === "admin";

    if (!isStaff) {
      return NextResponse.json(
        {
          error:
            "Only the course lecturer or Course Rep can send broadcasts.",
        },
        { status: 403 }
      );
    }

    const { data: broadcast, error: broadcastError } = await dbClient
      .from("broadcasts")
      .insert({
        course_id: courseId,
        sender_id: user.id,
        title,
        message,
        channels: requestedChannels,
      })
      .select()
      .single();

    if (broadcastError || !broadcast) {
      return NextResponse.json(
        { error: broadcastError?.message ?? "Failed to create broadcast." },
        { status: 500 }
      );
    }

    const { data: enrollments } = await dbClient
      .from("enrollments")
      .select("student_id")
      .eq("course_id", courseId);

    const studentIds = Array.from(
      new Set((enrollments ?? []).map((e) => e.student_id))
    );

    const students =
      studentIds.length > 0
        ? (
            await dbClient
              .from("users")
              .select("id, full_name, email, phone_whatsapp")
              .in("id", studentIds)
          ).data ?? []
        : [];

    const deliverySummary = {
      in_app: { queued: 0, sent: 0, failed: 0 },
      email: { queued: 0, sent: 0, failed: 0 },
      whatsapp: { queued: 0, sent: 0, failed: 0 },
    };
    const warnings: string[] = [];

    if (students.length === 0) {
      revalidatePath(`/courses/${courseId}`);
      return NextResponse.json({
        broadcastId: broadcast.id,
        recipientCount: 0,
        deliverySummary,
        warnings: ["Broadcast saved, but no students are enrolled yet."],
      });
    }

    const studentMap = new Map(students.map((s) => [s.id, s]));

    // Insert initial queued delivery rows for every (student, channel) pair.
    const deliveryInserts = students.flatMap((student) =>
      requestedChannels.map((channel) => ({
        broadcast_id: broadcast.id,
        user_id: student.id,
        channel,
        status: "queued" as const,
      }))
    );

    const { data: insertedDeliveries, error: deliveryError } = await dbClient
      .from("broadcast_deliveries")
      .insert(deliveryInserts)
      .select("id, user_id, channel");

    if (deliveryError || !insertedDeliveries) {
      return NextResponse.json(
        {
          error:
            deliveryError?.message ?? "Failed to queue broadcast deliveries.",
        },
        { status: 500 }
      );
    }

    const nowIso = new Date().toISOString();

    // 1. In-App Notifications (immediate)
    const inAppRows = insertedDeliveries.filter((d) => d.channel === "in_app");
    if (inAppRows.length > 0) {
      const { error: notifError } = await dbClient.from("notifications").insert(
        inAppRows.map((d) => ({
          user_id: d.user_id,
          title: `[${course.course_code}] ${title}`,
          message,
          link: `/courses/${courseId}?tab=chat`,
        }))
      );

      const inAppStatus = notifError ? "failed" : "sent";
      await dbClient
        .from("broadcast_deliveries")
        .update({ status: inAppStatus, updated_at: nowIso })
        .in(
          "id",
          inAppRows.map((d) => d.id)
        );

      deliverySummary.in_app[inAppStatus] = inAppRows.length;
    }

    const queue = getBroadcastQueue();

    // 2. Email Dispatch (BullMQ if Redis configured, else Resend batch fallback)
    const emailRows = insertedDeliveries.filter((d) => d.channel === "email");
    if (emailRows.length > 0) {
      if (queue) {
        const jobs: Array<{ name: string; data: BroadcastJobData }> =
          emailRows.map((d) => {
            const student = studentMap.get(d.user_id);
            return {
              name: "send-email",
              data: {
                deliveryId: d.id,
                broadcastId: broadcast.id,
                courseId,
                courseCode: course.course_code,
                channel: "email",
                recipientName: student?.full_name ?? "Student",
                recipientEmail: student?.email ?? null,
                recipientPhone: student?.phone_whatsapp ?? null,
                title,
                message,
              },
            };
          });

        await queue.addBulk(jobs);
        deliverySummary.email.queued = emailRows.length;
      } else {
        const resendApiKey = process.env.RESEND_API_KEY?.trim();
        const fromEmail =
          process.env.RESEND_FROM_EMAIL?.trim() ||
          "UniFlow <notifications@uniflow.app>";

        if (!resendApiKey) {
          await dbClient
            .from("broadcast_deliveries")
            .update({ status: "failed", updated_at: nowIso })
            .in(
              "id",
              emailRows.map((d) => d.id)
            );
          deliverySummary.email.failed = emailRows.length;
          warnings.push(
            "Email delivery skipped: configure RESEND_API_KEY or UPSTASH_REDIS_URL."
          );
        } else {
          const resend = new Resend(resendApiKey);
          const sendable = emailRows.filter((d) =>
            Boolean(studentMap.get(d.user_id)?.email)
          );
          const missingEmailIds = emailRows
            .filter((d) => !studentMap.get(d.user_id)?.email)
            .map((d) => d.id);

          if (missingEmailIds.length > 0) {
            await dbClient
              .from("broadcast_deliveries")
              .update({ status: "failed", updated_at: nowIso })
              .in("id", missingEmailIds);
            deliverySummary.email.failed += missingEmailIds.length;
          }

          const safeCourseCode = escapeHtml(course.course_code);
          const safeTitle = escapeHtml(title);
          const safeMessage = escapeHtml(message).replace(/\n/g, "<br />");

          // Resend batch endpoint accepts up to 100 emails per request.
          for (let i = 0; i < sendable.length; i += 100) {
            const chunk = sendable.slice(i, i + 100);
            const batchPayload = chunk.map((d) => {
              const student = studentMap.get(d.user_id)!;
              return {
                from: fromEmail,
                to: [student.email],
                subject: `[${course.course_code}] ${title}`,
                text: `Hello ${student.full_name},\n\n${message}\n\n— UniFlow (${course.course_code})`,
                html: `<div style="font-family:Inter,Arial,sans-serif;color:#111827;line-height:1.6;"><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#8B0000;">${safeCourseCode} &bull; UniFlow Broadcast</p><h2 style="margin:0 0 12px;font-size:18px;">${safeTitle}</h2><p style="margin:0 0 16px;">${safeMessage}</p><hr style="border:none;border-top:1px solid #E5E7EB;margin:16px 0;" /><p style="margin:0;font-size:12px;color:#6B7280;">Sent via UniFlow</p></div>`,
              };
            });

            const { error: batchError } =
              await resend.batch.send(batchPayload);
            const chunkStatus = batchError ? "failed" : "sent";
            await dbClient
              .from("broadcast_deliveries")
              .update({ status: chunkStatus, updated_at: nowIso })
              .in(
                "id",
                chunk.map((d) => d.id)
              );

            deliverySummary.email[chunkStatus] += chunk.length;
          }
        }
      }
    }

    // 3. WhatsApp Dispatch (BullMQ worker)
    const whatsappRows = insertedDeliveries.filter(
      (d) => d.channel === "whatsapp"
    );
    if (whatsappRows.length > 0) {
      if (queue) {
        const jobs: Array<{ name: string; data: BroadcastJobData }> =
          whatsappRows.map((d) => {
            const student = studentMap.get(d.user_id);
            return {
              name: "send-whatsapp",
              data: {
                deliveryId: d.id,
                broadcastId: broadcast.id,
                courseId,
                courseCode: course.course_code,
                channel: "whatsapp",
                recipientName: student?.full_name ?? "Student",
                recipientEmail: student?.email ?? null,
                recipientPhone: student?.phone_whatsapp ?? null,
                title,
                message,
              },
            };
          });

        await queue.addBulk(jobs);
        deliverySummary.whatsapp.queued = whatsappRows.length;
      } else {
        // Leave rows as 'queued' and inform caller cleanly.
        deliverySummary.whatsapp.queued = whatsappRows.length;
        warnings.push(
          "WhatsApp deliveries queued — configure UPSTASH_REDIS_URL and run the background worker to dispatch."
        );
      }
    }

    revalidatePath(`/courses/${courseId}`);

    return NextResponse.json({
      broadcastId: broadcast.id,
      recipientCount: students.length,
      deliverySummary,
      warnings,
    });
  } catch (err) {
    const errorMessage =
      err instanceof Error
        ? err.message
        : "Unexpected error while sending broadcast.";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

