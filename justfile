# Usage:
#   just                  - Start both backend & frontend with live logs
#   just dev [filter]     - Start both with optional log filtering
#   just backend [filter] - Start only backend dev server
#   just frontend [filter]- Start only frontend dev server
#   just --list           - List all available commands

# Default recipe: start both servers in development mode
default: dev

# Show all available commands
help:
    @just --list

# Start both backend and frontend concurrently with prefixed logs (supports optional log filter)
dev *filter:
    bun run scripts/dev.ts all {{filter}}

# Alias for dev
alias start := dev

# Start only backend development server (supports optional log filter)
backend *filter:
    bun run scripts/dev.ts backend {{filter}}

# Alias for backend
alias dev-backend := backend

# Start only frontend development server (supports optional log filter)
frontend *filter:
    bun run scripts/dev.ts frontend {{filter}}

# Alias for frontend
alias dev-frontend := frontend

# Build shared contracts package (@hms/shared)
build-shared:
    bun run build:shared

# Build all packages for production
build: build-shared
    bun run --filter backend build
    bun run --filter frontend build

# Start production servers concurrently
start-prod: build
    bun run --no-orphans --no-exit-on-error --filter backend --filter frontend --parallel --elide-lines=0 start

# Run Biome linter and formatter check
check:
    bun run check

# Fix Biome linter and formatter issues automatically
fix:
    bun run check:fix

# Typecheck all packages
typecheck:
    bun run typecheck

# Run test suite across packages
test:
    bun run test

# Generate Prisma client for backend
db-generate:
    bun run --filter backend db:generate

# Run Prisma migrations in development
db-migrate:
    bun run --filter backend db:migrate

# Open Prisma Studio web interface
db-studio:
    bun run --filter backend db:studio

# Run Mailpit SMTP server for local email testing
mailpit:
    podman run --rm -p 1025:1025 -p 8025:8025 --name hms-mailpit docker.io/axllent/mailpit

# Run Redis server for local caching
redis:
    podman run --rm -p 6379:6379 --name tma-redis docker.io/redis:alpine

# Run Redis Insights for local Redis monitoring
# Accessible at http://127.0.0.1:5540
redis-insights:
    podman run --rm -p 5540:5540 --name tma-redisinsight --network=pasta:-T,6379 docker.io/redis/redisinsight:latest
