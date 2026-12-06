#!/usr/bin/env python3
import json
import os
import socket
import sys

sock_path = (os.environ.get("NAVORIKA_CORALCRAFT_WORKER_SOCKET") or "/run/worker/coralcraft.sock").strip()
token_file = (os.environ.get("NAVORIKA_CORALCRAFT_WORKER_TOKEN_FILE") or "").strip()
token = open(token_file, "r", encoding="utf-8").read().strip() if token_file else (os.environ.get("NAVORIKA_CORALCRAFT_WORKER_TOKEN") or "").strip()

sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
sock.settimeout(3.0)
sock.connect(sock_path)
sock.sendall(
    f"GET /health HTTP/1.1\r\nHost: localhost\r\nX-Worker-Token: {token}\r\nConnection: close\r\n\r\n".encode("latin1")
)
raw = b""
while True:
    chunk = sock.recv(4096)
    if not chunk:
        break
    raw += chunk
sock.close()

head, body = raw.split(b"\r\n\r\n", 1)
status_line = head.split(b"\r\n", 1)[0]
if b" 200 " not in status_line:
    sys.exit(1)
data = json.loads(body.decode("utf-8"))
if not (data.get("ok") is True and data.get("containerIsolated") is True and int(data.get("uid", 0)) > 0):
    sys.exit(1)
