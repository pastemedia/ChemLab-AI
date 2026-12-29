"""Persistent stdlib HTTP worker for ChemMCP analysis.

Exposes:
  GET  /health       -> 200 {"status": "ok"}
  POST /api/chemmcp  -> 200 {"mass": float, "groups": str}

Uses threading.Semaphore(2) to bound concurrent RDKit evaluations and loads
ChemMCP/RDKit once per process instead of spawning a cold subprocess per request.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import threading
from typing import Callable, Dict, Optional

try:
    from .analyze import analyse as default_analyse
except ImportError:
    from analyze import analyse as default_analyse

MAX_BODY_BYTES = 2048
MAX_SMILES_LENGTH = 512
MAX_CONCURRENT_JOBS = 2


def create_server(
    host: str = "127.0.0.1",
    port: int = 8765,
    analyzer: Optional[Callable[[str], Dict[str, object]]] = None,
) -> ThreadingHTTPServer:
    analyze_fn = analyzer or default_analyse
    semaphore = threading.Semaphore(MAX_CONCURRENT_JOBS)

    class ChemMcpHandler(BaseHTTPRequestHandler):
        timeout = 15  # Bound idle reads from incomplete requests.

        def log_message(self, format: str, *args: object) -> None:
            # Suppress noisy per-request access logs when spawned as a Vite worker.
            if os.environ.get("CHEMMCP_LOG_REQUESTS") == "1":
                super().log_message(format, *args)

        def _reply(self, status: int, payload: Dict[str, object]) -> None:
            body = json.dumps(payload).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:
            if self.path == "/health":
                self._reply(200, {"status": "ok"})
            elif self.path == "/api/chemmcp":
                self._reply(405, {"error": "Method not allowed"})
            else:
                self._reply(404, {"error": "Not found"})

        def do_POST(self) -> None:
            if self.path != "/api/chemmcp":
                self._reply(404, {"error": "Not found"})
                return

            if self.headers.get_content_type() != "application/json":
                self._reply(400, {"error": "Expected application/json"})
                return

            try:
                content_length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                self._reply(400, {"error": "Invalid Content-Length"})
                return

            if content_length <= 0:
                self._reply(400, {"error": "Expected a nonempty request body"})
                return
            if content_length > MAX_BODY_BYTES:
                self._reply(413, {"error": "Payload too large"})
                return

            raw_body = self.rfile.read(content_length)
            if len(raw_body) != content_length:
                self._reply(400, {"error": "Incomplete request body"})
                return

            try:
                payload = json.loads(raw_body.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError, RecursionError):
                self._reply(400, {"error": "Invalid JSON"})
                return

            if not isinstance(payload, dict):
                self._reply(400, {"error": "Expected JSON object"})
                return

            smiles = payload.get("smiles")
            if (
                not isinstance(smiles, str)
                or not smiles
                or len(smiles) > MAX_SMILES_LENGTH
                or any(ch.isspace() for ch in smiles)
            ):
                self._reply(400, {"error": "Invalid smiles field"})
                return

            if not semaphore.acquire(blocking=False):
                self._reply(429, {"error": "Worker busy"})
                return

            try:
                result = analyze_fn(smiles)
                self._reply(200, result)
            except ValueError:
                self._reply(422, {"error": "Unable to analyse structure"})
            except Exception:
                self._reply(500, {"error": "Internal analysis error"})
            finally:
                semaphore.release()

    return ThreadingHTTPServer((host, port), ChemMcpHandler)


def main() -> None:
    host = os.environ.get("CHEMMCP_HOST", "127.0.0.1")
    port = int(os.environ.get("CHEMMCP_PORT", "8765"))
    server = create_server(host, port)
    bound_port = server.server_address[1]
    print(f"READY {bound_port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
