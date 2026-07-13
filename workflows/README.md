# Workflows

n8n itself runs via the root `docker-compose.yml` (see the `n8n` service) —
`npm run db:up` starts it at http://localhost:5678. Workflows are built
visually in its editor and stored in n8n's own database (a Docker volume),
not as files in this repo.

This folder is where exported workflow JSON (`n8n export:workflow`) would
live if/when workflows are checked into version control instead of only
living in the running n8n instance — e.g. the "client pays → invoice →
receipt → email → WhatsApp → CRM → finance → dashboard" automation chain
described in the project proposal. Nothing exported yet.
