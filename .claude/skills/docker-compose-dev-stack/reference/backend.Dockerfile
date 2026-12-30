# Two images from one file:
#   dev  - nodemon + devDependencies; docker-compose.yml asks for it by name
#   prod - the default (last) stage; what CI scans and CD publishes
FROM node:26-alpine AS base

# Picks up OS package security patches released after this base image was
# published (e.g. an OpenSSL fix) instead of relying solely on whatever was
# baked in at the time - caught by Trivy image scanning in CI.
RUN apk update && apk upgrade --no-cache

WORKDIR /app

COPY package*.json ./

FROM base AS dev

RUN npm ci

COPY . .
RUN chown -R node:node /app

USER node

EXPOSE 4000

CMD ["npm", "run", "dev"]

FROM base AS prod

# Also keeps the test account from being seeded (see src/db/seed.js).
ENV NODE_ENV=production

RUN npm ci --omit=dev

# Owned by root on purpose: the running process has no reason to change its code.
COPY src ./src

USER node

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO /dev/null "http://127.0.0.1:${PORT:-4000}/api/health" || exit 1

# node directly, not through npm, so SIGTERM reaches the graceful shutdown.
CMD ["node", "src/server.js"]
