# Campus Event Board (Lab 02 – M1)

A full-stack **Campus Event Board** built with **React + Vite + TypeScript**, **Express + TypeScript**, **Prisma ORM (SQLite)**, and **Zod** validation in an npm workspaces monorepo.

## Prerequisites
- **Node.js** >= 20
- **npm** >= 10

## Setup & Run Locally

1. **Navigate to the project root (`lab02/`):**
   ```bash
   cd lab02
   ```

2. **Create environment files from `.env.example`:**
   ```bash
   cp .env.example .env
   cp .env.example server/.env
   ```
   *(On Windows PowerShell, use `Copy-Item .env.example .env` and `Copy-Item .env.example server/.env`.)*

3. **Install all workspace dependencies:**
   ```bash
   npm install
   ```

4. **Run Prisma migration to create the local SQLite database (`server/prisma/dev.db`):**
   ```bash
   npx prisma migrate dev --name init --workspace=server
   ```

5. **Start both frontend and backend in development mode:**
   ```bash
   npm run dev
   ```
   - **Frontend (Vite):** http://localhost:5173
   - **Backend (Express):** http://localhost:3001

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Run `client` and `server` concurrently |
| `npm run build` | Type-check and build both `server` and `client` |
| `npm run lint` | Run TypeScript type checks across workspaces |
| `npm run test` | Run workspace tests |

## API Endpoints (`/api/events`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Health check (`{ "status": "ok" }`) |
| `GET` | `/api/events` | List all events |
| `GET` | `/api/events/:id` | Get a single event by ID |
| `POST` | `/api/events` | Create an event (validated with `zod`) |
| `PUT` | `/api/events/:id` | Update an event by ID |
| `DELETE` | `/api/events/:id` | Delete an event by ID |

Validation errors return HTTP `400` with `{ "error": "..." }`. Missing records return HTTP `404` with `{ "error": "Event not found" }`.

## Project Docs
- [Problem Statement](docs/problem-statement.md)
- [PRD v1](docs/PRD.md)
- [Agent Context](CLAUDE.md)
- [Lab 06 MVP & UI Report](docs/lab06-mvp-report.md)

## Team Roles (Rotated after Lab 06)
| Role | Responsibility |
|---|---|
| Product Owner | Backlog prioritization, MVP demo script, `mvp-feedback` GitHub issues |
| Frontend Lead | Design tokens (`styles/tokens.css`), generated UI integration, 375px & a11y checks |
| Backend Lead | Express + Prisma + Zod API integrity & database migrations |
| QA & DevOps | Vitest unit/API tests, Playwright E2E suite, CI workflow |
