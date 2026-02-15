import { env } from "./env";

const isDev = env.NODE_ENV === "development";

export const loggerOptions = {
  level: env.LOG_LEVEL,
  ...(isDev
    ? {
        transport: {
          target: "pino-pretty",
          options: {
            translateTime: "SYS:standard",
            singleLine: true
          }
        }
      }
    : {})
};
