# CoralCraft Isolated Worker Container

Pinned source: `https://github.com/yupoet/coralcraft` @ `b1a563bd09221c15c3491015f0e414a1d9ce9adb` (MIT OR Apache-2.0), built with the Phase 2 patch series in `patches/coralcraft/`.

## Build policy

- Build from the **repository root** so `patches/coralcraft/*.patch` and upstream license notices are included in the Docker build context:
  ```bash
  docker build -f docker/coralcraft-worker/Dockerfile -t navorika/coralcraft-worker:b1a563b-p2 .
  ```
- Build only on CI runners or an isolated build machine (release ThinLTO linking peaks at ~3.2 GB RSS across the full dependency graph).
- Never install Rust or compile CoralCraft directly on the Navorika production VPS.
- Upstream license notices (`UPSTREAM_LICENSE-MIT`, `UPSTREAM_LICENSE-APACHE`, `UPSTREAM_NOTICE`) are packaged at `/usr/share/doc/coralcraft-cli/`.

## Runtime hardening flags

Navorika's Node worker (`coralcraft-provider.ts`) enforces mandatory sandbox isolation and refuses unsandboxed execution (`NAVORIKA_CORALCRAFT_SANDBOX=bwrap` with `/usr/bin/bwrap` + `/usr/bin/prlimit`, or `NAVORIKA_CORALCRAFT_SANDBOX=container` + `NAVORIKA_CORALCRAFT_CONTAINERIZED=true` inside an already hardened container). Parameters and optional PDF passwords are piped exclusively via `stdin` (`run --commands -`), never exposed on `argv`:

```bash
docker run --rm -i \
  --network=none \
  --read-only \
  --cap-drop=ALL \
  --security-opt=no-new-privileges \
  --memory=512m \
  --cpus=1.0 \
  --pids-limit=32 \
  --user 65532:65532 \
  -e NAVORIKA_CORALCRAFT_SANDBOX=container \
  -e NAVORIKA_CORALCRAFT_CONTAINERIZED=true \
  -v "$JOB_DIR:$JOB_DIR:rw" \
  -w "$JOB_DIR" \
  navorika/coralcraft-worker:b1a563b-p2 \
  run --commands - <<JSON
[{"command":"document.open","params":{"path":"$JOB_DIR/input.pdf","textAs":"outlines","maxPages":50}},{"command":"document.export","params":{"path":"$JOB_DIR/output.cdr","cdrVersion":"cdr7"}}]
JSON
```
