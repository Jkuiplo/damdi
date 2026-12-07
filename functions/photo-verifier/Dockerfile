# ---- build: compile TypeScript ----
FROM node:24-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY src src
COPY test test
RUN npx tsc -p tsconfig.json

# ---- runtime: production dependencies + compiled JS, non-root ----
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /src/dist/src ./dist
# the official image ships an unprivileged "node" user
USER node
EXPOSE 8090
CMD ["node", "dist/local-server.js"]
