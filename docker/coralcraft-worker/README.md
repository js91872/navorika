# CoralCraft Isolated Worker Service Container

Pinned source: `https://github.com/yupoet/coralcraft` @ `b1a563bd09221c15c3491015f0e414a1d9ce9adb` (`MIT OR Apache-2.0`), built with patches `0001`–`0004` from [patches/coralcraft/](../../patches/coralcraft/README.md).

## Architecture Overview

Navorika's production Debian 12 VPS runs `/var/www/navorika` under root-owned PM2 (`navorika`, ID `19`, port `3100`). To isolate untrusted PDF processing without migrating PM2 away from root or exposing Docker control:

- `coralcraft-worker` runs independently under Docker as dedicated non-root user `65532:65532` (`coralworker`).
- Communication happens **strictly** over a local Unix domain socket (`/run/navorika-coralcraft/coralcraft.sock` -> `/run/worker/coralcraft.sock`), authenticated via `X-Worker-Token`.
- Navorika PM2 has **no** Docker socket mount, **no** local `coralcraft-cli` binary execution, and **no** local PDF parsing for native CDR jobs.
- Container hardening enforces `network_mode: none`, `read_only: true`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`, `mem_limit: 512m`, `memswap_limit: 512m`, `cpus: 1.0`, `pids_limit: 32`, and `/tmp` `tmpfs` (`noexec,nosuid,nodev`).
- Worker `/health` and startup directly verify kernel posture (`/proc/self/status` `NoNewPrivs=1` & `CapEff=0`, finite cgroup memory/pids limits, `ST_RDONLY` rootfs, `uid=65532`) plus the exact `coralcraft-cli` binary SHA-256.

## Build Policy (Off-Box Only — Never Build Rust on VPS)

Built automatically by [.github/workflows/coralcraft-worker-image.yml](../../.github/workflows/coralcraft-worker-image.yml) or an off-box CI builder:

```bash
docker build -f docker/coralcraft-worker/Dockerfile -t navorika/coralcraft-worker:b1a563b-p3 .
docker save navorika/coralcraft-worker:b1a563b-p3 | gzip -c > navorika-coralcraft-worker-b1a563b-p3.tar.gz
sha256sum navorika-coralcraft-worker-b1a563b-p3.tar.gz > navorika-coralcraft-worker-b1a563b-p3.tar.gz.sha256
```

Run worker unit/protocol tests locally:

```bash
python3 -m unittest -v docker/coralcraft-worker/test_worker_server.py
```
