import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { env } from "../config/env";
import { createAuditLog } from "../services/audit-service";
import { buildListCacheKey, invalidateByPrefix } from "../services/cache-service";
import {
  addTicketComment,
  createTicket,
  getTicketById,
  listTickets,
  updateTicketStatus
} from "../services/ticket-service";
import type { Role } from "../services/auth-service";
import type { JwtUser } from "../types/auth";

const ticketTag = ["Tickets"];

function ensureRole(allowedRoles: Role[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as JwtUser;
    if (!allowedRoles.includes(user.role)) {
      return reply.status(403).send({
        error: "forbidden",
        message: "insufficient role",
        requestId: request.id
      });
    }
  };
}

export async function registerTicketRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/tickets",
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ticketTag,
        security: [{ bearerAuth: [] }],
        querystring: {
          type: "object",
          properties: {
            limit: { type: "integer", minimum: 1, maximum: 100, default: 25 },
            cursor: { type: "string" },
            status: { type: "string", enum: ["open", "in_progress", "resolved", "closed"] },
            priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
            customerId: { type: "string", format: "uuid" },
            assignedAgentId: { type: "string", format: "uuid" }
          }
        }
      }
    },
    async (request, reply) => {
      const user = request.user as JwtUser;
      const query = request.query as {
        limit?: number;
        cursor?: string;
        status?: "open" | "in_progress" | "resolved" | "closed";
        priority?: "low" | "medium" | "high" | "urgent";
        customerId?: string;
        assignedAgentId?: string;
      };

      const filters = {
        ...query,
        limit: query.limit ?? 25,
        customerId: user.role === "customer" ? user.sub : query.customerId
      };

      const cacheKey = buildListCacheKey("tickets:list", {
        userId: user.sub,
        role: user.role,
        ...filters
      });
      const cached = await app.cache.get(cacheKey);
      if (cached) {
        reply.header("X-Cache", "HIT");
        return reply.send(JSON.parse(cached));
      }

      const data = await listTickets(app.db, filters);
      await app.cache.set(cacheKey, JSON.stringify(data), "EX", env.CACHE_TTL_SECONDS);
      reply.header("X-Cache", "MISS");
      return reply.send(data);
    }
  );

  app.post(
    "/api/v1/tickets",
    {
      preHandler: [app.authenticate, ensureRole(["admin", "customer"])],
      schema: {
        tags: ticketTag,
        security: [{ bearerAuth: [] }],
        body: {
          type: "object",
          required: ["title", "description", "priority"],
          properties: {
            title: { type: "string", minLength: 5, maxLength: 140 },
            description: { type: "string", minLength: 10, maxLength: 4000 },
            priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
            customerId: { type: "string", format: "uuid" }
          }
        }
      }
    },
    async (request, reply) => {
      const user = request.user as JwtUser;
      const body = request.body as {
        title: string;
        description: string;
        priority: "low" | "medium" | "high" | "urgent";
        customerId?: string;
      };

      const customerId = user.role === "admin" ? body.customerId ?? user.sub : user.sub;
      const ticket = await createTicket(app.db, {
        title: body.title,
        description: body.description,
        priority: body.priority,
        customerId
      });

      await createAuditLog(app.db, {
        actorUserId: user.sub,
        action: "ticket.created",
        entity: "ticket",
        entityId: String(ticket.id),
        metadata: { priority: ticket.priority }
      });

      await invalidateByPrefix(app.cache, "tickets:list:");
      return reply.status(201).send(ticket);
    }
  );

  app.get(
    "/api/v1/tickets/:id",
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ticketTag,
        security: [{ bearerAuth: [] }],
        params: {
          type: "object",
          required: ["id"],
          properties: {
            id: { type: "integer", minimum: 1 }
          }
        }
      }
    },
    async (request, reply) => {
      const user = request.user as JwtUser;
      const params = request.params as { id: number };
      const ticket = await getTicketById(app.db, params.id);

      if (!ticket) {
        return reply.status(404).send({
          error: "not_found",
          message: "ticket not found",
          requestId: request.id
        });
      }

      if (user.role === "customer" && ticket.customerId !== user.sub) {
        return reply.status(403).send({
          error: "forbidden",
          message: "insufficient role",
          requestId: request.id
        });
      }

      return reply.send(ticket);
    }
  );

  app.patch(
    "/api/v1/tickets/:id/status",
    {
      preHandler: [app.authenticate, ensureRole(["admin", "agent"])],
      schema: {
        tags: ticketTag,
        security: [{ bearerAuth: [] }],
        params: {
          type: "object",
          required: ["id"],
          properties: {
            id: { type: "integer", minimum: 1 }
          }
        },
        body: {
          type: "object",
          required: ["status"],
          properties: {
            status: { type: "string", enum: ["open", "in_progress", "resolved", "closed"] },
            assignedAgentId: { type: "string", format: "uuid" }
          }
        }
      }
    },
    async (request, reply) => {
      const user = request.user as JwtUser;
      const params = request.params as { id: number };
      const body = request.body as {
        status: "open" | "in_progress" | "resolved" | "closed";
        assignedAgentId?: string;
      };

      const updated = await updateTicketStatus(app.db, params.id, {
        status: body.status,
        assignedAgentId: body.assignedAgentId
      });

      if (!updated) {
        return reply.status(404).send({
          error: "not_found",
          message: "ticket not found",
          requestId: request.id
        });
      }

      await createAuditLog(app.db, {
        actorUserId: user.sub,
        action: "ticket.status_changed",
        entity: "ticket",
        entityId: String(params.id),
        metadata: { status: body.status }
      });

      await invalidateByPrefix(app.cache, "tickets:list:");
      return reply.send(updated);
    }
  );

  app.post(
    "/api/v1/tickets/:id/comments",
    {
      preHandler: [app.authenticate],
      schema: {
        tags: ticketTag,
        security: [{ bearerAuth: [] }],
        params: {
          type: "object",
          required: ["id"],
          properties: {
            id: { type: "integer", minimum: 1 }
          }
        },
        body: {
          type: "object",
          required: ["body"],
          properties: {
            body: { type: "string", minLength: 1, maxLength: 2000 }
          }
        }
      }
    },
    async (request, reply) => {
      const user = request.user as JwtUser;
      const params = request.params as { id: number };
      const body = request.body as { body: string };

      const ticket = await getTicketById(app.db, params.id);
      if (!ticket) {
        return reply.status(404).send({
          error: "not_found",
          message: "ticket not found",
          requestId: request.id
        });
      }

      if (user.role === "customer" && ticket.customerId !== user.sub) {
        return reply.status(403).send({
          error: "forbidden",
          message: "insufficient role",
          requestId: request.id
        });
      }

      const comment = await addTicketComment(app.db, {
        ticketId: params.id,
        authorId: user.sub,
        body: body.body
      });

      await createAuditLog(app.db, {
        actorUserId: user.sub,
        action: "ticket.comment_added",
        entity: "ticket_comment",
        entityId: String(comment.id),
        metadata: { ticketId: params.id }
      });

      return reply.status(201).send(comment);
    }
  );
}

