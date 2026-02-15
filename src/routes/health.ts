import type { FastifyInstance } from "fastify";

export async function registerHealthRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health", async (_request, reply) => {
    const [dbResult, cacheResult, queueResult] = await Promise.allSettled([
      app.db.query("select 1 as ok"),
      app.cache.ping(),
      app.webhookQueue.getJobCounts("waiting", "active", "failed")
    ]);

    const dbOk = dbResult.status === "fulfilled";
    const cacheOk = cacheResult.status === "fulfilled" && cacheResult.value === "PONG";
    const queueOk = queueResult.status === "fulfilled";
    const isHealthy = dbOk && cacheOk && queueOk;

    return reply.status(isHealthy ? 200 : 503).send({
      status: isHealthy ? "ok" : "degraded",
      dependencies: {
        postgres: dbOk ? "ok" : "down",
        redis: cacheOk ? "ok" : "down",
        queue: queueOk ? "ok" : "down"
      },
      queue:
        queueResult.status === "fulfilled"
          ? {
              waiting: queueResult.value.waiting ?? 0,
              active: queueResult.value.active ?? 0,
              failed: queueResult.value.failed ?? 0
            }
          : null
    });
  });
}
