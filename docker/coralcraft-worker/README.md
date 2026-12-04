# CoralCraft Isolated Worker Container

Pinned source: `https://github.com/yupoet/coralcraft` @ `b1a563bd09221c15c3491015f0e414a1d9ce9adb` (MIT OR Apache-2.0)

## Build policy

- Build only on CI runners or an isolated build machine (release ThinLTO linking peaks at ~2.25 GB RSS / ~4.7 GB total RAM+swap across the full dependency graph).
- Never install Rust or compile CoralCraft directly on the Navorika production VPS.
- Extract the compiled `coralcraft-cli` binary or push the runtime image to a private registry.

## Runtime hardening flags

```bash
docker run --rm \
  --network=none \
  --read-only \
  --cap-drop=ALL \
  --security-opt=no-new-privileges \
  --memory=512m \
  --cpus=1.0 \
  --pids-limit=32 \
  --user 65532:65532 \
  -v "$JOB_DIR:$JOB_DIR:rw" \
  -w "$JOB_DIR" \
  navorika/coralcraft-worker:b1a563b \
  run -c document.open -p "{\"path\":\"$JOB_DIR/input.pdf\",\"textAs\":\"outlines\"}" \
      -c document.export -p "{\"path\":\"$JOB_DIR/output.cdr\",\"cdrVersion\":\"cdr7\"}"
```
