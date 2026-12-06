#!/usr/bin/env python3
"""Exercise CDR7 conversion with generated PDFs and an optional supplied reproducer."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import zlib

SAMPLE_SHA256 = "229defbb0cee6f02673a5cde290d0673e75a0dc31cec43989c8ab2a4eca7e1bb"
CURVE_LIMIT = b"cdr_curve_points limit is 65535"


def write_pdf(path, operators):
    data = zlib.compress(operators)
    objects = (
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        f"<< /Length {len(data)} /Filter /FlateDecode >>\nstream\n".encode()
        + data + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    )
    output = bytearray(b"%PDF-1.4\n")
    xref = [0]
    for index, obj in enumerate(objects, 1):
        xref.append(len(output))
        output += f"{index} 0 obj\n".encode() + obj + b"\nendobj\n"
    offset = len(output)
    output += f"xref\n0 {len(xref)}\n0000000000 65535 f \n".encode()
    for position in xref[1:]:
        output += f"{position:010d} 00000 n \n".encode()
    output += f"trailer\n<< /Size {len(xref)} /Root 1 0 R >>\nstartxref\n{offset}\n%%EOF\n".encode()
    path.write_bytes(output)


def make_fixtures(directory):
    text = directory / "long-glyph-outlines.pdf"
    write_pdf(text, b"BT /F1 8 Tf 12 TL 20 765 Td\n" + (
        b"(BOaegpQqO0P698dBOaegpQqO0P698dBOaegpQqO0P698dBOaegpQqO0P698d) Tj T*\n" * 60
    ) + b"ET\n")
    # A single closed vector contour, with nondegenerate cubic segments.
    # 1 move + 21,844 cubics * 3 points + 2 lines = 65,535.
    curve = b"0 0 m\n" + b"4 0 10 4 10 10 c\n4 10 0 4 0 0 c\n" * 10_922
    vectors = []
    for count in (65_535, 65_536):
        path = directory / f"compound-curve-{count}.pdf"
        lines = b"20 20 l\n" + (b"40 20 l\n" if count == 65_536 else b"") + b"0 0 l\n"
        write_pdf(path, b"1 0 0 1 50 50 cm\n" + curve + lines + b"h f\n")
        vectors.append(path)
    return [text, *vectors]


def convert(binary, source, destination, password=None):
    open_params = {"path": str(source.resolve()), "textAs": "outlines"}
    if password is not None:
        open_params["password"] = password
    steps = [
        {"command": "document.open", "params": open_params},
        {"command": "document.export", "params": {"path": str(destination.resolve()), "cdrVersion": "cdr7"}},
    ]
    return subprocess.run(
        [str(binary.resolve()), "run", "--commands", "-"],
        input=json.dumps(steps).encode(),
        capture_output=True,
        timeout=60,
        env={**os.environ, "CORALCRAFT_NO_PREFS": "1"},
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path)
    parser.add_argument("--sample", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="cdr7-curves-") as directory:
        fixtures = make_fixtures(Path(directory))
        if args.sample:
            assert hashlib.sha256(args.sample.read_bytes()).hexdigest() == SAMPLE_SHA256
            fixtures.append(args.sample)
        for fixture in fixtures:
            destination = Path(directory) / f"{fixture.stem}.cdr"
            result = convert(args.binary, fixture, destination)
            if fixture.stem == "compound-curve-65536":
                assert result.returncode and CURVE_LIMIT in result.stderr, result.stderr
                assert not destination.exists()
            else:
                assert result.returncode == 0, result.stderr
                data = destination.read_bytes()
                assert data[:4] == b"RIFF" and data[8:12] == b"CDR7", data[:12]
                assert int.from_bytes(data[4:8], "little") + 8 == len(data)
            print(f"PASS {fixture.name}")


if __name__ == "__main__":
    main()
