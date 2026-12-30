# Two images from one file:
#   dev  - Vite dev server with hot reload; docker-compose.yml asks for it by name
#   prod - the default (last) stage: static files behind nginx; what CI scans and
#          CD publishes
FROM node:26-alpine AS base

# Picks up OS package security patches released after this base image was
# published (e.g. an OpenSSL fix) instead of relying solely on whatever was
# baked in at the time - caught by Trivy image scanning in CI.
RUN apk update && apk upgrade --no-cache

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

FROM base AS dev

RUN chown -R node:node /app

USER node

EXPOSE 5173

CMD ["npm", "run", "dev"]

FROM base AS build

RUN npm run build

FROM nginxinc/nginx-unprivileged:1.31-alpine AS prod

USER root
RUN apk update && apk upgrade --no-cache
USER nginx

# Where /api requests go, as scheme://host:port without a path.
ENV API_PROXY_TARGET=http://backend:4000
# The image's entrypoint puts the container's own DNS server into
# NGINX_LOCAL_RESOLVERS, then fills in the template - only these two variables,
# so nginx's own $variables are left alone.
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
ENV NGINX_ENVSUBST_FILTER="^(API_PROXY_TARGET|NGINX_LOCAL_RESOLVERS)$"

COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO /dev/null http://127.0.0.1:8080/ || exit 1
