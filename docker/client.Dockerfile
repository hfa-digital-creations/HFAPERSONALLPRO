# Builds the React client and serves it via nginx, which also reverse-proxies
# /api and /socket.io to the server container — one edge container for the
# whole app. See nginx/nginx.conf for the proxy rules.
FROM node:20-alpine AS build
WORKDIR /app
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
# Baked in at build time — VITE_* vars are inlined into the static bundle.
# Override both with your real public origin at build time, e.g.:
#   docker build --build-arg VITE_API_URL=https://os.example.com/api \
#                --build-arg VITE_SOCKET_URL=https://os.example.com ...
ARG VITE_API_URL=/api
ARG VITE_SOCKET_URL=http://localhost
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_SOCKET_URL=$VITE_SOCKET_URL
RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
