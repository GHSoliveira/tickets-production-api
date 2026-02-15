# Tickets Production API

[![CI](https://github.com/GHSoliveira/tickets-production-api/actions/workflows/ci.yml/badge.svg)](https://github.com/GHSoliveira/tickets-production-api/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-22.x-339933?logo=node.js&logoColor=white)

API de atendimento/tickets com foco em arquitetura de producao, performance e qualidade de entrega.

## Entrega tecnica

- Validacao por schema JSON nativo do Fastify
- Autenticacao JWT (access + refresh token rotativo)
- RBAC (`admin`, `agent`, `customer`)
- PostgreSQL com migration SQL e indices para consultas pesadas
- Redis para cache e BullMQ para processamento assincro
- Logs estruturados com Pino + `requestId`
- Seguranca de borda com CORS, Helmet e Rate Limit
- Swagger/OpenAPI em `/docs`
- Testes de integracao (Vitest + supertest)
- CI no GitHub Actions (`lint`, `typecheck`, `build`, `test`)

## Dominio

- CRUD de tickets
- Comentarios por ticket
- Mudanca de status com permissao por papel
- Webhook de eventos externos (simulando WhatsApp/Telegram)
- Auditoria de acoes (`audit_logs`)

## Estrutura

```txt
src/
  app.ts
  server.ts
  config/
  db/
    schema.sql
  plugins/
  routes/
  services/
  scripts/
tests/
  integration/
```

## Como executar

1. Subir infraestrutura:

```bash
docker compose up -d
```

2. Criar ambiente:

```bash
cp .env.example .env
```

3. Instalar dependencias:

```bash
npm install
```

4. Migrar e popular dados:

```bash
npm run migrate
npm run seed -- 100000
```

5. Iniciar API:

```bash
npm run dev
```

## Credenciais seed

- `admin@local.dev` / `Admin#123456`
- `agent@local.dev` / `Agent#123456`
- `customer@local.dev` / `Customer#123456`

## Seguranca

- As credenciais acima sao apenas para ambiente local de desenvolvimento.
- Em ambiente real, nao use usuarios seed, segredos padrao nem dados ficticios.
- Para subir sem seed, execute somente:

```bash
npm run migrate
npm run dev
```

## Endpoints principais

- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`
- `GET /api/v1/tickets`
- `POST /api/v1/tickets`
- `GET /api/v1/tickets/:id`
- `PATCH /api/v1/tickets/:id/status`
- `POST /api/v1/tickets/:id/comments`
- `POST /api/v1/webhooks/:provider/events`
- `GET /health`
- `GET /docs`

## Testes e qualidade

```bash
npm run lint
npm run typecheck
npm run build
npm test
```
