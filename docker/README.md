# Docker

Local development uses the `docker-compose.yml` at the repo root (Postgres +
pgvector, Redis, MinIO, n8n only — client and server run natively via
`npm run dev` for fast reload).

`server.Dockerfile` and `client.Dockerfile` here build the production
images used by `deployment/docker-compose.prod.yml` — see that file and
`deployment/README.md` for how they fit together, and `nginx/nginx.conf`
for the reverse proxy rules baked into the client image.

**Voice works the same in production as in dev** — it's Gemini Live API
over Socket.IO (`server/src/ai-engine/liveVoice.service.js`), not a local
binary, so there's nothing platform-specific to vendor into the image.
Just make sure `GEMINI_API_KEY` is set in the production environment.
