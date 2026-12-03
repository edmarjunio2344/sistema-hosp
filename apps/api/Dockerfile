FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/extension/package.json ./apps/extension/
RUN npm install --ignore-scripts
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api
COPY apps/extension ./apps/extension
RUN npm --workspace=@rdt/shared run build && npm --workspace=@rdt/api run build && npm --workspace=@rdt/extension run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared ./packages/shared
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/migrations ./apps/api/migrations
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/extension/dist ./apps/extension/dist
EXPOSE 3333
CMD ["node", "apps/api/dist/main.js"]
