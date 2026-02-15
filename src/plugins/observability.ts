import type { FastifyInstance } from "fastify";

export async function registerObservability(app: FastifyInstance): Promise<void> {
  app.addHook("onRequest", async (request) => {
    request.log.info({
      requestId: request.id,
      method: request.method,
      path: request.url
    });
  });

  app.addHook("onResponse", async (request, reply) => {
    request.log.info(
      {
        statusCode: reply.statusCode,
        responseTimeMs: reply.elapsedTime
      },
      "request completed"
    );
  });
}
