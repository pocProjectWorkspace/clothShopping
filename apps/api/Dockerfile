# syntax=docker/dockerfile:1.7
# Build from the repository root: docker build -f apps/api/Dockerfile .
ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS manifests
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN npm install -g pnpm@10.27.0
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/admin/package.json apps/admin/
# Not built here, but a frozen lockfile needs every workspace manifest present.
COPY apps/mobile/package.json apps/mobile/
COPY packages/catalog/package.json packages/catalog/
COPY packages/ui/package.json packages/ui/

# Every dependency of the API and the shared package it builds from.
FROM manifests AS build
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter api...
COPY packages/catalog packages/catalog
COPY apps/api apps/api
RUN pnpm --filter @kapda/catalog build && pnpm --filter api build

# Production dependencies only, resolved from the same lockfile.
FROM manifests AS prod-deps
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter api...

FROM ${NODE_IMAGE} AS runtime
# The runtime never runs npm; dropping the bundled CLI removes its dependency tree from the image
# (and from the Trivy scan). node, corepack and the app's own node_modules stay.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=prod-deps /repo/node_modules node_modules
COPY --from=prod-deps /repo/apps/api/node_modules apps/api/node_modules
COPY --from=build /repo/packages/catalog/package.json packages/catalog/package.json
COPY --from=build /repo/packages/catalog/dist packages/catalog/dist
COPY --from=build /repo/apps/api/dist apps/api/dist
COPY apps/api/package.json apps/api/package.json
# Migrations ship with the image: `node dist/db/migrate.js` applies them (scripts/deploy).
COPY apps/api/drizzle apps/api/drizzle
WORKDIR /repo/apps/api
USER node
EXPOSE 4000
CMD ["node", "dist/main.js"]
