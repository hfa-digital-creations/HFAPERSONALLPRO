# Nginx

`nginx.conf` here is baked into `docker/client.Dockerfile`'s final image —
it serves the built React SPA (with client-side routing fallback to
`index.html`) and reverse-proxies `/api` and `/socket.io` to the `server`
container by its compose service name. See `deployment/README.md` for how
the whole stack fits together, including the TLS caveat (this config is
plain HTTP — put a TLS-terminating proxy in front of it for a real deploy).
