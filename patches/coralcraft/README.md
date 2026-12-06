# CoralCraft Patch Series

- **Upstream repository:** `https://github.com/yupoet/coralcraft`
- **Pinned upstream commit:** `b1a563bd09221c15c3491015f0e414a1d9ce9adb`
- **Upstream licensing:** `MIT OR Apache-2.0` (retained intact in `UPSTREAM_LICENSE-MIT`, `UPSTREAM_LICENSE-APACHE`, and `UPSTREAM_NOTICE`).

## Patches

1. [`0001-cdr-zorder-rimage-bmp-and-opacity.patch`](./0001-cdr-zorder-rimage-bmp-and-opacity.patch)
   - **Z-order parity (`crates/cdr/src/parse.rs`):** Aligns CDR RIFF / CDRX6 / CMX1 writer and reader traversal with CDR front-to-back object stacking (`encode_object_into_layer_ext`, `write_riff_document`, `write_cdrx6_zip_document`, `write_cmx1_document`, `parse_page_chunk`, `collect_loose_objects_recursive`, `parse_object_chunk`), while preserving nested group order and container semantics.
   - **Standard CDR7 bitmap resources & `loda` `0x05` (`crates/cdr/src/parse.rs`):** Emits standard CDR7 `bmp ` `RImage` resources (`colorModel=1` BGR24 and `colorModel=5` Grayscale8, bottom-up rows, optional 8-bit `RI` alpha mask) referenced by `loda` `chunk_type = 0x05` records with affine transform bounds, alongside `CCMETA BMPR` round-trip metadata.
   - **Uniform object opacity & PowerClip ordering (`crates/cdr/src/parse.rs`):** Moves `LIST pclp` child containers after the parent `loda` record in CDR RIFF streams and encodes non-unit opacity via `loda` arg `0x1f40`.
   - **Regression tests (`crates/cdr/src/lib.rs`):** Adds `write_cdr7_emits_front_to_back_zorder_standard_rimage_bitmap_and_opacity`.

2. [`0002-corel-import-clip-booleans-opacity-and-bitmap-affine.patch`](./0002-corel-import-clip-booleans-opacity-and-bitmap-affine.patch)
   - **Clip-group boolean & raster cropping (`Cargo.lock`, `crates/corel-import/Cargo.toml`, `crates/corel-import/src/lib.rs`):** Links `vectorcraft-pathops` into `corel-import` and resolves non-PowerClip PDF clipping groups (`NodeKind::Group` with `clip: true`) via 2D vector boolean intersection (`try_boolean` + `outline_stroke`) and axis-aligned raster cropping instead of emitting invisible clip frames or `LIST pclp` PowerClip groups.
   - **Paint opacity folding & bitmap affine preservation (`crates/corel-import/src/lib.rs`):** Folds `FillLayer`/`StrokeLayer` opacity onto vector nodes (skipping tessellated mesh children) and retains full affine matrices on `NodeKind::Image` nodes for rotated/skewed raster fidelity.
   - **Regression tests (`crates/corel-import/src/lib.rs`):** Adds `pdf_clip_group_uses_boolean_intersection_preserves_fill_opacity_and_image_affine`.

3. [`0003-corel-import-detect-bitmap-alpha-mask.patch`](./0003-corel-import-detect-bitmap-alpha-mask.patch)
   - **Transparent raster alpha-mask detection (`crates/corel-import/src/lib.rs`):** Detects embedded raster bitmaps with `alpha < 255` (`bitmap_alpha_mask`) in both `NodeKind::Image` and `crop_axis_aligned_image_to_cdr`, emitting `BITMAP_ALPHA_MASK_WARNING` in `ExportWarningLedger` so callers can warn or reject rather than silently emitting CDR files that render opaque black regions in viewers without `RI` alpha-mask support.
   - **Regression tests (`crates/corel-import/src/lib.rs`):** Adds `bitmap_with_alpha_channel_emits_explicit_warning`.

4. [`0004-split-oversized-glyph-outlines.patch`](./0004-split-oversized-glyph-outlines.patch)
   - Counts encoded points while the PDF importer appends complete glyphs. Oversized solid-fill runs are divided only along gaps between disjoint glyph bounds, keeping counters and overlapping glyphs together.
   - Writes standard grayscale lightness while retaining CoralCraft ink coverage metadata. The supplied PDF uses grayscale for its white background and dark text.
   - Preserves the CDR7 point limit. Runs without a safe split and oversized ordinary vector paths reach the existing explicit encoder rejection.

## Applying & Verifying

```bash
git clone https://github.com/yupoet/coralcraft.git
cd coralcraft
git checkout b1a563bd09221c15c3491015f0e414a1d9ce9adb
git apply /path/to/navorika/patches/coralcraft/0001-cdr-zorder-rimage-bmp-and-opacity.patch
git apply /path/to/navorika/patches/coralcraft/0002-corel-import-clip-booleans-opacity-and-bitmap-affine.patch
git apply /path/to/navorika/patches/coralcraft/0003-corel-import-detect-bitmap-alpha-mask.patch
git apply /path/to/navorika/patches/coralcraft/0004-split-oversized-glyph-outlines.patch
cargo test -p vectorcraft-pdf curve_split_tests
cargo test -p coralcraft-cdr -p corel-import
cargo build --release --locked -p coralcraft-cli
```
