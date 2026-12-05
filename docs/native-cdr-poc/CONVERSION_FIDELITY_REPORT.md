# Conversion Fidelity Report (34 Representative PDF Test Cases)

All 34 PDFs were generated reproducibly using [generate_test_pdfs.py](file:///home/jaspal/navorika/docs/native-cdr-poc/generate_test_pdfs.py) covering all 21 requested test categories. Raw metrics are stored in [benchmark-results.json](file:///home/jaspal/navorika/docs/native-cdr-poc/benchmark-results.json) and [benchmark-results.csv](file:///home/jaspal/navorika/docs/native-cdr-poc/benchmark-results.csv).

Visual accuracy (`MAE %`) measures Normalized Mean Absolute Error between page 1 of the reference PDF (`pdftoppm -r 72`) and page 1 of the `libcdr-0.1.7` / LibreOffice Draw re-render (`libreoffice --headless --convert-to pdf` -> `pdftoppm -r 72`). Lower is closer; however, inspect notes for raster/Z-order cases where white-margin averages understate missing elements.

## Aggregate Summary

- **CoralCraft Direct PDF → `CDR7`**: `31 / 34` converted (`3` expected failures: unauthenticated encrypted PDF + 2 malformed PDFs; encrypted PDF succeeded when password `navorika-secret` was provided).
- **Independent `libcdr-0.1.7` Open Rate (`CDR7`)**: **`31 / 31` (100%)**.
- **Independent `libcdr-0.1.7` Open Rate (`CDRX`)**: **`18 / 31` (58.1%)**.
- **Peak RSS Memory (`CDR7`)**: `19.1 MB` min · `26.5 MB` median · `29.9 MB` max.
- **Wall Runtime (`CDR7`)**: `42.4 ms` min · `139.7 ms` median · `4,493.2 ms` max (`03_editable_text_basic`, cold text-layout/font lookup).
- **`ccx-writer` (`pdftocairo -svg` → CCX `--pack`)**: `26 / 31` converted (`5 / 31` raster/scanned files aborted with `exit 3`), and **`0 / 2` tested `.cdr` outputs opened in `libcdr-0.1.7`**.

## Full 34-Case Per-File Benchmark Table

| Test PDF | Size (B) | Direct CDR7 RC | Time (ms) | Peak RSS (KB) | CDR7 Bytes | `libcdr` Pages | MAE (`text`) | MAE (`textAs=outlines`) | SVG→CDR7 MAE | Observations & Root Cause |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `01_simple_shapes.pdf` | 1,195 | 0 | 195.4 | 19,100 | 3,182 | 1 | **0.01%** | **0.01%** | 0.12% | Exact geometry, fill & stroke; `cdrx` rejected by `libcdr` |
| `02_bezier_curves.pdf` | 1,152 | 0 | 92.3 | 19,576 | 2,702 | 1 | **0.10%** | **0.10%** | 13.41% | Cubic Béziers & dashed stroke preserved cleanly |
| `03_editable_text_basic.pdf` | 22,688 | 0 | 4,493.2 | 29,924 | 2,522 / 93,560 | 1 | 5.59% | **0.13%** | 0.22% | Default `text` renders as colored bars in `libcdr`; `outlines` crisp |
| `04_embedded_font_subset.pdf` | 16,690 | 0 | 281.5 | 27,860 | 2,428 / 62,108 | 1 | 74.34% | 75.57% | 1.57% | Cairo page clip frame inherits fill color into outer `Clip Group` |
| `05_missing_custom_font.pdf` | 732 | 0 | 129.4 | 25,664 | 2,216 / 34,642 | 1 | 0.59% | 0.59% | 0.43% | Fallback sans metrics synthesized safely without crash |
| `06_unicode_multilingual.pdf` | 40,638 | 0 | 308.8 | 28,676 | 2,906 / 192,444 | 1 | 16.73% | **0.84%** | 0.84% | Outlines preserve Cyrillic, Greek, Arabic, Thai, and Math glyphs |
| `07_raster_png_embedded.pdf` | 90,957 | 0 | 139.3 | 21,608 | 175,168 | 1 | 2.09% | 2.09% | 2.09% | Raster pixels stored in `CCMETA` `BMP ` only; invisible in `libcdr` |
| `08_raster_jpeg_photo.pdf` | 8,534 | 0 | 133.1 | 20,576 | 283,738 | 1 | 7.37% | 7.37% | 7.37% | Same `CCMETA`-only `Bitmap` gap in `libcdr` |
| `09_mixed_raster_vector.pdf` | 9,114 | 0 | 260.0 | 28,364 | 88,690 | 1 | 3.45% | 2.32% | 2.38% | Vector border/text outlines show; embedded raster omitted in `libcdr` |
| `10_multipage_3pages.pdf` | 8,892 | 0 | 126.9 | 27,268 | 8,284 | **3** | **0.20%** | **0.20%** | 0.20% | All 3 CDR `LIST page` sheets preserved |
| `11_multipage_5pages_mixed_sizes.pdf` | 11,331 | 0 | 201.7 | 27,488 | 12,186 | **5** | 3.17% | 3.17% | 1.63% | CoralCraft `info` confirms all 5 A4/Landscape/Letter/A3/A5 artboards |
| `12_cmyk_pure_swatches.pdf` | 784 | 0 | 517.1 | 26,536 | 19,756 | 1 | 2.30% | **0.57%** | 0.39% | Direct preserves native `CMYK` (`color_model=2`); SVG ruins to RGB |
| `13_cmyk_print_brochure.pdf` | 892 | 0 | 217.6 | 27,216 | 27,834 | 1 | 17.43% | 17.43% | 16.40% | Layer Z-order inversion places bleed rect over foreground cards |
| `14_rgb_srgb_artwork.pdf` | 1,273 | 0 | 96.1 | 19,272 | 3,702 | 1 | **0.00%** | **0.00%** | 0.03% | Exact RGB vector match |
| `15_transparency_alpha_overlaps.pdf` | 1,202 | 0 | 99.4 | 19,248 | 2,992 | 1 | 4.79% | 4.79% | 4.78% | `libcdr` draws opaque + reversed Z-order (Red over Green) |
| `16_transparency_multiply_blend.pdf` | 1,191 | 0 | 129.2 | 19,516 | 2,500 | 1 | 2.81% | 2.81% | **92.26%** | Multiply ignored in `libcdr`; direct avoids Poppler SVG corruption |
| `17_gradient_linear_axial.pdf` | 1,647 | 0 | 237.8 | 20,044 | 2,218 | 1 | 3.90% | 3.90% | 5.00% | Native `fild` Type 2 linear fountain rendered; minor angle delta |
| `18_gradient_radial.pdf` | 1,708 | 0 | 101.8 | 19,616 | 2,364 | 1 | 7.72% | 7.72% | 12.55% | Native Type 2 radial fountain rendered; focal/center offset in `libcdr` |
| `19_clipping_mask_star_circle.pdf` | 1,268 | 0 | 115.1 | 20,048 | 10,934 | 1 | 6.30% | 6.30% | 6.29% | Star PowerClip frame filled & unclipped by `libcdr` |
| `20_rotated_transformed_objects.pdf` | 7,309 | 0 | 147.7 | 27,628 | 19,538 | 1 | 1.66% | **0.73%** | 0.74% | Matrix transforms preserved accurately |
| `21_paper_letter.pdf` | 7,417 | 0 | 132.1 | 27,672 | 18,388 | 1 | 1.82% | **0.03%** | 0.03% | Exact US Letter `612 x 792 pt` geometry |
| `22_paper_a3_landscape.pdf` | 8,921 | 0 | 537.8 | 27,488 | 26,342 | 1 | 1.15% | **0.02%** | 0.14% | Exact A3 Landscape `1190.55 x 841.89 pt` geometry |
| `23_paper_tabloid.pdf` | 8,660 | 0 | 186.4 | 27,784 | 21,248 | 1 | 1.13% | **0.02%** | 0.02% | Exact Tabloid `792 x 1224 pt` geometry |
| `24_cad_engineering_flange.pdf` | 9,227 | 0 | 140.5 | 26,612 | 29,722 | 1 | 0.70% | **0.09%** | 0.37% | Crisp flange, red dash-dot pitch circle, outlined titleblock text |
| `25_cad_floorplan_dimensions.pdf` | 8,453 | 0 | 131.4 | 26,320 | 28,644 | 1 | 1.04% | **0.04%** | 0.23% | Crisp CAD walls, arcs, dimension text outlines |
| `26_vector_logo_badge.pdf` | 1,231 | 0 | 42.4 | 19,408 | 3,090 | 1 | 3.29% | 3.29% | 3.35% | Layer Z-order places outer circle on top of gold ring & emblem |
| `27_wordmark_logo.pdf` | 6,216 | 0 | 139.7 | 27,452 | 5,436 | 1 | 4.85% | **0.19%** | 0.16% | Crisp outlined brand typography |
| `28_scanned_document_150dpi.pdf` | 31,781 | 0 | 156.2 | 27,444 | 2,134,944 | 1 | 8.03% | 8.03% | 8.03% | Embedded bitmap pixels bloated to RGBA in `CCMETA`; omitted by `libcdr` |
| `29_scanned_skewed_receipt.pdf` | 14,681 | 0 | 83.6 | 24,348 | 1,402,064 | 1 | 6.36% | 6.36% | 6.36% | Embedded bitmap omitted by `libcdr` |
| `30_encrypted_user_pass.pdf` | 2,871 | 1 | 9.2 | 12,824 | 0 | — | — | — | — | Rejected cleanly without password; **succeeded** with `"password"` (`3,188 B`) |
| `31_malformed_truncated_eof.pdf` | 398 | 1 | 29.4 | 13,072 | 0 | — | — | — | — | Clean non-crashing rejection |
| `32_malformed_not_a_pdf.pdf` | 56 | 1 | 8.7 | 12,680 | 0 | — | — | — | — | Clean non-crashing rejection |
| `33_large_2000_vectors.pdf` | 7,038 | 0 | 88.3 | 24,004 | 457,904 | 1 | **0.01%** | **0.01%** | 0.99% | 2,000 filled rects in `88.3 ms` at `24 MB` RSS |
| `34_large_12pages_mixed.pdf` | 27,180 | 0 | 201.5 | 28,256 | 354,702 | **12** | 7.27% | 7.27% | 7.29% | All 12 pages converted in `201.5 ms`; page bg layer Z-order inverted |

## Phase 2 Update (56-PDF Benchmark After CoralCraft Patches)

For the post-patch Before-vs-After comparison across all **56 PDFs** (fixing Z-order, standard `bmp ` `RImage` bitmaps, clip-group booleans, and `loda 0x1f40` opacity — reducing Mean MAE from **`7.09%` -> `1.93%`** and Median MAE from **`4.08%` -> `0.76%`**), see [PHASE2_FIDELITY_AND_HARDENING_REPORT.md](file:///home/jaspal/navorika/docs/native-cdr-poc/PHASE2_FIDELITY_AND_HARDENING_REPORT.md), [benchmark-56-results.json](file:///home/jaspal/navorika/docs/native-cdr-poc/benchmark-56-results.json), and [benchmark-56-results.csv](file:///home/jaspal/navorika/docs/native-cdr-poc/benchmark-56-results.csv).
