/**
 * Independent Zustand store for the AI Coding Assistant.
 * Uses notebookStore only through its public getState() interface.
 */

import { create } from 'zustand'
import {
  AIActionType,
  AICodeBlock,
  AIHealthPayload,
  AIHistoryMessage,
  aiService,
  ResponseLanguage,
} from '../services/aiService'
import { useNotebookStore } from './notebookStore'

export const AI_PROGRAMMING_LANGUAGES = [
  { value: 'python', label: 'Python' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'java', label: 'Java' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'sql', label: 'SQL' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
] as const

const SUPPORTED_SET = new Set<string>(AI_PROGRAMMING_LANGUAGES.map((l) => l.value))
const RESPONSE_LANG_KEY = 'mbmbook-ai-response-lang'

const NOTEBOOK_COMPATIBLE_LANGUAGES = new Set([
  'python',
  'javascript',
  'typescript',
  'c',
  'cpp',
  'java',
  'go',
  'rust',
  'sql',
  'html',
])

export interface AIMessageItem {
  id: string
  role: 'user' | 'assistant'
  content: string
  action: AIActionType
  programmingLanguage?: string | null
  responseLanguage: ResponseLanguage
  codeBlocks?: AICodeBlock[]
  createdAt: string
}

export interface PendingCodeInsert {
  code: string
  language: string
}

interface AIState {
  isOpen: boolean
  activeMode: AIActionType
  messages: AIMessageItem[]
  responseLanguage: ResponseLanguage
  programmingLanguage: string
  hasManualLanguageOverride: boolean
  includeCellContext: boolean
  codeInput: string
  errorInput: string
  instructionsInput: string
  isLoading: boolean
  error: string | null
  health: AIHealthPayload | null
  pendingInsert: PendingCodeInsert | null

  toggleOpen: () => void
  setOpen: (open: boolean) => void
  setActiveMode: (mode: AIActionType) => void
  setResponseLanguage: (lang: ResponseLanguage) => void
  setProgrammingLanguage: (lang: string, manual?: boolean) => void
  syncLanguageFromNotebook: (lang: string | undefined) => void
  setIncludeCellContext: (include: boolean) => void
  setCodeInput: (code: string) => void
  setErrorInput: (err: string) => void
  setInstructionsInput: (text: string) => void
  clearError: () => void
  clearChat: () => void
  newChat: () => void
  fetchHealth: () => Promise<void>

  sendChat: (message: string) => Promise<void>
  runExplain: (code: string) => Promise<void>
  runDebug: (code: string, errorMessage: string) => Promise<void>
  runGenerate: (prompt: string) => Promise<void>
  runImprove: (code: string, instructions?: string) => Promise<void>

  requestInsertCode: (code: string, language?: string) => void
  cancelInsertCode: () => void
  confirmInsertCode: () => void
}

let msgCounter = 0
function newMessageId(): string {
  return `ai-msg-${Date.now()}-${++msgCounter}`
}

function loadResponseLanguage(): ResponseLanguage {
  try {
    const saved = localStorage.getItem(RESPONSE_LANG_KEY)
    if (saved === 'english' || saved === 'hindi' || saved === 'simple_english') {
      return saved
    }
  } catch {
    // ignore storage errors
  }
  return 'english'
}

export function normalizeSupportedLanguage(lang?: string | null): string {
  const lower = (lang || 'python').trim().toLowerCase()
  if (SUPPORTED_SET.has(lower)) return lower
  if (lower === 'py') return 'python'
  if (lower === 'js') return 'javascript'
  if (lower === 'ts') return 'typescript'
  if (lower === 'c++') return 'cpp'
  return 'python'
}

export function getActiveNotebookCellContext() {
  const { notebook, activeCell } = useNotebookStore.getState()
  const cell =
    notebook.cells.find((c) => c.id === activeCell) ||
    notebook.cells[0] ||
    null

  const errorOutput = cell
    ? cell.outputs
        .map((out) => {
          if (out.type === 'error') {
            const tb = out.traceback?.length ? `\n${out.traceback.join('\n')}` : ''
            return `${out.ename || 'Error'}: ${out.evalue || ''}${tb}`.trim()
          }
          if (out.type === 'stream' && out.name === 'stderr' && out.text) {
            return out.text.trim()
          }
          return ''
        })
        .filter(Boolean)
        .join('\n')
    : ''

  return {
    cell,
    notebookLanguage: notebook.defaultLanguage,
    cellLanguage: normalizeSupportedLanguage(cell?.language || notebook.defaultLanguage),
    cellCode: cell?.source || '',
    cellType: cell?.type || 'code',
    errorOutput,
  }
}

export const useAIStore = create<AIState>((set, get) => ({
  isOpen: false,
  activeMode: 'chat',
  messages: [],
  responseLanguage: loadResponseLanguage(),
  programmingLanguage: 'python',
  hasManualLanguageOverride: false,
  includeCellContext: true,
  codeInput: '',
  errorInput: '',
  instructionsInput: '',
  isLoading: false,
  error: null,
  health: null,
  pendingInsert: null,

  toggleOpen: () => {
    const nextOpen = !get().isOpen
    set({ isOpen: nextOpen })
    if (nextOpen) {
      const ctx = getActiveNotebookCellContext()
      if (!get().hasManualLanguageOverride) {
        set({ programmingLanguage: ctx.cellLanguage })
      }
      void get().fetchHealth()
    }
  },

  setOpen: (open) => {
    set({ isOpen: open })
    if (open) {
      const ctx = getActiveNotebookCellContext()
      if (!get().hasManualLanguageOverride) {
        set({ programmingLanguage: ctx.cellLanguage })
      }
      void get().fetchHealth()
    }
  },

  setActiveMode: (mode) => set({ activeMode: mode, error: null }),

  setResponseLanguage: (lang) => {
    try {
      localStorage.setItem(RESPONSE_LANG_KEY, lang)
    } catch {
      // ignore storage errors
    }
    set({ responseLanguage: lang })
  },

  setProgrammingLanguage: (lang, manual = true) => {
    set({
      programmingLanguage: normalizeSupportedLanguage(lang),
      hasManualLanguageOverride: manual,
    })
  },

  syncLanguageFromNotebook: (lang) => {
    if (!lang || get().hasManualLanguageOverride) return
    const normalized = lang.trim().toLowerCase()
    if (SUPPORTED_SET.has(normalized)) {
      set({ programmingLanguage: normalized })
    }
  },

  setIncludeCellContext: (include) => set({ includeCellContext: include }),
  setCodeInput: (code) => set({ codeInput: code }),
  setErrorInput: (err) => set({ errorInput: err }),
  setInstructionsInput: (text) => set({ instructionsInput: text }),
  clearError: () => set({ error: null }),

  clearChat: () => set({ messages: [], error: null, pendingInsert: null }),

  newChat: () =>
    set({
      messages: [],
      error: null,
      activeMode: 'chat',
      codeInput: '',
      errorInput: '',
      instructionsInput: '',
      pendingInsert: null,
      hasManualLanguageOverride: false,
    }),

  fetchHealth: async () => {
    try {
      const health = await aiService.getHealth()
      set({ health })
    } catch {
      // Keep UI usable even if health check temporarily fails
    }
  },

  sendChat: async (message) => {
    const trimmed = message.trim()
    if (!trimmed) {
      set({ error: 'Please enter a message before sending.' })
      return
    }
    if (get().isLoading) return

    const { responseLanguage, programmingLanguage, includeCellContext, messages } = get()
    const ctx = getActiveNotebookCellContext()

    const userMsg: AIMessageItem = {
      id: newMessageId(),
      role: 'user',
      content: trimmed,
      action: 'chat',
      programmingLanguage,
      responseLanguage,
      createdAt: new Date().toISOString(),
    }

    const history: AIHistoryMessage[] = messages.slice(-12).map((m) => ({
      role: m.role,
      content: m.content,
    }))

    set((state) => ({
      messages: [...state.messages, userMsg],
      isLoading: true,
      error: null,
    }))

    try {
      const res = await aiService.chat({
        message: trimmed,
        history,
        programming_language: programmingLanguage,
        response_language: responseLanguage,
        cell_code: includeCellContext && ctx.cellCode.trim() ? ctx.cellCode : null,
        cell_type: includeCellContext ? ctx.cellType : null,
      })

      const assistantMsg: AIMessageItem = {
        id: newMessageId(),
        role: 'assistant',
        content: res.reply,
        action: res.action,
        programmingLanguage: res.programming_language,
        responseLanguage: res.response_language,
        codeBlocks: res.code_blocks,
        createdAt: new Date().toISOString(),
      }
      set((state) => ({
        messages: [...state.messages, assistantMsg],
        isLoading: false,
      }))
    } catch (err) {
      const messageText = err instanceof Error ? err.message : 'Failed to get AI response.'
      set({ isLoading: false, error: messageText })
    }
  },

  runExplain: async (code) => {
    if (!code.trim()) {
      set({ error: 'Select a notebook cell with code or paste code to explain.' })
      return
    }
    if (get().isLoading) return

    const { responseLanguage, programmingLanguage } = get()
    const ctx = getActiveNotebookCellContext()

    const userMsg: AIMessageItem = {
      id: newMessageId(),
      role: 'user',
      content: `Explain this ${programmingLanguage} code:\n\`\`\`${programmingLanguage}\n${code.trim()}\n\`\`\``,
      action: 'explain',
      programmingLanguage,
      responseLanguage,
      createdAt: new Date().toISOString(),
    }

    set((state) => ({
      messages: [...state.messages, userMsg],
      isLoading: true,
      error: null,
    }))

    try {
      const res = await aiService.explain({
        code,
        programming_language: programmingLanguage,
        response_language: responseLanguage,
        cell_type: ctx.cellType,
      })
      const assistantMsg: AIMessageItem = {
        id: newMessageId(),
        role: 'assistant',
        content: res.reply,
        action: 'explain',
        programmingLanguage: res.programming_language,
        responseLanguage: res.response_language,
        codeBlocks: res.code_blocks,
        createdAt: new Date().toISOString(),
      }
      set((state) => ({
        messages: [...state.messages, assistantMsg],
        isLoading: false,
      }))
    } catch (err) {
      const messageText = err instanceof Error ? err.message : 'Failed to explain code.'
      set({ isLoading: false, error: messageText })
    }
  },

  runDebug: async (code, errorMessage) => {
    if (!code.trim()) {
      set({ error: 'Please provide source code to debug.' })
      return
    }
    if (get().isLoading) return

    const { responseLanguage, programmingLanguage } = get()
    const ctx = getActiveNotebookCellContext()

    const errText = errorMessage.trim()
    const userMsg: AIMessageItem = {
      id: newMessageId(),
      role: 'user',
      content:
        `Debug this ${programmingLanguage} code:` +
        (errText ? `\n\nError:\n\`\`\`\n${errText}\n\`\`\`` : '') +
        `\n\n\`\`\`${programmingLanguage}\n${code.trim()}\n\`\`\``,
      action: 'debug',
      programmingLanguage,
      responseLanguage,
      createdAt: new Date().toISOString(),
    }

    set((state) => ({
      messages: [...state.messages, userMsg],
      isLoading: true,
      error: null,
    }))

    try {
      const res = await aiService.debug({
        code,
        error_message: errText,
        programming_language: programmingLanguage,
        response_language: responseLanguage,
        cell_type: ctx.cellType,
      })
      const assistantMsg: AIMessageItem = {
        id: newMessageId(),
        role: 'assistant',
        content: res.reply,
        action: 'debug',
        programmingLanguage: res.programming_language,
        responseLanguage: res.response_language,
        codeBlocks: res.code_blocks,
        createdAt: new Date().toISOString(),
      }
      set((state) => ({
        messages: [...state.messages, assistantMsg],
        isLoading: false,
      }))
    } catch (err) {
      const messageText = err instanceof Error ? err.message : 'Failed to debug code.'
      set({ isLoading: false, error: messageText })
    }
  },

  runGenerate: async (prompt) => {
    const trimmed = prompt.trim()
    if (!trimmed) {
      set({ error: 'Please describe what code you want to generate.' })
      return
    }
    if (get().isLoading) return

    const { responseLanguage, programmingLanguage, includeCellContext } = get()
    const ctx = getActiveNotebookCellContext()

    const userMsg: AIMessageItem = {
      id: newMessageId(),
      role: 'user',
      content: `Generate ${programmingLanguage} code: ${trimmed}`,
      action: 'generate',
      programmingLanguage,
      responseLanguage,
      createdAt: new Date().toISOString(),
    }

    set((state) => ({
      messages: [...state.messages, userMsg],
      isLoading: true,
      error: null,
    }))

    try {
      const res = await aiService.generate({
        prompt: trimmed,
        programming_language: programmingLanguage,
        response_language: responseLanguage,
        cell_code: includeCellContext && ctx.cellCode.trim() ? ctx.cellCode : null,
      })
      const assistantMsg: AIMessageItem = {
        id: newMessageId(),
        role: 'assistant',
        content: res.reply,
        action: 'generate',
        programmingLanguage: res.programming_language,
        responseLanguage: res.response_language,
        codeBlocks: res.code_blocks,
        createdAt: new Date().toISOString(),
      }
      set((state) => ({
        messages: [...state.messages, assistantMsg],
        isLoading: false,
      }))
    } catch (err) {
      const messageText = err instanceof Error ? err.message : 'Failed to generate code.'
      set({ isLoading: false, error: messageText })
    }
  },

  runImprove: async (code, instructions) => {
    if (!code.trim()) {
      set({ error: 'Select a notebook cell with code or paste code to improve.' })
      return
    }
    if (get().isLoading) return

    const { responseLanguage, programmingLanguage } = get()

    const userMsg: AIMessageItem = {
      id: newMessageId(),
      role: 'user',
      content:
        `Improve this ${programmingLanguage} code:` +
        (instructions?.trim() ? ` (${instructions.trim()})` : '') +
        `\n\`\`\`${programmingLanguage}\n${code.trim()}\n\`\`\``,
      action: 'improve',
      programmingLanguage,
      responseLanguage,
      createdAt: new Date().toISOString(),
    }

    set((state) => ({
      messages: [...state.messages, userMsg],
      isLoading: true,
      error: null,
    }))

    try {
      const res = await aiService.improve({
        code,
        programming_language: programmingLanguage,
        response_language: responseLanguage,
        instructions: instructions?.trim() || null,
      })
      const assistantMsg: AIMessageItem = {
        id: newMessageId(),
        role: 'assistant',
        content: res.reply,
        action: 'improve',
        programmingLanguage: res.programming_language,
        responseLanguage: res.response_language,
        codeBlocks: res.code_blocks,
        createdAt: new Date().toISOString(),
      }
      set((state) => ({
        messages: [...state.messages, assistantMsg],
        isLoading: false,
      }))
    } catch (err) {
      const messageText = err instanceof Error ? err.message : 'Failed to improve code.'
      set({ isLoading: false, error: messageText })
    }
  },

  requestInsertCode: (code, language) => {
    const resolved = normalizeSupportedLanguage(language || get().programmingLanguage)
    set({ pendingInsert: { code, language: resolved } })
  },

  cancelInsertCode: () => set({ pendingInsert: null }),

  confirmInsertCode: () => {
    const pending = get().pendingInsert
    if (!pending) return

    const nbStore = useNotebookStore.getState()
    const targetAfter =
      nbStore.activeCell || nbStore.notebook.cells[nbStore.notebook.cells.length - 1]?.id
    const targetLang = NOTEBOOK_COMPATIBLE_LANGUAGES.has(pending.language)
      ? pending.language
      : nbStore.notebook.defaultLanguage

    // Always insert a new cell (never overwrite existing cell content or execute automatically)
    nbStore.addCell(targetAfter, 'code', targetLang)
    const insertedCellId = useNotebookStore.getState().activeCell
    if (insertedCellId) {
      useNotebookStore.getState().updateCellSource(insertedCellId, pending.code)
    }

    set({ pendingInsert: null })
  },
}))
