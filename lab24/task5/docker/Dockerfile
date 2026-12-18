FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app \
  && mkdir -p /app/uploads && chown -R app:app /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY lib ./lib
COPY task5/src ./task5/src
COPY task5/scripts ./task5/scripts
COPY task5/migrations ./task5/migrations
COPY task5/docs ./task5/docs
USER app
EXPOSE 3005 3011
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s CMD wget -qO- http://127.0.0.1:3005/health || exit 1
CMD ["node", "task5/src/server.js"]
