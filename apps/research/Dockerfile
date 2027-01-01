# syntax=docker/dockerfile:1.6
# apps/research/Dockerfile: research notes (research.firstline.care)
#
# Build context is the REPOSITORY ROOT (the pnpm lockfile lives there):
#   docker build -f apps/research/Dockerfile -t firstline-research .
#   docker run --rm -p 8080:80 firstline-research
#
# Output is plain HTML/CSS/JS served by nginx. There's no Node.js at runtime. Same shape as
# apps/site/Dockerfile.

FROM node:22.24-slim AS base
RUN corepack enable && corepack prepare pnpm@10.34.10 --activate
WORKDIR /repo

# 1. Prune the monorepo down to just the research app + a matching lockfile
FROM base AS pruner
COPY . .
RUN npx --yes turbo@2.5.6 prune research --docker

# 2. Install dependencies (cached unless package.json/lockfile change), then build
FROM base AS builder
COPY --from=pruner /repo/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile
COPY --from=pruner /repo/out/full/ .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter research build

# 3. Serve the static export
FROM nginx:stable-alpine AS runner
COPY apps/research/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /repo/apps/research/out /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
