# Production image for the HFA OS API.
#
# Voice (whisper.cpp/Piper) ships as Windows binaries under server/vendor/
# for local dev on Windows — those won't run in this Linux container.
# voice.service.js checks for the binaries before use and returns 503 on
# /api/voice/* instead of crashing, so the rest of the app is unaffected.
# To enable voice in production, vendor Linux builds of whisper.cpp/Piper
# into server/vendor/ before building this image (same directory layout:
# whisper/bin/.../whisper-server, whisper/models/*.bin, piper/bin/piper/piper,
# piper/voices/*.onnx) and update the exe names in voice.service.js, which
# currently hardcodes the .exe suffix.
FROM node:20-alpine AS deps
WORKDIR /app
COPY server/package*.json ./
RUN npm ci --omit=dev

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY server/package*.json ./
COPY server/src ./src
# automation.controller.js reads the n8n templates from <repo>/docs.
COPY docs/n8n-templates /docs/n8n-templates

EXPOSE 4000
CMD ["node", "src/index.js"]
