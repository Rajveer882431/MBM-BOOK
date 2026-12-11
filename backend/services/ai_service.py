"""Modular AI Coding Assistant service with replaceable provider adapters."""

from __future__ import annotations

import re
import time
from collections import defaultdict, deque
from threading import Lock
from typing import Protocol

import httpx
from pydantic_settings import BaseSettings

from backend.ai_schemas import (
    SUPPORTED_PROGRAMMING_LANGUAGES,
    AIChatRequest,
    AIDebugRequest,
    AIExplainRequest,
    AIGenerateRequest,
    AIHealthResponse,
    AIImproveRequest,
    AIResponse,
    CodeBlock,
    ResponseLanguage,
)

_CODE_BLOCK_RE = re.compile(r"```([a-zA-Z0-9_+-]*)\r?\n([\s\S]*?)```", re.MULTILINE)


class AISettings(BaseSettings):
    """Independent environment configuration for the AI Coding Assistant."""

    ai_enabled: bool = True
    ai_provider: str = "openai"
    ai_api_key: str = ""
    ai_model: str = ""
    ai_base_url: str = ""
    ai_timeout: float = 60.0
    ai_max_tokens: int = 1600
    ai_rate_limit_per_minute: int = 20

    model_config = {
        "env_file": ".env",
        "extra": "ignore",
    }

    def resolved_provider(self) -> str:
        return (self.ai_provider or "openai").strip().lower()

    def resolved_model(self) -> str:
        if self.ai_model.strip():
            return self.ai_model.strip()
        defaults = {
            "openai": "gpt-4o-mini",
            "openai_compatible": "gpt-4o-mini",
            "anthropic": "claude-3-5-sonnet-latest",
            "gemini": "gemini-2.0-flash",
            "ollama": "llama3.2",
        }
        return defaults.get(self.resolved_provider(), "gpt-4o-mini")

    def resolved_base_url(self) -> str:
        if self.ai_base_url.strip():
            return self.ai_base_url.strip().rstrip("/")
        defaults = {
            "openai": "https://api.openai.com/v1",
            "openai_compatible": "https://api.openai.com/v1",
            "anthropic": "https://api.anthropic.com/v1",
            "gemini": "https://generativelanguage.googleapis.com/v1beta",
            "ollama": "http://localhost:11434/v1",
        }
        return defaults.get(self.resolved_provider(), "https://api.openai.com/v1")

    def requires_api_key(self) -> bool:
        return self.resolved_provider() not in {"ollama"}


