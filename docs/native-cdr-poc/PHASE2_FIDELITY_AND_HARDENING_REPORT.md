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

## 3. Observed Limitations & Known Caveats

- **`38_raster_transparent_png_alpha.pdf` (`4.05% -> 7.70%` in `libcdr`)**: In Phase 1 unpatched output, `libcdr` skipped rendering the image entirely (`4.05%` diff against soft transparent red circle). After Phase 2 patches, LibreOffice `libcdr` renders the RGB pixel buffer but ignores the `RI` 8-bit alpha mask channel, showing opaque black where RGBA pixels had alpha `0` ([comparison image](file:///home/jaspal/navorika/docs/native-cdr-poc/phase2-diffs/38_raster_transparent_png_alpha_comparison.png)). `coralcraft`'s own reader decodes both `RI` and `CCMETA BMPR` cleanly; real Windows CorelDRAW rendering of this sample is flagged explicitly in `CORELDRAW_ACCEPTANCE_CHECKLIST.md`.
- **Text Outlining (`textAs: "outlines"`)**: Production Navorika workers keep `textAs: "outlines"` by default so PDF fonts/Unicode scripts convert into accurate Bézier curves (`04_embedded_font_subset`: `4.30%`), rather than emitting unedited live font runs that fail or render as bars in external `libcdr` viewers.
- **CorelDRAW Desktop Verification**: Interactive verification in licensed Windows CorelDRAW has **not** yet been performed.

## 4. Worker Isolation & 4-State Rollout Gating

In [coralcraft-provider.ts](file:///home/jaspal/navorika/src/lib/converters/coreldraw/coralcraft-provider.ts) and [cdr-writer.ts](file:///home/jaspal/navorika/src/lib/converters/coreldraw/cdr-writer.ts):

- **Mandatory Sandboxing**: `bwrap` (`--unshare-net --unshare-ipc --unshare-pid --unshare-uts --die-with-parent --new-session`, `--tmpfs /tmp` mounted before `--bind jobDir jobDir`) + `prlimit` (`--as`, `--cpu`, `--fsize`, `--nproc=32`), or explicit `container` mode with `NAVORIKA_CORALCRAFT_CONTAINERIZED=true`. Setting `NAVORIKA_CORALCRAFT_SANDBOX=none` or `prlimit` alone fails closed (`503`).
- **Private `stdin` Batch Protocol**: `coralcraft-cli run --commands -` reads JSON commands and optional PDF `password` privately from `stdin` instead of argv flags (`ps`/`cmdline` safe), with secret stripping in error messages and `assertPathInsideDir` containment checks.
- **End-to-End Real-Binary Verification**: Tested live with patched `coralcraft-cli` under `bwrap` on `08_raster_jpeg_photo.pdf` (`213,470 B`, `RIFF...CDR7`) and password-protected `30_encrypted_user_pass.pdf` (`3,168 B`, `RIFF...CDR7`, password via `stdin`).
- **Four Separate Rollout States**:
  1. `engineInstalled`: Worker binary exists **and** mandatory sandbox check passes.
  2. `experimentalEnabled`: `NAVORIKA_NATIVE_CDR_EXPERIMENTAL=true` (legacy `NAVORIKA_NATIVE_CDR_ENABLED=true` honored if set).
  3. `coreldrawAcceptanceVerified`: `NAVORIKA_CORELDRAW_ACCEPTANCE_VERIFIED=true`.
  4. `publicEnabled`: Requires `engineInstalled && coreldrawAcceptanceVerified && NAVORIKA_NATIVE_CDR_PUBLIC=true` (`cdrWrite` matches `publicEnabled`).
