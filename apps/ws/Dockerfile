# Build from the repo root:  docker build -f apps/ws/Dockerfile .
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/ws/package.json apps/ws/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/ws --workspace apps/api --include-workspace-root=false
COPY apps/api/prisma apps/api/prisma
COPY apps/ws apps/ws
# The gateway shares the API's Prisma schema (single source of truth).
RUN npx prisma generate --schema apps/api/prisma/schema.prisma && npm run build -w apps/ws

FROM node:22-alpine
WORKDIR /repo
ENV NODE_ENV=production
COPY --from=build /repo/node_modules node_modules
COPY --from=build /repo/apps/ws apps/ws
WORKDIR /repo/apps/ws
EXPOSE 4001
CMD ["node", "dist/server.js"]
