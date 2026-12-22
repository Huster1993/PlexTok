# Stage 1: Build static frontend
FROM node:18-alpine AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: Serve via Nginx with optional runtime config & Plex reverse proxy
FROM nginx:alpine

COPY --from=builder /app/dist /usr/share/nginx/html
COPY docker/nginx.conf.template /etc/nginx/templates/plextok.conf.template
COPY docker/entrypoint.sh /docker-entrypoint-plextok.sh
RUN chmod +x /docker-entrypoint-plextok.sh

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/health || exit 1

ENTRYPOINT ["/docker-entrypoint-plextok.sh"]
CMD ["nginx", "-g", "daemon off;"]
