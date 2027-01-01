# syntax=docker/dockerfile:1.6
# Docs: https://docs.firstline.care/services/web/
# apps/web/Dockerfile - Using Bun for optimal performance

# Build context is the REPOSITORY ROOT (the pnpm lockfile lives there):
#   docker build -f apps/web/Dockerfile --target runner -t firstline-web .
#   docker build -f apps/web/Dockerfile --target migrator -t firstline-web-migrator .
#
# Dependencies come from pnpm-lock.yaml with --frozen-lockfile, the same versions, overrides and
# patches (patches/, "pnpm.patchedDependencies") as a developer's machine and the tests. The
# monorepo is pruned to the web app and the command line first (turbo prune --docker, like the
# docs and site images), so @firstline/shared is linked by the workspace. Bun runs the build
# and the server, as before; pnpm (on Node, which pnpm needs) only installs.

# Base images are pinned to a minor version, so a rebuild of the same commit gets the same Bun
# and Node apart from patch releases. Move them on purpose (and CI's bun-version with Bun).
FROM oven/bun:1.5 AS base

# pnpm 10.34.10, the version "packageManager" in package.json pins; Node 22 for pnpm and turbo.
FROM node:22.24-slim AS pnpm
RUN corepack enable && corepack prepare pnpm@10.34.10 --activate
WORKDIR /repo

# 1. Prune the monorepo to web + cli and their workspace packages: out/json has the package.json
#    files, a pruned lockfile and the patches they use; out/full has their sources.
FROM pnpm AS pruner
COPY . .
RUN npx --yes turbo@2.5.6 prune web @firstline/cli --docker

# 2. Install from the pruned lockfile. Only package.json files, the lockfile and patches/ are
#    copied first, so this layer is cached until one of them changes. The pnpm store is a
#    build cache mount (as bun's cache was), so a new lockfile downloads only what changed.
#
#    devDependencies too, whatever NODE_ENV says: the build needs them (TypeScript, Tailwind,
#    PostCSS). Coolify adds an `ARG` for every environment variable after each FROM, so the
#    server's NODE_ENV=production reaches this stage, and pnpm then skips devDependencies
#    ("Module not found: Can't resolve 'drizzle-orm/pg-core'" in the build). The check after
#    the install stops the image here if that ever happens again.
FROM pnpm AS deps
COPY --from=pruner /repo/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    NODE_ENV=development pnpm install --frozen-lockfile \
 && test -d apps/web/node_modules/typescript \
 && test -d apps/web/node_modules/drizzle-orm \
 || { echo "FATAL: pnpm install failed or left out dependencies (devDependencies skipped?)"; exit 1; }

# 3. Build the app with Bun, in the same /repo layout (apps/web, packages/shared, node_modules).
FROM base AS builder
WORKDIR /repo
COPY --from=deps /repo/ ./
COPY --from=pruner /repo/out/full/ ./
WORKDIR /repo/apps/web

# What's new: CHANGELOG.md turned into packages/shared/src/whatsNew/whats-new.generated.json,
# which the app reads at build time (docs/features/versions-and-whats-new/plan.md, D8). The same
# layout as the repository (CHANGELOG.md and scripts/ beside packages/), so the script finds both.
# A changelog the script can't read stops the image here.
COPY CHANGELOG.md /repo/CHANGELOG.md
COPY scripts/release/changelog.ts /repo/scripts/release/changelog.ts
RUN cd /repo && bun scripts/release/changelog.ts build \
 && test -s packages/shared/src/whatsNew/whats-new.generated.json

# Set build arguments - ONLY for variables that must be baked into the build
# All NEXT_PUBLIC_* variables need to be available at build time
ARG NODE_ENV=production
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_TELEGRAM_BOT_NAME
ARG NEXT_PUBLIC_ANALYTICS_URL
ARG NEXT_PUBLIC_LIVEKIT_URL

# Set environment variables for the build process
# Only NEXT_PUBLIC_* vars needed here - runtime secrets will be injected at container start
ENV NODE_ENV=${NODE_ENV}
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_TELEGRAM_BOT_NAME=${NEXT_PUBLIC_TELEGRAM_BOT_NAME}
ENV NEXT_PUBLIC_ANALYTICS_URL=${NEXT_PUBLIC_ANALYTICS_URL}
ENV NEXT_PUBLIC_LIVEKIT_URL=${NEXT_PUBLIC_LIVEKIT_URL}

# Build the application directly with next
#
# Bun 1.3.14 segfaults during process teardown *after* `next build` has already
# completed and written every artifact — it dies with SIGILL (exit 132) while
# tearing down the worker threads Next.js spawns for static generation. Bun's
# own crash message says this is a Bun bug, not ours. Taking the exit code at
# face value fails the image even though the build is complete and correct.
#
# So: ignore the exit status, then assert on the build output. A genuinely
# broken build produces no standalone server.js / BUILD_ID / static dir and
# still fails here, loudly. Revisit once Bun ships a fix and drop the guard.
#
# The standalone output keeps the monorepo layout (outputFileTracingRoot is the repository
# root, next.config.mjs): .next/standalone/apps/web/server.js beside .next/standalone/node_modules.
RUN set -e; \
    bun next build || echo "next build exited non-zero — verifying artifacts before trusting that"; \
    test -f .next/standalone/apps/web/server.js || { echo "FATAL: .next/standalone/apps/web/server.js missing — build genuinely failed"; exit 1; }; \
    test -f .next/BUILD_ID          || { echo "FATAL: .next/BUILD_ID missing — build genuinely failed"; exit 1; }; \
    test -d .next/static            || { echo "FATAL: .next/static missing — build genuinely failed"; exit 1; }; \
    echo "next build output verified complete"



