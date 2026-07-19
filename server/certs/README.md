# Local dev TLS certificate

Not committed (gitignored) — generate once per machine:

```bash
cd server
mkdir -p certs
cat > /tmp/openssl-san.cnf <<'EOF'
[req]
distinguished_name = req_distinguished_name
x509_extensions = v3_req
prompt = no

[req_distinguished_name]
CN = HFA OS Local Dev

[v3_req]
keyUsage = keyEncipherment, dataEncipherment, digitalSignature
extendedKeyUsage = serverAuth
subjectAltName = @alt_names

[alt_names]
DNS.1 = localhost
DNS.2 = automation.localhost
IP.1 = 127.0.0.1
EOF
openssl req -x509 -nodes -newkey rsa:2048 -keyout certs/localhost-key.pem -out certs/localhost-cert.pem -days 3650 -config /tmp/openssl-san.cnf
rm /tmp/openssl-san.cnf
```

Self-signed, not mkcert — the browser will show a one-time "not private"
warning the first time you visit `https://localhost:4000` or
`https://automation.localhost:4000`; click through it once (Advanced →
Proceed). This is required for the embedded n8n editor on the
Automation page to work at all (n8n refuses to log in over plain HTTP
except on the bare hostname "localhost", and even then its own session
cookie can't survive a cross-site iframe embed without
`SameSite=None; Secure`, which needs HTTPS).

The server falls back to plain HTTP automatically if this cert doesn't
exist — everything except the embedded n8n editor still works.
