import { Queue, Worker } from "bullmq";
import type { FastifyInstance } from "fastify";
import { env } from "../config/env";
import { processWebhookEvent } from "../services/webhook-service";

function buildRedisConnection() {
  const redisUrl = new URL(env.REDIS_URL);
  return {
    host: redisUrl.hostname,
    port: Number(redisUrl.port || 6379),
    password: redisUrl.password || undefined,
    db: redisUrl.pathname ? Number(redisUrl.pathname.slice(1) || 0) : 0,
    maxRetriesPerRequest: null
  };
}

export async function registerQueue(app: FastifyInstance): Promise<void> {
  const connection = buildRedisConnection();
  const queueName = "webhook-events";

  const webhookQueue = new Queue(queueName, {
    connection,
    defaultJobOptions: {
      attempts: 3,
      removeOnComplete: 200,
      removeOnFail: 200
    }
  });

  const webhookWorker = new Worker(
    queueName,
    async (job) => {
      const eventId = Number(job.data.eventId);
      if (!Number.isFinite(eventId)) {
        throw new Error("invalid webhook job payload");
      }
      await processWebhookEvent(app.db, eventId);
    },
    { connection }
  );

  webhookWorker.on("failed", (job, error) => {
    app.log.error(
      {
        err: error,
        jobId: job?.id,
        name: job?.name
      },
      "webhook job failed"
    );
  });

  app.decorate("webhookQueue", webhookQueue);
  app.decorate("webhookWorker", webhookWorker);

  app.addHook("onClose", async () => {
    await webhookWorker.close();
    await webhookQueue.close();
  });
}
