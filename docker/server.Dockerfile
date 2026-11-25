# Production image for the HFA OS API. Build context: the repo root.
#
# Voice is Gemini Live over Socket.IO (no local binaries), so nothing
# platform-specific needs vendoring. The repo is an npm workspace with one
# lockfile at the root, so dependencies are installed through it for the
# server workspace only, giving the exact versions used in development.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --omit=dev --workspace=server --include-workspace-root=false

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY server/package.json server/
COPY server/src server/src
COPY server/scripts server/scripts
# automation.controller.js reads the n8n templates from <repo>/docs.
COPY docs/n8n-templates docs/n8n-templates

WORKDIR /app/server
EXPOSE 4000
CMD ["node", "src/index.js"]
