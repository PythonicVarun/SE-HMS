default: dev

help:
    @just --list

dev *filter:
    bun run scripts/dev.ts all {{filter}}

alias start := dev

backend *filter:
    bun run scripts/dev.ts backend {{filter}}

alias dev-backend := backend

frontend *filter:
    bun run scripts/dev.ts frontend {{filter}}

alias dev-frontend := frontend

build-shared:
    bun run build:shared

build: build-shared
    bun run --filter backend build
    bun run --filter frontend build

start-prod: build
    bun run --no-orphans --no-exit-on-error --filter backend --filter frontend --parallel --elide-lines=0 start

check:
    bun run check

fix:
    bun run check:fix

typecheck:
    bun run typecheck

test:
    bun run test

db-generate:
    bun run --filter backend db:generate

db-migrate:
    bun run --filter backend db:migrate

db-studio:
    bun run --filter backend db:studio
