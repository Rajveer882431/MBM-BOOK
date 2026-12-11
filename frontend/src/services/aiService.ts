/**
 * API client for the modular AI Coding Assistant endpoints.
 */

import { getClientSessionId } from './api'

const AI_API_BASE = '/api/v1/ai'

export type ResponseLanguage = 'english' | 'hindi' | 'simple_english'
export type AIActionType = 'chat' | 'explain' | 'debug' | 'generate' | 'improve'

export interface AICodeBlock {
  language: string
  code: string
}

export interface AIHistoryMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AIResponsePayload {
  reply: string
  action: AIActionType
  programming_language: string | null
  response_language: ResponseLanguage
  code_blocks: AICodeBlock[]
  provider: string
  model: string
}

export interface AIHealthPayload {
  enabled: boolean
  configured: boolean
  provider: string
  model: string
  status: 'ready' | 'disabled' | 'unconfigured'
  message: string
  supported_languages: string[]
  response_languages: ResponseLanguage[]
}

async function aiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('mbm_token')
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-MBM-Session': getClientSessionId(),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  }

  let res: Response
  try {
    res = await fetch(`${AI_API_BASE}${path}`, { ...options, headers })
  } catch {
    throw new Error('Could not reach the MBM Book backend server. Please check your connection.')
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null)
    let detail = res.statusText || 'AI request failed'
    if (body && typeof body.detail === 'string') {
      detail = body.detail
    } else if (body && Array.isArray(body.detail) && body.detail[0]?.msg) {
      detail = body.detail[0].msg
    }
    throw new Error(detail)
  }

  return res.json() as Promise<T>
}

export const aiService = {
  getHealth: () => aiRequest<AIHealthPayload>('/health'),

  chat: (payload: {
    message: string
    history: AIHistoryMessage[]
    programming_language?: string | null
    response_language: ResponseLanguage
    cell_code?: string | null
    cell_type?: string | null
  }) =>
    aiRequest<AIResponsePayload>('/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  explain: (payload: {
    code: string
    programming_language: string
    response_language: ResponseLanguage
    cell_type?: string | null
  }) =>
    aiRequest<AIResponsePayload>('/explain', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  debug: (payload: {
    code: string
    error_message: string
    programming_language: string
    response_language: ResponseLanguage
    cell_type?: string | null
  }) =>
    aiRequest<AIResponsePayload>('/debug', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generate: (payload: {
    prompt: string
    programming_language: string
    response_language: ResponseLanguage
    cell_code?: string | null
  }) =>
    aiRequest<AIResponsePayload>('/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  improve: (payload: {
    code: string
    programming_language: string
    response_language: ResponseLanguage
    instructions?: string | null
  }) =>
    aiRequest<AIResponsePayload>('/improve', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
}
