"""FastAPI router for the modular AI Coding Assistant."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from backend.ai_schemas import (
    AIChatRequest,
    AIDebugRequest,
    AIExplainRequest,
    AIGenerateRequest,
    AIHealthResponse,
    AIImproveRequest,
    AIResponse,
)
from backend.services.ai_service import AIServiceError, ai_service

router = APIRouter()


def _client_key(request: Request) -> str:
    session = request.headers.get("x-mbm-session")
    host = request.client.host if request.client else "unknown"
    return f"{host}:{session}" if session else host


def _handle_ai_error(exc: AIServiceError) -> HTTPException:
    return HTTPException(
        status_code=exc.status_code,
        detail=exc.message,
        headers={"X-AI-Error-Code": exc.error_code},
    )


@router.get("/health", response_model=AIHealthResponse)
async def ai_health():
    """Check AI Coding Assistant availability without exposing secrets."""
    return ai_service.get_health()


@router.post("/chat", response_model=AIResponse)
async def ai_chat(req: AIChatRequest, request: Request):
    """Ask programming questions with optional session and active-cell context."""
    try:
        ai_service.check_rate_limit(_client_key(request))
        return await ai_service.chat(req)
    except AIServiceError as exc:
        raise _handle_ai_error(exc) from exc


@router.post("/explain", response_model=AIResponse)
async def ai_explain(req: AIExplainRequest, request: Request):
    """Explain code line by line for students."""
    try:
        ai_service.check_rate_limit(_client_key(request))
        return await ai_service.explain(req)
    except AIServiceError as exc:
        raise _handle_ai_error(exc) from exc


@router.post("/debug", response_model=AIResponse)
async def ai_debug(req: AIDebugRequest, request: Request):
    """Analyze code and an optional error message and suggest a fix."""
    try:
        ai_service.check_rate_limit(_client_key(request))
        return await ai_service.debug(req)
    except AIServiceError as exc:
        raise _handle_ai_error(exc) from exc


@router.post("/generate", response_model=AIResponse)
async def ai_generate(req: AIGenerateRequest, request: Request):
    """Generate code from a student's natural-language description."""
    try:
        ai_service.check_rate_limit(_client_key(request))
        return await ai_service.generate(req)
    except AIServiceError as exc:
        raise _handle_ai_error(exc) from exc


@router.post("/improve", response_model=AIResponse)
async def ai_improve(req: AIImproveRequest, request: Request):
    """Suggest readability, naming, and performance improvements for code."""
    try:
        ai_service.check_rate_limit(_client_key(request))
        return await ai_service.improve(req)
    except AIServiceError as exc:
        raise _handle_ai_error(exc) from exc
