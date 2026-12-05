# Navorika Native PDF-to-CDR Conversion Engine — Technical Feasibility Report

## Executive Summary

- **Candidate Verdict**: **Conditionally Feasible (POC / Feature-Flagged Only — Not Yet Ready for Unflagged Production Rollout)** using **`yupoet/coralcraft`** (pinned commit `b1a563bd09221c15c3491015f0e414a1d9ce9adb`, `MIT OR Apache-2.0`).
- **Disqualified Candidate**: **`SharkFoto/ccx-writer`** (`v0.2.0`, `b7356d6e4c319479fb7dfcdb220dd34a527158c2`) is **unsuitable** for Navorika production due to `AGPL-3.0-or-later` licensing, SVG-only input, exit-code-3 rejection of `<image>` and `<text>`, 29 documented upstream UniConvertor CMX bugs (`BUGS.md`), and output format (**CMX1/CCX**, not genuine native CDR7/CDRX — `libcdr-0.1.7` failed to load all tested `--pack` `.cdr` files).
- **Genuine CDR Binary Writing Verified Structurally**: Source inspection (`crates/cdr/src/parse.rs`) and `coralcraft-cli probe` confirm CoralCraft implements a clean-room native CorelDRAW writer (`RIFF .... CDR7` v700, `ZIP + RIFF CDRE` v1400, and multi-stream `CDRG` v1600), not renamed PDF/SVG/EPS/CMX.
- **Independent Oracle Validation (`libcdr-0.1.7` via LibreOffice Draw)**:
  - **31/34** representative PDFs converted cleanly via direct `coralcraft-cli` PDF→CDR7; all **3** rejected inputs were intentionally unauthenticated encrypted PDF (`30_encrypted_user_pass.pdf`) and malformed PDFs (`31_malformed_truncated_eof.pdf`, `32_malformed_not_a_pdf.pdf`). Providing the password via `document.open` converted `30_encrypted_user_pass.pdf` cleanly (`3,188 B`).
  - **31/31 (100%)** direct `CDR7` outputs opened in `libcdr-0.1.7` / LibreOffice Draw (`median 139.7 ms`, `peak RSS 29.9 MB`).
  - **18/31 (58.1%)** `CDRX` (`ZIP + RIFF CDRE`) outputs opened in `libcdr-0.1.7`; `13/31` returned `Error: source file could not be loaded`. `cdr7` should therefore be the default experimental container.
- **CorelDRAW Desktop Status**: **UNVERIFIED**. No legally authorized Windows CorelDRAW desktop installation exists in this Linux test environment; opening and interactive editing in CorelDRAW X4–2026 must pass operator acceptance testing before removing the disabled-by-default `NAVORIKA_NATIVE_CDR_ENABLED` feature flag.

## Critical Engineering Gaps Identified in Testing

While CoralCraft parses PDFs cleanly via `hayro-interpret` (`vectorcraft-pdf`), four important export/fidelity gaps between CoralCraft's internal document model and standard CDR interchange were observed both in source code (`crates/cdr/src/parse.rs`, `crates/corel-import/src/lib.rs`) and visually via `libcdr-0.1.7` renders:

1. **Private `CCMETA` Dependency for Bitmaps & Live Text**:
   - In `crates/cdr/src/parse.rs` (`encode_object_into_layer_ext`), `ObjectKind::Bitmap` and `ObjectKind::ArtisticText` emit a rectangular fallback path inside `loda` `chunk_type = 0x03` and store actual `BMP ` pixels / `ATXT` strings in a trailing `CCMETA` block inside `arg_1e`. Standard CorelDRAW `bmpt`/`CDIB` bitmap lists and `0x04` ArtisticText/`txsm` chunks are **not** written.
   - **Empirical Consequence**: In `libcdr-0.1.7` renders, raster images (`07_raster_png_embedded.pdf`, `08_raster_jpeg_photo.pdf`, `28_scanned_document_150dpi.pdf`) disappear visually, and `ArtisticText` (`03_editable_text_basic.pdf`, `04_embedded_font_subset.pdf`) renders as solid colored bars.
   - **Workaround Implemented in Navorika POC**: Invoking `document.open` with `"textAs": "outlines"` converts PDF glyphs cleanly into vector Bezier curves before export (`03_editable_text_basic` pixel MAE dropped from `5.59%` to `0.13%`; `06_unicode_multilingual` from `16.73%` to `0.84%`; `24_cad_engineering_flange` from `0.70%` to `0.09%`), at the explicit trade-off that text is outlined curves rather than re-typeable font strings. Raster-to-CDR fidelity requires fixing upstream `bmpt`/`CDIB` chunk emission or keeping PDF/SVG interchange active for raster-heavy PDFs.

