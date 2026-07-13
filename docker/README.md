# Docker

Local development uses the `docker-compose.yml` at the repo root (Postgres +
pgvector, Redis, MinIO only — client and server run natively via `npm run dev`
for fast reload).

Production `Dockerfile`s for `client` and `server` (and the full
docker-compose stack including Nginx) will be added here in Phase 5
("production optimization" in the roadmap).
