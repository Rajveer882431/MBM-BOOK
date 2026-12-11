import { useState } from 'react'
import { Send, Loader2, ArrowDownToLine } from 'lucide-react'
import { getActiveNotebookCellContext, useAIStore } from '../../stores/aiStore'

export function AIInput() {
  const [textInput, setTextInput] = useState('')
  const {
    activeMode,
    isLoading,
    includeCellContext,
    codeInput,
    errorInput,
    instructionsInput,
    programmingLanguage,
    setIncludeCellContext,
    setCodeInput,
    setErrorInput,
    setInstructionsInput,
    setProgrammingLanguage,
    sendChat,
    runExplain,
    runDebug,
    runGenerate,
    runImprove,
  } = useAIStore()

  const loadFromActiveCell = () => {
    const ctx = getActiveNotebookCellContext()
    setCodeInput(ctx.cellCode)
    if (ctx.errorOutput) {
      setErrorInput(ctx.errorOutput)
    }
    setProgrammingLanguage(ctx.cellLanguage, false)
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (isLoading) return

    if (activeMode === 'chat') {
      const msg = textInput.trim()
      if (!msg) return
      setTextInput('')
      await sendChat(msg)
      return
    }

    if (activeMode === 'generate') {
      const prompt = textInput.trim()
      if (!prompt) return
      setTextInput('')
      await runGenerate(prompt)
      return
    }

    if (activeMode === 'explain') {
      await runExplain(codeInput)
      return
    }

    if (activeMode === 'debug') {
      await runDebug(codeInput, errorInput)
      return
    }

    if (activeMode === 'improve') {
      await runImprove(codeInput, instructionsInput)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void handleSubmit()
    }
  }

  const isCodeMode = activeMode === 'explain' || activeMode === 'debug' || activeMode === 'improve'

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="border-t border-line p-3 bg-surface-secondary space-y-2">
      {isCodeMode ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-content-secondary">
              Source Code ({programmingLanguage})
            </span>
            <button
              type="button"
              onClick={loadFromActiveCell}
              className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-surface-tertiary hover:bg-line-hover text-content-secondary hover:text-content-primary border border-line transition-colors"
              title="Copy code from the currently selected notebook cell"
            >
              <ArrowDownToLine size={11} />
              <span>Use Active Cell</span>
            </button>
          </div>
          <textarea
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            rows={4}
            placeholder="Paste code here or click 'Use Active Cell'..."
            className="w-full rounded-lg border border-line bg-surface-primary px-2.5 py-2 text-xs font-mono text-content-primary placeholder:text-content-muted outline-none focus:border-accent resize-y"
          />

          {activeMode === 'debug' && (
            <div>
              <label className="block text-[11px] font-medium text-content-secondary mb-1">
                Error Message (optional)
              </label>
              <textarea
                value={errorInput}
                onChange={(e) => setErrorInput(e.target.value)}
                rows={2}
                placeholder="Paste traceback or error message..."
                className="w-full rounded-lg border border-line bg-surface-primary px-2.5 py-1.5 text-xs font-mono text-content-primary placeholder:text-content-muted outline-none focus:border-accent resize-y"
              />
            </div>
          )}

          {activeMode === 'improve' && (
            <input
              type="text"
              value={instructionsInput}
              onChange={(e) => setInstructionsInput(e.target.value)}
              placeholder="Optional goal (e.g. optimize time complexity, cleaner naming)..."
              className="w-full rounded-lg border border-line bg-surface-primary px-2.5 py-1.5 text-xs text-content-primary placeholder:text-content-muted outline-none focus:border-accent"
            />
          )}

          <button
            type="submit"
            disabled={isLoading || !codeInput.trim()}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-accent hover:bg-accent-hover text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isLoading ? <Loader2 size={14} className="animate-spin" /> : <Send size={13} />}
            <span>
              {activeMode === 'explain'
                ? 'Explain Code'
                : activeMode === 'debug'
                  ? 'Debug Code'
                  : 'Improve Code'}
            </span>
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] text-content-muted">
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeCellContext}
                onChange={(e) => setIncludeCellContext(e.target.checked)}
                className="accent-indigo-500 rounded"
              />
              <span>Include active cell context</span>
            </label>
            <span>Enter to send</span>
          </div>

          <div className="flex items-end gap-2">
            <textarea
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={2}
              placeholder={
                activeMode === 'generate'
                  ? `Describe the ${programmingLanguage} code you want to build...`
                  : 'Ask a programming question or follow-up...'
              }
              className="flex-1 rounded-lg border border-line bg-surface-primary px-3 py-2 text-xs text-content-primary placeholder:text-content-muted outline-none focus:border-accent resize-none max-h-32"
            />
            <button
              type="submit"
              disabled={isLoading || !textInput.trim()}
              className="p-2.5 rounded-lg bg-accent hover:bg-accent-hover text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
              title={activeMode === 'generate' ? 'Generate Code' : 'Send message'}
            >
              {isLoading ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            </button>
          </div>
        </div>
      )}
    </form>
  )
}
