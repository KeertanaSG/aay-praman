FROM node:22-slim AS build
WORKDIR /app
# better-sqlite3 compiles a native module when no prebuilt binary matches this Node version.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# Same base image, so the compiled module matches at runtime.
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/client/dist ./client/dist
COPY server ./server
COPY shared ./shared
EXPOSE 3001
CMD ["node_modules/.bin/tsx", "server/src/index.ts"]