class AIServiceError(Exception):
    """Structured domain error safe to surface to clients without secret leaks."""

    def __init__(self, status_code: int, error_code: str, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.error_code = error_code
        self.message = message


class AIProviderAdapter(Protocol):
    """Protocol for pluggable LLM provider integrations."""

    async def complete(
        self,
        messages: list[dict[str, str]],
        max_tokens: int,
        timeout: float,
    ) -> str: ...


class OpenAICompatibleProvider:
    """Adapter for OpenAI and any OpenAI-compatible chat-completions endpoint."""

    def __init__(self, api_key: str, model: str, base_url: str):
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")

    async def complete(
        self,
        messages: list[dict[str, str]],
        max_tokens: int,
        timeout: float,
    ) -> str:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        payload = {
            "model": self.model,
            "messages": messages,
            "max_tokens": max_tokens,
            "temperature": 0.3,
        }

        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(
                f"{self.base_url}/chat/completions",
                headers=headers,
                json=payload,
            )

        _raise_for_provider_status(resp)
        data = _parse_json_response(resp)

        try:
            content = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise AIServiceError(
                502,
                "invalid_ai_response",
                "AI provider returned an unexpected response format.",
            ) from exc

        if isinstance(content, list):
            parts = [item.get("text", "") for item in content if isinstance(item, dict)]
            content = "\n".join(part for part in parts if part)

        if not isinstance(content, str) or not content.strip():
            raise AIServiceError(
                502,
                "invalid_ai_response",
                "AI provider returned an empty response.",
            )
        return content.strip()


class AnthropicProvider:
    """Adapter for Anthropic Messages API."""

    def __init__(self, api_key: str, model: str, base_url: str):
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")

    async def complete(
        self,
        messages: list[dict[str, str]],
        max_tokens: int,
        timeout: float,
    ) -> str:
        system_parts = [m["content"] for m in messages if m["role"] == "system"]
        chat_messages = [m for m in messages if m["role"] != "system"]

        payload: dict = {
            "model": self.model,
            "max_tokens": max_tokens,
            "messages": chat_messages,
        }
        if system_parts:
            payload["system"] = "\n\n".join(system_parts)

        headers = {
            "Content-Type": "application/json",
            "x-api-key": self.api_key,
            "anthropic-version": "2023-06-01",
        }

        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(
                f"{self.base_url}/messages",
                headers=headers,
                json=payload,
            )

        _raise_for_provider_status(resp)
        data = _parse_json_response(resp)

        try:
            blocks = data["content"]
            text = "\n".join(
                block.get("text", "")
                for block in blocks
                if isinstance(block, dict) and block.get("type") == "text"
            ).strip()
        except (KeyError, TypeError) as exc:
            raise AIServiceError(
                502,
                "invalid_ai_response",
                "Anthropic returned an unexpected response format.",
            ) from exc

        if not text:
            raise AIServiceError(
                502,
                "invalid_ai_response",
                "Anthropic returned an empty response.",
            )
        return text


class GeminiProvider:
    """Adapter for Google Gemini generateContent REST API."""

    def __init__(self, api_key: str, model: str, base_url: str):
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")

    async def complete(
        self,
        messages: list[dict[str, str]],
        max_tokens: int,
        timeout: float,
    ) -> str:
        system_parts = [m["content"] for m in messages if m["role"] == "system"]
        contents = [
            {
                "role": "model" if m["role"] == "assistant" else "user",
                "parts": [{"text": m["content"]}],
            }
            for m in messages
            if m["role"] != "system"
        ]

        payload: dict = {
            "contents": contents,
            "generationConfig": {
                "maxOutputTokens": max_tokens,
                "temperature": 0.3,
            },
        }
        if system_parts:
            payload["systemInstruction"] = {"parts": [{"text": "\n\n".join(system_parts)}]}

        url = f"{self.base_url}/models/{self.model}:generateContent"
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(
                url,
                params={"key": self.api_key},
                headers={"Content-Type": "application/json"},
                json=payload,
            )

        _raise_for_provider_status(resp)
        data = _parse_json_response(resp)

        try:
            parts = data["candidates"][0]["content"]["parts"]
            text = "\n".join(p.get("text", "") for p in parts if isinstance(p, dict)).strip()
        except (KeyError, IndexError, TypeError) as exc:
            raise AIServiceError(
                502,
                "invalid_ai_response",
                "Gemini returned an unexpected response format.",
            ) from exc

        if not text:
            raise AIServiceError(
                502,
                "invalid_ai_response",
                "Gemini returned an empty response.",
            )
        return text


def _raise_for_provider_status(resp: httpx.Response) -> None:
    if resp.status_code < 400:
        return
    if resp.status_code in (401, 403):
        raise AIServiceError(
            502,
            "invalid_api_key",
            "AI provider rejected the configured API key. Please check AI_API_KEY on the server.",
        )
    if resp.status_code == 429:
        raise AIServiceError(
            429,
            "provider_rate_limit",
            "AI provider rate limit reached. Please wait a moment and try again.",
        )
    if resp.status_code >= 500:
        raise AIServiceError(
            503,
            "provider_unavailable",
            "AI provider is temporarily unavailable. Please try again shortly.",
        )
    raise AIServiceError(
        502,
        "provider_error",
        f"AI provider returned HTTP {resp.status_code}. Check AI_MODEL and AI_BASE_URL configuration.",
    )


def _parse_json_response(resp: httpx.Response) -> dict:
    try:
        parsed = resp.json()
    except ValueError as exc:
        raise AIServiceError(
            502,
            "invalid_ai_response",
            "AI provider returned non-JSON output.",
        ) from exc
    if not isinstance(parsed, dict):
        raise AIServiceError(
            502,
            "invalid_ai_response",
            "AI provider returned an invalid JSON payload.",
        )
    return parsed


def extract_code_blocks(markdown_text: str) -> list[CodeBlock]:
    """Extract fenced markdown code blocks for safe copy/insert actions."""
    blocks: list[CodeBlock] = []
    for match in _CODE_BLOCK_RE.finditer(markdown_text or ""):
        lang = (match.group(1) or "plaintext").strip().lower() or "plaintext"
        code = match.group(2).rstrip("\r\n")
        if code.strip():
            blocks.append(CodeBlock(language=lang, code=code))
    return blocks


class SlidingWindowRateLimiter:
    """In-memory per-client rate limiter to protect AI endpoints from abuse."""

    def __init__(self, max_requests: int = 20, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check_and_record(self, client_key: str, limit_override: int | None = None) -> None:
        limit = max(1, limit_override or self.max_requests)
        now = time.monotonic()
        cutoff = now - self.window_seconds

        with self._lock:
            bucket = self._hits[client_key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                raise AIServiceError(
                    429,
                    "rate_limit_exceeded",
                    f"Too many AI requests. Limit is {limit} requests per minute.",
                )
            bucket.append(now)


class AIService:
    """Coordinates prompts, provider selection, rate limiting, and safe responses."""

    def __init__(self, settings_override: AISettings | None = None):
        self._settings_override = settings_override
        self._rate_limiter = SlidingWindowRateLimiter()

    def get_settings(self) -> AISettings:
        return self._settings_override or AISettings()

    def get_health(self) -> AIHealthResponse:
        cfg = self.get_settings()
        provider = cfg.resolved_provider()
        model = cfg.resolved_model()

        if not cfg.ai_enabled:
            return AIHealthResponse(
                enabled=False,
                configured=False,
                provider=provider,
                model=model,
                status="disabled",
                message="AI Coding Assistant is disabled on this server (AI_ENABLED=false).",
                supported_languages=list(SUPPORTED_PROGRAMMING_LANGUAGES),
                response_languages=["english", "hindi", "simple_english"],
            )

        has_key = bool(cfg.ai_api_key.strip()) or not cfg.requires_api_key()
        if not has_key:
            return AIHealthResponse(
                enabled=True,
                configured=False,
                provider=provider,
                model=model,
                status="unconfigured",
                message=(
                    "AI API key is not configured on the server. "
                    "Set AI_API_KEY in .env to enable AI responses."
                ),
                supported_languages=list(SUPPORTED_PROGRAMMING_LANGUAGES),
                response_languages=["english", "hindi", "simple_english"],
            )

        return AIHealthResponse(
            enabled=True,
            configured=True,
            provider=provider,
            model=model,
            status="ready",
            message="AI Coding Assistant is ready.",
            supported_languages=list(SUPPORTED_PROGRAMMING_LANGUAGES),
            response_languages=["english", "hindi", "simple_english"],
        )

    def check_rate_limit(self, client_key: str) -> None:
        cfg = self.get_settings()
        self._rate_limiter.check_and_record(
            client_key=client_key,
            limit_override=cfg.ai_rate_limit_per_minute,
        )

    def _build_provider(self, cfg: AISettings) -> AIProviderAdapter:
        if not cfg.ai_enabled:
            raise AIServiceError(
                503,
                "ai_disabled",
                "AI Coding Assistant is disabled by server configuration (AI_ENABLED=false).",
            )

        api_key = cfg.ai_api_key.strip()
        if cfg.requires_api_key() and not api_key:
            raise AIServiceError(
                503,
                "missing_api_key",
                "AI_API_KEY is missing on the server. Add your key to .env and restart the backend.",
            )

        provider = cfg.resolved_provider()
        model = cfg.resolved_model()
        base_url = cfg.resolved_base_url()

        if provider in ("openai", "openai_compatible", "ollama"):
            return OpenAICompatibleProvider(api_key=api_key, model=model, base_url=base_url)
        if provider == "anthropic":
            return AnthropicProvider(api_key=api_key, model=model, base_url=base_url)
        if provider == "gemini":
            return GeminiProvider(api_key=api_key, model=model, base_url=base_url)

        raise AIServiceError(
            500,
            "unsupported_provider",
            f"Unsupported AI_PROVIDER '{provider}'. Use openai, openai_compatible, anthropic, gemini, or ollama.",
        )

    def _language_instruction(self, response_language: ResponseLanguage) -> str:
        if response_language == "hindi":
            return (
                "Respond in clear, beginner-friendly Hindi (Devanagari script). "
                "Keep standard programming keywords and code snippets in English/ASCII so students can run them easily."
            )
        if response_language == "simple_english":
            return (
                "Respond in very simple, beginner-friendly English. "
                "Use short sentences, avoid heavy jargon, and explain technical terms with simple examples."
            )
        return "Respond in clear, structured, student-friendly English."

    def _base_system_prompt(self, response_language: ResponseLanguage) -> str:
        return (
            "You are MBM Book's AI Coding Assistant for engineering students.\n"
            f"{self._language_instruction(response_language)}\n"
            "Rules:\n"
            "- Format code cleanly using fenced markdown blocks with the language tag.\n"
            "- Never claim to have executed code yourself.\n"
            "- Be accurate, educational, and concise."
        )

    async def _run_completion(
        self,
        action: str,
        messages: list[dict[str, str]],
        programming_language: str | None,
        response_language: ResponseLanguage,
    ) -> AIResponse:
        cfg = self.get_settings()
        provider = self._build_provider(cfg)

        try:
            reply = await provider.complete(
                messages=messages,
                max_tokens=cfg.ai_max_tokens,
                timeout=max(5.0, float(cfg.ai_timeout)),
            )
        except AIServiceError:
            raise
        except httpx.TimeoutException as exc:
            raise AIServiceError(
                504,
                "network_timeout",
                "AI request timed out while waiting for the provider. Please try again.",
            ) from exc
        except httpx.RequestError as exc:
            raise AIServiceError(
                503,
                "provider_unavailable",
                "Could not reach the AI provider. Check network connectivity or AI_BASE_URL.",
            ) from exc

        return AIResponse(
            reply=reply,
            action=action,
            programming_language=programming_language,
            response_language=response_language,
            code_blocks=extract_code_blocks(reply),
            provider=cfg.resolved_provider(),
            model=cfg.resolved_model(),
        )

    async def chat(self, req: AIChatRequest) -> AIResponse:
        messages: list[dict[str, str]] = [
            {"role": "system", "content": self._base_system_prompt(req.response_language)}
        ]

        context_lines: list[str] = []
        if req.programming_language:
            context_lines.append(f"Notebook language: {req.programming_language}")
        if req.cell_type:
            context_lines.append(f"Selected cell type: {req.cell_type}")
        if req.cell_code and req.cell_code.strip():
            lang_tag = req.programming_language or ""
            context_lines.append(
                f"Selected cell code:\n```{lang_tag}\n{req.cell_code.strip()}\n```"
            )

        if context_lines:
            messages.append({
                "role": "system",
                "content": "Current notebook context:\n" + "\n".join(context_lines),
            })

        for item in req.history[-12:]:
            messages.append({"role": item.role, "content": item.content})

        messages.append({"role": "user", "content": req.message})

        return await self._run_completion(
            action="chat",
            messages=messages,
            programming_language=req.programming_language,
            response_language=req.response_language,
        )

    async def explain(self, req: AIExplainRequest) -> AIResponse:
        prompt = (
            f"Explain the following {req.programming_language} code for a student.\n"
            "Include:\n"
            "1. Line-by-line explanation\n"
            "2. Functions and variables used\n"
            "3. Overall logic\n"
            "4. Expected output\n"
            "5. Important programming concepts\n\n"
            f"```{req.programming_language}\n{req.code}\n```"
        )
        messages = [
            {"role": "system", "content": self._base_system_prompt(req.response_language)},
            {"role": "user", "content": prompt},
        ]
        return await self._run_completion(
            action="explain",
            messages=messages,
            programming_language=req.programming_language,
            response_language=req.response_language,
        )

    async def debug(self, req: AIDebugRequest) -> AIResponse:
        err_part = req.error_message.strip() or "No specific error message was provided; inspect for bugs or edge-case issues."
        prompt = (
            f"Debug the following {req.programming_language} code.\n"
            "Include:\n"
            "1. Likely cause of the error\n"
            "2. Why the error occurs\n"
            "3. What changes fix it\n"
            "4. A complete corrected code block in fenced markdown\n\n"
            f"Error message:\n{err_part}\n\n"
            f"Source code:\n```{req.programming_language}\n{req.code}\n```"
        )
        messages = [
            {"role": "system", "content": self._base_system_prompt(req.response_language)},
            {"role": "user", "content": prompt},
        ]
        return await self._run_completion(
            action="debug",
            messages=messages,
            programming_language=req.programming_language,
            response_language=req.response_language,
        )

    async def generate(self, req: AIGenerateRequest) -> AIResponse:
        context = ""
        if req.cell_code and req.cell_code.strip():
            context = (
                "\nCurrent cell context (use only if relevant):\n"
                f"```{req.programming_language}\n{req.cell_code.strip()}\n```\n"
            )
        prompt = (
            f"Generate {req.programming_language} code for this request:\n{req.prompt}\n"
            f"{context}\n"
            "Include:\n"
            "1. Clean, well-commented code in a fenced markdown block\n"
            "2. Clear explanation of how the code works\n"
            "3. Sample input and expected output (when relevant)"
        )
        messages = [
            {"role": "system", "content": self._base_system_prompt(req.response_language)},
            {"role": "user", "content": prompt},
        ]
        return await self._run_completion(
            action="generate",
            messages=messages,
            programming_language=req.programming_language,
            response_language=req.response_language,
        )

    async def improve(self, req: AIImproveRequest) -> AIResponse:
        extra = f"\nAdditional focus: {req.instructions.strip()}" if req.instructions and req.instructions.strip() else ""
        prompt = (
            f"Review and improve the following {req.programming_language} code.{extra}\n"
            "Include:\n"
            "1. Cleaner, more readable improved code in a fenced markdown block\n"
            "2. Unnecessary repetition removed\n"
            "3. Better variable/function naming suggestions\n"
            "4. Optimization opportunities\n\n"
            f"```{req.programming_language}\n{req.code}\n```"
        )
        messages = [
            {"role": "system", "content": self._base_system_prompt(req.response_language)},
            {"role": "user", "content": prompt},
        ]
        return await self._run_completion(
            action="improve",
            messages=messages,
            programming_language=req.programming_language,
            response_language=req.response_language,
        )


ai_service = AIService()
