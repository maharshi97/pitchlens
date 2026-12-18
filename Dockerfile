# syntax=docker/dockerfile:1.7
# Two images from one file:
#   --target pipeline : runs the data loader/build (Node, non-root, no secrets baked in)
#   --target web      : serves the static site (nginx unprivileged, port 8080, security headers)

# ---------- data pipeline ----------
FROM node:25-alpine AS pipeline
WORKDIR /app
ENV NODE_ENV=production \
    RAW_DIR=/data/raw \
    OUT_FILE=/data/site/players.json
COPY package.json ./
COPY pipeline/fetch.js pipeline/build.js ./pipeline/
RUN mkdir -p /data/raw /data/site && chown -R node:node /data
USER node
VOLUME ["/data"]
# The API key is passed at run time (-e API_FOOTBALL_KEY / env_file), never at build time.
ENTRYPOINT ["node"]
CMD ["pipeline/build.js"]

# ---------- static site ----------
FROM nginxinc/nginx-unprivileged:1.27-alpine AS web
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY site/ /usr/share/nginx/html/
# nginx-unprivileged already runs as uid 101; stated explicitly so scanners and readers can see it.
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
