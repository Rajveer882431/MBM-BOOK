import { useEffect, useRef } from 'react'
import {
  Bot,
  Eraser,
  MessageSquarePlus,
  X,
  AlertTriangle,
  Loader2,
  CheckCircle2,
} from 'lucide-react'
import {
  AI_PROGRAMMING_LANGUAGES,
  useAIStore,
} from '../../stores/aiStore'
import { ResponseLanguage } from '../../services/aiService'
import { useNotebookStore } from '../../stores/notebookStore'
import { AIActionButtons } from './AIActionButtons'
import { AIMessage } from './AIMessage'
import { AIInput } from './AIInput'

export function AIChatPanel() {
  const {
    messages,
    responseLanguage,
    programmingLanguage,
    isLoading,
    error,
    health,
    pendingInsert,
    setOpen,
    setResponseLanguage,
    setProgrammingLanguage,
    syncLanguageFromNotebook,
    clearError,
    clearChat,
    newChat,
    cancelInsertCode,
    confirmInsertCode,
  } = useAIStore()

  const { notebook, activeCell } = useNotebookStore()
  const scrollRef = useRef<HTMLDivElement | null>(null)

  // Keep programming language synced with the active notebook cell unless manually overridden
  useEffect(() => {
    const currentCell = notebook.cells.find((c) => c.id === activeCell)
    syncLanguageFromNotebook(currentCell?.language || notebook.defaultLanguage)
  }, [activeCell, notebook.cells, notebook.defaultLanguage, syncLanguageFromNotebook])

  // Auto-scroll to latest message
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, isLoading])

  return (
    <aside className="h-full flex flex-col bg-surface-secondary border-l border-line transition-theme overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-line flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Bot size={16} className="text-accent shrink-0" />
          <h2 className="text-xs font-semibold text-content-primary uppercase tracking-wider truncate">
            AI Assistant
          </h2>
          {health && (
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ${
                health.status === 'ready'
                  ? 'bg-success/15 text-success'
                  : 'bg-warning/15 text-warning'
              }`}
              title={health.message}
            >
              {health.status === 'ready' ? 'Ready' : health.status === 'disabled' ? 'Disabled' : 'Setup'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={newChat}
            className="p-1.5 rounded hover:bg-surface-tertiary text-content-muted hover:text-content-primary transition-colors"
            title="New chat"
          >
            <MessageSquarePlus size={14} />
          </button>
          <button
            type="button"
            onClick={clearChat}
            className="p-1.5 rounded hover:bg-surface-tertiary text-content-muted hover:text-content-primary transition-colors"
            title="Clear conversation"
          >
            <Eraser size={14} />
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1.5 rounded hover:bg-surface-tertiary text-content-muted hover:text-content-primary transition-colors"
            title="Close AI Assistant"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Language Selectors */}
      <div className="px-3 py-2 border-b border-line grid grid-cols-2 gap-2 bg-surface-secondary/50">
        <div>
          <label className="block text-[10px] font-semibold text-content-muted uppercase mb-1">
            Response Language
          </label>
          <select
            value={responseLanguage}
            onChange={(e) => setResponseLanguage(e.target.value as ResponseLanguage)}
            className="w-full bg-surface-tertiary border border-line rounded px-2 py-1 text-xs text-content-primary outline-none focus:border-accent cursor-pointer"
          >
            <option value="english">English</option>
            <option value="simple_english">Simple English</option>
            <option value="hindi">Hindi (हिंदी)</option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-semibold text-content-muted uppercase mb-1">
            Code Language
          </label>
          <select
            value={programmingLanguage}
            onChange={(e) => setProgrammingLanguage(e.target.value, true)}
            className="w-full bg-surface-tertiary border border-line rounded px-2 py-1 text-xs text-content-primary outline-none focus:border-accent cursor-pointer"
          >
            {AI_PROGRAMMING_LANGUAGES.map((lang) => (
              <option key={lang.value} value={lang.value}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Mode / Quick Action Buttons */}
      <AIActionButtons />

      {/* Provider Configuration Warning (non-blocking) */}
      {health && health.status !== 'ready' && (
        <div className="mx-3 mt-2 px-2.5 py-2 rounded-lg border border-warning/40 bg-warning/10 text-[11px] text-warning flex items-start gap-2">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>{health.message}</span>
        </div>
      )}

      {/* Error Message Display */}
      {error && (
        <div className="mx-3 mt-2 px-2.5 py-2 rounded-lg border border-danger/40 bg-danger/10 text-[11px] text-danger flex items-start justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={clearError}
            className="p-0.5 rounded hover:bg-danger/20 shrink-0"
            title="Dismiss error"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Messages List */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.length === 0 ? (
          <div className="text-center py-8 px-3 space-y-2">
            <Bot size={28} className="mx-auto text-accent opacity-80" />
            <p className="text-xs font-medium text-content-primary">
              MBM Book AI Coding Assistant
            </p>
            <p className="text-[11px] text-content-muted leading-relaxed">
              Ask programming questions, or select Explain, Debug, Generate, or Improve above.
              Choose English, Simple English, or Hindi responses anytime.
            </p>
          </div>
        ) : (
          messages.map((msg) => <AIMessage key={msg.id} message={msg} />)
        )}

        {isLoading && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-line bg-surface-tertiary/50 text-xs text-content-secondary">
            <Loader2 size={14} className="animate-spin text-accent" />
            <span>Thinking...</span>
          </div>
        )}
      </div>

      {/* Confirmation Banner before inserting AI-generated code into Notebook */}
      {pendingInsert && (
        <div className="mx-3 mb-2 p-2.5 rounded-lg border border-accent/40 bg-surface-tertiary space-y-2 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-content-primary">
            <CheckCircle2 size={14} className="text-accent" />
            <span>Confirm Insert into Notebook</span>
          </div>
          <p className="text-[11px] text-content-secondary">
            Insert a new <span className="font-mono text-content-primary">{pendingInsert.language}</span> cell below your active cell? Existing cell content will not be overwritten and code will not run automatically.
          </p>
          <pre className="max-h-24 overflow-y-auto p-2 rounded bg-surface-primary border border-line text-[11px] font-mono text-content-primary">
            <code>{pendingInsert.code}</code>
          </pre>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={cancelInsertCode}
              className="px-2.5 py-1 rounded text-[11px] border border-line bg-surface-secondary hover:bg-line-hover text-content-secondary transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmInsertCode}
              className="px-2.5 py-1 rounded text-[11px] font-medium bg-accent hover:bg-accent-hover text-white transition-colors"
            >
              Confirm Insert
            </button>
          </div>
        </div>
      )}

      {/* Input Area */}
      <AIInput />
    </aside>
  )
}
