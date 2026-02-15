import type { FastifyInstance } from "fastify";
import { env } from "../config/env";
import { createAuditLog } from "../services/audit-service";
import { enqueueWebhookEvent } from "../services/webhook-service";

const webhookTag = ["Webhooks"];

export async function registerWebhookRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    "/api/v1/webhooks/:provider/events",
    {
      schema: {
        tags: webhookTag,
        params: {
          type: "object",
          required: ["provider"],
          properties: {
            provider: { type: "string", minLength: 2, maxLength: 40 }
          }
        },
        body: {
          type: "object",
          required: ["eventType", "payload"],
          properties: {
            eventType: { type: "string", minLength: 2, maxLength: 120 },
            payload: { type: "object", additionalProperties: true }
          }
        }
      }
    },
    async (request, reply) => {
      const secret = request.headers["x-webhook-secret"];
      if (secret !== env.WEBHOOK_SHARED_SECRET) {
        return reply.status(401).send({
          error: "unauthorized",
          message: "invalid webhook secret",
          requestId: request.id
        });
      }

      const params = request.params as { provider: string };
      const body = request.body as {
        eventType: string;
        payload: Record<string, unknown>;
      };

      const eventId = await enqueueWebhookEvent(app.db, {
        provider: params.provider,
        eventType: body.eventType,
        payload: body.payload
      });

      await app.webhookQueue.add("webhook:received", { eventId });
      await createAuditLog(app.db, {
        action: "webhook.received",
        entity: "webhook_event",
        entityId: String(eventId),
        metadata: { provider: params.provider, eventType: body.eventType }
      });

      return reply.status(202).send({ accepted: true, eventId });
    }
  );
}

