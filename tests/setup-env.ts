process.env.NODE_ENV = process.env.NODE_ENV ?? "test";
process.env.PORT = process.env.PORT ?? "3333";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/perf_cv";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? "warn";
process.env.RATE_LIMIT_MAX = process.env.RATE_LIMIT_MAX ?? "500";
process.env.RATE_LIMIT_WINDOW = process.env.RATE_LIMIT_WINDOW ?? "1 minute";
process.env.CACHE_TTL_SECONDS = process.env.CACHE_TTL_SECONDS ?? "5";
process.env.CORS_ORIGIN = process.env.CORS_ORIGIN ?? "*";
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? "test-access-secret-123456";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET ?? "test-refresh-secret-123456";
process.env.JWT_ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN ?? "15m";
process.env.JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN ?? "7d";
process.env.WEBHOOK_SHARED_SECRET = process.env.WEBHOOK_SHARED_SECRET ?? "test-webhook-secret";

