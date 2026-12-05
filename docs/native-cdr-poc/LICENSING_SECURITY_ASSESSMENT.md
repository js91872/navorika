# Licensing, Security, Privacy, and Commercial API Assessment

## 1. Open-Source Engine Licensing Audit

| Engine | Repository & Pinned Commit | License | Production SaaS Compatibility |
| --- | --- | --- | --- |
| **`yupoet/coralcraft`** | `b1a563bd09221c15c3491015f0e414a1d9ce9adb` | **`MIT OR Apache-2.0`** | **Compatible.** Workspace `Cargo.toml` and `NOTICE` list permissive crates (`MIT`, `Apache-2.0`, `BSD-3-Clause`, `ISC`, `CC0-1.0`, `OFL-1.1`, Ubuntu Font License). Zero `GPL`/`AGPL` dependencies found in `Cargo.toml` or `NOTICE`. |
| **`SharkFoto/ccx-writer`** | `b7356d6e4c319479fb7dfcdb220dd34a527158c2` | **`AGPL-3.0-or-later`** | **High Legal Risk / Disqualified.** Derived from UniConvertor 2.0 (`GPLv2+` / `AGPLv3`). Even as a microservice or tight SaaS backend, AGPL §13 remote network interaction obligations conflict with closed proprietary integration and offer weaker output than CoralCraft (`CMX/CCX` only). |

## 2. Security Audit of `CoralCraft` (`b1a563b`)

Inspected `Cargo.toml`, `apps/coralcraft-cli/src/main.rs`, `crates/cdr/Cargo.toml`, and `crates/pdf/src/{import.rs,import_scan.rs,pages.rs,streams.rs}`:
- **Memory Safety**: `unsafe_code = "deny"` at workspace level (`Cargo.toml`), `#![forbid(unsafe_code)]` in `coralcraft-cdr` (`crates/cdr/Cargo.toml`) and `vectorcraft-pdf` (`crates/pdf/src/lib.rs`), plus `unwrap_used = "deny"`, `expect_used = "deny"`, `panic = "deny"` across shipping crates.
- **Decompression Bomb & Resource Caps (`crates/pdf/src/streams.rs`, `import_scan.rs`, `import/entry.rs`)**:
  - `MAX_DECODED = 256 MiB`, `MAX_IMAGE_DECODED = 1 GiB`, predictor column/row overflow guard (`bad_predictor`, `MAX_ROW = 16 MiB`).
  - `MAX_OPS = 64,000,000`, `MAX_FORM_CONTENT = 2 GiB`, `MAX_OBJECTS = 2,000,000`, nesting cap `MAX_NESTING = 32`, recursion `MAX_DEPTH = 50`.
  - Clean non-crashing rejection confirmed empirically on `31_malformed_truncated_eof.pdf`, `32_malformed_not_a_pdf.pdf`, and unauthenticated `30_encrypted_user_pass.pdf` (`<30 ms`, `~13 MB` RSS).
- **Network & Filesystem Isolation**:
  - CoralCraft CLI supports `CORALCRAFT_NO_PREFS=1` and `--automation-read-root` / `--automation-write-root` path confinement.
  - Navorika's provider wrapper ([coralcraft-provider.ts](file:///home/jaspal/navorika/src/lib/converters/coreldraw/coralcraft-provider.ts)) adds mandatory fail-closed isolation: either host `bwrap` (`--unshare-net --unshare-ipc --unshare-pid --unshare-uts --die-with-parent --new-session`, `--tmpfs /tmp` mounted before `--bind jobDir jobDir`) + `prlimit` (`--as`, `--cpu`, `--fsize`, `--nproc=32`), or explicit `container` mode with `NAVORIKA_CORALCRAFT_CONTAINERIZED=true`. Unsandboxed modes (`none` or bare `prlimit`) are refused (`503`). JSON command parameters and PDF passwords are delivered strictly via `stdin` (`run --commands -`), with error redaction, job-directory path-containment checks (`assertPathInsideDir`), isolated workspace cleanup (`withCorelJob`), and magic-byte validation ([cdr-signature.ts](file:///home/jaspal/navorika/src/lib/converters/coreldraw/cdr-signature.ts)) rejecting CMX/CDRX/PDF/SVG/EPS disguised as `.cdr`.

## 3. Commercial API Research: AsanConvert (`https://asanconvert.com/api-for-developers`)

Facts observed from `https://asanconvert.com/api-for-developers` (HTTP 200 on Dec 4, 2026):
- **REST Surface**: Base `https://asanconvert.com/api/v1` — `POST /convert`, `GET /conversions/{id}`, `GET /account`, `GET /formats`, webhook HMAC-SHA256 verification (`X-AsanConvert-Signature`).
- **Published Tiers**:
  - *Developer Sandbox*: Free, **50 conversions/month**, **25 MB max file**, **10 req/min**, **2-hour file storage** ("Tests supported versions & formats").
  - *Version Converter Plan*: **$50/month**, **3,000 conversions/month**, **250 MB max file**, **60 req/min**, **24-hour file storage** (CDR version downgrades).
  - *Format Conversion (`CDR ↔ PDF`) & Custom Enterprise*: Marked **"Ask us"** (custom negotiated contract, not self-serve fixed pricing).
- **Privacy, Terms & Lock-In Assessment**:
  - Probing `https://asanconvert.com/privacy` and `https://asanconvert.com/terms` returned **HTTP 404** at the time of inspection; no public DPA/SOC2 terms were linked on those paths.
  - Because Navorika's tool pages prominently guarantee local/isolated temporary cleanup on Navorika infrastructure (`ServerPrivacyNotice`), external upload to AsanConvert must remain **strictly disabled unless an explicit `NAVORIKA_ALLOW_EXTERNAL_CDR_UPLOAD=true` opt-in, updated user disclosure, and signed DPA are in place** (enforced in [asanconvert-provider.ts](file:///home/jaspal/navorika/src/lib/converters/coreldraw/asanconvert-provider.ts)).
  - At scale, per-conversion SaaS egress adds external latency, vendor failure coupling, and variable COGS vs self-hosted `coralcraft-cli` (~20–30 MB RAM per ~140 ms job).
