# Deployment

`docker-compose.prod.yml` is the full production stack: Postgres+pgvector,
Redis, MinIO, n8n, the built server, and an nginx container serving the
built client + reverse-proxying `/api` and `/socket.io` to the server. Only
nginx is exposed to the host — everything else talks over the compose
network.

## Deploy

```bash
# From the repo root, on the target machine:
cp .env.example .env   # fill in real secrets — DB_PASSWORD, JWT_*, MINIO_*, N8N_PASSWORD
docker compose -f deployment/docker-compose.prod.yml --env-file .env up -d --build

# First run only:
docker compose -f deployment/docker-compose.prod.yml exec server node src/db/migrate.js
docker compose -f deployment/docker-compose.prod.yml exec server node src/db/seed.js
```

Set `PUBLIC_URL` in `.env` to your real domain (e.g. `https://os.example.com`)
before building — it's baked into the client bundle at build time
(`VITE_API_URL`/`VITE_SOCKET_URL`) and used as `CLIENT_URL` for CORS on the
server. Rebuilding is required if it changes later.

## Not done here

- **TLS**: nginx in this stack is plain HTTP on port 80. Put a real
  TLS-terminating proxy (Caddy, or nginx + certbot) in front of it, or swap
  `${HTTP_PORT}` and add a cert volume to `nginx.conf` directly.
- **Backups**: `backups/` is reserved for a `pg_dump` cron job — not
  scripted yet.
- **Zero-downtime deploy / VPS provisioning**: this is a single `docker
  compose up -d --build`, not a rolling deploy. Fine for a single-VPS setup
  at this project's current scale; revisit if that changes.
- **Voice in production**: see `docker/README.md` — the vendored
  whisper.cpp/Piper binaries are Windows-only.
