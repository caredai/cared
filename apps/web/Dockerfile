FROM alpine:latest AS base
RUN apk add --no-cache nodejs npm && npm install -g pnpm@12.11.2
WORKDIR /src

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY libs/proto/package.json ./libs/proto/
COPY libs/ui/package.json ./libs/ui/
COPY apps/web/package.json ./apps/web/

RUN pnpm install --filter @cared/web... --frozen-lockfile

COPY libs/proto ./libs/proto
COPY libs/ui ./libs/ui
COPY apps/web ./apps/web

ARG VITE_CARED_API_URL=http://localhost:8180
ENV VITE_CARED_API_URL=$VITE_CARED_API_URL

RUN pnpm --filter @cared/web run build

WORKDIR /src/apps/web
EXPOSE 3000
CMD ["node", "node_modules/vite/bin/vite.js", "preview", "--host", "0.0.0.0", "--port", "3000"]
