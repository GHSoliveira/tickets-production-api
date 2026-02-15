import type { Queue, Worker } from "bullmq";
import type { preHandlerHookHandler } from "fastify";
import type Redis from "ioredis";
import type { Pool } from "pg";
import type { JwtUser } from "./auth";

declare module "fastify" {
  interface FastifyInstance {
    db: Pool;
    cache: Redis;
    webhookQueue: Queue;
    webhookWorker: Worker;
    authenticate: preHandlerHookHandler;
  }
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: JwtUser;
    user: JwtUser;
  }
}
