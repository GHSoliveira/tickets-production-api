import type { FastifyInstance } from "fastify";
import Redis from "ioredis";
import { env } from "../config/env";

export async function registerCache(app: FastifyInstance): Promise<void> {
  const redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 1,
    lazyConnect: true
  });

  redis.on("error", (error) => {
    app.log.error({ err: error }, "redis error");
  });

  await redis.connect();
  app.decorate("cache", redis);

  app.addHook("onClose", async () => {
    await redis.quit();
  });
}

