FROM node:22.18.0-bookworm-slim AS dependencies
WORKDIR /app
# The bundled Corepack expects pnpm.cjs; pnpm 12 ships its entry point as pnpm.mjs.
RUN npm install --global --no-fund --no-audit pnpm@12.23.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM dependencies AS build
WORKDIR /app
COPY . .
ARG NEXT_PUBLIC_SITE_URL=https://nitisara.in
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
ENV PROJECT_SLUG=nitisara
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM node:22.18.0-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install --global --no-fund --no-audit pnpm@12.23.0
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3000
CMD ["pnpm", "start", "--hostname", "127.0.0.1", "--port", "3000"]
