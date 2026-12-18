# syntax=docker/dockerfile:1.7
# Two images from one file:
#   --target pipeline : runs the data loader/build (Node, non-root, no secrets baked in)
#   --target web      : serves the static site (nginx unprivileged, port 8080, security headers)

# ---------- data pipeline ----------
FROM node:24-alpine AS pipeline
# Apply OS security fixes published since the base image was built, and remove the package
# managers: the pipeline has no dependencies, and npm's own bundled modules carry CVEs.
# hadolint ignore=DL3017
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-* \
 && mkdir -p /data/raw /data/site \
 && chown -R node:node /data
WORKDIR /app
ENV NODE_ENV=production \
    RAW_DIR=/data/raw \
    OUT_FILE=/data/site/players.json
COPY package.json ./
COPY pipeline/fetch.js pipeline/build.js ./pipeline/
USER node
VOLUME ["/data"]
# The API key is passed at run time (-e API_FOOTBALL_KEY / env_file), never at build time.
ENTRYPOINT ["node"]
CMD ["pipeline/build.js"]

# ---------- static site ----------
FROM nginxinc/nginx-unprivileged:1.31-alpine AS web
# Base image runs as uid 101; switch to root only to apply OS security fixes, then drop back.
USER root
# hadolint ignore=DL3017
RUN apk upgrade --no-cache
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY site/ /usr/share/nginx/html/
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