2. **Layer Z-Order Inversion (`corel-import/src/lib.rs`)**:
   - `convert_vc_layer_to_cdr` (lines 2341–2343) pushes VectorCraft children in back-to-front painter's order directly into `CdrLayer.objects`, which `write_riff_document` writes sequentially into `LIST layr`. In CDR RIFF, `libcdr` stacks objects front-to-back, causing background objects drawn first in PDF (such as bleed backgrounds in `13_cmyk_print_brochure` or outer circles in `26_vector_logo_badge`) to render on top of foreground art.

3. **Clip Groups / PowerClip Fill Inheritance**:
   - In `corel-import/src/lib.rs` (line 2918), `Clip` groups populate `powerclip_frame` from the first clipped child. When Cairo wraps a page in a page-sized clip box (`04_embedded_font_subset`), `libcdr` renders the outer clip frame filled with foreground color across the page (`74.34%`–`75.57%` pixel MAE) and ignores hard `LIST pclp` clipping (`19_clipping_mask_star_circle`).

4. **Alpha / Multiply Blend Limitations in `CDR7` + `libcdr`**:
   - Overlaps (`15_transparency_alpha_overlaps`) and blend modes (`16_transparency_multiply_blend`) render opaque in `libcdr-0.1.7` despite `trns` chunks being emitted.

## Recommendation

1. Keep `cdrWrite: false` as the verified production default on `/pdf-to-cdr-converter` and do not alter Navorika's public SEO/interchange defaults.
2. Land the isolated, feature-flagged CoralCraft worker integration (`NAVORIKA_NATIVE_CDR_ENABLED=true`, default `false`) plus experimental AsanConvert adapter strictly for staging/acceptance validation.
3. Prioritize two upstream/patch fixes before enabling native CDR in production:
   - Fix `corel-import` Z-order reversal for `LIST layr` object serialization;
   - Emit standard CDR `bmpt`/`CDIB` chunks for raster bitmaps and standard CDR `0x04` ArtisticText / `txsm` (or make `textAs: "outlines"` explicit in UI when editable text fidelity is not guaranteed).
4. Execute Windows CorelDRAW X4/X7/2020/2024 interactive opening & editing tests using the committed fixtures in [docs/native-cdr-poc/samples/](file:///home/jaspal/navorika/docs/native-cdr-poc/samples).

## Phase 2 Update

- Gaps **#1 (`bmp ` `RImage` + `loda 0x05`)**, **#2 (Z-order front-to-back alignment)**, **#3 (boolean clip-group resolution)**, and uniform opacity (`loda 0x1f40`) have now been resolved via the patch series in [patches/coralcraft/](file:///home/jaspal/navorika/patches/coralcraft/README.md) (`b1a563b` base).
- Expanded 56-PDF `libcdr` validation reduced mean pixel MAE from **`7.09%` -> `1.93%`** (median **`4.08%` -> `0.76%`**). See [PHASE2_FIDELITY_AND_HARDENING_REPORT.md](file:///home/jaspal/navorika/docs/native-cdr-poc/PHASE2_FIDELITY_AND_HARDENING_REPORT.md).
- Public `.cdr` export remains **disabled (`cdrWrite: false`)** behind 4-state rollout gating until operator sign-off on Windows CorelDRAW using [coreldraw-desktop-acceptance-kit.zip](file:///home/jaspal/navorika/docs/native-cdr-poc/coreldraw-desktop-acceptance-kit.zip).
