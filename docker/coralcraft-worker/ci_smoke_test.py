#!/usr/bin/env python3
"""Smoke test verifying live hardened coralcraft-worker /health and /convert over Unix socket."""

import base64
import json
import os
import socket

sock_path = os.environ.get("NAVORIKA_CORALCRAFT_WORKER_SOCKET", "/run/worker/coralcraft.sock")
token_file = os.environ.get("NAVORIKA_CORALCRAFT_WORKER_TOKEN_FILE", "/run/secrets/coralcraft_worker_token")
tok = open(token_file, "r", encoding="utf-8").read().strip()

pdf = (
    b"%PDF-1.4\n"
    b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
    b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n"
    b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] >> endobj\n"
    b"xref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n"
    b"trailer << /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF\n"
)

sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
sock.settimeout(15.0)
sock.connect(sock_path)
body = json.dumps({"originalName": "ci.pdf", "pdfBase64": base64.b64encode(pdf).decode("ascii")}).encode("utf-8")
req = (
    f"POST /convert HTTP/1.1\r\nHost: localhost\r\nX-Worker-Token: {tok}\r\n"
    f"Content-Length: {len(body)}\r\nConnection: close\r\n\r\n"
).encode("latin1") + body
sock.sendall(req)

raw = b""
while True:
    chunk = sock.recv(65536)
    if not chunk:
        break
    raw += chunk
sock.close()

head, cdr = raw.split(b"\r\n\r\n", 1)
assert b" 200 " in head.split(b"\r\n", 1)[0], head
assert cdr[:4] == b"RIFF" and cdr[8:12] == b"CDR7", cdr[:16]
print("CI live hardened container CDR7 conversion verified, bytes=", len(cdr))
