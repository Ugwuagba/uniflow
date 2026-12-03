"use server";

import { revalidatePath } from "next/cache";
import { resolveUserRole } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Textbook, TextbookPayment } from "@/types/database";

export interface TextbookActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

export interface TextbookPaymentWithStudent extends TextbookPayment {
  student_name: string;
  matric_number: string | null;
  level: string | null;
  phone_whatsapp: string | null;
}

const SIGNED_URL_TTL_SECONDS = 600;

function getPrivilegedClientOrNull() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  return createAdminClient();
}

async function authorizeCourseStaff(courseId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false as const, error: "You must be signed in." };
  }

  const role = await resolveUserRole(supabase, user);
  const { data: course } = await supabase
    .from("courses")
    .select("id, lecturer_id, course_rep_id, course_code")
    .eq("id", courseId)
    .maybeSingle();

  if (!course) {
    return { ok: false as const, error: "Course not found." };
  }

  const isStaff =
    course.lecturer_id === user.id ||
    course.course_rep_id === user.id ||
    role === "admin";

  if (!isStaff) {
    return {
      ok: false as const,
      error: "Only the assigned Course Rep or Lecturer can manage textbooks.",
    };
  }

  return { ok: true as const, supabase, user, course };
}

/**
 * Course Rep (assigned to course), Lecturer, or Admin: creates a textbook listing.
 */
export async function createTextbook(
  courseId: string,
  formData: FormData
): Promise<TextbookActionResult<Textbook>> {
  const auth = await authorizeCourseStaff(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const title = String(formData.get("title") ?? "").trim();
  const priceRaw = Number(formData.get("price"));
  const paymentDetails = String(formData.get("payment_details") ?? "").trim();

  if (!title || title.length > 180) {
    return { ok: false, error: "Please enter a valid textbook title." };
  }

  if (!Number.isFinite(priceRaw) || priceRaw <= 0) {
    return { ok: false, error: "Price must be a positive amount in Naira." };
  }

  if (!paymentDetails || paymentDetails.length > 600) {
    return {
      ok: false,
      error: "Please enter bank transfer payment details (Bank, Account Number, Account Name).",
    };
  }

  const roundedPrice = Math.round(priceRaw * 100) / 100;

  const { data, error } = await auth.supabase
    .from("textbooks")
    .insert({
      course_id: courseId,
      title,
      price: roundedPrice,
      payment_details: paymentDetails,
      created_by: auth.user.id,
    })
    .select()
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "Failed to create textbook listing.",
    };
  }

  const notifyClient = getPrivilegedClientOrNull() ?? auth.supabase;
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
        title: `${auth.course.course_code}: New Textbook Listed`,
        message: `${title} (₦${roundedPrice.toLocaleString()}) is now available.`,
        link: `/courses/${courseId}?tab=textbooks`,
      }))
    );
  }

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/course-rep/textbooks");
  return { ok: true, data };
}

/**
 * Course Rep (assigned to course), Lecturer, or Admin: deletes a textbook listing.
 */
export async function deleteTextbook(
  textbookId: string,
  courseId: string
): Promise<TextbookActionResult> {
  const auth = await authorizeCourseStaff(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const { error } = await auth.supabase
    .from("textbooks")
    .delete()
    .eq("id", textbookId)
    .eq("course_id", courseId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/course-rep/textbooks");
  return { ok: true };
}

/**
 * Generates a 10-minute signed URL for a private textbook receipt image.
 */
export async function getReceiptSignedUrl(
  filePath: string,
  courseId: string
): Promise<TextbookActionResult<{ signedUrl: string }>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "You must be signed in to view receipts." };
  }

  if (!filePath || filePath.includes("..")) {
    return { ok: false, error: "Invalid receipt file path." };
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

  const isStaff =
    course.lecturer_id === user.id ||
    course.course_rep_id === user.id ||
    role === "admin";
  const isMember = isStaff || Boolean(enrollment);

  if (!isMember) {
    return {
      ok: false,
      error: "You do not have access to receipts in this course.",
    };
  }

  const isOwnFile = filePath.startsWith(`${user.id}/`);
  if (!isOwnFile && !isStaff) {
    return {
      ok: false,
      error: "You can only view your own payment receipts.",
    };
  }

  const storageClient = isOwnFile
    ? supabase
    : (getPrivilegedClientOrNull() ?? supabase);

  const { data, error } = await storageClient.storage
    .from("textbook-receipts")
    .createSignedUrl(filePath, SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    return {
      ok: false,
      error: error?.message ?? "Could not generate a signed receipt URL.",
    };
  }

  return { ok: true, data: { signedUrl: data.signedUrl } };
}

