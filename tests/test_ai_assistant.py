"""Unit and API integration tests for the modular AI Coding Assistant."""

from __future__ import annotations

import unittest
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from backend.app import app
from backend.services.ai_service import AIService, AIServiceError, AISettings, ai_service


class TestAIAssistantAPI(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app, client=("127.0.0.1", 50000))
        self._orig_override = ai_service._settings_override
        ai_service._rate_limiter._hits.clear()

    def tearDown(self) -> None:
        ai_service._settings_override = self._orig_override
        ai_service._rate_limiter._hits.clear()

    def test_existing_endpoints_remain_functional(self) -> None:
        health = self.client.get("/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()["status"], "healthy")

        langs = self.client.get("/api/v1/kernels/languages/available")
        self.assertEqual(langs.status_code, 200)
        self.assertTrue(any(item["language"] == "python" for item in langs.json()))

        created = self.client.post(
            "/api/v1/notebooks/",
            json={"title": "Test NB", "default_language": "python"},
            headers={"X-MBM-Session": "test-session"},
        )
        self.assertEqual(created.status_code, 201)
        nb_id = created.json()["id"]

        listed = self.client.get(
            "/api/v1/notebooks/",
            headers={"X-MBM-Session": "test-session"},
        )
        self.assertEqual(listed.status_code, 200)
        self.assertTrue(any(nb["id"] == nb_id for nb in listed.json()))

    def test_ai_health_when_api_key_missing(self) -> None:
        ai_service._settings_override = AISettings(
            ai_enabled=True,
            ai_provider="openai",
            ai_api_key="",
        )
        resp = self.client.get("/api/v1/ai/health")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data["enabled"])
        self.assertFalse(data["configured"])
        self.assertEqual(data["status"], "unconfigured")
        self.assertIn("AI_API_KEY", data["message"])

    def test_ai_health_when_disabled(self) -> None:
        ai_service._settings_override = AISettings(
            ai_enabled=False,
            ai_provider="openai",
            ai_api_key="sk-test",
        )
        resp = self.client.get("/api/v1/ai/health")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertFalse(data["enabled"])
        self.assertEqual(data["status"], "disabled")

    def test_missing_api_key_returns_helpful_503_without_crashing(self) -> None:
        ai_service._settings_override = AISettings(
            ai_enabled=True,
            ai_provider="openai",
            ai_api_key="",
        )
        resp = self.client.post(
            "/api/v1/ai/chat",
            json={"message": "What is a list in Python?", "response_language": "english"},
        )
        self.assertEqual(resp.status_code, 503)
        self.assertIn("AI_API_KEY", resp.json()["detail"])

    def test_validation_rejects_empty_message_unsupported_lang_and_oversized_code(self) -> None:
        ai_service._settings_override = AISettings(
            ai_enabled=True,
            ai_provider="openai",
            ai_api_key="sk-test",
        )
        empty_resp = self.client.post(
            "/api/v1/ai/chat",
            json={"message": "   ", "response_language": "english"},
        )
        self.assertEqual(empty_resp.status_code, 422)

        bad_lang = self.client.post(
            "/api/v1/ai/explain",
            json={
                "code": "x = 1",
                "programming_language": "brainfuck",
                "response_language": "english",
            },
        )
        self.assertEqual(bad_lang.status_code, 422)

        huge_code = self.client.post(
            "/api/v1/ai/explain",
            json={
                "code": "x" * 30000,
                "programming_language": "python",
                "response_language": "english",
            },
        )
        self.assertEqual(huge_code.status_code, 422)

    def test_chat_explain_debug_generate_improve_with_mocked_provider(self) -> None:
        ai_service._settings_override = AISettings(
            ai_enabled=True,
            ai_provider="openai",
            ai_api_key="sk-test-secret",
            ai_model="gpt-4o-mini",
        )

        mock_reply = (
            "Here is the explanation and code:\n\n"
            "```python\ndef add(a, b):\n    return a + b\n```"
        )

        with patch.object(
            AIService,
            "_build_provider",
        ) as mock_build:
            provider_instance = AsyncMock()
            provider_instance.complete = AsyncMock(return_value=mock_reply)
            mock_build.return_value = provider_instance

            chat_resp = self.client.post(
                "/api/v1/ai/chat",
                json={
                    "message": "How do functions work?",
                    "programming_language": "python",
                    "response_language": "hindi",
                    "cell_code": "print(1)",
                    "cell_type": "code",
                },
            )
            self.assertEqual(chat_resp.status_code, 200)
            chat_data = chat_resp.json()
            self.assertEqual(chat_data["action"], "chat")
            self.assertEqual(chat_data["response_language"], "hindi")
            self.assertEqual(len(chat_data["code_blocks"]), 1)
            self.assertEqual(chat_data["code_blocks"][0]["language"], "python")
            self.assertNotIn("sk-test-secret", str(chat_data))

            # Verify Hindi prompt instruction was passed to provider
            sent_messages = provider_instance.complete.call_args.kwargs["messages"]
            self.assertIn("Hindi", sent_messages[0]["content"])

            for endpoint, payload in [
                (
                    "/api/v1/ai/explain",
                    {"code": "x = 1", "programming_language": "python", "response_language": "simple_english"},
                ),
                (
                    "/api/v1/ai/debug",
                    {
                        "code": "print(x)",
                        "error_message": "NameError: name 'x' is not defined",
                        "programming_language": "python",
                        "response_language": "english",
                    },
                ),
                (
                    "/api/v1/ai/generate",
                    {
                        "prompt": "Write binary search",
                        "programming_language": "cpp",
                        "response_language": "english",
                    },
                ),
                (
                    "/api/v1/ai/improve",
                    {
                        "code": "for i in range(len(arr)): print(arr[i])",
                        "programming_language": "python",
                        "response_language": "english",
                    },
                ),
            ]:
                resp = self.client.post(endpoint, json=payload)
                self.assertEqual(resp.status_code, 200, f"Failed on {endpoint}: {resp.text}")

    def test_rate_limit_enforced(self) -> None:
        ai_service._settings_override = AISettings(
            ai_enabled=True,
            ai_provider="openai",
            ai_api_key="sk-test",
            ai_rate_limit_per_minute=2,
        )

        with patch.object(AIService, "_build_provider") as mock_build:
            provider_instance = AsyncMock()
            provider_instance.complete = AsyncMock(return_value="OK")
            mock_build.return_value = provider_instance

            headers = {"X-MBM-Session": "rate-limit-sess"}
            r1 = self.client.post("/api/v1/ai/chat", json={"message": "hi"}, headers=headers)
            r2 = self.client.post("/api/v1/ai/chat", json={"message": "hi 2"}, headers=headers)
            r3 = self.client.post("/api/v1/ai/chat", json={"message": "hi 3"}, headers=headers)

            self.assertEqual(r1.status_code, 200)
            self.assertEqual(r2.status_code, 200)
            self.assertEqual(r3.status_code, 429)

    def test_provider_timeout_returns_504(self) -> None:
        import httpx

        ai_service._settings_override = AISettings(
            ai_enabled=True,
            ai_provider="openai",
            ai_api_key="sk-test",
        )
        with patch.object(AIService, "_build_provider") as mock_build:
            provider_instance = AsyncMock()
            provider_instance.complete = AsyncMock(side_effect=httpx.TimeoutException("timed out"))
            mock_build.return_value = provider_instance

            resp = self.client.post("/api/v1/ai/chat", json={"message": "hello"})
            self.assertEqual(resp.status_code, 504)
            self.assertIn("timed out", resp.json()["detail"].lower())


if __name__ == "__main__":
    unittest.main()
