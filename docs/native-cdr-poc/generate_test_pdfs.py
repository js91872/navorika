#!/usr/bin/env python3
"""Generate 34 representative test PDFs for Phase 2 native PDF-to-CDR evaluation."""

import io
import math
import os
import struct
import subprocess
import zlib
from pathlib import Path

import cairo
from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = Path(
    "/home/jaspal/.gemini/antigravity-cli/brain/a0f57be8-e179-44ee-8a18-e5eddf8158d1/scratch/test_corpus/pdfs"
)
OUT_DIR.mkdir(parents=True, exist_ok=True)


def write_raw_pdf(path: Path, objects: list[bytes], catalog_num: int = 1) -> None:
    """Build a valid cross-reference PDF 1.4 file from numbered object bodies (1-based)."""
    buf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for idx, body in enumerate(objects, start=1):
        offsets.append(len(buf))
        buf.extend(f"{idx} 0 obj\n".encode("ascii"))
        buf.extend(body)
        if not body.endswith(b"\n"):
            buf.extend(b"\n")
        buf.extend(b"endobj\n")
    xref_pos = len(buf)
    buf.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    buf.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root {catalog_num} 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "ascii"
        )
    )
    path.write_bytes(bytes(buf))


def single_page_raw_pdf(path: Path, width_pt: float, height_pt: float, content: bytes, extra_res: str = "") -> None:
    stream_obj = (
        f"<< /Length {len(content)} >>\nstream\n".encode("ascii")
        + content
        + b"\nendstream"
    )
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {width_pt:.2f} {height_pt:.2f}] /Resources << {extra_res} >> /Contents 4 0 R >>".encode(
            "ascii"
        ),
        stream_obj,
    ]
    write_raw_pdf(path, objs)


def cairo_pdf(name: str, width: float, height: float, draw_fn) -> Path:
    path = OUT_DIR / name
    surf = cairo.PDFSurface(str(path), width, height)
    ctx = cairo.Context(surf)
    draw_fn(ctx, surf, width, height)
    surf.finish()
    return path


def pil_to_cairo_surface(im: Image.Image) -> cairo.ImageSurface:
    rgba = im.convert("RGBA")
    # Cairo ARGB32 uses premultiplied BGRA on little-endian
    r, g, b, a = rgba.split()
    bgra = Image.merge("RGBA", (b, g, r, a))
    raw = bytearray(bgra.tobytes())
    return cairo.ImageSurface.create_for_data(raw, cairo.FORMAT_ARGB32, im.width, im.height)


# 01: Simple vector shapes
def gen_01(ctx, _surf, w, h):
    ctx.set_source_rgb(0.9, 0.2, 0.15)
    ctx.rectangle(60, 60, 180, 110)
    ctx.fill_preserve()
    ctx.set_source_rgb(0.1, 0.1, 0.1)
    ctx.set_line_width(3)
    ctx.stroke()

    ctx.save()
    ctx.translate(380, 140)
    ctx.scale(80, 55)
    ctx.arc(0, 0, 1, 0, 2 * math.pi)
    ctx.restore()
    ctx.set_source_rgb(0.15, 0.55, 0.85)
    ctx.fill_preserve()
    ctx.set_source_rgb(0, 0, 0)
    ctx.set_line_width(2)
    ctx.stroke()

    ctx.move_to(100, 320)
    ctx.line_to(260, 250)
    ctx.line_to(420, 340)
    ctx.close_path()
    ctx.set_source_rgb(0.2, 0.75, 0.35)
    ctx.fill_preserve()
    ctx.set_source_rgb(0.05, 0.2, 0.05)
    ctx.set_line_width(2.5)
    ctx.stroke()


