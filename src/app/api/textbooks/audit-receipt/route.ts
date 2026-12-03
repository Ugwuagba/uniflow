import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { resolveUserRole } from "@/lib/auth/roles";
import { isUserCourseRepForCourse } from "@/lib/constants/academics";
import { notifyCourseRepsForCourse } from "@/lib/notifications/send";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

interface ReceiptAuditExtraction {
  sender_name: string;
  amount: number;
  transaction_reference: string;
  transaction_date: string;
  confidence: "high" | "medium" | "low";
}

const RECEIPT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    sender_name: {
      type: Type.STRING,
      description: "Full name of the sender/payer on the bank transfer receipt.",
    },
    amount: {
      type: Type.NUMBER,
      description: "Numeric transfer amount (without currency symbol or commas).",
    },
    transaction_reference: {
      type: Type.STRING,
      description:
        "Unique transaction reference, session ID, or receipt ID in uppercase. Empty string if missing or unreadable.",
    },
    transaction_date: {
      type: Type.STRING,
      description: "Date and time of transaction shown on the receipt.",
    },
    confidence: {
      type: Type.STRING,
      enum: ["high", "medium", "low"],
      description:
        "Confidence in reading sender, amount, and reference cleanly without signs of tampering or blur.",
    },
  },
  required: [
    "sender_name",
    "amount",
    "transaction_reference",
    "transaction_date",
    "confidence",
  ],
};

const AUDIT_PROMPT = `Analyze this bank transfer / payment receipt screenshot for a university textbook payment.
Extract:
- sender_name: name of the sender/payer
- amount: numeric transfer amount in Naira (no commas or currency symbol)
- transaction_reference: exact Session ID / Reference / Transaction ID (normalized uppercase, empty string if missing or illegible)
- transaction_date: transaction date/time string
- confidence: 'high' if crisp and unambiguous, 'medium' if slightly unclear, 'low' if blurry, cropped, missing key fields, or showing signs of editing/tampering.

Return ONLY valid JSON matching the schema.`;

