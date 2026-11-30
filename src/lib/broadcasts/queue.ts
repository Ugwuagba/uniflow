import { Queue, type ConnectionOptions } from "bullmq";

export const BROADCAST_QUEUE_NAME = "uniflow-broadcasts";

export interface BroadcastJobData {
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

const globalForBroadcastQueue = globalThis as unknown as {
  uniflowBroadcastQueue?: Queue<BroadcastJobData>;
  uniflowBroadcastQueueUrl?: string;
};

export function parseRedisConnection(redisUrl: string): ConnectionOptions {
  const parsed = new URL(redisUrl);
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

/**
 * Returns a memoized BullMQ queue connected to UPSTASH_REDIS_URL,
 * or null when Redis is not configured so local dev runs cleanly.
 */
export function getBroadcastQueue(): Queue<BroadcastJobData> | null {
  const redisUrl = process.env.UPSTASH_REDIS_URL?.trim();
  if (!redisUrl) {
    return null;
  }

  if (
    globalForBroadcastQueue.uniflowBroadcastQueue &&
    globalForBroadcastQueue.uniflowBroadcastQueueUrl === redisUrl
  ) {
    return globalForBroadcastQueue.uniflowBroadcastQueue;
  }

  const queue = new Queue<BroadcastJobData>(BROADCAST_QUEUE_NAME, {
    connection: parseRedisConnection(redisUrl),
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 2000,
      },
      removeOnComplete: 200,
      removeOnFail: 500,
    },
  });

  globalForBroadcastQueue.uniflowBroadcastQueue = queue;
  globalForBroadcastQueue.uniflowBroadcastQueueUrl = redisUrl;
  return queue;
}