# 02: Bezier curves (cubic + spiral + dashed strokes)
def gen_02(ctx, _surf, w, h):
    ctx.set_line_width(4)
    ctx.set_source_rgb(0.55, 0.1, 0.75)
    ctx.move_to(60, 220)
    ctx.curve_to(140, 40, 260, 400, 360, 180)
    ctx.curve_to(420, 60, 500, 340, 540, 160)
    ctx.stroke()

    # Closed compound teardrop with cubic handles + dash pattern
    ctx.set_dash([12, 6, 3, 6])
    ctx.set_source_rgb(0.95, 0.45, 0.05)
    ctx.move_to(280, 460)
    ctx.curve_to(120, 380, 150, 640, 280, 690)
    ctx.curve_to(410, 640, 440, 380, 280, 460)
    ctx.close_path()
    ctx.fill_preserve()
    ctx.set_source_rgb(0.1, 0.1, 0.1)
    ctx.set_line_width(2)
    ctx.stroke()


# 03: Editable text basic (standard Type 1 / Liberation Sans)
def gen_03(ctx, _surf, w, h):
    ctx.select_font_face("Liberation Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    ctx.set_font_size(28)
    ctx.set_source_rgb(0.1, 0.15, 0.35)
    ctx.move_to(50, 90)
    ctx.show_text("Navorika Native CDR Engine POC")

    ctx.select_font_face("Liberation Serif", cairo.FONT_SLANT_ITALIC, cairo.FONT_WEIGHT_NORMAL)
    ctx.set_font_size(18)
    ctx.set_source_rgb(0.2, 0.2, 0.2)
    ctx.move_to(50, 140)
    ctx.show_text("Editable text objects must retain selectable glyphs & metrics.")

    ctx.select_font_face("Liberation Mono", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
    ctx.set_font_size(14)
    ctx.move_to(50, 185)
    ctx.show_text("DIM: 210.0mm x 297.0mm  TOL: +-0.05mm  SCALE 1:1")


# 04: Embedded TrueType font subset (DejaVu Sans + DejaVu Serif)
def gen_04(ctx, _surf, w, h):
    ctx.select_font_face("DejaVu Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    ctx.set_font_size(26)
    ctx.set_source_rgb(0.05, 0.4, 0.25)
    ctx.move_to(50, 100)
    ctx.show_text("Embedded TrueType Subset Verification")
    ctx.select_font_face("DejaVu Serif", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
    ctx.set_font_size(16)
    ctx.move_to(50, 150)
    ctx.show_text("Ligatures & kerning check: fi fl WAVE AV To 0123456789")


# 05: Missing custom non-embedded font name (raw PDF referencing FakeBrandDisplayFont)
def gen_05_missing_font():
    content = (
        b"BT\n"
        b"/F1 24 Tf\n"
        b"50 720 Td\n"
        b"(Unembedded Missing Custom Font Test) Tj\n"
        b"/F2 16 Tf\n"
        b"0 -36 Td\n"
        b"(Standard Helvetica Unembedded Fallback Line) Tj\n"
        b"ET\n"
    )
    res = (
        "/Font << "
        "/F1 << /Type /Font /Subtype /Type1 /BaseFont /NavorikaNonExistentBrandDisplay >> "
        "/F2 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> "
        ">>"
    )
    single_page_raw_pdf(OUT_DIR / "05_missing_custom_font.pdf", 595.28, 841.89, content, res)


# 06: Unicode multilingual text
def gen_06(ctx, _surf, w, h):
    lines = [
        ("DejaVu Sans", 20, "Latin Extended: Café naïve résumé Zürich Ångström €99"),
        ("DejaVu Sans", 20, "Cyrillic (RU): Конвертер PDF в CDR — тест кириллицы"),
        ("DejaVu Sans", 20, "Greek: Δέλτα Γεωμετρία Σχεδίαση CAD 360°"),
        ("Noto Naskh Arabic", 22, "Arabic: اختبار تحويل النصوص العربية إلى كوريل درو"),
        ("Noto Looped Thai", 20, "Thai: ทดสอบการแปลงไฟล์ PDF เป็น CDR"),
        ("DejaVu Sans", 18, "Math/CAD Symbols: Ø42.5 ±0.02 ≤ ≥ ≠ ∑ ∫ √ ∞"),
    ]
    y = 80
    ctx.set_source_rgb(0.1, 0.1, 0.1)
    for fam, sz, txt in lines:
        ctx.select_font_face(fam, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
        ctx.set_font_size(sz)
        ctx.move_to(45, y)
        ctx.show_text(txt)
        y += 65


# 07: Embedded PNG raster image with alpha
def gen_07(ctx, _surf, w, h):
    im = Image.new("RGBA", (240, 180), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)
    for y in range(180):
        for x in range(240):
            r = int(255 * x / 239)
            g = int(255 * y / 179)
            b = 180
            a = 255 if ((x - 120) ** 2 + (y - 90) ** 2) < 82 ** 2 else 110
            im.putpixel((x, y), (r, g, b, a))
    draw.rectangle([20, 20, 219, 159], outline=(255, 255, 255, 255), width=4)
    img_surf = pil_to_cairo_surface(im)
    ctx.set_source_rgb(0.95, 0.92, 0.78)
    ctx.rectangle(50, 50, 320, 260)
    ctx.fill()
    ctx.save()
    ctx.translate(90, 90)
    ctx.set_source_surface(img_surf, 0, 0)
    ctx.paint()
    ctx.restore()


# 08: JPEG photographic raster (embedded DCTDecode stream in raw PDF)
def gen_08_jpeg_pdf():
    im = Image.new("RGB", (320, 220))
    for y in range(220):
        for x in range(320):
            im.putpixel((x, y), ((x * 2) % 255, (y * 2) % 255, int(128 + 120 * math.sin(x / 20.0))))
    jpg_io = io.BytesIO()
    im.save(jpg_io, format="JPEG", quality=88)
    jpg_bytes = jpg_io.getvalue()
    content = b"q\n320 0 0 220 120 420 cm\n/Im1 Do\nQ\n"
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>",
        f"<< /Length {len(content)} >>\nstream\n".encode("ascii") + content + b"\nendstream",
        f"<< /Type /XObject /Subtype /Image /Width 320 /Height 220 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length {len(jpg_bytes)} >>\nstream\n".encode(
            "ascii"
        )
        + jpg_bytes
        + b"\nendstream",
    ]
    write_raw_pdf(OUT_DIR / "08_raster_jpeg_photo.pdf", objs)


# 09: Mixed raster + vector + editable label
def gen_09(ctx, _surf, w, h):
    im = Image.new("RGB", (180, 120), (30, 80, 160))
    d = ImageDraw.Draw(im)
    d.ellipse([20, 15, 160, 105], fill=(245, 190, 40))
    img_surf = pil_to_cairo_surface(im)
    ctx.save()
    ctx.translate(70, 90)
    ctx.set_source_surface(img_surf, 0, 0)
    ctx.paint()
    ctx.restore()

    ctx.set_source_rgb(0.85, 0.15, 0.15)
    ctx.set_line_width(3)
    ctx.rectangle(65, 85, 190, 130)
    ctx.stroke()
    ctx.select_font_face("Liberation Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    ctx.set_font_size(18)
    ctx.set_source_rgb(0.1, 0.1, 0.1)
    ctx.move_to(70, 255)
    ctx.show_text("Mixed Artwork Layer Callout")


# 10: Multipage 3 pages
def gen_10(ctx, surf, w, h):
    colors = [(0.85, 0.2, 0.2), (0.15, 0.6, 0.3), (0.2, 0.35, 0.85)]
    for i, c in enumerate(colors, start=1):
        ctx.set_source_rgb(*c)
        ctx.rectangle(70, 80, 300, 180)
        ctx.fill()
        ctx.select_font_face("Liberation Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
        ctx.set_font_size(24)
        ctx.set_source_rgb(1, 1, 1)
        ctx.move_to(95, 175)
        ctx.show_text(f"Multipage Sheet {i} of 3")
        surf.show_page()


# 11: Multipage 5 pages mixed sizes (portrait + landscape)
def gen_11_mixed_pages():
    path = OUT_DIR / "11_multipage_5pages_mixed_sizes.pdf"
    surf = cairo.PDFSurface(str(path), 595.28, 841.89)
    ctx = cairo.Context(surf)
    sizes = [
        (595.28, 841.89, "Page 1: A4 Portrait"),
        (841.89, 595.28, "Page 2: A4 Landscape"),
        (612.0, 792.0, "Page 3: US Letter"),
        (1190.55, 841.89, "Page 4: A3 Landscape"),
        (419.53, 595.28, "Page 5: A5 Portrait"),
    ]
    for idx, (pw, ph, label) in enumerate(sizes):
        surf.set_size(pw, ph)
        ctx.set_source_rgb(0.96, 0.96, 0.98)
        ctx.rectangle(0, 0, pw, ph)
        ctx.fill()
        ctx.set_source_rgb(0.15, 0.25, 0.55)
        ctx.set_line_width(4)
        ctx.rectangle(24, 24, pw - 48, ph - 48)
        ctx.stroke()
        ctx.select_font_face("Liberation Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
        ctx.set_font_size(22)
        ctx.move_to(50, 90)
        ctx.show_text(label)
        surf.show_page()
    surf.finish()


# 12 & 13: CMYK print artwork (raw PDF DeviceCMYK)
def gen_12_cmyk_swatches():
    content = (
        b"1 0 0 0 k 60 660 100 100 re f\n"
        b"0 1 0 0 k 180 660 100 100 re f\n"
        b"0 0 1 0 k 300 660 100 100 re f\n"
        b"0 0 0 1 k 420 660 100 100 re f\n"
        b"0.15 0.85 0.90 0.05 k 0 0 0 1 K 3 w 60 480 460 120 re B\n"
        b"BT /F1 18 Tf 0 0 0 1 k 60 625 Td (CMYK 100C / 100M / 100Y / 100K Process Swatches) Tj ET\n"
    )
    res = "/Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >>"
    single_page_raw_pdf(OUT_DIR / "12_cmyk_pure_swatches.pdf", 595.28, 841.89, content, res)


def gen_13_cmyk_brochure():
    # Registration crop marks + bleed zone + CMYK fills
    content = (
        b"0.05 0.10 0.0 0.0 k 18 18 559.28 805.89 re f\n"
        b"0.95 0.45 0.0 0.15 k 36 620 523.28 160 re f\n"
        b"0 0.88 0.92 0.05 k 36 420 240 160 re f\n"
        b"0.60 0.0 0.90 0.10 k 319.28 420 240 160 re f\n"
        # Trim marks in 100% four-color registration K
        b"1 1 1 1 K 0.5 w 10 36 m 28 36 l S 36 10 m 36 28 l S\n"
        b"BT /F1 26 Tf 0 0 0 0 k 56 700 Td (PRINT PRESS CMYK + BLEED) Tj ET\n"
        b"BT /F1 14 Tf 0 0 0 1 k 56 665 Td (3mm Trim / Registration Marks Specimen) Tj ET\n"
    )
    res = "/Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> >>"
    single_page_raw_pdf(OUT_DIR / "13_cmyk_print_brochure.pdf", 595.28, 841.89, content, res)


# 14: RGB sRGB vibrant artwork
def gen_14(ctx, _surf, w, h):
    swatches = [
        (1.0, 0.0, 0.35),
        (0.0, 0.85, 0.95),
        (0.15, 0.95, 0.25),
        (1.0, 0.85, 0.0),
        (0.5, 0.2, 1.0),
    ]
    for i, c in enumerate(swatches):
        ctx.set_source_rgb(*c)
        ctx.arc(100 + i * 90, 220, 42, 0, 2 * math.pi)
        ctx.fill()


# 15 & 16: Transparency (RGBA overlap + Multiply blend)
def gen_15(ctx, _surf, w, h):
    ctx.set_source_rgba(0.95, 0.15, 0.15, 0.55)
    ctx.arc(200, 220, 110, 0, 2 * math.pi)
    ctx.fill()
    ctx.set_source_rgba(0.15, 0.45, 0.95, 0.55)
    ctx.arc(310, 220, 110, 0, 2 * math.pi)
    ctx.fill()
    ctx.set_source_rgba(0.15, 0.85, 0.35, 0.55)
    ctx.arc(255, 315, 110, 0, 2 * math.pi)
    ctx.fill()


def gen_16(ctx, _surf, w, h):
    ctx.set_source_rgb(0.98, 0.85, 0.25)
    ctx.rectangle(80, 80, 260, 260)
    ctx.fill()
    ctx.set_operator(cairo.OPERATOR_MULTIPLY)
    ctx.set_source_rgba(0.1, 0.65, 0.95, 0.8)
    ctx.arc(270, 240, 130, 0, 2 * math.pi)
    ctx.fill()
    ctx.set_operator(cairo.OPERATOR_OVER)


# 17 & 18: Gradients (linear + radial)
def gen_17(ctx, _surf, w, h):
    pat = cairo.LinearGradient(60, 80, 500, 320)
    pat.add_color_stop_rgb(0.0, 0.95, 0.15, 0.2)
    pat.add_color_stop_rgb(0.5, 0.98, 0.75, 0.1)
    pat.add_color_stop_rgb(1.0, 0.1, 0.35, 0.9)
    ctx.set_source(pat)
    ctx.rectangle(60, 80, 440, 240)
    ctx.fill()


def gen_18(ctx, _surf, w, h):
    pat = cairo.RadialGradient(260, 260, 15, 290, 280, 190)
    pat.add_color_stop_rgb(0.0, 1.0, 1.0, 0.9)
    pat.add_color_stop_rgb(0.45, 0.95, 0.35, 0.1)
    pat.add_color_stop_rgb(1.0, 0.25, 0.05, 0.4)
    ctx.set_source(pat)
    ctx.arc(290, 280, 190, 0, 2 * math.pi)
    ctx.fill()


# 19: Clipping mask (star clip over stripes + gradient)
def gen_19(ctx, _surf, w, h):
    ctx.save()
    cx, cy = 280, 280
    for i in range(10):
        ang = i * math.pi / 5.0 - math.pi / 2.0
        r = 160 if i % 2 == 0 else 70
        x = cx + r * math.cos(ang)
        y = cy + r * math.sin(ang)
        if i == 0:
            ctx.move_to(x, y)
        else:
            ctx.line_to(x, y)
    ctx.close_path()
    ctx.clip()
    for s in range(0, 400, 24):
        ctx.set_source_rgb(0.95 if (s // 24) % 2 == 0 else 0.1, 0.3, 0.75)
        ctx.rectangle(100, 100 + s, 360, 18)
        ctx.fill()
    ctx.restore()


# 20: Rotated & skewed transforms
def gen_20(ctx, _surf, w, h):
    for deg in (0, 15, 35, 60):
        ctx.save()
        ctx.translate(280, 320)
        ctx.rotate(math.radians(deg))
        ctx.set_source_rgba(0.15 + deg / 90.0, 0.35, 0.85, 0.7)
        ctx.rectangle(-90, -35, 180, 70)
        ctx.fill_preserve()
        ctx.set_source_rgb(0, 0, 0)
        ctx.set_line_width(1.5)
        ctx.stroke()
        ctx.restore()

    ctx.save()
    ctx.translate(140, 560)
    ctx.rotate(math.radians(-22))
    ctx.select_font_face("Liberation Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    ctx.set_font_size(22)
    ctx.set_source_rgb(0.75, 0.1, 0.2)
    ctx.move_to(0, 0)
    ctx.show_text("Rotated Label -22 deg")
    ctx.restore()


# 21, 22, 23: Paper sizes
def gen_paper(name, pw, ph, label):
    def draw(ctx, _s, w, h):
        ctx.set_source_rgb(0.1, 0.2, 0.4)
        ctx.set_line_width(3)
        ctx.rectangle(20, 20, w - 40, h - 40)
        ctx.stroke()
        ctx.select_font_face("Liberation Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
        ctx.set_font_size(24)
        ctx.move_to(50, 90)
        ctx.show_text(f"{label} ({w:.1f} x {h:.1f} pt)")
    return cairo_pdf(name, pw, ph, draw)


# 24: CAD Engineering flange drawing
def gen_24(ctx, _surf, w, h):
    # A3 landscape engineering sheet
    ctx.set_source_rgb(0, 0, 0)
    ctx.set_line_width(1.5)
    ctx.rectangle(28, 28, w - 56, h - 56)
    ctx.stroke()
    # Title block bottom-right
    ctx.rectangle(w - 310, h - 110, 282, 82)
    ctx.stroke()
    ctx.select_font_face("Liberation Mono", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    ctx.set_font_size(13)
    ctx.move_to(w - 295, h - 80)
    ctx.show_text("DWG NO: NV-FLG-402   REV B")
    ctx.move_to(w - 295, h - 52)
    ctx.show_text("UNITS: MM   SCALE 1:1   ISO A3")

    # Concentric pitch circles + bolt holes
    cx, cy = 440, 380
    ctx.set_line_width(2.0)
    for rad in (210, 155, 85):
        if rad == 155:
            ctx.set_dash([14, 5, 3, 5])
            ctx.set_line_width(1.0)
            ctx.set_source_rgb(0.8, 0.1, 0.1)
        else:
            ctx.set_dash([])
            ctx.set_line_width(2.2)
            ctx.set_source_rgb(0, 0, 0)
        ctx.arc(cx, cy, rad, 0, 2 * math.pi)
        ctx.stroke()

    ctx.set_dash([])
    ctx.set_line_width(1.6)
    for k in range(8):
        a = k * math.pi / 4.0
        bx = cx + 155 * math.cos(a)
        by = cy + 155 * math.sin(a)
        ctx.arc(bx, by, 18, 0, 2 * math.pi)
        ctx.stroke()


# 25: CAD Floorplan dimensions
def gen_25(ctx, _surf, w, h):
    ctx.set_source_rgb(0.1, 0.1, 0.15)
    ctx.set_line_width(4)
    ctx.rectangle(80, 90, 430, 310)
    ctx.stroke()
    ctx.set_line_width(2.5)
    ctx.move_to(280, 90)
    ctx.line_to(280, 400)
    ctx.move_to(80, 235)
    ctx.line_to(280, 235)
    ctx.stroke()
    # Door arc
    ctx.set_line_width(1.2)
    ctx.arc(280, 310, 42, 0, math.pi / 2)
    ctx.stroke()
    ctx.select_font_face("Liberation Mono", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
    ctx.set_font_size(14)
    ctx.move_to(140, 165)
    ctx.show_text("STUDIO A (4.2m x 3.1m)")
    ctx.move_to(340, 240)
    ctx.show_text("WORKSHOP (3.8m x 6.2m)")


# 26 & 27: Logos
def gen_26(ctx, _surf, w, h):
    # Emblem badge vector logo
    ctx.set_source_rgb(0.08, 0.12, 0.28)
    ctx.arc(290, 260, 140, 0, 2 * math.pi)
    ctx.fill()
    ctx.set_source_rgb(0.98, 0.65, 0.1)
    ctx.arc(290, 260, 122, 0, 2 * math.pi)
    ctx.set_line_width(6)
    ctx.stroke()
    # Inner geometric N mark
    ctx.set_source_rgb(1, 1, 1)
    ctx.move_to(230, 325)
    ctx.line_to(230, 195)
    ctx.line_to(262, 195)
    ctx.line_to(318, 280)
    ctx.line_to(318, 195)
    ctx.line_to(350, 195)
    ctx.line_to(350, 325)
    ctx.line_to(318, 325)
    ctx.line_to(262, 240)
    ctx.line_to(262, 325)
    ctx.close_path()
    ctx.fill()


def gen_27(ctx, _surf, w, h):
    ctx.set_source_rgb(0.85, 0.12, 0.18)
    ctx.rectangle(70, 160, 64, 64)
    ctx.fill()
    ctx.select_font_face("Liberation Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    ctx.set_font_size(46)
    ctx.set_source_rgb(0.08, 0.1, 0.14)
    ctx.move_to(152, 210)
    ctx.show_text("NAVORIKA")


# 28 & 29: Scanned documents (image-only PDF)
def gen_28_scanned():
    im = Image.new("RGB", (620, 860), (244, 241, 232))
    d = ImageDraw.Draw(im)
    d.rectangle([40, 40, 580, 820], outline=(80, 80, 80), width=2)
    for y in range(110, 760, 34):
        d.line([70, y, 540, y], fill=(160, 160, 155), width=2)
    d.text((80, 70), "SCANNED ENGINEERING MEMO #2026-CDR", fill=(30, 30, 30))
    im = im.filter(ImageFilter.GaussianBlur(0.4))
    jpg = io.BytesIO()
    im.save(jpg, format="JPEG", quality=78)
    jb = jpg.getvalue()
    content = b"q\n595.28 0 0 841.89 0 0 cm\n/Im1 Do\nQ\n"
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>",
        f"<< /Length {len(content)} >>\nstream\n".encode("ascii") + content + b"\nendstream",
        f"<< /Type /XObject /Subtype /Image /Width 620 /Height 860 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length {len(jb)} >>\nstream\n".encode(
            "ascii"
        )
        + jb
        + b"\nendstream",
    ]
    write_raw_pdf(OUT_DIR / "28_scanned_document_150dpi.pdf", objs)


def gen_29_scanned_skewed():
    im = Image.new("RGB", (500, 700), (235, 232, 224))
    d = ImageDraw.Draw(im)
    d.rectangle([60, 80, 440, 620], fill=(252, 252, 250), outline=(40, 40, 40), width=3)
    d.text((95, 130), "INVOICE #8841 - SCANNED RECEIPT", fill=(20, 20, 20))
    im = im.rotate(2.4, expand=False, fillcolor=(220, 220, 215))
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=72)
    jb = buf.getvalue()
    content = b"q\n500 0 0 700 0 0 cm\n/Im1 Do\nQ\n"
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 700] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>",
        f"<< /Length {len(content)} >>\nstream\n".encode("ascii") + content + b"\nendstream",
        f"<< /Type /XObject /Subtype /Image /Width 500 /Height 700 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length {len(jb)} >>\nstream\n".encode(
            "ascii"
        )
        + jb
        + b"\nendstream",
    ]
    write_raw_pdf(OUT_DIR / "29_scanned_skewed_receipt.pdf", objs)


# 30: Encrypted / password-protected PDF via Ghostscript
def gen_30_encrypted():
    src = OUT_DIR / "01_simple_shapes.pdf"
    dst = OUT_DIR / "30_encrypted_user_pass.pdf"
    subprocess.run(
        [
            "gs",
            "-q",
            "-dNOPAUSE",
            "-dBATCH",
            "-dSAFER",
            "-sDEVICE=pdfwrite",
            "-sUserPassword=navorika-secret",
            "-sOwnerPassword=navorika-owner",
            "-dEncryptionR=3",
            "-dKeyLength=128",
            f"-sOutputFile={dst}",
            str(src),
        ],
        check=True,
    )


# 31 & 32: Malformed / corrupted PDFs
def gen_31_and_32_malformed():
    valid_bytes = (OUT_DIR / "01_simple_shapes.pdf").read_bytes()
    (OUT_DIR / "31_malformed_truncated_eof.pdf").write_bytes(valid_bytes[: len(valid_bytes) // 3])
    (OUT_DIR / "32_malformed_not_a_pdf.pdf").write_bytes(b"%PDF-1.7\nGARBAGE CORRUPTED BODY WITHOUT XREF OR TRAILER\n")


# 33: Large vector complexity (2,000 objects on 1 sheet)
def gen_33(ctx, _surf, w, h):
    ctx.set_line_width(0.8)
    for row in range(40):
        for col in range(50):
            x = 24 + col * 11
            y = 24 + row * 18
            ctx.set_source_rgb((row / 40.0), (col / 50.0), 0.5)
            ctx.rectangle(x, y, 8, 12)
            ctx.fill()


# 34: Large 12-page mixed vector + text + shapes document
def gen_34(ctx, surf, w, h):
    for p in range(1, 13):
        ctx.set_source_rgb(0.98, 0.98, 0.99)
        ctx.rectangle(0, 0, w, h)
        ctx.fill()
        for k in range(25):
            ctx.set_source_rgba((p * 0.08) % 1.0, (k * 0.04) % 1.0, 0.65, 0.75)
            ctx.arc(80 + (k % 5) * 105, 160 + (k // 5) * 120, 32, 0, 2 * math.pi)
            ctx.fill()
        ctx.select_font_face("Liberation Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
        ctx.set_font_size(20)
        ctx.set_source_rgb(0.1, 0.1, 0.1)
        ctx.move_to(50, 75)
        ctx.show_text(f"Large Catalog Page {p:02d} / 12")
        surf.show_page()


def main():
    cairo_pdf("01_simple_shapes.pdf", 595.28, 841.89, gen_01)
    cairo_pdf("02_bezier_curves.pdf", 595.28, 841.89, gen_02)
    cairo_pdf("03_editable_text_basic.pdf", 595.28, 841.89, gen_03)
    cairo_pdf("04_embedded_font_subset.pdf", 595.28, 841.89, gen_04)
    gen_05_missing_font()
    cairo_pdf("06_unicode_multilingual.pdf", 680, 520, gen_06)
    cairo_pdf("07_raster_png_embedded.pdf", 595.28, 841.89, gen_07)
    gen_08_jpeg_pdf()
    cairo_pdf("09_mixed_raster_vector.pdf", 595.28, 841.89, gen_09)
    cairo_pdf("10_multipage_3pages.pdf", 595.28, 841.89, gen_10)
    gen_11_mixed_pages()
    gen_12_cmyk_swatches()
    gen_13_cmyk_brochure()
    cairo_pdf("14_rgb_srgb_artwork.pdf", 595.28, 841.89, gen_14)
    cairo_pdf("15_transparency_alpha_overlaps.pdf", 595.28, 841.89, gen_15)
    cairo_pdf("16_transparency_multiply_blend.pdf", 595.28, 841.89, gen_16)
    cairo_pdf("17_gradient_linear_axial.pdf", 595.28, 841.89, gen_17)
    cairo_pdf("18_gradient_radial.pdf", 595.28, 841.89, gen_18)
    cairo_pdf("19_clipping_mask_star_circle.pdf", 595.28, 841.89, gen_19)
    cairo_pdf("20_rotated_transformed_objects.pdf", 595.28, 841.89, gen_20)
    gen_paper("21_paper_letter.pdf", 612.0, 792.0, "US Letter")
    gen_paper("22_paper_a3_landscape.pdf", 1190.55, 841.89, "ISO A3 Landscape")
    gen_paper("23_paper_tabloid.pdf", 792.0, 1224.0, "ANSI B Tabloid")
    cairo_pdf("24_cad_engineering_flange.pdf", 1190.55, 841.89, gen_24)
    cairo_pdf("25_cad_floorplan_dimensions.pdf", 595.28, 841.89, gen_25)
    cairo_pdf("26_vector_logo_badge.pdf", 595.28, 595.28, gen_26)
    cairo_pdf("27_wordmark_logo.pdf", 595.28, 420.0, gen_27)
    gen_28_scanned()
    gen_29_scanned_skewed()
    gen_30_encrypted()
    gen_31_and_32_malformed()
    cairo_pdf("33_large_2000_vectors.pdf", 595.28, 841.89, gen_33)
    cairo_pdf("34_large_12pages_mixed.pdf", 595.28, 841.89, gen_34)
    files = sorted(OUT_DIR.glob("*.pdf"))
    print(f"Generated {len(files)} test PDFs in {OUT_DIR}")


if __name__ == "__main__":
    main()
