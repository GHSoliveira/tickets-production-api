import jwt from "@fastify/jwt";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { env } from "../config/env";
import type { Role } from "../services/auth-service";

type JwtUser = {
  sub: string;
  role: Role;
  email: string;
  type: "access" | "refresh";
  jti?: string;
};

export async function registerAuth(app: FastifyInstance): Promise<void> {
  await app.register(jwt, {
    secret: env.JWT_ACCESS_SECRET,
    sign: {
      expiresIn: env.JWT_ACCESS_EXPIRES_IN
    }
  });

  app.decorate("authenticate", async (request: FastifyRequest) => {
    await request.jwtVerify<JwtUser>();
  });
}
