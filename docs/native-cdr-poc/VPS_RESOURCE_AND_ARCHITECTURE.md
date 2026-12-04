# VPS Resource, Performance, and Sandboxed Architecture Analysis

## 1. Empirical Build vs Runtime Resource Measurements

Measured directly on the Linux workspace (`4 vCPU`, `7.5 GiB` RAM + `2.0 GiB` swap):

| Workload Phase | Wall Time | Peak Memory | Notes |
| --- | ---: | ---: | --- |
| **Building `coralcraft-cli` (`cargo build --release`)** | **34m 07s** | **2.25 GB RSS (`rustc`) / ~4.7 GB total RAM+swap** | Triggered by `[profile.release] lto = "thin"`, `codegen-units = 1` over the full workspace dependency graph |
| **Runtime conversion — Simple/CAD vectors (`01`, `02`, `24`, `33`)** | **42 – 195 ms** | **19.1 – 26.6 MB RSS** | `33_large_2000_vectors.pdf` (2,000 shapes) completed in `88.3 ms` at `24.0 MB` RSS |
| **Runtime conversion — Text / Multipage / Raster (`03`–`29`, `34`)** | **84 – 4,493 ms (median `139.7 ms`)** | **20.5 – 29.9 MB RSS (median `26.5 MB`)** | `34_large_12pages_mixed.pdf` (12 pages) completed in `201.5 ms` at `28.3 MB` RSS |
| **Runtime rejection — Encrypted / Malformed PDF (`30`–`32`)** | **8.7 – 29.4 ms** | **12.7 – 13.1 MB RSS** | Clean early exit without hang or crash |

### Critical Deployment Takeaway
- **Never compile `coralcraft-cli` on the production Navorika VPS.** Compiling with Rust `1.95.0` consumes multiple GBs of RAM/swap and >30 CPU minutes on a 4-core VM, risking PM2/Nginx OOM starvation.
- Build the pinned binary on CI or a dedicated builder using [docker/coralcraft-worker/Dockerfile](file:///home/jaspal/navorika/docker/coralcraft-worker/Dockerfile) and ship only the stripped ELF binary (`~77 MB` unstripped, smaller stripped) or isolated container image.

## 2. Feature-Flagged Integration & Sandbox Architecture

All production safety rails remain intact and native CDR output is **disabled by default**:

- **Environment Gates** (defined in [cdr-writer.ts](file:///home/jaspal/navorika/src/lib/converters/coreldraw/cdr-writer.ts)):
  - `NAVORIKA_NATIVE_CDR_ENABLED`: must strictly equal `'true'` (default `false`). When unset, `POST /api/coreldraw/convert` rejects `output=cdr` with `HTTP 403`, `/api/coreldraw/capabilities` keeps `experimentalCdrWrite: false` and `cdrWrite: false`, and the frontend UI stays byte-for-byte identical in behavior to `main`.
  - `NAVORIKA_NATIVE_CDR_PROVIDER`: `'coralcraft'` (default) or `'asanconvert'`.
  - `NAVORIKA_CORALCRAFT_BIN`: path to verified `coralcraft-cli` binary (default `/usr/local/bin/coralcraft-cli`).
  - `NAVORIKA_CORALCRAFT_TEXT_MODE`: `'outlines'` (default for broad `libcdr` / third-party readability) or `'text'`.
  - `NAVORIKA_CORALCRAFT_VERSION`: `'cdr7'` (default; `31/31` `libcdr` pass) or `'cdrx'` (`18/31` `libcdr` pass).
  - `NAVORIKA_CORALCRAFT_SANDBOX`: `'auto' | 'bwrap' | 'prlimit' | 'none'`.

- **Defense-in-Depth Runtime Flow**:
  1. **Upload Gate** ([assertCorelUpload](file:///home/jaspal/navorika/src/lib/converters/coreldraw/validation.ts)): extension `.pdf`, MIME `application/pdf`, `<= 15 MB`, `%PDF-` magic header.
  2. **Rate & Concurrency Limit**: `rateLimit('coreldraw:ip', 10, 60_000)` + `withCorelJob` (`MAX_CONCURRENT_JOBS = 2` per Node process) with deterministic `finally` cleanup.
  3. **PDF Page Preflight**: `pdf-lib` checks encryption and `<= 50` pages before spawning native workers.
  4. **Sandboxed Execution** ([coralcraft-provider.ts](file:///home/jaspal/navorika/src/lib/converters/coreldraw/coralcraft-provider.ts) & [docker/coralcraft-worker/README.md](file:///home/jaspal/navorika/docker/coralcraft-worker/README.md)): non-root execution, `CORALCRAFT_NO_PREFS=1`, `HOME` bound to temporary job directory, `prlimit` (`--as=512MB`, `--cpu=30s`, `--fsize=60MB`), optional `bwrap --unshare-net` / Docker `--network=none --read-only --cap-drop=ALL --pids-limit=32`, and `30s` kill timeout.
  5. **Anti-Spoofing Output Gate** ([assertValidNativeCdrBytes](file:///home/jaspal/navorika/src/lib/converters/coreldraw/cdr-signature.ts)): confirms output bytes match `RIFF CDR[6-9A-G]` or ZCF ZIP container and rejects `CMX1`, `CDRX`, `%PDF-`, `%!PS`, or `<svg>` disguised with `.cdr`.
  6. **HTTP Headers**: `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow, noarchive`, `X-Conversion-Notice-Code: experimental-native-cdr-unverified-desktop`.

## 3. VPS Capacity Sizing (Once Approved for Production)

At `20–30 MB` RSS and `~140 ms` typical latency per job (`MAX_CONCURRENT_JOBS = 2` -> `~60 MB` worst-case worker RAM overhead), a 2 vCPU / 2 GB RAM VPS can comfortably host the `coralcraft-cli` worker alongside Next.js + PM2, provided compilation happens off-box, concurrency stays bounded to 2–4 jobs, and a `512 MB` `prlimit` memory ceiling prevents pathological PDF spikes.
