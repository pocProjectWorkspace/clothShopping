# syntax=docker/dockerfile:1.7
# Build from the repository root: docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_... .
# NEXT_PUBLIC_* values are compiled into the bundle, so one image serves one market and one API.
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

FROM manifests AS build
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter web...
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_SENTRY_DSN
ARG NEXT_PUBLIC_MARKET
ARG NEXT_PUBLIC_CDN_HOST
ARG NEXT_PUBLIC_SITE_URL_IN
ARG NEXT_PUBLIC_SITE_URL_AE
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    NEXT_PUBLIC_MARKET=$NEXT_PUBLIC_MARKET \
    NEXT_PUBLIC_CDN_HOST=$NEXT_PUBLIC_CDN_HOST \
    NEXT_PUBLIC_SITE_URL_IN=$NEXT_PUBLIC_SITE_URL_IN \
    NEXT_PUBLIC_SITE_URL_AE=$NEXT_PUBLIC_SITE_URL_AE \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_OUTPUT_STANDALONE=1
COPY packages/catalog packages/catalog
COPY packages/ui packages/ui
COPY apps/web apps/web
RUN pnpm --filter @kapda/catalog build && pnpm --filter @kapda/ui build && pnpm --filter web build

# The standalone output carries only the files the server traces, plus the static assets.
FROM ${NODE_IMAGE} AS runtime
# The runtime never runs npm; dropping the bundled CLI removes its dependency tree from the image
# (and from the Trivy scan). node, corepack and the app's own node_modules stay.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
