import Fastify from "fastify";
import { randomUUID } from "node:crypto";
import { env } from "./config/env";
import { loggerOptions } from "./config/logger";
import { registerAuth } from "./plugins/auth";
import { registerCache } from "./plugins/cache";
import { registerDatabase } from "./plugins/database";
import { registerDocs } from "./plugins/docs";
import { registerObservability } from "./plugins/observability";
import { registerQueue } from "./plugins/queue";
import { registerSecurity } from "./plugins/security";
import { registerAuthRoutes } from "./routes/auth";
import { registerHealthRoutes } from "./routes/health";
import { registerTicketRoutes } from "./routes/tickets";
import { registerWebhookRoutes } from "./routes/webhooks";

export async function buildApp() {
  const app = Fastify({
    logger: loggerOptions,
    trustProxy: true,
    requestIdHeader: "x-request-id",
    genReqId: (request) => {
      const externalId = request.headers["x-request-id"];
      return typeof externalId === "string" && externalId.length > 0
        ? externalId
        : randomUUID();
    }
  });

  await registerSecurity(app);
  await registerObservability(app);
  await registerDatabase(app);
  await registerCache(app);
  await registerAuth(app);
  await registerQueue(app);
  await registerDocs(app);

  await registerAuthRoutes(app);
  await registerHealthRoutes(app);
  await registerTicketRoutes(app);
  await registerWebhookRoutes(app);

  app.setErrorHandler((error, request, reply) => {
    const errorWithStatus = error as Error & { statusCode?: number };
    request.log.error(
      {
        err: errorWithStatus,
        route: request.routeOptions.url,
        method: request.method
      },
      "unhandled request error"
    );

    if (reply.sent) {
      return;
    }

    const statusCode =
      errorWithStatus.statusCode && errorWithStatus.statusCode >= 400
        ? errorWithStatus.statusCode
        : 500;
    return reply.status(statusCode).send({
      error: statusCode >= 500 ? "internal_server_error" : "request_error",
      message: errorWithStatus.message,
      requestId: request.id
    });
  });

  app.log.info(
    {
      environment: env.NODE_ENV,
      port: env.PORT
    },
    "application configured"
  );

  return app;
}