# Migration gate. Runs as a one-shot service that `web` depends on, so it
# executes with THIS release's db/migrations — see docker-compose.web.yml.
#
# It has to be its own stage because the runner stage only carries Next's
# .next/standalone output: no db/migrations, no meta/_journal.json, and only the
# dependencies Next traced. The check needs the journal, the .sql files, and pg.
#
# Deliberately NOT built from `builder` — that stage depends on `next build`
# (several minutes, and the Bun teardown workaround above). This stage only needs
# deps + source files, so it builds in seconds and, more importantly, in parallel
# with the app build rather than behind it. Same installed dependencies as the app
# (the deps stage, from the lockfile).
FROM base AS migrator
WORKDIR /repo
COPY --from=deps /repo/ ./
WORKDIR /repo/apps/web
COPY apps/web/db ./db
COPY apps/web/scripts/check-migrations.ts ./scripts/check-migrations.ts
COPY apps/web/scripts/load-codes.ts ./scripts/load-codes.ts
COPY apps/web/lib/codes ./lib/codes
COPY apps/web/data/codes ./data/codes

# --apply: safe (additive) pending migrations are applied so the deploy can
# proceed; anything that could lose data or break the still-running release stops
# here, as does any failure during the apply. Either way the exit code is
# non-zero and the deployment fails. Then the bundled code lists (ICD-10-CM) are
# loaded: only missing codes are added, and a failure there never blocks a deploy.
CMD ["sh", "-c", "bun scripts/check-migrations.ts --apply && bun scripts/load-codes.ts --startup"]


# The `firstline` command line (OpenEMR plan, Phase 8 → CD1, P8-E): one bundled JS file built
# from apps/cli and @firstline/shared (linked by the workspace install). The runner serves it at
# /cli/firstline.mjs and runs it as `firstline` inside the container. Own stage, so it builds in
# seconds beside the app build.
FROM base AS cli
WORKDIR /repo
COPY --from=deps /repo/ ./
COPY --from=pruner /repo/out/full/apps/cli ./apps/cli
COPY --from=pruner /repo/out/full/packages/shared ./packages/shared
RUN cd apps/cli \
 && bun build src/bin.ts --target=node --format=esm --outfile=/out/firstline.mjs \
 && bun /out/firstline.mjs --version


# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /srv/firstline

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Install bash (Coolify compatibility) and the PostgreSQL 17 client.
# pg_dump/pg_restore are used by the admin "Include authentication" backup path
# to snapshot and restore the separate Zitadel identity database. The client
# MAJOR version must be >= the Postgres server's (17). The oven/bun:1.5 base is
# Debian 13 "trixie", whose main repo already ships postgresql-client-17, so we
# install it directly — no PGDG repo needed. If the base ever drops below a
# Debian that ships pg17 in main, add the PGDG apt repo for the right codename.
#
# poppler-utils provides pdftoppm, which renders page one of a PDF so it can be
# thumbnailed. sharp's prebuilt libvips has no PDF support, so this is the only
# way a PDF gets a preview. It is spawned per-thumbnail and exits immediately —
# not a service. Without it, thumbnailing reports "unavailable" and the UI falls
# back to a document icon, so the image still runs correctly if this is dropped.
RUN apt-get update && apt-get install -y bash postgresql-client-17 poppler-utils \
 && rm -rf /var/lib/apt/lists/*

# Create a non-root user (Bun image uses different commands)
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs nextjs

# The standalone output in its monorepo layout under /srv/firstline (apps/web beside the traced
# node_modules), and /app pointing at apps/web, so the app's paths stay what they were:
# /app/server.js, /app/public, /app/.next.
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/public ./apps/web/public
RUN ln -s /srv/firstline/apps/web /app
WORKDIR /app

# The command line (P8-E): the file the server offers at /cli/firstline.mjs (a public route in
# proxy.ts), and `firstline` on PATH running that same file against this container's port. Its
# keys go in /var/lib/firstline-cli (owner-only; a named volume in the compose files keeps them
# across deploys; a new volume copies this folder's owner and mode).
COPY --from=cli --chown=nextjs:nodejs /out/firstline.mjs /srv/firstline/apps/web/public/cli/firstline.mjs
COPY --chmod=755 apps/cli/container/firstline /usr/local/bin/firstline
RUN mkdir -p /var/lib/firstline-cli \
 && chown nextjs:nodejs /var/lib/firstline-cli \
 && chmod 700 /var/lib/firstline-cli

USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# The build's commit, for GET /api/cli/info when the container has no SOURCE_COMMIT. Last, so a
# new commit changes only this layer.
ARG SOURCE_COMMIT=""
ENV FIRSTLINE_BUILD_COMMIT=${SOURCE_COMMIT}

# The build's version number from the nearest release tag, written by scripts/release/version.sh
# (`--build-arg FIRSTLINE_VERSION="$(scripts/release/version.sh)"`). The image has no .git, so
# without it the server falls back to the version stamped in package.json, then to
# 0.0.0-<commit> (apps/web/lib/server-config/serverVersion.ts).
ARG FIRSTLINE_VERSION=""
ENV FIRSTLINE_BUILD_VERSION=${FIRSTLINE_VERSION}

# Start the Next.js application using bun (/app is /srv/firstline/apps/web)
CMD ["bun", "server.js"]