function resolveImageMimeType(mimeType: string, filePath: string): string {
  const lowerMime = mimeType.toLowerCase();
  if (lowerMime.startsWith("image/")) {
    return lowerMime;
  }
  const lowerPath = filePath.toLowerCase();
  if (lowerPath.endsWith(".png")) return "image/png";
  if (lowerPath.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

function normalizeTransactionRef(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase();
  if (
    !cleaned ||
    cleaned === "N/A" ||
    cleaned === "NONE" ||
    cleaned === "NULL" ||
    cleaned === "UNKNOWN"
  ) {
    return null;
  }
  return cleaned;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      textbookId?: string;
      courseId?: string;
      filePath?: string;
      mimeType?: string;
    } | null;

    const textbookId = body?.textbookId?.trim();
    const courseId = body?.courseId?.trim();
    const filePath = body?.filePath?.trim();
    const mimeType = body?.mimeType?.trim() || "";

    if (!textbookId || !courseId || !filePath || filePath.includes("..")) {
      return NextResponse.json(
        { error: "Missing or invalid textbookId, courseId, or filePath." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "You must be signed in to submit a payment receipt." },
        { status: 401 }
      );
    }

    const adminOrUserClient = process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createAdminClient()
      : supabase;

    const [role, { data: userProfile }, { data: course }, { data: enrollment }, { data: textbook }] =
      await Promise.all([
        resolveUserRole(supabase, user),
        adminOrUserClient
          .from("users")
          .select("department, level")
          .eq("id", user.id)
          .maybeSingle(),
        adminOrUserClient
          .from("courses")
          .select("id, course_rep_id, lecturer_id, course_code, department, level")
          .eq("id", courseId)
          .maybeSingle(),
        supabase
          .from("enrollments")
          .select("id")
          .eq("course_id", courseId)
          .eq("student_id", user.id)
          .maybeSingle(),
        adminOrUserClient
          .from("textbooks")
          .select("id, title, price, course_id")
          .eq("id", textbookId)
          .eq("course_id", courseId)
          .maybeSingle(),
      ]);

    const isEnrolled =
      Boolean(enrollment) ||
      Boolean(
        course &&
          isUserCourseRepForCourse(
            {
              id: user.id,
              role,
              department:
                userProfile?.department ??
                (typeof user.user_metadata?.department === "string"
                  ? user.user_metadata.department
                  : null),
              level:
                userProfile?.level ??
                (typeof user.user_metadata?.level === "string"
                  ? user.user_metadata.level
                  : null),
            },
            course
          )
      );

    if (!course || !isEnrolled) {
      return NextResponse.json(
        { error: "You must be enrolled in this course to submit receipts." },
        { status: 403 }
      );
    }

    if (!textbook) {
      return NextResponse.json(
        { error: "Textbook listing not found for this course." },
        { status: 404 }
      );
    }

    if (!filePath.startsWith(`${user.id}/${textbookId}/`)) {
      return NextResponse.json(
        { error: "Invalid receipt storage path." },
        { status: 403 }
      );
    }

    // Prevent duplicate active submissions for the same textbook by this student.
    const { data: existingPayment } = await supabase
      .from("textbook_payments")
      .select("id, payment_status")
      .eq("textbook_id", textbookId)
      .eq("student_id", user.id)
      .in("payment_status", ["pending", "confirmed"])
      .maybeSingle();

    if (existingPayment) {
      return NextResponse.json(
        {
          error:
            existingPayment.payment_status === "confirmed"
              ? "Your payment for this textbook is already confirmed."
              : "You already have a receipt pending verification for this textbook.",
        },
        { status: 409 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY is not configured. Add it to .env.local to audit receipts.",
        },
        { status: 500 }
      );
    }

    const { data: receiptBlob, error: downloadError } =
      await adminOrUserClient.storage
        .from("textbook-receipts")
        .download(filePath);

    if (downloadError || !receiptBlob) {
      return NextResponse.json(
        {
          error:
            downloadError?.message ??
            "Could not download uploaded receipt image.",
        },
        { status: 500 }
      );
    }

    const base64Data = Buffer.from(await receiptBlob.arrayBuffer()).toString(
      "base64"
    );
    const resolvedMime = resolveImageMimeType(mimeType, filePath);

    const ai = new GoogleGenAI({ apiKey });
    const aiResponse = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
      contents: [
        { inlineData: { mimeType: resolvedMime, data: base64Data } },
        { text: AUDIT_PROMPT },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: RECEIPT_SCHEMA,
        temperature: 0.1,
      },
    });

    const rawText = aiResponse.text?.trim();
    if (!rawText) {
      return NextResponse.json(
        { error: "AI returned an empty response while reading the receipt." },
        { status: 500 }
      );
    }

    const extracted = JSON.parse(rawText) as ReceiptAuditExtraction;
    const normalizedRef = normalizeTransactionRef(
      String(extracted.transaction_reference ?? "")
    );
    const numericAmount = Number(extracted.amount);
    const cleanAmount =
      Number.isFinite(numericAmount) && numericAmount >= 0
        ? Math.round(numericAmount * 100) / 100
        : 0;
    const confidence =
      extracted.confidence === "high" ||
      extracted.confidence === "medium" ||
      extracted.confidence === "low"
        ? extracted.confidence
        : "low";

    // Cross-check duplicate reference across all student payments.
    let isDuplicate = false;
    if (normalizedRef) {
      const { data: refMatch } = await adminOrUserClient
        .from("textbook_payments")
        .select("id")
        .eq("ai_extracted_ref", normalizedRef)
        .maybeSingle();

      isDuplicate = Boolean(refMatch);
    }

    const isUnderpaid = cleanAmount < Number(textbook.price);
    const isFlagged =
      !normalizedRef || isDuplicate || isUnderpaid || confidence === "low";
    let finalStatus: "pending" | "flagged" = isFlagged ? "flagged" : "pending";

    let insertResult = await supabase
      .from("textbook_payments")
      .insert({
        textbook_id: textbookId,
        student_id: user.id,
        receipt_url: filePath,
        ai_extracted_ref: isDuplicate ? null : normalizedRef,
        ai_extracted_amount: cleanAmount,
        payment_status: finalStatus,
      })
      .select()
      .single();

    // Handle race condition if another upload just claimed the same reference.
    if (insertResult.error?.code === "23505") {
      isDuplicate = true;
      finalStatus = "flagged";
      insertResult = await supabase
        .from("textbook_payments")
        .insert({
          textbook_id: textbookId,
          student_id: user.id,
          receipt_url: filePath,
          ai_extracted_ref: null,
          ai_extracted_amount: cleanAmount,
          payment_status: "flagged",
        })
        .select()
        .single();
    }

    if (insertResult.error || !insertResult.data) {
      return NextResponse.json(
        {
          error:
            insertResult.error?.message ?? "Failed to record payment receipt.",
        },
        { status: 500 }
      );
    }

    await notifyCourseRepsForCourse({
      supabase,
      courseId,
      title: `${course.course_code}: Textbook Receipt Uploaded`,
      message: `A student uploaded a payment receipt for ${textbook.title}.`,
      link: `/courses/${courseId}?tab=textbooks`,
      excludeUserId: user.id,
    });

    revalidatePath(`/courses/${courseId}`);
    revalidatePath("/course-rep/textbooks");

    return NextResponse.json({
      payment: insertResult.data,
      audit: {
        sender_name: String(extracted.sender_name ?? "").trim(),
        amount: cleanAmount,
        transaction_reference: normalizedRef ?? "",
        isDuplicate,
        isUnderpaid,
        status: finalStatus,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Unexpected error while auditing payment receipt.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

