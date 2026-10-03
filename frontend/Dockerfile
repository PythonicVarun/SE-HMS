FROM oven/bun:1 AS build

WORKDIR /app
COPY . .

ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}

RUN bun install --frozen-lockfile && bun run --filter frontend build

FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/frontend/node_modules ./frontend/node_modules
COPY --from=build /app/frontend/package.json ./frontend/package.json
COPY --from=build /app/frontend/build ./frontend/build
COPY --from=build /app/shared ./shared

EXPOSE 3000
CMD ["node", "frontend/node_modules/.bin/react-router-serve", "frontend/build/server/index.js"]
