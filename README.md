# cursouCon — Plataforma Web & PWA de Estudos para Concursos

Aplicativo **100% Web + PWA** (React + TypeScript + Vite) com **Backend NestJS + Prisma + PostgreSQL** (`backend/`) para gestão completa da preparação para concursos públicos: edital verticalizado, ciclo de estudos, cronômetro com pausas, revisões espaçadas, banco de questões, caderno de erros, simulados, flashcards, discursivas e dashboard de evolução.

## Arquitetura

- **Frontend Web/PWA (`frontend/`):** React 19, TypeScript estrito, Tailwind CSS, Vite e `vite-plugin-pwa` (instalável em PC, Android e iOS).
- **Camada de API (`frontend/shared/api/`):** cliente HTTP tipado (`httpApi.ts`) com sessão via cookie `HttpOnly` (`credentials: "include"`).
- **Backend (`backend/`):** NestJS 11, Prisma ORM, PostgreSQL 16, autenticação JWT + `bcryptjs` e isolamento multi-usuário por `userId`.

## Como executar localmente

### 1. Subir PostgreSQL via Docker
```bash
docker compose up -d
```

### 2. Configurar e iniciar o Backend (`backend/`)
```bash
cd backend
cp .env.example .env
npm install
npx prisma migrate deploy
npm run start:dev
```
API disponível em `http://localhost:3001` (health check em `GET /api/health`).

### 3. Configurar e iniciar o Frontend Web/PWA (`frontend/`)
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Interface disponível em `http://localhost:1420`.

## Verificação e Testes

- **Frontend** (execute os comandos dentro de `frontend/`):
  - `npm run typecheck`
  - `npm test`
  - `npm run build` (gera `dist/manifest.webmanifest` e `dist/sw.js`)
- **Backend (`backend/`):**
  - `npx prisma validate`
  - `npm run typecheck`
  - `npm test`
  - `npm run build`
