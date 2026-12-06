#!/usr/bin/env python3
"""
Isolated non-root Unix-socket HTTP worker service for Navorika CoralCraft PDF -> CDR7.

Security invariants:
- Must run as dedicated non-root UID (default 65532); refuses UID/EUID 0 fail-closed.
- Listens strictly on a local Unix domain socket (never opens TCP sockets).
- Authenticates every request using constant-time HMAC comparison of X-Worker-Token.
- Verifies actual kernel isolation (UID > 0, NoNewPrivs=1, CapEff=0, finite cgroup memory
  and PID limits, read-only rootfs) rather than trusting environment flags.
- Runs PDF preflight (document.pdfInfo) and CDR7 conversion inside isolated per-job /tmp
  workspaces wrapped in prlimit with process-group SIGKILL cleanup on timeout/disconnect.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import os
import re
import resource
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import uuid
from collections import deque
from dataclasses import dataclass
from pathlib import Path
from typing import Any

CORALCRAFT_PROVIDER = "coralcraft"
UPSTREAM_COMMIT = "b1a563bd09221c15c3491015f0e414a1d9ce9adb"
PATCH_SERIES = "phase3-0001-0004"
DEFAULT_CDR_VERSION = "cdr7"
MAX_HEADER_BYTES = 32 * 1024
MAX_PDF_BYTES = 15 * 1024 * 1024
MAX_REQUEST_BODY_BYTES = 21 * 1024 * 1024
MAX_OUTPUT_BYTES = 60 * 1024 * 1024
MAX_PDF_PAGES = 50
MAX_PAGE_DIM_PT = 20_000.0
MIN_TOKEN_LEN = 24
MAX_SANE_CGROUP_MEM = 4 * 1024 * 1024 * 1024


@dataclass(frozen=True)
class WorkerConfig:
    socket_path: str
    binary_path: str
    worker_token: str
    expected_uid: int
    timeout_ms: int
    max_memory_bytes: int
    max_virtual_memory_bytes: int
    max_output_bytes: int
    max_concurrent: int
    max_queue_length: int
    queue_timeout_ms: int
    text_mode: str
    alpha_bitmap_policy: str


def _clamp_int(raw: str | None, default: int, minimum: int, maximum: int) -> int:
    try:
        val = int(raw) if raw is not None and raw.strip() else default
    except ValueError:
        val = default
    return max(minimum, min(val, maximum))


def load_worker_token(env: dict[str, str] | None = None) -> str:
    source = env if env is not None else os.environ
    token_file = (source.get("NAVORIKA_CORALCRAFT_WORKER_TOKEN_FILE") or "").strip()
    if token_file:
        try:
            content = Path(token_file).read_text("utf-8").strip()
            if content:
                return content
        except OSError:
            pass
    return (source.get("NAVORIKA_CORALCRAFT_WORKER_TOKEN") or "").strip()


def load_worker_config(env: dict[str, str] | None = None) -> WorkerConfig:
    src = env if env is not None else os.environ
    mem_mb = _clamp_int(src.get("NAVORIKA_CORALCRAFT_MAX_MEM_MB"), 512, 128, 2048)
    mem_bytes = mem_mb * 1024 * 1024
    out_mb = _clamp_int(src.get("NAVORIKA_CORALCRAFT_MAX_OUTPUT_MB"), 60, 1, 64)
    text_mode = "text" if src.get("NAVORIKA_CORALCRAFT_TEXT_MODE") == "text" else "outlines"
    alpha_policy = "warn" if src.get("NAVORIKA_CORALCRAFT_ALPHA_BITMAP_POLICY") == "warn" else "reject"
    return WorkerConfig(
        socket_path=(src.get("NAVORIKA_CORALCRAFT_WORKER_SOCKET") or "/run/worker/coralcraft.sock").strip(),
        binary_path=(src.get("NAVORIKA_CORALCRAFT_BIN") or "/usr/local/bin/coralcraft-cli").strip(),
        worker_token=load_worker_token(src),
        expected_uid=_clamp_int(src.get("NAVORIKA_CORALCRAFT_WORKER_UID"), 65532, 1, 2_147_483_647),
        timeout_ms=_clamp_int(src.get("NAVORIKA_CORALCRAFT_TIMEOUT_MS"), 30_000, 1_000, 60_000),
        max_memory_bytes=mem_bytes,
        max_virtual_memory_bytes=max(mem_bytes * 3, 1536 * 1024 * 1024),
        max_output_bytes=out_mb * 1024 * 1024,
        max_concurrent=_clamp_int(src.get("NAVORIKA_CORELDRAW_MAX_CONCURRENT_JOBS"), 2, 1, 4),
        max_queue_length=_clamp_int(src.get("NAVORIKA_CORELDRAW_MAX_QUEUE_LENGTH"), 6, 0, 32),
        queue_timeout_ms=_clamp_int(src.get("NAVORIKA_CORELDRAW_QUEUE_TIMEOUT_MS"), 15_000, 100, 60_000),
        text_mode=text_mode,
        alpha_bitmap_policy=alpha_policy,
    )


def compute_file_sha256(path: str) -> str | None:
    try:
        h = hashlib.sha256()
        with open(path, "rb") as fh:
            for chunk in iter(lambda: fh.read(65536), b""):
                h.update(chunk)
        return h.hexdigest()
    except OSError:
        return None


def _parse_proc_status(status_text: str) -> tuple[bool, bool]:
    no_new_privs = False
    cap_eff_zero = False
    for line in status_text.splitlines():
        if line.startswith("NoNewPrivs:"):
            no_new_privs = line.split(":", 1)[1].strip() == "1"
        elif line.startswith("CapEff:"):
            val = line.split(":", 1)[1].strip()
            cap_eff_zero = bool(val) and set(val) == {"0"}
    return no_new_privs, cap_eff_zero


def _read_cgroup_relpaths(proc_cgroup_path: Path) -> list[str]:
    paths: list[str] = []
    try:
        for line in proc_cgroup_path.read_text("utf-8").splitlines():
            parts = line.split(":", 2)
            if len(parts) == 3:
                rel = parts[2].strip().lstrip("/")
                if rel and rel not in paths:
                    paths.append(rel)
    except OSError:
        pass
    paths.append("")
    return paths


def _read_cgroup_int(candidates: list[Path]) -> int | None:
    limits: list[int] = []
    for p in candidates:
        try:
            raw = p.read_text("utf-8").strip()
        except OSError:
            continue
        if not raw or raw == "max":
            continue
        try:
            value = int(raw)
        except ValueError:
            continue
        # Ignore kernel/cgroup-v1 "unlimited" huge sentinel (~8 EiB)
        if 0 < value < (1 << 50):
            limits.append(value)
    return min(limits) if limits else None


def inspect_isolation_posture(
    *,
    expected_uid: int,
    uid: int | None = None,
    euid: int | None = None,
    proc_root: str = "/proc",
    cgroup_root: str = "/sys/fs/cgroup",
    root_path: str = "/",
    root_readonly_override: bool | None = None,
) -> dict[str, Any]:
    actual_uid = os.getuid() if uid is None else uid
    actual_euid = os.geteuid() if euid is None else euid

    no_new_privs = False
    cap_eff_zero = False
    try:
        status_text = (Path(proc_root) / "self" / "status").read_text("utf-8")
        no_new_privs, cap_eff_zero = _parse_proc_status(status_text)
    except OSError:
        pass

    cg_base = Path(cgroup_root)
    relpaths = _read_cgroup_relpaths(Path(proc_root) / "self" / "cgroup")
    mem_candidates: list[Path] = []
    pids_candidates: list[Path] = []
    for rel in relpaths:
        sub = cg_base / rel if rel else cg_base
        mem_candidates.append(sub / "memory.max")
        mem_candidates.append(sub / "memory" / "memory.limit_in_bytes")
        mem_candidates.append(sub / "memory.limit_in_bytes")
        pids_candidates.append(sub / "pids.max")
        pids_candidates.append(sub / "pids" / "pids.max")

    mem_limit = _read_cgroup_int(mem_candidates)
    memory_limit_valid = mem_limit is not None and 0 < mem_limit <= MAX_SANE_CGROUP_MEM

    pids_limit = _read_cgroup_int(pids_candidates)
    pids_limit_valid = pids_limit is not None and 0 < pids_limit <= 512

    if root_readonly_override is not None:
        read_only_root = root_readonly_override
    else:
        try:
            read_only_root = bool(os.statvfs(root_path).f_flag & os.ST_RDONLY)
        except OSError:
            read_only_root = False

    non_root = actual_uid > 0 and actual_euid > 0 and actual_uid == expected_uid
    container_isolated = bool(
        non_root
        and no_new_privs
        and cap_eff_zero
        and memory_limit_valid
        and pids_limit_valid
        and read_only_root
    )
    return {
        "uid": actual_uid,
        "euid": actual_euid,
        "nonRoot": non_root,
        "noNewPrivs": no_new_privs,
        "capEffZero": cap_eff_zero,
        "memoryLimitBytes": mem_limit,
        "memoryLimitValid": memory_limit_valid,
        "pidsLimit": pids_limit,
        "pidsLimitValid": pids_limit_valid,
        "readOnlyRoot": read_only_root,
        "containerIsolated": container_isolated,
    }


def sanitize_error_text(raw: str, job_dir: str, secret: str | None = None) -> str:
    clean = raw.replace(job_dir, "[job]")
    clean = re.sub(r"[\r\n\t]+", " ", clean).strip()
    if secret:
        clean = clean.replace(secret, "[redacted]")
    clean = re.sub(r'"password"\s*:\s*"[^"]*"', '"password":"[redacted]"', clean, flags=re.IGNORECASE)
    return clean[-300:]


def validate_cdr_signature(data: bytes) -> str:
    if len(data) < 16:
        raise ValueError("Generated CDR output is truncated.")
    if data[:4] == b"RIFF" and data[8:12] == b"CDR7":
        return "cdr7:CDR7"
    raise ValueError("Generated output did not match verified RIFF CDR7 binary signature.")


class WorkerHttpError(Exception):
    def __init__(self, status: int, message: str, headers: dict[str, str] | None = None):
        super().__init__(message)
        self.status = status
        self.message = message
        self.headers = headers or {}


class BoundedJobCoordinator:
    def __init__(self, max_concurrent: int, max_queue_length: int, queue_timeout_ms: int):
        self.max_concurrent = max_concurrent
        self.max_queue_length = max_queue_length
        self.queue_timeout_s = queue_timeout_ms / 1000.0
        self.active_jobs = 0
        self._waiters: deque[asyncio.Future[None]] = deque()

    @property
    def queued_jobs(self) -> int:
        return len(self._waiters)

    async def __aenter__(self):
        if self.active_jobs < self.max_concurrent:
            self.active_jobs += 1
            return self
        if len(self._waiters) >= self.max_queue_length:
            raise WorkerHttpError(
                503,
                "Conversion worker is busy and its bounded queue is full.",
                {"Retry-After": "5"},
            )
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[None] = loop.create_future()
        self._waiters.append(fut)
        try:
            await asyncio.wait_for(fut, timeout=self.queue_timeout_s)
            return self
        except asyncio.TimeoutError as exc:
            try:
                self._waiters.remove(fut)
            except ValueError:
                if fut.done() and not fut.cancelled() and fut.exception() is None:
                    self._release_slot()
            raise WorkerHttpError(
                503,
                "Conversion worker queue wait timeout exceeded.",
                {"Retry-After": "5"},
            ) from exc
        except asyncio.CancelledError:
            try:
                self._waiters.remove(fut)
            except ValueError:
                if fut.done() and not fut.cancelled() and fut.exception() is None:
                    self._release_slot()
            raise

    def _release_slot(self) -> None:
        while self._waiters:
            nxt = self._waiters.popleft()
            if not nxt.done():
                nxt.set_result(None)
                return
        self.active_jobs = max(0, self.active_jobs - 1)

    async def __aexit__(self, exc_type, exc, tb):
        self._release_slot()


def _apply_child_rlimits(cfg: WorkerConfig) -> None:
    os.setsid()
    cpu_sec = max(5, (cfg.timeout_ms + 999) // 1000)
    resource.setrlimit(resource.RLIMIT_CPU, (cpu_sec, cpu_sec))
    resource.setrlimit(resource.RLIMIT_FSIZE, (cfg.max_output_bytes, cfg.max_output_bytes))
    resource.setrlimit(resource.RLIMIT_AS, (cfg.max_virtual_memory_bytes, cfg.max_virtual_memory_bytes))
    try:
        resource.setrlimit(resource.RLIMIT_NPROC, (32, 32))
    except (OSError, ValueError):
        pass


async def _kill_process_group(proc: asyncio.subprocess.Process) -> None:
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    except OSError:
        try:
            proc.kill()
        except ProcessLookupError:
            pass
    try:
        await asyncio.wait_for(proc.wait(), timeout=2.0)
    except Exception:
        pass


async def run_coralcraft_batch(
    cfg: WorkerConfig,
    job_dir: str,
    steps: list[dict[str, Any]],
    timeout_s: float,
    cancel_event: asyncio.Event,
    secret: str | None = None,
) -> list[dict[str, Any]]:
    stdin_bytes = json.dumps(steps).encode("utf-8")
    env = {
        "CORALCRAFT_NO_PREFS": "1",
        "HOME": job_dir,
        "TMPDIR": job_dir,
        "LANG": "C.UTF-8",
        "PATH": "/usr/local/bin:/usr/bin:/bin",
    }
    proc = await asyncio.create_subprocess_exec(
        cfg.binary_path,
        "run",
        "--commands",
        "-",
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        cwd=job_dir,
        env=env,
        preexec_fn=lambda: _apply_child_rlimits(cfg),
    )

    comm_task = asyncio.create_task(proc.communicate(stdin_bytes))
    cancel_task = asyncio.create_task(cancel_event.wait())
    try:
        done, _ = await asyncio.wait(
            {comm_task, cancel_task},
            timeout=timeout_s,
            return_when=asyncio.FIRST_COMPLETED,
        )
        if cancel_task in done and cancel_event.is_set():
            comm_task.cancel()
            await _kill_process_group(proc)
            raise WorkerHttpError(499, "Conversion cancelled due to client disconnect.")
        if not done:
            comm_task.cancel()
            await _kill_process_group(proc)
            raise WorkerHttpError(408, "Native CDR conversion exceeded worker processing timeout.")

        stdout_bytes, stderr_bytes = await comm_task
    finally:
        cancel_task.cancel()
        if proc.returncode is None:
            await _kill_process_group(proc)

    if proc.returncode != 0:
        err_text = sanitize_error_text(stderr_bytes.decode("utf-8", errors="replace"), job_dir, secret)
        if "cdr_curve_points" in err_text:
            raise WorkerHttpError(
                422,
                "This PDF contains a shape that is too complex for native CDR7. "
                "Splitting the shape could change the artwork. "
                "Choose CorelDRAW-ready PDF or SVG.",
            )
        raise WorkerHttpError(422, f"CoralCraft rejected or could not convert the PDF safely. {err_text}".strip())

    parsed_steps: list[dict[str, Any]] = []
    for line in stdout_bytes.decode("utf-8", errors="replace").splitlines():
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            obj = json.loads(line)
            if isinstance(obj, dict):
                parsed_steps.append(obj)
        except json.JSONDecodeError:
            pass
    return parsed_steps


async def execute_pdf_to_cdr_job(
    cfg: WorkerConfig,
    payload: dict[str, Any],
    cancel_event: asyncio.Event,
) -> tuple[bytes, dict[str, Any]]:
    raw_b64 = payload.get("pdfBase64")
    if not isinstance(raw_b64, str) or not raw_b64:
        raise WorkerHttpError(400, "Missing PDF payload.")
    try:
        pdf_bytes = base64.b64decode(raw_b64, validate=True)
    except Exception as exc:
        raise WorkerHttpError(400, "Malformed base64 PDF payload.") from exc

    if not pdf_bytes or len(pdf_bytes) > MAX_PDF_BYTES:
        raise WorkerHttpError(413, "Uploaded PDF is empty or exceeds the 15 MB worker limit.")
    if not pdf_bytes[:512].lstrip(b"\xef\xbb\xbf \t\r\n").startswith(b"%PDF-"):
        raise WorkerHttpError(400, "Input payload lacks a valid %PDF- header.")

    password = payload.get("password")
    if password is not None and not isinstance(password, str):
        raise WorkerHttpError(400, "Invalid PDF password type.")
    requested_text_mode = "text" if payload.get("textMode") == "text" else cfg.text_mode
    alpha_policy = "warn" if payload.get("alphaBitmapPolicy") == "warn" else cfg.alpha_bitmap_policy

    job_dir = tempfile.mkdtemp(prefix=f"coraljob-{uuid.uuid4().hex[:8]}-")
    try:
        in_path = os.path.join(job_dir, "input.pdf")
        out_path = os.path.join(job_dir, "output.cdr")
        with open(in_path, "wb") as fh:
            fh.write(pdf_bytes)

        # Stage 1: Isolated PDF preflight inside worker (never in Navorika root PM2).
        preflight_params: dict[str, Any] = {"path": in_path}
        if password:
            preflight_params["password"] = password
        preflight_steps = await run_coralcraft_batch(
            cfg,
            job_dir,
            [{"command": "document.pdfInfo", "params": preflight_params}],
            min(cfg.timeout_ms / 1000.0, 15.0),
            cancel_event,
            password,
        )
        info = next((s.get("result") for s in preflight_steps if s.get("command") == "document.pdfInfo"), None)
        if not isinstance(info, dict):
            raise WorkerHttpError(422, "Isolated PDF preflight inspection did not return metadata.")
        if info.get("needsPassword") is True:
            msg = "The provided PDF password is incorrect." if info.get("wrongPassword") else "Password-protected PDFs require a document password."
            raise WorkerHttpError(422, msg)
        pages = info.get("pages", 0)
        if not isinstance(pages, int) or pages <= 0:
            raise WorkerHttpError(422, "PDF contains no readable pages.")
        if pages > MAX_PDF_PAGES:
            raise WorkerHttpError(422, f"PDF exceeds the {MAX_PDF_PAGES}-page conversion limit ({pages} pages).")
        for pg in info.get("pageInfo") or []:
            if isinstance(pg, dict):
                w = float(pg.get("width", 0))
                h = float(pg.get("height", 0))
                if w <= 0 or h <= 0 or w > MAX_PAGE_DIM_PT or h > MAX_PAGE_DIM_PT:
                    raise WorkerHttpError(422, f"PDF page dimensions exceed the {int(MAX_PAGE_DIM_PT):,} pt safe limit.")

        # Stage 2: Convert PDF -> CDR7.
        open_params: dict[str, Any] = {"path": in_path, "textAs": requested_text_mode}
        if password:
            open_params["password"] = password
        convert_steps = await run_coralcraft_batch(
            cfg,
            job_dir,
            [
                {"command": "document.open", "params": open_params},
                {"command": "document.export", "params": {"path": out_path, "cdrVersion": DEFAULT_CDR_VERSION}},
            ],
            cfg.timeout_ms / 1000.0,
            cancel_event,
            password,
        )

        warnings: list[str] = []
        for s in convert_steps:
            res = s.get("result")
            if isinstance(res, dict) and isinstance(res.get("warnings"), list):
                for w in res["warnings"]:
                    if isinstance(w, str) and w.strip() and w.strip() not in warnings:
                        warnings.append(w.strip())

        if any("the rest were left out" in warning for warning in warnings):
            raise WorkerHttpError(
                422,
                "This PDF has more artwork than native CDR conversion can preserve. "
                "Choose CorelDRAW-ready PDF or SVG.",
            )

        has_alpha_mask = any(re.search(r"alpha transparency mask", w, re.IGNORECASE) for w in warnings)
        if has_alpha_mask and alpha_policy == "reject":
            raise WorkerHttpError(
                422,
                "Transparent PNG or raster alpha-mask images in this PDF cannot be reliably preserved in native CDR7 without risking solid black backgrounds. Use CorelDRAW-ready PDF or SVG fallback instead.",
            )

        if not os.path.isfile(out_path):
            raise WorkerHttpError(500, "Worker completed without writing CDR output.")
        cdr_bytes = Path(out_path).read_bytes()
        if len(cdr_bytes) > cfg.max_output_bytes:
            raise WorkerHttpError(413, "Converted CDR output exceeds the worker size ceiling.")
        version = validate_cdr_signature(cdr_bytes)
        return cdr_bytes, {"version": version, "warnings": warnings, "pages": pages}
    finally:
        shutil.rmtree(job_dir, ignore_errors=True)


class CoralCraftWorkerApp:
    def __init__(
        self,
        cfg: WorkerConfig,
        *,
        proc_root: str = "/proc",
        cgroup_root: str = "/sys/fs/cgroup",
        root_path: str = "/",
        root_readonly_override: bool | None = None,
    ):
        self.cfg = cfg
        self.proc_root = proc_root
        self.cgroup_root = cgroup_root
        self.root_path = root_path
        self.root_readonly_override = root_readonly_override
        self.coordinator = BoundedJobCoordinator(cfg.max_concurrent, cfg.max_queue_length, cfg.queue_timeout_ms)

    def current_health(self) -> dict[str, Any]:
        binary_sha = compute_file_sha256(self.cfg.binary_path)
        binary_ok = bool(binary_sha and os.access(self.cfg.binary_path, os.X_OK))
        posture = inspect_isolation_posture(
            expected_uid=self.cfg.expected_uid,
            proc_root=self.proc_root,
            cgroup_root=self.cgroup_root,
            root_path=self.root_path,
            root_readonly_override=self.root_readonly_override,
        )
        ok = bool(binary_ok and posture["containerIsolated"])
        return {
            "ok": ok,
            "provider": CORALCRAFT_PROVIDER,
            "upstreamCommit": UPSTREAM_COMMIT,
            "patchSeries": PATCH_SERIES,
            "cdrVersion": DEFAULT_CDR_VERSION,
            "textMode": self.cfg.text_mode,
            "alphaBitmapPolicy": self.cfg.alpha_bitmap_policy,
            "binarySha256": binary_sha,
            "binaryExecutable": binary_ok,
            "activeJobs": self.coordinator.active_jobs,
            "queuedJobs": self.coordinator.queued_jobs,
            "maxConcurrent": self.coordinator.max_concurrent,
            "maxQueueLength": self.coordinator.max_queue_length,
            **posture,
        }

    def check_auth(self, headers: dict[str, str]) -> None:
        supplied = (headers.get("x-worker-token") or "").strip()
        if not self.cfg.worker_token or len(self.cfg.worker_token) < MIN_TOKEN_LEN:
            raise WorkerHttpError(503, "Worker authentication secret is not configured.")
        if not supplied or not hmac.compare_digest(supplied.encode("utf-8"), self.cfg.worker_token.encode("utf-8")):
            raise WorkerHttpError(401, "Unauthorized worker request.")

    async def handle_connection(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        cancel_event = asyncio.Event()

        async def _send_json(status: int, obj: dict[str, Any], extra_headers: dict[str, str] | None = None) -> None:
            await self._write_response(writer, status, json.dumps(obj).encode("utf-8"), "application/json", extra_headers)

        try:
            raw_head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=10.0)
        except asyncio.IncompleteReadError:
            writer.close()
            return
        except asyncio.LimitOverrunError:
            await _send_json(431, {"error": "Request headers too large."})
            return
        except Exception:
            writer.close()
            return

        if len(raw_head) > MAX_HEADER_BYTES:
            await _send_json(431, {"error": "Request headers too large."})
            return

        head_lines = raw_head[:-4].decode("latin1").split("\r\n")
        if not head_lines or len(head_lines[0].split(" ")) < 2:
            await _send_json(400, {"error": "Malformed HTTP request line."})
            return
        method, target = head_lines[0].split(" ", 2)[:2]
        path = target.split("?", 1)[0]
        headers: dict[str, str] = {}
        for line in head_lines[1:]:
            if ":" in line:
                k, v = line.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        try:
            self.check_auth(headers)
            if method == "GET" and path == "/health":
                health = self.current_health()
                status = 200 if health["ok"] else 503
                await _send_json(status, health)
                return

            if method != "POST" or path != "/convert":
                await _send_json(404, {"error": "Not found."})
                return

            cl_raw = headers.get("content-length")
            if not cl_raw or not cl_raw.isdigit():
                raise WorkerHttpError(411, "Content-Length header required.")
            content_len = int(cl_raw)
            if content_len <= 0 or content_len > MAX_REQUEST_BODY_BYTES:
                raise WorkerHttpError(413, "Request body exceeds bounded worker limit.")

            body = await asyncio.wait_for(reader.readexactly(content_len), timeout=15.0)
            try:
                payload = json.loads(body.decode("utf-8"))
            except Exception as exc:
                raise WorkerHttpError(400, "Invalid JSON request body.") from exc
            if not isinstance(payload, dict):
                raise WorkerHttpError(400, "Expected JSON object payload.")

            health = self.current_health()
            if not health["ok"]:
                raise WorkerHttpError(503, "Worker isolation or binary readiness check failed.")

            # Watch Unix socket EOF for caller cancellation while job executes.
            async def _watch_disconnect() -> None:
                try:
                    data = await reader.read(1)
                    if data == b"":
                        cancel_event.set()
                except Exception:
                    cancel_event.set()

            disconnect_task = asyncio.create_task(_watch_disconnect())
            try:
                async with self.coordinator:
                    cdr_bytes, meta = await execute_pdf_to_cdr_job(self.cfg, payload, cancel_event)
            finally:
                disconnect_task.cancel()

            extra = {
                "X-Cdr-Version": meta["version"],
                "X-Conversion-Warnings": base64.b64encode(json.dumps(meta["warnings"]).encode("utf-8")).decode("ascii"),
                "X-Worker-Binary-Sha256": health["binarySha256"] or "",
            }
            await self._write_response(writer, 200, cdr_bytes, "application/vnd.corel-draw", extra)
        except WorkerHttpError as err:
            if not cancel_event.is_set():
                await _send_json(err.status, {"error": err.message}, err.headers)
        except asyncio.IncompleteReadError:
            return
        except Exception:
            if not cancel_event.is_set():
                await _send_json(500, {"error": "Worker conversion failed safely."})
        finally:
            try:
                writer.close()
            except Exception:
                pass

    @staticmethod
    async def _write_response(
        writer: asyncio.StreamWriter,
        status: int,
        body: bytes,
        content_type: str,
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        reasons = {
            200: "OK",
            400: "Bad Request",
            401: "Unauthorized",
            404: "Not Found",
            408: "Request Timeout",
            411: "Length Required",
            413: "Payload Too Large",
            422: "Unprocessable Entity",
            431: "Request Header Fields Too Large",
            499: "Client Closed Request",
            500: "Internal Server Error",
            503: "Service Unavailable",
        }
        lines = [
            f"HTTP/1.1 {status} {reasons.get(status, 'Error')}",
            f"Content-Type: {content_type}",
            f"Content-Length: {len(body)}",
            "Cache-Control: no-store",
            "Connection: close",
        ]
        if extra_headers:
            for k, v in extra_headers.items():
                clean_k = re.sub(r"[\r\n:]", "", k)
                clean_v = re.sub(r"[\r\n]", " ", str(v))
                lines.append(f"{clean_k}: {clean_v}")
        head = ("\r\n".join(lines) + "\r\n\r\n").encode("latin1")
        writer.write(head + body)
        await writer.drain()


async def _run_server() -> None:
    cfg = load_worker_config()
    if os.getuid() == 0 or os.geteuid() == 0:
        sys.stderr.write("FATAL: Refusing to run coralcraft-worker as root (UID 0).\n")
        sys.exit(1)
    if os.getuid() != cfg.expected_uid:
        sys.stderr.write(f"FATAL: Expected worker UID {cfg.expected_uid}, running as {os.getuid()}.\n")
        sys.exit(1)
    if len(cfg.worker_token) < MIN_TOKEN_LEN:
        sys.stderr.write("FATAL: NAVORIKA_CORALCRAFT_WORKER_TOKEN (>= 24 chars) is required.\n")
        sys.exit(1)

    sock_path = Path(cfg.socket_path)
    sock_path.parent.mkdir(parents=True, exist_ok=True)
    if sock_path.exists():
        sock_path.unlink()

    app = CoralCraftWorkerApp(cfg)
    health = app.current_health()
    if not health["binaryExecutable"]:
        sys.stderr.write(f"FATAL: Missing or non-executable binary at {cfg.binary_path}.\n")
        sys.exit(1)
    if not health["containerIsolated"]:
        sys.stderr.write(
            f"FATAL: Container isolation checks failed (nonRoot={health['nonRoot']}, "
            f"noNewPrivs={health['noNewPrivs']}, capEffZero={health['capEffZero']}, "
            f"memValid={health['memoryLimitValid']}, pidsValid={health['pidsLimitValid']}, "
            f"roRoot={health['readOnlyRoot']}).\n"
        )
        sys.exit(1)

    server = await asyncio.start_unix_server(app.handle_connection, path=str(sock_path), limit=64 * 1024)
    os.chmod(sock_path, stat.S_IRUSR | stat.S_IWUSR | stat.S_IRGRP | stat.S_IWGRP)

    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except NotImplementedError:
            pass

    sys.stdout.write(
        json.dumps(
            {
                "event": "coralcraft_worker_ready",
                "socket": str(sock_path),
                "uid": os.getuid(),
                "binarySha256": health["binarySha256"],
                "memoryLimitBytes": health["memoryLimitBytes"],
                "pidsLimit": health["pidsLimit"],
            }
        )
        + "\n"
    )
    sys.stdout.flush()

    try:
        await stop_event.wait()
    finally:
        server.close()
        await server.wait_closed()
        if sock_path.exists():
            sock_path.unlink()


if __name__ == "__main__":
    asyncio.run(_run_server())
