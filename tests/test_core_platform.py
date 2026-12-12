"""Core platform API & LAN middleware regression tests for MBM Book."""

from __future__ import annotations

import unittest
from fastapi.testclient import TestClient

from backend.app import app


class TestMBMBookCore(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app, client=("127.0.0.1", 50000))

    def test_health_and_cluster_status(self) -> None:
        health = self.client.get("/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()["status"], "healthy")

        cluster = self.client.get("/api/v1/cluster/status")
        self.assertEqual(cluster.status_code, 200)
        self.assertIn("nodes", cluster.json())

    def test_lan_middleware_blocks_external_ip(self) -> None:
        external_client = TestClient(app, client=("8.8.8.8", 50000))
        resp = external_client.get("/health")
        self.assertEqual(resp.status_code, 403)

    def test_languages_registry_and_notebook_crud(self) -> None:
        langs = self.client.get("/api/v1/kernels/languages/available")
        self.assertEqual(langs.status_code, 200)
        lang_names = {item["language"] for item in langs.json()}
        self.assertTrue({"python", "javascript", "c", "cpp", "java", "go", "rust"}.issubset(lang_names))
        self.assertGreaterEqual(len(lang_names), 25)

        headers = {"X-MBM-Session": "core-test-session"}
        nb = self.client.post(
            "/api/v1/notebooks/",
            json={"title": "Lab Experiment 1", "default_language": "python"},
            headers=headers,
        )
        self.assertEqual(nb.status_code, 201)
        nb_id = nb.json()["id"]

        cell = self.client.post(
            f"/api/v1/notebooks/{nb_id}/cells",
            json={"cell_type": "code", "language": "python", "source": "print(42)", "position": 0},
            headers=headers,
        )
        self.assertEqual(cell.status_code, 201)

        fetched = self.client.get(f"/api/v1/notebooks/{nb_id}", headers=headers)
        self.assertEqual(fetched.status_code, 200)
        self.assertEqual(len(fetched.json()["cells"]), 1)

        # Verify another session cannot access this notebook
        other = self.client.get(
            f"/api/v1/notebooks/{nb_id}",
            headers={"X-MBM-Session": "other-session"},
        )
        self.assertEqual(other.status_code, 403)

    def test_ai_routes_not_mounted(self) -> None:
        openapi = self.client.get("/openapi.json")
        self.assertEqual(openapi.status_code, 200)
        paths = openapi.json().get("paths", {})
        self.assertFalse(any(p.startswith("/api/v1/ai") for p in paths))
        post_resp = self.client.post("/api/v1/ai/chat", json={"message": "hi"})
        self.assertIn(post_resp.status_code, (404, 405))


if __name__ == "__main__":
    unittest.main()
