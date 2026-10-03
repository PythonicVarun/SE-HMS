FROM oven/bun:1

WORKDIR /app
COPY . .

ENV NODE_ENV=production
ENV PORT=4000

RUN bun install --frozen-lockfile \
    && DATABASE_URL="postgresql://hms:hms@db:5432/hms?schema=public" bun run --filter backend build

EXPOSE 4000
CMD ["sh", "-c", "bun run --filter backend db:deploy && bun run --filter backend start"]
