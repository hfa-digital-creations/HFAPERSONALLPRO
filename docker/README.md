# Docker

Local development uses the `docker-compose.yml` at the repo root (Postgres +
pgvector, Redis, MinIO, n8n only — client and server run natively via
`npm run dev` for fast reload).

`server.Dockerfile` and `client.Dockerfile` here build the production
images used by `deployment/docker-compose.prod.yml` — see that file and
`deployment/README.md` for how they fit together, and `nginx/nginx.conf`
for the reverse proxy rules baked into the client image.

**Voice doesn't work in the production image as-is.** `server/vendor/`
holds Windows `.exe` binaries (whisper.cpp, Piper) for local dev — a Linux
container can't run those. `voice.service.js` checks for the binaries
before use and returns 503 on `/api/voice/*` instead of crashing, so this
only disables voice, not the rest of the app. To enable it in production,
vendor Linux builds into `server/vendor/` before building the image and
drop the `.exe` suffix in `voice.service.js`.
