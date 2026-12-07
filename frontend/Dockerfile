# ---- build: type-check and bundle the SPA ----
FROM node:24-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- runtime: static files on unprivileged nginx (runs as a non-root user, port 8080) ----
FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY --from=build /src/dist /usr/share/nginx/html
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
# Defaults: OpenStreetMap tiles, Almaty. Override with env vars, no rebuild needed.
ENV MAP_PROVIDER=osm \
    MAP_TILE_URL="https://tile.openstreetmap.org/{z}/{x}/{y}.png" \
    MAP_ATTRIBUTION="© OpenStreetMap contributors" \
    MAP_CENTER_LNG=76.9286 \
    MAP_CENTER_LAT=43.2389 \
    MAP_ZOOM=12
EXPOSE 8080
