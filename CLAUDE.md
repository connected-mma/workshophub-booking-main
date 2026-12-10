# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

WorkshopHub: internal training registration system (employees browse/register for training sessions). pnpm monorepo with two packages:
- `api/` — Express + TypeScript, Prisma ORM, SQLite (`DATABASE_URL` from `.env`; `make setup` copies root `.env` to `api/.env`).
- `app/` — React 18 + Vite 5 frontend.

Dev ports: frontend 5173, API 3001. Prod (Docker, `make prod-up`): single container on 8080 — Express serves the built `app/dist` statically (see `api/src/app.ts`) and the entrypoint runs `prisma db push` on startup.

## Commands

The `Makefile` is the stable interface:
- `make setup` — install, generate Prisma client, push schema, seed
- `make dev` — frontend + backend together
- `make test` / `make test-unit` (unit only, no DB) / `make lint` / `make format-check` / `make build`
- `make reset-db` — force-reset and re-seed SQLite
- `make smoke-test` — checks against a running app
- `make reasons-lint` — validates `spdd/prompt/*.md` structure

Single test (from `api/`): `pnpm exec jest tests/unit/trainingSessionService.test.ts` or `pnpm exec jest -t "name pattern"`. Tests exist only in `api/` (Jest + Supertest; integration tests hit the real SQLite DB — `make reset-db` fixes DB-related failures).

## Architecture

- Routes (`api/src/routes/`) are thin HTTP mapping; DB access lives in `api/src/services/` via the shared client in `api/src/lib/prisma.ts`. Services throw plain `{ status, error }` objects (e.g. 400/404/409) that routes map to HTTP responses; validation runs before any DB access.
- Models: `TrainingSession` (has `capacity` and a denormalized `registered` count) and `Registration` (`status` defaults to `registered`; lifecycle states reserved for future stories).
- Known deviation: `api/src/routes/admin.ts` instantiates its own `PrismaClient` and is unauthenticated (TODO in file) — don't copy this pattern.

## Team norms (from Agent.md)

- Never use TypeScript `any` (including `as any`); use explicit types or `unknown` with narrowing.
- Route handlers must not import/call Prisma directly; use the service layer.
- `make test` and `make lint` must pass; don't disable rules or skip tests.

## Workflow / process

- Branch names must match `wh-<string>-<string>` (enforced by `.husky/pre-commit` via `scripts/branch-name-check.sh`; the same hook runs REASONS lint on `spdd/prompt/*.md`).
- Pre-push hook runs tests, lint, format-check, and Trivy (if installed).
- The repo follows SPDD (structured prompt-driven development): user stories in `stories/`, analysis in `spdd/analysis/`, REASONS-structured prompts in `spdd/prompt/`. Corresponding slash commands/agents live in `.opencode/`.
- `Agent.md` has unfilled placeholders for MCP permissions and agent boundaries.
