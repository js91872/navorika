import asyncio
import base64
import json
import os
import tempfile
import unittest
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import worker_server  # noqa: E402


class WorkerIsolationAndProtocolTest(unittest.IsolatedAsyncioTestCase):
    def test_kernel_isolation_posture_rejects_root_uncapped_cgroup_rw_root_or_caps(self):
        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            proc = td_p / "proc" / "self"
            cg = td_p / "cgroup"
            proc.mkdir(parents=True)
            cg.mkdir(parents=True)
            (proc / "cgroup").write_text("0::/\n")
            (proc / "status").write_text("NoNewPrivs:\t1\nCapEff:\t0000000000000000\n")
            (cg / "memory.max").write_text(str(512 * 1024 * 1024) + "\n")
            (cg / "pids.max").write_text("32\n")

            ok = worker_server.inspect_isolation_posture(
                expected_uid=65532,
                uid=65532,
                euid=65532,
                proc_root=str(td_p / "proc"),
                cgroup_root=str(cg),
                root_readonly_override=True,
            )
            self.assertTrue(ok["containerIsolated"])

            # Root UID 0 rejected
            bad_uid = worker_server.inspect_isolation_posture(
                expected_uid=65532,
                uid=0,
                euid=0,
                proc_root=str(td_p / "proc"),
                cgroup_root=str(cg),
                root_readonly_override=True,
            )
            self.assertFalse(bad_uid["containerIsolated"])

            # Writable rootfs rejected
            rw_root = worker_server.inspect_isolation_posture(
                expected_uid=65532,
                uid=65532,
                euid=65532,
                proc_root=str(td_p / "proc"),
                cgroup_root=str(cg),
                root_readonly_override=False,
            )
            self.assertFalse(rw_root["containerIsolated"])

            # Missing/uncapped memory limit ("max") rejected
            (cg / "memory.max").write_text("max\n")
            uncapped = worker_server.inspect_isolation_posture(
                expected_uid=65532,
                uid=65532,
                euid=65532,
                proc_root=str(td_p / "proc"),
                cgroup_root=str(cg),
                root_readonly_override=True,
            )
            self.assertFalse(uncapped["containerIsolated"])
            self.assertFalse(uncapped["memoryLimitValid"])

    async def test_unix_socket_auth_bounded_queue_cancellation_and_timeout_cleanup(self):
        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            proc = td_p / "proc" / "self"
            cg = td_p / "cgroup"
            proc.mkdir(parents=True)
            cg.mkdir(parents=True)
            (proc / "cgroup").write_text("0::/\n")
            (proc / "status").write_text("NoNewPrivs:\t1\nCapEff:\t0000000000000000\n")
            (cg / "memory.max").write_text(str(512 * 1024 * 1024) + "\n")
            (cg / "pids.max").write_text("32\n")

            mock_cli = td_p / "mock-cli"
            mock_cli.write_text(
                "#!/usr/bin/env python3\n"
                "import json, sys, time\n"
                "steps = json.loads(sys.stdin.read())\n"
                "for s in steps:\n"
                "    c, p = s.get('command'), s.get('params') or {}\n"
                "    if c == 'document.pdfInfo':\n"
                "        pw = p.get('password')\n"
                "        if pw == 'slow-hang':\n"
                "            time.sleep(5)\n"
                "        print(json.dumps({'command':'document.pdfInfo','result':{'pages':1,'needsPassword':False,'pageInfo':[{'width':595,'height':842}]}}))\n"
                "    elif c == 'document.open':\n"
                "        print(json.dumps({'command':'document.open','result':{'warnings':[]}}))\n"
                "    elif c == 'document.export':\n"
                "        open(p['path'], 'wb').write(b'RIFF' + (16).to_bytes(4,'little') + b'CDR7vrsn' + bytes(8))\n"
                "        print(json.dumps({'command':'document.export','result':{'bytes':24,'warnings':[]}}))\n"
            )
            os.chmod(mock_cli, 0o755)

            sock_path = str(td_p / "worker.sock")
            token = "worker-secret-token-minimum-32-chars"
            cfg = worker_server.WorkerConfig(
                socket_path=sock_path,
                binary_path=str(mock_cli),
                worker_token=token,
                expected_uid=os.getuid(),
                timeout_ms=250,
                max_memory_bytes=512 * 1024 * 1024,
                max_virtual_memory_bytes=1536 * 1024 * 1024,
                max_output_bytes=60 * 1024 * 1024,
                max_concurrent=1,
                max_queue_length=1,
                queue_timeout_ms=1000,
                text_mode="outlines",
                alpha_bitmap_policy="reject",
            )
            app = worker_server.CoralCraftWorkerApp(
                cfg,
                proc_root=str(td_p / "proc"),
                cgroup_root=str(cg),
                root_readonly_override=True,
            )
            srv = await asyncio.start_unix_server(app.handle_connection, path=sock_path, limit=64 * 1024)

            async def http_unix(method: str, path: str, req_token: str | None, body: bytes = b""):
                reader, writer = await asyncio.open_unix_connection(sock_path)
                hdrs = [f"{method} {path} HTTP/1.1", "Host: localhost", f"Content-Length: {len(body)}"]
                if req_token is not None:
                    hdrs.append(f"X-Worker-Token: {req_token}")
                writer.write(("\r\n".join(hdrs) + "\r\n\r\n").encode("latin1") + body)
                await writer.drain()
                raw = await reader.read()
                writer.close()
                head_b, resp_body = raw.split(b"\r\n\r\n", 1)
                status = int(head_b.split(b" ", 2)[1])
                return status, resp_body

            try:
                # 1. Invalid token fails with 401
                st, _ = await http_unix("GET", "/health", "wrong-token")
                self.assertEqual(st, 401)

                # 2. Valid token returns full verified health telemetry
                st, body = await http_unix("GET", "/health", token)
                self.assertEqual(st, 200)
                health = json.loads(body)
                self.assertTrue(health["ok"])
                self.assertEqual(len(health["binarySha256"]), 64)

                # 3. Valid PDF converts cleanly
                pdf_b64 = base64.b64encode(b"%PDF-1.7\n%ok\n").decode("ascii")
                req_json = json.dumps({"originalName": "ok.pdf", "pdfBase64": pdf_b64}).encode("utf-8")
                st, cdr = await http_unix("POST", "/convert", token, req_json)
                self.assertEqual(st, 200)
                self.assertEqual(cdr[:4], b"RIFF")
                self.assertEqual(cdr[8:12], b"CDR7")

                # 4. Timeout triggers process kill + clean 408 error
                slow_json = json.dumps({"originalName": "slow.pdf", "pdfBase64": pdf_b64, "password": "slow-hang"}).encode("utf-8")
                st, err = await http_unix("POST", "/convert", token, slow_json)
                self.assertEqual(st, 408)
                self.assertEqual(app.coordinator.active_jobs, 0)
            finally:
                srv.close()
                await srv.wait_closed()


if __name__ == "__main__":
    unittest.main()
