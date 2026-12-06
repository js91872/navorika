# VPS Resource, Architecture, Deployment & Rollback Operations Guide

## 1. Debian 12 VPS Topology (Actual Production Constraints)

- **Navorika app**: `/var/www/navorika`, PM2 name `navorika`, PM2 ID `19`, port `3100`, running under existing **root-owned PM2** alongside `PunjabSchemes` and `GlobalTractorGuide` (`RapidFileConverter` runs in separate Docker services).
- **CoralCraft worker**: Independent non-root Docker Compose service ([docker-compose.yml](file:///home/jaspal/navorika/docker/coralcraft-worker/docker-compose.yml)), **UID/GID `65532:65532`**, private local Unix domain socket at `/run/navorika-coralcraft/coralcraft.sock`, **zero TCP ports**, **`network_mode: none`**, **no Docker socket** accessible from Navorika PM2.
- **Host specs**: Debian 12, 2 vCPU, 8 GiB RAM, Nginx reverse proxy.
- **Never install Rust or compile `coralcraft-cli` on the production VPS** (~3.2 GB RSS, 20–34 min thinLTO link). Ship only the CI-built immutable Docker image / checksum.

## 2. Empirical Measurements

| Workload Phase | Wall Time | Resource Footprint | Notes |
| --- | ---: | ---: | --- |
| **Off-box `coralcraft-cli` build (`--release --locked`)** | **20–34 min** | **2.25–3.2 GB RSS** | Must run in CI ([coralcraft-worker-image.yml](file:///home/jaspal/navorika/.github/workflows/coralcraft-worker-image.yml)) |
| **Runtime conversion (`01`–`56`, 56-PDF patched corpus)** | **51 – 454 ms** | **19 – 30 MB RSS** | Mean MAE `1.93%` (`libcdr` oracle), Median `0.76%` |
| **6-way simultaneous `withCorelJob` (`maxConcurrent=2`)** | **888 ms total** | **`<= 2` active slots** | Clean `/tmp` removal (`Active jobs: 0`, zero orphans) |

## 3. Production Security & Acceptance Invariants

- **PM2 Root Compatibility**: Root PM2 submits conversions ONLY over the local Unix domain socket with `X-Worker-Token`. Navorika never invokes `coralcraft-cli` or `pdf-lib` on untrusted native-CDR PDFs.
- **Kernel Isolation Verification**: Worker `/health` measures kernel `/proc/self/status` (`NoNewPrivs=1`, `CapEff=0`), finite cgroup memory (`<= 2 GiB`) and PID (`<= 512`) limits, read-only rootfs (`ST_RDONLY`), and `uid == 65532`. Uncapped containers fail `/health` with `503`.
- **Mandatory Acceptance Binding (`cdr-writer.ts`)**: Public native `.cdr` remains **disabled (`cdrWrite: false`)** unless **all** of these hold:
  - `NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED=true`
  - `NAVORIKA_NATIVE_CDR_PROVIDER=coralcraft`
  - `NAVORIKA_CORELDRAW_ACCEPTED_ENGINE=coralcraft:b1a563bd09221c15c3491015f0e414a1d9ce9adb:phase2-0001-0003`
  - `NAVORIKA_CORELDRAW_ACCEPTED_BIN_SHA256=<exact-64-hex-sha256>` (required — missing/mismatched SHA-256 blocks public!)
  - `NAVORIKA_CORALCRAFT_TEXT_MODE=outlines`, `cdrVersion=cdr7`, `alphaBitmapPolicy=reject`, live worker `/health` passing, AND `NAVORIKA_NATIVE_CDR_PUBLIC=true`.
- **Staging Auth Isolation**: Anonymous URL params (e.g., `?cdrStaging=1` or `?token=...`) NEVER authorize conversions. Only header secret matching `NAVORIKA_NATIVE_CDR_STAGING_TOKEN` (`>= 24` chars) unlocks staging.

## 4. Exact Production VPS Commands

### A. Off-Box Image Packaging & Debian VPS Installation
```bash
# On CI/build host (verified SHA-256 tarball from CI artifact or registry digest):
sha256sum -c navorika-coralcraft-worker-<sha>.tar.gz.sha256
docker load < navorika-coralcraft-worker-<sha>.tar.gz

# Inspect immutable image ID / RepoDigest and coralcraft-cli binary SHA-256:
docker image inspect navorika-coralcraft-worker:b1a563b-p2-<sha> --format '{{.Id}}'
docker run --rm --entrypoint cat navorika-coralcraft-worker:b1a563b-p2-<sha> /usr/share/doc/coralcraft-cli/coralcraft-cli.sha256
```

### B. Private Socket & Secret Setup on Debian 12 VPS
```bash
sudo install -d -o 65532 -g 65532 -m 0750 /run/navorika-coralcraft
sudo install -d -o root -g root -m 0750 /etc/navorika
umask 027 && openssl rand -hex 32 | sudo tee /etc/navorika/coralcraft-worker.token >/dev/null
sudo chown 65532:65532 /etc/navorika/coralcraft-worker.token
sudo chmod 0400 /etc/navorika/coralcraft-worker.token
# Note: root-owned PM2 (navorika ID 19) can read 0400/0750 without loosening permissions to other users.
```

### C. Worker Service Lifecycle (Startup, Health Check, Restart, Shutdown)
```bash
cd /var/www/navorika/docker/coralcraft-worker
export CORALCRAFT_WORKER_IMAGE="navorika-coralcraft-worker:b1a563b-p2-<sha>"

# Startup:
docker compose up -d coralcraft-worker

# Worker health check (authenticates via X-Worker-Token over private Unix socket):
docker exec navorika-coralcraft-worker /usr/bin/python3 -I /usr/local/lib/coralcraft-worker/healthcheck.py || \
  docker compose exec coralcraft-worker /usr/bin/python3 -I /usr/local/lib/coralcraft-worker/healthcheck.py

# Host-side authenticated Unix-socket health probe:
sudo curl --unix-socket /run/navorika-coralcraft/coralcraft.sock \
  -H "X-Worker-Token: $(sudo cat /etc/navorika/coralcraft-worker.token)" \
  -fsS http://localhost/health | jq .

# Restart / Shutdown:
docker compose restart coralcraft-worker
docker compose down
```

### D. Deploy Navorika Application Safely (`scripts/deploy-vps.sh`, Native CDR Off)
```bash
cd /var/www/navorika
git fetch origin main
TARGET=$(git rev-parse origin/main)
git show "$TARGET:scripts/deploy-vps.sh" > /tmp/deploy-vps.reviewed.sh
chmod +x /tmp/deploy-vps.reviewed.sh
NAVORIKA_SEO_POLICY=consolidated bash /tmp/deploy-vps.reviewed.sh "$TARGET"
rm -f /tmp/deploy-vps.reviewed.sh
```

### E. Authenticated Staging Testing (Public Native CDR Disabled)
Add to `/var/www/navorika/.env.production.local`:
```env
NAVORIKA_SEO_POLICY=consolidated
NAVORIKA_NATIVE_CDR_PROVIDER=coralcraft
NAVORIKA_CORALCRAFT_SOCKET_PATH=/run/navorika-coralcraft/coralcraft.sock
NAVORIKA_CORALCRAFT_WORKER_TOKEN_FILE=/etc/navorika/coralcraft-worker.token
NAVORIKA_CORALCRAFT_TEXT_MODE=outlines
NAVORIKA_CORALCRAFT_ALPHA_BITMAP_POLICY=reject
NAVORIKA_NATIVE_CDR_EXPERIMENTAL=true
NAVORIKA_NATIVE_CDR_ENABLED=true
NAVORIKA_NATIVE_CDR_STAGING_TOKEN=<separate-32+-char-random-staging-secret>
NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED=false
NAVORIKA_NATIVE_CDR_PUBLIC=false
```
```bash
pm2 restart 19 --update-env
# Verify anonymous public visitors STILL see cdrWrite=false & 403 on output=cdr:
curl -fsS http://127.0.0.1:3100/api/coreldraw/capabilities | grep -q '"cdrWrite":false'
# Test authenticated staging conversion:
STAGING_TOK="<staging-secret>"
curl -fsS -H "x-navorika-cdr-tester-token: $STAGING_TOK" \
  -F "kind=pdf-to-corel" -F "inputFormat=pdf" -F "output=cdr" -F "file=@sample.pdf" \
  http://127.0.0.1:3100/api/coreldraw/convert -o /tmp/staging-out.cdr
```

### F. Public Enablement (ONLY After Windows CorelDRAW Desktop Acceptance Passes)
```env
# Update /var/www/navorika/.env.production.local (keep NAVORIKA_SEO_POLICY=consolidated):
NAVORIKA_NATIVE_CDR_EXPERIMENTAL=false
NAVORIKA_NATIVE_CDR_ENABLED=false
NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED=true
NAVORIKA_CORELDRAW_ACCEPTED_ENGINE=coralcraft:b1a563bd09221c15c3491015f0e414a1d9ce9adb:phase2-0001-0003
NAVORIKA_CORELDRAW_ACCEPTED_BIN_SHA256=<64-hex-sha256-from-coralcraft-cli.sha256>
NAVORIKA_NATIVE_CDR_PUBLIC=true
```
```bash
pm2 restart 19 --update-env
curl -fsS http://127.0.0.1:3100/api/coreldraw/capabilities | grep -q '"cdrWrite":true'
```

### G. Emergency Disablement (Kill All Native CDR Flags, Preserve PM2 Env & SEO)
```bash
# Overwrite ALL THREE flags explicitly in .env.production.local AND PM2 env (prevents stale inheritance):
sed -i '/^NAVORIKA_NATIVE_CDR_PUBLIC=/d;/^NAVORIKA_NATIVE_CDR_EXPERIMENTAL=/d;/^NAVORIKA_NATIVE_CDR_ENABLED=/d' /var/www/navorika/.env.production.local
printf 'NAVORIKA_NATIVE_CDR_PUBLIC=false\nNAVORIKA_NATIVE_CDR_EXPERIMENTAL=false\nNAVORIKA_NATIVE_CDR_ENABLED=false\n' >> /var/www/navorika/.env.production.local

NAVORIKA_NATIVE_CDR_PUBLIC=false \
NAVORIKA_NATIVE_CDR_EXPERIMENTAL=false \
NAVORIKA_NATIVE_CDR_ENABLED=false \
pm2 restart 19 --update-env
pm2 save

# Optional: also stop worker container immediately without impacting PDF/SVG/EPS fallback:
cd /var/www/navorika/docker/coralcraft-worker && docker compose down
curl -fsS http://127.0.0.1:3100/api/coreldraw/capabilities | grep -q '"cdrWrite":false'
```

### H. Worker-Only Rollback (Zero Navorika Rebuild, Consolidated SEO Untouched)
```bash
cd /var/www/navorika/docker/coralcraft-worker
docker compose down
export CORALCRAFT_WORKER_IMAGE="<previous-verified-image@sha256:...>"
docker compose up -d coralcraft-worker
docker compose exec coralcraft-worker /usr/bin/python3 -I /usr/local/lib/coralcraft-worker/healthcheck.py
```

### I. Full Application Rollback (Restores `.env*`, Code, `.next`, `node_modules`, & Consolidated SEO)
```bash
APP=/var/www/navorika
BACKUP=$(ls -td /var/backups/navorika/release.* | head -n1)
PREV=$(cat "$BACKUP/previous-commit")
PREV_POLICY=$(cat "$BACKUP/previous-seo-policy" 2>/dev/null || echo consolidated)
[ "$PREV_POLICY" = "__UNSET__" ] || [ -z "$PREV_POLICY" ] && PREV_POLICY=consolidated

pm2 stop 19
rm -rf "$APP/.next" "$APP/node_modules"
mv "$BACKUP/.next" "$APP/.next"
mv "$BACKUP/node_modules" "$APP/node_modules"
for ENVFILE in .env .env.local .env.production .env.production.local; do
  if [ -f "$BACKUP/env/$ENVFILE" ]; then
    install -m 600 "$BACKUP/env/$ENVFILE" "$APP/$ENVFILE"
  else
    rm -f "$APP/$ENVFILE"
  fi
done
git -C "$APP" checkout -B main "$PREV"
NAVORIKA_SEO_POLICY="$PREV_POLICY" pm2 restart 19 --update-env
pm2 save
```
