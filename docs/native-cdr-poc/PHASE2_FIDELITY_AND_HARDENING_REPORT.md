# Phase 2 — Native PDF-to-CDR Fidelity Improvements & Production Hardening Report

## 1. Executive Summary

Phase 2 addresses the critical fidelity blockers and security-hardening gaps identified during Phase 1 research on pinned upstream [`yupoet/coralcraft`](https://github.com/yupoet/coralcraft) commit `b1a563bd09221c15c3491015f0e414a1d9ce9adb` (`MIT OR Apache-2.0`), packaged as a reproducible patch series in [patches/coralcraft/](file:///home/jaspal/navorika/patches/coralcraft/README.md).

- **CoralCraft Rust Test Suite**: `cargo test -p coralcraft-cdr -p corel-import` passed **145 / 145** (`66` `coralcraft-cdr` unit, `2` `oracle_cdr2raw`, `10` `corel-import` unit, `30` `export_warnings`, `35` `metadata_restoration`, `2` `oracle_and_samples`).
- **Expanded 56-PDF `libcdr` / LibreOffice Draw Benchmark** ([benchmark-56-results.json](file:///home/jaspal/navorika/docs/native-cdr-poc/benchmark-56-results.json), [benchmark-56-results.csv](file:///home/jaspal/navorika/docs/native-cdr-poc/benchmark-56-results.csv)):
  - **Mean Pixel MAE** across `51` comparable PDFs dropped from **`7.09%` -> `1.93%`** (`-72.8%`).
  - **Median Pixel MAE** dropped from **`4.08%` -> `0.76%`** (`-81.4%`).
  - **Headline Per-File Gains**:
    - `04_embedded_font_subset.pdf`: `74.34% -> 4.30%` (`-70.04%`)
    - `37_multilayer_brochure_spread.pdf`: `36.16% -> 2.36%` (`-33.80%`)
    - `41_raster_cmyk_jpeg_photo.pdf`: `18.53% -> 0.69%` (`-17.84%`)
    - `13_cmyk_print_brochure.pdf`: `17.43% -> 3.59%` (`-13.84%`)
    - `39_raster_grayscale_8bit.pdf`: `13.70% -> 0.37%` (`-13.33%`)
    - `47_clip_nested_masks.pdf`: `12.52% -> 0.06%` (`-12.46%`)
    - `35_zorder_overlapping_cards.pdf`: `10.98% -> 0.23%` (`-10.75%`)
    - `43_scanned_deskew_multipage_2p.pdf`: `10.04% -> 0.16%` (`-9.88%`)
    - `44_complex_emblem_crest_logo.pdf`: `8.22% -> 0.02%` (`-8.20%`)
    - `49_clip_stroked_paths.pdf`: `8.18% -> 0.01%` (`-8.17%`)
    - `08_raster_jpeg_photo.pdf`: `7.37% -> 0.23%` (`-7.14%`)
    - `19_clipping_mask_star_circle.pdf`: `6.30% -> 0.04%` (`-6.26%`)
    - `15_transparency_alpha_overlaps.pdf`: `4.79% -> 0.04%` (`-4.75%`)
- **Production Worker Hardening**: Mandatory `bwrap` + `prlimit` (or explicitly verified `container`) isolation with `--unshare-net`, `--unshare-ipc`, `--unshare-pid`, `--unshare-uts`, `--new-session`, `--tmpfs /tmp` mounted before the job bind mount, JSON command batches & passwords streamed exclusively via `stdin` (`run --commands -`), error secret redaction, and 4-state rollout gating.
- **Public Rollout Status**: **Disabled (`cdrWrite: false`, `publicEnabled: false`)**. Interactive desktop **CorelDRAW** opening/editing remains **UNVERIFIED** on Windows; a downloadable 12-pair acceptance kit is provided at [coreldraw-desktop-acceptance-kit.zip](file:///home/jaspal/navorika/docs/native-cdr-poc/coreldraw-desktop-acceptance-kit.zip).

## 2. CoralCraft Engine Patch Summary (`patches/coralcraft/`)

1. **[0001-cdr-zorder-rimage-bmp-and-opacity.patch](file:///home/jaspal/navorika/patches/coralcraft/0001-cdr-zorder-rimage-bmp-and-opacity.patch)** (`crates/cdr/src/parse.rs`, `crates/cdr/src/lib.rs`)
   - **Z-order parity**: Aligns `write_riff_document`, `write_cdrx6_zip_document`, `write_cmx1_document`, `encode_object_into_layer_ext`, `parse_page_chunk`, `collect_loose_objects_recursive`, and `parse_object_chunk` with CDR front-to-back stacking semantics while keeping container group hierarchy consistent across read/write round-trips.
   - **Standard CDR7 `bmp ` `RImage` + `loda 0x05`**: Encodes raster bitmaps into standard `bmp ` `RImage` resources (`colorModel=1` BGR24 bottom-up rows, `colorModel=5` 8-bit grayscale, optional 8-bit `RI` alpha mask) referenced by `loda` `chunk_type = 0x05` records with full affine transform bounds, alongside `CCMETA BMPR` round-trip metadata.
   - **PowerClip ordering & uniform opacity**: Moves `LIST pclp` child containers after parent `loda` chunks and writes non-unit uniform opacity into `loda` `0x1f40`.

2. **[0002-corel-import-clip-booleans-opacity-and-bitmap-affine.patch](file:///home/jaspal/navorika/patches/coralcraft/0002-corel-import-clip-booleans-opacity-and-bitmap-affine.patch)** (`Cargo.lock`, `crates/corel-import/Cargo.toml`, `crates/corel-import/src/lib.rs`)
   - **Clip-group resolution**: Adds `vectorcraft-pathops` and resolves PDF clipping groups (`NodeKind::Group` with `clip: true`) via 2D vector boolean intersection (`try_boolean` + `outline_stroke`) and axis-aligned raster cropping instead of emitting solid clip rectangles or `LIST pclp` PowerClip groups.
   - **Paint opacity & bitmap affine transforms**: Folds `FillLayer`/`StrokeLayer` opacity onto vector nodes (skipping expanded `Mesh` tessellated `NodeId(0)` children) and preserves full affine transforms on `NodeKind::Image` objects.

## 3. Observed Limitations & Alpha-Mask Safeguard (`0003` Patch)

- **`38_raster_transparent_png_alpha.pdf` (`4.05% -> 7.70%` in `libcdr-0.1.7`)**: Empirically verified against Debian's `libcdr-0.1.7-1build2` and upstream `CDRStylesCollector.cpp` that `libcdr-0.1.7` lacks `collectBmpMask` support for CDR7 `bmp ` `RI` 8-bit alpha masks, rendering transparent pixels (`RGBA = 0,0,0,0`) as solid black rectangles ([comparison image](file:///home/jaspal/navorika/docs/native-cdr-poc/phase2-diffs/38_raster_transparent_png_alpha_comparison.png)).
- **Explicit Detection & Fail-Safe Safeguard (`0003-corel-import-detect-bitmap-alpha-mask.patch`)**: `corel-import` now detects any raster bitmap with `alpha < 255` and emits `BITMAP_ALPHA_MASK_WARNING`. By default (`NAVORIKA_CORALCRAFT_ALPHA_BITMAP_POLICY=reject`), `coralcraft-provider.ts` aborts export (`422`) and guides the user to CorelDRAW-ready PDF/SVG fallback instead of silently delivering corrupted artwork (`warn` policy preserves the warning header for QA inspection).
- **Text Outlining (`textAs: "outlines"`)**: Production Navorika workers enforce `textAs: "outlines"` by default (and reject public acceptance binding if set to `text`), converting fonts into editable vector curves (`04_embedded_font_subset`: `4.30%`) rather than live text runs; UI and headers explicitly disclose this behavior.
- **CorelDRAW Desktop Verification**: Interactive verification in licensed Windows CorelDRAW has **not** yet been performed.

## 4. Production Worker Isolation, Queueing, Tester Auth & Acceptance Binding

In [coralcraft-provider.ts](file:///home/jaspal/navorika/src/lib/converters/coreldraw/coralcraft-provider.ts), [job-manager.ts](file:///home/jaspal/navorika/src/lib/converters/coreldraw/job-manager.ts), [native-cdr-auth.ts](file:///home/jaspal/navorika/src/lib/converters/coreldraw/native-cdr-auth.ts), [cdr-writer.ts](file:///home/jaspal/navorika/src/lib/converters/coreldraw/cdr-writer.ts), and [convert/route.ts](file:///home/jaspal/navorika/src/app/api/coreldraw/convert/route.ts):

- **Dedicated Non-Root Execution**: `coralcraft-provider.ts` refuses to run under UID `0` / EUID `0` in both `bwrap` and `container` modes (`503`), enforces `NAVORIKA_CORALCRAFT_WORKER_UID` when configured, and runs Docker workers as unprivileged `coralworker` (`65532:65532`).
- **Mandatory Sandboxing**: `bwrap` (`--unshare-net --unshare-ipc --unshare-pid --unshare-uts --cap-drop ALL --die-with-parent --new-session`, `--tmpfs /tmp` before `--bind jobDir jobDir`) + `prlimit` (`--as`, `--cpu`, `--fsize`, `--nproc=32`), or verified `container` mode with explicit cgroup memory limits (`docker/coralcraft-worker/docker-compose.yml`).
- **Isolated Complex PDF Preflight**: Removed `pdf-lib` parsing from `cdr-writer.ts`. Native CDR preflight executes `document.pdfInfo` inside `bwrap` + `prlimit` (checking encryption/password, `<= 50` pages, `<= 20,000 pt` page geometry) before `document.open`/`document.export`; `conversion-pipeline.ts` runs Poppler `pdfinfo` inside `bwrap` + `prlimit` when available.
- **Bounded Queue & Rate Limits**: `withCorelJob` enforces `maxConcurrent=2`, `maxQueueLength=6`, `queueTimeoutMs=15000`, `AbortSignal` propagation, and guaranteed `finally` directory cleanup. `/api/coreldraw/convert` applies self-pruning per-IP (`10/min` base; `5/min` native CDR) + global native CDR burst limit (`20/min`) with `429 Retry-After` and `503 Retry-After: 5`.
- **Authenticated Staging Isolation**: Anonymous internet requests **cannot** access `NAVORIKA_NATIVE_CDR_EXPERIMENTAL=true` (`403` on `POST`, hidden on `GET /api/coreldraw/capabilities`). Staging access requires `x-navorika-cdr-tester-token` / `Authorization: Bearer` matching `NAVORIKA_NATIVE_CDR_STAGING_TOKEN` (`>= 24` chars, constant-time SHA-256 check).
- **Exact Acceptance Binding**: Public `.cdr` rollout (`publicEnabled` / `cdrWrite`) requires `engineInstalled`, `NAVORIKA_NATIVE_CDR_PUBLIC=true`, `NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED=true`, `NAVORIKA_NATIVE_CDR_PROVIDER=coralcraft`, `NAVORIKA_CORELDRAW_ACCEPTED_ENGINE=coralcraft:b1a563bd09221c15c3491015f0e414a1d9ce9adb:phase2-0001-0003`, `textMode=outlines`, `cdrVersion=cdr7`, and optional `NAVORIKA_CORELDRAW_ACCEPTED_BIN_SHA256` binary digest match.