async function resolveCourseTextbook(
  supabase: Awaited<ReturnType<typeof createClient>>,
  paymentId: string,
  courseId: string
) {
  const { data: payment } = await supabase
    .from("textbook_payments")
    .select("*")
    .eq("id", paymentId)
    .maybeSingle();

  if (!payment) {
    return { ok: false as const, error: "Payment record not found." };
  }

  const { data: textbook } = await supabase
    .from("textbooks")
    .select("id, title, price, course_id")
    .eq("id", payment.textbook_id)
    .eq("course_id", courseId)
    .maybeSingle();

  if (!textbook) {
    return {
      ok: false as const,
      error: "Payment does not belong to this course.",
    };
  }

  return { ok: true as const, payment, textbook };
}

/**
 * Assigned Course Rep, Lecturer, or Admin: returns all payments for a textbook joined with student profiles.
 */
export async function getTextbookPayments(
  textbookId: string,
  courseId: string
): Promise<TextbookActionResult<TextbookPaymentWithStudent[]>> {
  const auth = await authorizeCourseStaff(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const { data: textbook } = await auth.supabase
    .from("textbooks")
    .select("id")
    .eq("id", textbookId)
    .eq("course_id", courseId)
    .maybeSingle();

  if (!textbook) {
    return { ok: false, error: "Textbook listing not found for this course." };
  }

  const readClient = getPrivilegedClientOrNull() ?? auth.supabase;
  const { data: payments, error } = await readClient
    .from("textbook_payments")
    .select("*")
    .eq("textbook_id", textbookId)
    .order("created_at", { ascending: false });

  if (error) {
    return { ok: false, error: error.message };
  }

  const rows = payments ?? [];
  if (rows.length === 0) {
    return { ok: true, data: [] };
  }

  const studentIds = Array.from(new Set(rows.map((r) => r.student_id)));
  const { data: students } = await readClient
    .from("users")
    .select("id, full_name, matric_number, level, phone_whatsapp")
    .in("id", studentIds);

  const studentMap = new Map<
    string,
    {
      full_name: string;
      matric_number: string | null;
      level: string | null;
      phone_whatsapp: string | null;
    }
  >();

  (students ?? []).forEach((s) => {
    studentMap.set(s.id, {
      full_name: s.full_name,
      matric_number: s.matric_number,
      level: s.level,
      phone_whatsapp: s.phone_whatsapp,
    });
  });

  const enriched: TextbookPaymentWithStudent[] = rows.map((row) => {
    const profile = studentMap.get(row.student_id);
    return {
      ...row,
      student_name: profile?.full_name ?? "Enrolled Student",
      matric_number: profile?.matric_number ?? null,
      level: profile?.level ?? null,
      phone_whatsapp: profile?.phone_whatsapp ?? null,
    };
  });

  return { ok: true, data: enriched };
}

/**
 * Assigned Course Rep, Lecturer, or Admin: confirms or flags a student's payment receipt and notifies them.
 */
export async function updatePaymentStatus(input: {
  paymentId: string;
  courseId: string;
  status: "confirmed" | "flagged";
}): Promise<TextbookActionResult<TextbookPayment>> {
  const auth = await authorizeCourseStaff(input.courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const resolved = await resolveCourseTextbook(
    auth.supabase,
    input.paymentId,
    input.courseId
  );
  if (!resolved.ok) {
    return { ok: false, error: resolved.error };
  }

  const updatePayload =
    input.status === "confirmed"
      ? {
          payment_status: "confirmed" as const,
          confirmed_by: auth.user.id,
        }
      : {
          payment_status: "flagged" as const,
          confirmed_by: null,
          collected: false,
          collected_at: null,
        };

  const { data: updated, error: updateError } = await auth.supabase
    .from("textbook_payments")
    .update(updatePayload)
    .eq("id", input.paymentId)
    .select()
    .single();

  if (updateError || !updated) {
    return {
      ok: false,
      error: updateError?.message ?? "Failed to update payment status.",
    };
  }

  const notifyClient = getPrivilegedClientOrNull() ?? auth.supabase;
  const message =
    input.status === "confirmed"
      ? `Payment confirmed for ${resolved.textbook.title}. You are now on the paid list.`
      : `Your receipt for ${resolved.textbook.title} was flagged. Please contact your Course Rep.`;

  await notifyClient.from("notifications").insert({
    user_id: resolved.payment.student_id,
    title:
      input.status === "confirmed"
        ? "Textbook Payment Confirmed"
        : "Textbook Receipt Flagged",
    message,
    link: `/courses/${input.courseId}?tab=textbooks`,
  });

  revalidatePath(`/courses/${input.courseId}`);
  revalidatePath("/course-rep/textbooks");
  return { ok: true, data: updated };
}

/**
 * Assigned Course Rep, Lecturer, or Admin: marks a confirmed textbook payment as physically collected.
 */
export async function toggleTextbookCollected(input: {
  paymentId: string;
  courseId: string;
  collected: boolean;
}): Promise<TextbookActionResult<TextbookPayment>> {
  const auth = await authorizeCourseStaff(input.courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const resolved = await resolveCourseTextbook(
    auth.supabase,
    input.paymentId,
    input.courseId
  );
  if (!resolved.ok) {
    return { ok: false, error: resolved.error };
  }

  if (resolved.payment.payment_status !== "confirmed") {
    return {
      ok: false,
      error: "Payment must be confirmed before marking physical handover.",
    };
  }

  const collectedAt = input.collected ? new Date().toISOString() : null;
  const { data: updated, error: updateError } = await auth.supabase
    .from("textbook_payments")
    .update({
      collected: input.collected,
      collected_at: collectedAt,
    })
    .eq("id", input.paymentId)
    .select()
    .single();

  if (updateError || !updated) {
    return {
      ok: false,
      error: updateError?.message ?? "Failed to update handover status.",
    };
  }

  if (input.collected) {
    const notifyClient = getPrivilegedClientOrNull() ?? auth.supabase;
    await notifyClient.from("notifications").insert({
      user_id: resolved.payment.student_id,
      title: "Textbook Handover Confirmed",
      message: `Textbook handover confirmed: ${resolved.textbook.title}`,
      link: `/courses/${input.courseId}?tab=textbooks`,
    });
  }

  revalidatePath(`/courses/${input.courseId}`);
  revalidatePath("/course-rep/textbooks");
  return { ok: true, data: updated };
}

/**
 * Assigned Course Rep, Lecturer, or Admin: removes a flagged/invalid payment attempt so the student can re-upload.
 */
export async function deletePaymentAttempt(
  paymentId: string,
  courseId: string
): Promise<TextbookActionResult> {
  const auth = await authorizeCourseStaff(courseId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const resolved = await resolveCourseTextbook(
    auth.supabase,
    paymentId,
    courseId
  );
  if (!resolved.ok) {
    return { ok: false, error: resolved.error };
  }

  const { error } = await auth.supabase
    .from("textbook_payments")
    .delete()
    .eq("id", paymentId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/courses/${courseId}`);
  revalidatePath("/course-rep/textbooks");
  return { ok: true };
}


