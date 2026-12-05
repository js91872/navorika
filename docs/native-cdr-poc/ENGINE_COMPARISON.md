# Engine Investigation & Comparison

Reviewed commits (pinned):
- **`yupoet/coralcraft`**: `b1a563bd09221c15c3491015f0e414a1d9ce9adb` (Rust edition 2024, MSRV 1.95.0)
- **`SharkFoto/ccx-writer`**: `b7356d6e4c319479fb7dfcdb220dd34a527158c2` (`v0.2.0`, Python 3.8+, port of UniConvertor 2.0 @ `973d5b6`)
- **`AsanConvert API v1`**: Inspected public documentation (`https://asanconvert.com/api-for-developers`, HTTP 200; `/privacy` and `/terms` returned HTTP 404 on Dec 4, 2026)

## Capability Matrix

| Criterion | `yupoet/coralcraft` | `SharkFoto/ccx-writer` | `AsanConvert API v1` (Commercial SaaS) |
| --- | --- | --- | --- |
| **License** | `MIT OR Apache-2.0` (`NOTICE` lists permissive deps, MIT/Apache/BSD-3/ISC/OFL-1.1) | `AGPL-3.0-or-later` (copyleft triggers source disclosure over network) | Proprietary SaaS |
| **Output Container** | Genuine native `RIFF CDR7` (v700), `CDRE` X4+ ZIP, `CDRG` X6+ multi-stream ZIP, `CMX1` | **CMX1 / CCX (`RIFF CDRX` zlib-packed CMX)** — NOT native CDR7/CDRX | Claims CDR version & format conversion (desktop acceptance untested here) |
| **Direct PDF Input** | Yes (`hayro-interpret` + `hayro-syntax` + `hayro-jbig2` + `hayro-cmap`) | No (SVG only; requires `pdftocairo -svg` or Inkscape preprocessing) | Yes (remote upload) |
| **SVG Intermediate Input** | Yes (`usvg` / `vectorcraft-svg`) | Yes (`svg_loader` + `svgprep`) | Yes |
| **Headless CLI on Linux** | Yes (`coralcraft-cli convert` / `run` / `probe` / `info`) | Yes (`python3 -m ccx_writer IN.svg OUT.cdr --pack\|--no-pack`) | HTTP REST (`POST /convert`, polling, webhook) |
| **Editable Vector Paths** | Yes (Lines, Quadratic & Cubic Béziers in CDR ticks `254000/72`) | Yes (`PolyCurve`), but `BUGS.md` documents 29 unpatched serialization bugs | Unknown internal representation |
| **Editable Text** | Parsed as `Point`/`Area` text; written to `txtd` (paragraph) or `CCMETA` `ATXT` (`ArtisticText` renders as solid bars in `libcdr`; `"textAs":"outlines"` renders accurately as curves) | **Rejected (`exit 3`)** if `<text>` present in SVG | Unknown |
| **Embedded Raster Images** | Parsed from PDF (`ImageBlob`); written inside private `CCMETA` `BMP `, **not** standard `bmp `/`CDIB` chunks (`libcdr` omits raster rendering) | **Rejected (`exit 3`)** on `<image>` (`不支持:位图不支持`) | Claimed |
| **CMYK Preservation** | Yes (`colorMode: cmyk`, `fild` `color_model = 2` confirmed on DeviceCMYK PDFs; ICC CMYK handled in `import_color.rs`) | RGB only (`svgprep` flattens & degrades color model) | Unknown |
| **ICC Profile Tagging** | PDF import preserves CMYK/Gray/Spot ink channels; no custom ICC profile chunk written in CDR output | None | Unknown |
| **Gradients** | Genuine `fild` Type 2 Fountain (Linear, Radial, Conical, Square) | Collapsed to mean flat color (gradient stops discarded) | Unknown |
| **Transparency / Blends** | Emits `trns` chunks & group opacity (`omta`); `libcdr-0.1.7` rendered CDR7 overlaps opaque | Discarded / flattened | Unknown |
| **Clipping Masks** | Maps to Corel `LIST pclp` (`PowerClip`), but `corel-import` copies child fill onto clip frame and `libcdr` ignores hard clip | Dropped by `svgprep` (`<clipPath>`, `<mask>`) | Unknown |
| **Page Dimensions & Multipage** | Multi-artboard PDFs map 1-to-1 to CDR `LIST page` + `mcfg` dimensions | Single-page only; ignores dimensions (`BUGS.md` notes multi-page `ixpg` always points to page 1) | Claimed |
| **34-PDF Benchmark Pass Rate** | **31/34** valid inputs converted (`31/31` opened in `libcdr` for `CDR7`) | **26/31** SVG-preprocessed (`5/31` failed `exit 3`), **0/2** tested `--pack` `.cdr` files opened in `libcdr` | Not called (cost / privacy policy blocks live upload) |
| **Resource / Memory** | Runtime: `42–4,493 ms`, `19.1–29.9 MB` RSS. Build: `~34 min`, `~2.25 GB` RSS peak | Runtime `<100 ms` Python script; requires `pdftocairo` subprocess | Zero local CPU; network latency + 25 MB / 50 req/mo Sandbox cap |

## Direct PDF vs PDF→SVG→CDR Finding (`CoralCraft`)

Benchmarking CoralCraft directly on PDF (`coralcraft-cli`) vs preprocessing PDF via `pdftocairo -svg`:
1. **CMYK Destruction**: Direct PDF→CDR7 (`12_cmyk_pure_swatches.pdf`) preserved `"colorMode": "cmyk"` and native binary CDR CMYK fills (`color_model = 2`), whereas PDF→SVG→CDR7 coerced every swatch into sRGB (`color_model = 5`).
2. **Multiply Blend Failure**: Direct PDF→CDR7 (`16_transparency_multiply_blend.pdf`) produced `2.81%` pixel MAE; `pdftocairo -svg`→CDR7 degraded to **`92.26%` pixel MAE** due to rasterized SVG blend handling.
3. **Bézier Precision**: `02_bezier_curves.pdf` measured **`0.10%` MAE** directly vs **`13.41%` MAE** via `pdftocairo -svg`.
4. **Where SVG accidentally looked closer (`04_embedded_font_subset`, `06_unicode`)**: Only because `pdftocairo -svg` pre-outlined glyphs to SVG `<path>`, avoiding CoralCraft's default `"textAs": "text"` `CCMETA`-only `ATXT` limitation. Passing **`"textAs": "outlines"` directly to CoralCraft PDF import** achieves the same crisp glyph outlines (`03`: `0.13%`, `06`: `0.84%`, `24`: `0.09%`) **without losing native CMYK or Bézier fidelity**.
