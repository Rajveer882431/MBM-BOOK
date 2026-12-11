"""Pydantic schemas for the modular AI Coding Assistant."""

from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field, field_validator

SUPPORTED_PROGRAMMING_LANGUAGES: tuple[str, ...] = (
    "python",
    "c",
    "cpp",
    "java",
    "javascript",
    "typescript",
    "html",
    "css",
    "sql",
    "go",
    "rust",
)

LANGUAGE_ALIASES: dict[str, str] = {
    "py": "python",
    "c++": "cpp",
    "js": "javascript",
    "ts": "typescript",
}

ResponseLanguage = Literal["english", "hindi", "simple_english"]

MAX_MESSAGE_LENGTH = 4000
MAX_CODE_LENGTH = 25000
MAX_ERROR_LENGTH = 6000
MAX_HISTORY_ITEMS = 20


def normalize_programming_language(lang: str | None) -> str | None:
    if lang is None:
        return None
    cleaned = lang.strip().lower()
    if not cleaned:
        return None
    cleaned = LANGUAGE_ALIASES.get(cleaned, cleaned)
    if cleaned not in SUPPORTED_PROGRAMMING_LANGUAGES:
        allowed = ", ".join(SUPPORTED_PROGRAMMING_LANGUAGES)
        raise ValueError(
            f"Unsupported programming language '{lang}'. Supported languages: {allowed}."
        )
    return cleaned


class ChatHistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=8000)


class CodeBlock(BaseModel):
    language: str = "plaintext"
    code: str


class AIChatRequest(BaseModel):
    message: str = Field(..., max_length=MAX_MESSAGE_LENGTH)
    history: list[ChatHistoryItem] = Field(default_factory=list, max_length=MAX_HISTORY_ITEMS)
    programming_language: str | None = "python"
    response_language: ResponseLanguage = "english"
    cell_code: str | None = Field(default=None, max_length=MAX_CODE_LENGTH)
    cell_type: str | None = Field(default=None, max_length=32)

    @field_validator("message")
    @classmethod
    def validate_non_empty_message(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Message cannot be empty.")
        return stripped

    @field_validator("programming_language")
    @classmethod
    def validate_language(cls, value: str | None) -> str | None:
        return normalize_programming_language(value)


class AIExplainRequest(BaseModel):
    code: str = Field(..., max_length=MAX_CODE_LENGTH)
    programming_language: str = "python"
    response_language: ResponseLanguage = "english"
    cell_type: str | None = Field(default=None, max_length=32)

    @field_validator("code")
    @classmethod
    def validate_non_empty_code(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Please provide code to explain.")
        return value

    @field_validator("programming_language")
    @classmethod
    def validate_language(cls, value: str) -> str:
        normalized = normalize_programming_language(value)
        if not normalized:
            raise ValueError("Programming language is required.")
        return normalized


class AIDebugRequest(BaseModel):
    code: str = Field(..., max_length=MAX_CODE_LENGTH)
    error_message: str = Field(default="", max_length=MAX_ERROR_LENGTH)
    programming_language: str = "python"
    response_language: ResponseLanguage = "english"
    cell_type: str | None = Field(default=None, max_length=32)

    @field_validator("code")
    @classmethod
    def validate_non_empty_code(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Please provide source code to debug.")
        return value

    @field_validator("programming_language")
    @classmethod
    def validate_language(cls, value: str) -> str:
        normalized = normalize_programming_language(value)
        if not normalized:
            raise ValueError("Programming language is required.")
        return normalized


class AIGenerateRequest(BaseModel):
    prompt: str = Field(..., max_length=MAX_MESSAGE_LENGTH)
    programming_language: str = "python"
    response_language: ResponseLanguage = "english"
    cell_code: str | None = Field(default=None, max_length=MAX_CODE_LENGTH)

    @field_validator("prompt")
    @classmethod
    def validate_non_empty_prompt(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Please describe what code you want to generate.")
        return stripped

    @field_validator("programming_language")
    @classmethod
    def validate_language(cls, value: str) -> str:
        normalized = normalize_programming_language(value)
        if not normalized:
            raise ValueError("Programming language is required.")
        return normalized


class AIImproveRequest(BaseModel):
    code: str = Field(..., max_length=MAX_CODE_LENGTH)
    programming_language: str = "python"
    response_language: ResponseLanguage = "english"
    instructions: str | None = Field(default=None, max_length=1000)

    @field_validator("code")
    @classmethod
    def validate_non_empty_code(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Please provide code to improve.")
        return value

    @field_validator("programming_language")
    @classmethod
    def validate_language(cls, value: str) -> str:
        normalized = normalize_programming_language(value)
        if not normalized:
            raise ValueError("Programming language is required.")
        return normalized


class AIResponse(BaseModel):
    reply: str
    action: str
    programming_language: str | None = None
    response_language: ResponseLanguage
    code_blocks: list[CodeBlock] = Field(default_factory=list)
    provider: str
    model: str


class AIHealthResponse(BaseModel):
    enabled: bool
    configured: bool
    provider: str
    model: str
    status: Literal["ready", "disabled", "unconfigured"]
    message: str
    supported_languages: list[str]
    response_languages: list[str]
