"""Tests for the ChemMCP persistent HTTP service and analyzer validation."""
import http.client
import json
import sys
import threading
import time
from pathlib import Path

import pytest

SERVER_DIR = Path(__file__).parent
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from service import create_server


def _start_test_server(analyzer=None):
    server = create_server("127.0.0.1", 0, analyzer=analyzer)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


def _request(port, method, path, body=None, headers=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    try:
        conn.request(method, path, body=body, headers=headers or {})
        response = conn.getresponse()
        raw = response.read().decode("utf-8")
        return response.status, json.loads(raw) if raw else {}, dict(response.headers)
    finally:
        conn.close()


def test_health_endpoint():
    server, port = _start_test_server(analyzer=lambda s: {"mass": 1.0, "groups": "ok"})
    try:
        status, body, headers = _request(port, "GET", "/health")
        assert status == 200
        assert body == {"status": "ok"}
        assert headers.get("Cache-Control") == "no-store"
    finally:
        server.shutdown()
        server.server_close()


def test_chemmcp_success_and_validation_statuses():
    def fake_analyzer(smiles):
        if smiles == "BAD":
            raise ValueError("Invalid structure")
        return {"mass": 46.04186, "groups": "alcohol groups"}

    server, port = _start_test_server(analyzer=fake_analyzer)
    json_headers = {"Content-Type": "application/json"}
    try:
        status, body, _ = _request(
            port, "POST", "/api/chemmcp", json.dumps({"smiles": "CCO"}), json_headers
        )
        assert status == 200
        assert body == {"mass": 46.04186, "groups": "alcohol groups"}

        for mime, expected in [
            ("application/jsonp", 400),
            ("Application/JSON; charset=utf-8", 200),
        ]:
            status, _, _ = _request(
                port, "POST", "/api/chemmcp", json.dumps({"smiles": "CCO"}),
                {"Content-Type": mime},
            )
            assert status == expected

        status, _, _ = _request(port, "GET", "/api/chemmcp")
        assert status == 405

        status, _, _ = _request(
            port,
            "POST",
            "/api/chemmcp",
            json.dumps({"smiles": "CCO"}),
            {"Content-Type": "text/plain"},
        )
        assert status == 400

        oversized = json.dumps({"smiles": "C" * 3000})
        status, _, _ = _request(port, "POST", "/api/chemmcp", oversized, json_headers)
        assert status == 413

        status, _, _ = _request(port, "POST", "/api/chemmcp", "{not-json", json_headers)
        assert status == 400

        status, _, _ = _request(
            port, "POST", "/api/chemmcp", json.dumps({"smiles": "C C"}), json_headers
        )
        assert status == 400

        status, _, _ = _request(
            port,
            "POST",
            "/api/chemmcp",
            json.dumps({"smiles": "C" * 513}),
            json_headers,
        )
        assert status == 400

        status, _, _ = _request(
            port, "POST", "/api/chemmcp", json.dumps({"smiles": "BAD"}), json_headers
        )
        assert status == 422
    finally:
        server.shutdown()
        server.server_close()


def test_chemmcp_concurrency_limit_returns_429():
    started = threading.Event()
    release = threading.Event()

    def slow_analyzer(smiles):
        started.set()
        release.wait(timeout=3)
        return {"mass": 18.01056, "groups": "none"}

    server, port = _start_test_server(analyzer=slow_analyzer)
    statuses = []
    threads = []

    def worker():
        status, _, _ = _request(
            port,
            "POST",
            "/api/chemmcp",
            json.dumps({"smiles": "O"}),
            {"Content-Type": "application/json"},
        )
        statuses.append(status)

    try:
        for _ in range(2):
            t = threading.Thread(target=worker)
            t.start()
            threads.append(t)

        assert started.wait(timeout=2)
        time.sleep(0.08)

        third_status, _, _ = _request(
            port,
            "POST",
            "/api/chemmcp",
            json.dumps({"smiles": "O"}),
            {"Content-Type": "application/json"},
        )
        assert third_status == 429

        release.set()
        for t in threads:
            t.join(timeout=3)

        assert statuses == [200, 200]
    finally:
        release.set()
        server.shutdown()
        server.server_close()


def test_real_rdkit_analyzer():
    pytest.importorskip("rdkit")
    from analyze import analyse

    ethanol = analyse("CCO")
    assert abs(ethanol["mass"] - 46.04186) < 0.001
    assert "alcohol" in ethanol["groups"].lower()

    water = analyse("O")
    assert abs(water["mass"] - 18.01056) < 0.001

    for bad_smiles in ["", "C C", "C" * 513, "not-a-smiles", "C" * 181]:
        with pytest.raises(ValueError):
            analyse(bad_smiles)
