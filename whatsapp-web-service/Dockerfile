# Debian-based (not Alpine) — Alpine's musl libc has a long history of
# subtle Chromium crashes that Debian's glibc doesn't hit; this is the
# generally-recommended base for whatsapp-web.js/Puppeteer in Docker.
FROM node:20-bookworm-slim

# Chromium itself, plus the shared libs Puppeteer's bundled Chromium
# needs that a slim base doesn't ship (fonts, NSS, ATK, etc.). Installing
# the distro's chromium package and pointing Puppeteer at it (via
# PUPPETEER_EXECUTABLE_PATH, set below) avoids downloading a second copy
# of Chromium during npm install.
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    fonts-liberation \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libcups2 \
    libdrm2 \
    libgbm1 \
    libgtk-3-0 \
    libnspr4 \
    libnss3 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxkbcommon0 \
    libxrandr2 \
    xdg-utils \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY src ./src

# LocalAuth session data lives here — mounted as a volume in
# docker-compose.yml so reconnecting after a container restart doesn't
# require re-scanning a QR code.
ENV SESSION_DATA_PATH=/app/sessions
VOLUME ["/app/sessions"]

EXPOSE 3100
CMD ["node", "src/index.js"]
