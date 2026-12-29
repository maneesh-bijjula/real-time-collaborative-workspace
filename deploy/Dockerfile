# Single-instance, disposable portfolio demo. The root Dockerfile remains the
# multi-service release build with independently managed PostgreSQL and Redis.
FROM node:24-bookworm-slim AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/

FROM manifests AS server-runtime
RUN npm ci --workspace apps/server --omit=dev --no-audit --no-fund

FROM manifests AS build
RUN npm ci --no-audit --no-fund
COPY apps apps
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_DEMO=1
RUN npm run build

FROM node:24-bookworm-slim AS base
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PATH="/usr/lib/postgresql/15/bin:${PATH}"
RUN mkdir -p /etc/postgresql-common && echo 'create_main_cluster = false' > /etc/postgresql-common/createcluster.conf \
    && apt-get update && apt-get install -y --no-install-recommends postgresql-15 redis-server nginx tini curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
USER node
# Ship an empty cluster to keep cold starts short. Runtime access uses a private socket directory.
RUN initdb -D /home/node/pg --no-locale -E UTF8 --auth=trust \
    && pg_ctl -D /home/node/pg -o "-k /tmp -h 127.0.0.1" -w start \
    && createuser -h /tmp workspace && createdb -h /tmp -O workspace workspace \
    && pg_ctl -D /home/node/pg -m fast -w stop

FROM base AS runtime
COPY --from=server-runtime /app/node_modules ./node_modules
COPY --from=build /app/apps/server/package.json ./apps/server/
COPY --from=build /app/apps/server/migrations ./apps/server/migrations
COPY --from=build /app/apps/server/dist ./apps/server/dist
COPY --from=build /app/apps/web/.next/standalone ./web
COPY deploy/start.sh deploy/nginx.conf ./deploy/
EXPOSE 10000
ENTRYPOINT ["tini", "--", "bash", "deploy/start.sh"]
