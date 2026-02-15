import type { FastifyInstance } from "fastify";
import {
  findUserByEmail,
  hashRefreshToken,
  issueAuthTokens,
  revokeAllUserRefreshTokens,
  revokeRefreshToken,
  verifyRefreshToken,
  verifyPassword
} from "../services/auth-service";
import type { JwtUser } from "../types/auth";

const authTag = ["Auth"];

export async function registerAuthRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    "/api/v1/auth/login",
    {
      schema: {
        tags: authTag,
        body: {
          type: "object",
          required: ["email", "password"],
          properties: {
            email: { type: "string", format: "email" },
            password: { type: "string", minLength: 8 }
          }
        }
      }
    },
    async (request, reply) => {
      const body = request.body as { email: string; password: string };
      const user = await findUserByEmail(app, body.email);
      const invalidResponse = {
        error: "unauthorized",
        message: "invalid credentials",
        requestId: request.id
      };

      if (!user) {
        return reply.status(401).send(invalidResponse);
      }

      const passwordOk = await verifyPassword(body.password, user.passwordHash);
      if (!passwordOk) {
        return reply.status(401).send(invalidResponse);
      }

      const tokens = await issueAuthTokens(app, user);
      return reply.send({
        user: {
          id: user.id,
          email: user.email,
          role: user.role
        },
        ...tokens
      });
    }
  );

  app.post(
    "/api/v1/auth/refresh",
    {
      schema: {
        tags: authTag,
        body: {
          type: "object",
          required: ["refreshToken"],
          properties: {
            refreshToken: { type: "string", minLength: 20 }
          }
        }
      }
    },
    async (request, reply) => {
      const body = request.body as { refreshToken: string };
      let payload: JwtUser;
      try {
        payload = verifyRefreshToken(body.refreshToken) as JwtUser;
      } catch {
        return reply.status(401).send({
          error: "unauthorized",
          message: "invalid refresh token",
          requestId: request.id
        });
      }

      if (payload.type !== "refresh" || !payload.jti) {
        return reply.status(401).send({
          error: "unauthorized",
          message: "invalid refresh token",
          requestId: request.id
        });
      }

      const tokenHash = hashRefreshToken(body.refreshToken);

      const tokenResult = await app.db.query(
        `
          SELECT id
          FROM refresh_tokens
          WHERE id = $1
            AND user_id = $2::uuid
            AND token_hash = $3
            AND revoked_at IS NULL
            AND expires_at > now()
          LIMIT 1
        `,
        [payload.jti, payload.sub, tokenHash]
      );

      if (tokenResult.rows.length === 0) {
        return reply.status(401).send({
          error: "unauthorized",
          message: "refresh token expired or revoked",
          requestId: request.id
        });
      }

      await revokeRefreshToken(app, payload.jti);
      const tokens = await issueAuthTokens(app, {
        id: payload.sub,
        email: payload.email,
        role: payload.role
      });

      return reply.send(tokens);
    }
  );

  app.post(
    "/api/v1/auth/logout",
    {
      preHandler: [app.authenticate],
      schema: {
        tags: authTag,
        security: [{ bearerAuth: [] }],
        body: {
          type: "object",
          properties: {
            refreshToken: { type: "string" }
          }
        }
      }
    },
    async (request, reply) => {
      const user = request.user as JwtUser;
      const body = (request.body ?? {}) as { refreshToken?: string };

      if (body.refreshToken) {
        try {
          const payload = verifyRefreshToken(body.refreshToken) as JwtUser;
          if (payload.jti && payload.sub === user.sub) {
            await revokeRefreshToken(app, payload.jti);
          }
        } catch {
          request.log.warn("invalid refresh token on logout, skipping token revocation");
        }
      } else {
        await revokeAllUserRefreshTokens(app, user.sub);
      }

      return reply.status(204).send();
    }
  );
}
