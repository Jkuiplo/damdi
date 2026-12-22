# ---- build: type-check and bundle the SPA ----
FROM node:24-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- runtime: static files on unprivileged nginx (runs as a non-root user, port 8080) ----
FROM nginxinc/nginx-unprivileged:1.29-alpine
# Security fixes released after the base image was built (the ECR scan / CI gate checks this).
USER root
RUN apk upgrade --no-cache
USER 101
COPY --from=build /src/dist /usr/share/nginx/html
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
# Defaults: OpenStreetMap tiles, Astana. Override with env vars, no rebuild needed.
ENV SUPPORTED_LANGUAGES=ru,kk,en \
    DEFAULT_LANGUAGE=ru \
    MAP_PROVIDER=osm \
    MAP_TILE_URL="https://tile.openstreetmap.org/{z}/{x}/{y}.png" \
    MAP_ATTRIBUTION="© OpenStreetMap contributors" \
    MAP_CENTER_LNG=71.4300 \
    MAP_CENTER_LAT=51.1450 \
    MAP_ZOOM=12 \
    CITY_NAME=Astana \
    MAX_DELIVERY_KM=15 \
    PLATFORM_TIMEZONE=Asia/Almaty
EXPOSE 8080
