# VPS Resource, Performance, and Production Hardening Architecture

## 1. Empirical Build vs Runtime Resource Measurements

Measured directly on the Linux workspace (`4 vCPU`, `7.5 GiB` RAM + `2.0 GiB` swap):

| Workload Phase | Wall Time | Peak Memory | Notes |
| --- | ---: | ---: | --- |
| **Building `coralcraft-cli` (`cargo build --release --locked`)** | **23–34 min** | **2.25–3.2 GB RSS** | Triggered by `[profile.release] lto = "thin"`, `codegen-units = 1` over the workspace graph |
| **Runtime conversion — Simple/CAD vectors (`01`, `02`, `24`, `33`)** | **42 – 195 ms** | **19.1 – 26.6 MB RSS** | `33_large_2000_vectors.pdf` (2,000 shapes) completed in `88.3 ms` at `24.0 MB` RSS |
| **Runtime conversion — Text / Multipage / Raster / Z-order** | **51 – 454 ms** (cold font lookup up to `7.18 s`) | **19.2 – 29.9 MB RSS** | `34_large_12pages_mixed.pdf` (12 pages) completed in `453.7 ms`; patched 56-PDF Mean MAE `1.93%` |
| **Runtime preflight / rejection (`30`–`32`, `53`–`55`, `38`)** | **8.7 – 173 ms** | **12.7 – 13.1 MB RSS** | Isolated `bwrap` preflight rejects >50 pages (`53`), encrypted/malformed inputs, and unverified alpha-mask bitmaps (`38`) |
| **6-way simultaneous `bwrap` stress test (`maxConcurrent=2`)** | **888 ms total** | **`<= 2` active slots** | All 6 queued jobs (`01`, `04`, `08`, `13`, `34`, `35`) succeeded; `Active jobs: 0`, `/tmp` delta `0`, zero orphan processes |

### Critical VPS Build Rule
- **Never install Rust or compile `coralcraft-cli` on the production Debian VPS.**
- Build the stripped binary off-box via [docker/coralcraft-worker/Dockerfile](file:///home/jaspal/navorika/docker/coralcraft-worker/Dockerfile) (`0001`, `0002`, `0003` patches applied on `b1a563bd09221c15c3491015f0e414a1d9ce9adb`) and deploy only the signed/hashed ELF binary (or container image) to `/opt/navorika/bin/coralcraft-cli`.

## 2. Production Hardening Controls

1. **Dedicated Non-Root Service & Worker Identity (`UID 65532`)**:
   - Create a dedicated unprivileged account on the Debian VPS (`coralworker` / UID `65532` or non-root `navorika` PM2 user).
   - `coralcraft-provider.ts` explicitly rejects UID `0` or EUID `0` fail-closed (`503`) even when Bubblewrap is installed, and optionally binds `NAVORIKA_CORALCRAFT_WORKER_UID=65532`.
2. **Mandatory Sandboxing (`bwrap` + `prlimit`, or hardened `container`)**:
   - Host VPS installs `bubblewrap` and `util-linux` (`prlimit`): executes `--unshare-net --unshare-ipc --unshare-pid --unshare-uts --cap-drop ALL --die-with-parent --new-session --tmpfs /tmp --bind jobDir jobDir --clearenv` wrapping `prlimit --as=... --cpu=... --fsize=... --nproc=32`.
   - Container mode (`docker/coralcraft-worker/Dockerfile`) enforces `USER 65532:65532`, `--memory=512m --memory-swap=512m --pids-limit=32 --network=none --read-only --cap-drop=ALL --security-opt=no-new-privileges`.
3. **Isolated Complex PDF Preflight**:
   - `cdr-writer.ts` performs zero PDF parsing in Node.js; complex PDF inspection (`document.pdfInfo` — encryption/password, `<= 50` pages, `<= 20,000 pt` dimensions) executes strictly inside the isolated `bwrap` + `prlimit` boundary before `document.open`/`document.export`.
   - `conversion-pipeline.ts` runs Poppler `pdfinfo` inside `bwrap` + `prlimit` when available on Linux hosts.
4. **Concurrency, Bounded Queue & Rate Limits**:
   - `job-manager.ts`: `NAVORIKA_CORELDRAW_MAX_CONCURRENT_JOBS=2` (max 4), `NAVORIKA_CORELDRAW_MAX_QUEUE_LENGTH=6`, `NAVORIKA_CORELDRAW_QUEUE_TIMEOUT_MS=15000`, request `AbortSignal` propagation, guaranteed `rm -rf` temp-dir cleanup in `finally`.
   - `convert/route.ts`: Per-IP (`10/min` base; `5/min` native CDR) + global native CDR burst limit (`20/min`) with `429 Retry-After` and `503 Retry-After: 5` on queue overflow/timeout.
5. **Tester Staging Auth & Strict Acceptance Binding**:
   - Public internet requests CANNOT bypass desktop acceptance via `NAVORIKA_NATIVE_CDR_EXPERIMENTAL=true`. Unapproved staging native CDR requires `x-navorika-cdr-tester-token` / `Authorization: Bearer` matching `NAVORIKA_NATIVE_CDR_STAGING_TOKEN` (>= 24 chars, constant-time SHA-256 comparison).
   - Public rollout requires ALL five flags simultaneously:
     - `NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED=true`
     - `NAVORIKA_CORELDRAW_ACCEPTED_ENGINE=coralcraft:b1a563bd09221c15c3491015f0e414a1d9ce9adb:phase2-0001-0003`
     - `NAVORIKA_CORELDRAW_ACCEPTED_BIN_SHA256=<64-hex-sha256-of-coralcraft-cli>`
     - `NAVORIKA_CORALCRAFT_TEXT_MODE=outlines` (`cdr7` only)
     - `NAVORIKA_NATIVE_CDR_PUBLIC=true`
6. **Transparent PNG Alpha-Mask Protection & Outlined Curve Disclosure**:
   - Patch `0003` emits explicit export warning whenever embedded raster images contain `alpha < 255`. By default (`NAVORIKA_CORALCRAFT_ALPHA_BITMAP_POLICY=reject`), native CDR rejects such PDFs (`422`) recommending PDF/SVG fallback instead of risking opaque black boxes.
   - Text stays outlined (`textAs: "outlines"`) and headers/UI disclose that text is editable as curves rather than live text.
