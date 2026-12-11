import { BookOpen, Bug, Sparkles, Wand2, MessageSquare } from 'lucide-react'
import { AIActionType } from '../../services/aiService'
import { getActiveNotebookCellContext, useAIStore } from '../../stores/aiStore'

interface ActionButtonConfig {
  mode: AIActionType
  label: string
  icon: typeof BookOpen
  title: string
}

const ACTIONS: ActionButtonConfig[] = [
  { mode: 'chat', label: 'Chat', icon: MessageSquare, title: 'General programming chat' },
  { mode: 'explain', label: 'Explain Code', icon: BookOpen, title: 'Explain code line by line' },
  { mode: 'debug', label: 'Debug Code', icon: Bug, title: 'Find and fix code errors' },
  { mode: 'generate', label: 'Generate Code', icon: Sparkles, title: 'Generate code from description' },
  { mode: 'improve', label: 'Improve Code', icon: Wand2, title: 'Suggest cleaner, better code' },
]

export function AIActionButtons() {
  const {
    activeMode,
    isLoading,
    setActiveMode,
    setCodeInput,
    setErrorInput,
    setProgrammingLanguage,
  } = useAIStore()

  const handleSelectMode = (mode: AIActionType) => {
    setActiveMode(mode)
    if (mode === 'explain' || mode === 'debug' || mode === 'improve') {
      const ctx = getActiveNotebookCellContext()
      if (ctx.cellCode.trim()) {
        setCodeInput(ctx.cellCode)
      }
      if (mode === 'debug' && ctx.errorOutput) {
        setErrorInput(ctx.errorOutput)
      }
      setProgrammingLanguage(ctx.cellLanguage, false)
    }
  }

  return (
    <div className="px-3 py-2 border-b border-line bg-surface-secondary/70">
      <div className="flex flex-wrap gap-1.5">
        {ACTIONS.map(({ mode, label, icon: Icon, title }) => {
          const isSelected = activeMode === mode
          return (
            <button
              key={mode}
              type="button"
              disabled={isLoading}
              onClick={() => handleSelectMode(mode)}
              title={title}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors
                disabled:opacity-50 disabled:cursor-not-allowed ${
                  isSelected
                    ? 'bg-accent text-white border-accent shadow-sm'
                    : 'bg-surface-tertiary hover:bg-line-hover text-content-secondary hover:text-content-primary border-line'
                }`}
            >
              <Icon size={12} />
              <span>{label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
