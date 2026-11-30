import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { Worker, type ConnectionOptions, type Job } from "bullmq";
import { Resend } from "resend";

const BROADCAST_QUEUE_NAME = "uniflow-broadcasts";

interface BroadcastJobData {
  deliveryId: string;
  broadcastId: string;
  courseId: string;
  courseCode: string;
  channel: "email" | "whatsapp";
  recipientName: string;
  recipientEmail: string | null;
  recipientPhone: string | null;
  title: string;
  message: string;
}

const redisUrl = process.env.UPSTASH_REDIS_URL?.trim();
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!redisUrl) {
  throw new Error("Missing UPSTASH_REDIS_URL environment variable.");
}
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables."
  );
}

function parseRedisConnection(url: string): ConnectionOptions {
  const parsed = new URL(url);
  const isTls = parsed.protocol === "rediss:";

  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    maxRetriesPerRequest: null,
    ...(isTls ? { tls: {} } : {}),
  };
}

function normalizeWhatsAppPhone(rawPhone: string | null): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, "");
  if (!digits) return null;

  // Convert local Nigerian 11-digit format (080...) to E.164 without leading '+'.
  if (digits.length === 11 && digits.startsWith("0")) {
    return `234${digits.slice(1)}`;
  }

  return digits.length >= 8 ? digits : null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

async function updateDeliveryStatus(
  deliveryId: string,
  status: "sent" | "failed"
) {
  await supabase
    .from("broadcast_deliveries")
    .update({
      status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", deliveryId);
}

async function handleEmailJob(job: BroadcastJobData) {
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "UniFlow <notifications@uniflow.app>";

  if (!resendApiKey) {
    throw new Error("RESEND_API_KEY is not configured.");
  }
  if (!job.recipientEmail) {
    throw new Error("Recipient email address is missing.");
  }

  const resend = new Resend(resendApiKey);
  const safeCode = escapeHtml(job.courseCode);
  const safeTitle = escapeHtml(job.title);
  const safeMessage = escapeHtml(job.message).replace(/\n/g, "<br />");

  const { error } = await resend.emails.send({
    from: fromEmail,
    to: [job.recipientEmail],
    subject: `[${job.courseCode}] ${job.title}`,
    text: `Hello ${job.recipientName},\n\n${job.message}\n\n— UniFlow (${job.courseCode})`,
    html: `<div style="font-family:Inter,Arial,sans-serif;color:#111827;line-height:1.6;"><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#8B0000;">${safeCode} &bull; UniFlow Broadcast</p><h2 style="margin:0 0 12px;font-size:18px;">${safeTitle}</h2><p style="margin:0 0 16px;">${safeMessage}</p><hr style="border:none;border-top:1px solid #E5E7EB;margin:16px 0;" /><p style="margin:0;font-size:12px;color:#6B7280;">Sent via UniFlow</p></div>`,
  });

  if (error) {
    throw new Error(error.message);
  }
}

async function handleWhatsAppJob(job: BroadcastJobData) {
  const token = process.env.WHATSAPP_CLOUD_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

  if (!token || !phoneNumberId) {
    throw new Error(
      "WHATSAPP_CLOUD_TOKEN or WHATSAPP_PHONE_NUMBER_ID is not configured."
    );
  }

  const normalizedPhone = normalizeWhatsAppPhone(job.recipientPhone);
  if (!normalizedPhone) {
    throw new Error("Recipient WhatsApp number is missing or invalid.");
  }

  const bodyText = `*[${job.courseCode}] ${job.title}*\n\n${job.message}\n\n— UniFlow`;

  const response = await fetch(
    `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: normalizedPhone,
        type: "text",
        text: {
          preview_url: false,
          body: bodyText,
        },
      }),
    }
  );

  if (!response.ok) {
    const errorPayload = await response.text().catch(() => response.statusText);
    throw new Error(`WhatsApp API error (${response.status}): ${errorPayload}`);
  }
}

const worker = new Worker<BroadcastJobData>(
  BROADCAST_QUEUE_NAME,
  async (job: Job<BroadcastJobData>) => {
    const data = job.data;

    try {
      if (data.channel === "email") {
        await handleEmailJob(data);
      } else if (data.channel === "whatsapp") {
        await handleWhatsAppJob(data);
      } else {
        throw new Error(`Unsupported channel: ${String(data.channel)}`);
      }

      await updateDeliveryStatus(data.deliveryId, "sent");
    } catch (err) {
      await updateDeliveryStatus(data.deliveryId, "failed");
      throw err;
    }
  },
  {
    connection: parseRedisConnection(redisUrl),
    concurrency: 1,
    limiter: {
      max: 1,
      duration: 1500,
    },
  }
);

worker.on("completed", (job) => {
  console.log(
    `[uniflow-worker] Sent ${job.data.channel} delivery ${job.data.deliveryId}`
  );
});

worker.on("failed", (job, err) => {
  console.error(
    `[uniflow-worker] Failed delivery ${job?.data?.deliveryId ?? "unknown"}:`,
    err.message
  );
});

async function shutdown() {
  console.log("[uniflow-worker] Shutting down gracefully...");
  await worker.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

console.log(
  `[uniflow-worker] Listening on queue "${BROADCAST_QUEUE_NAME}" (1 job / 1.5s)...`
);

