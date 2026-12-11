import { useAIStore } from '../../stores/aiStore'
import { AIChatPanel } from './AIChatPanel'

interface Props {
  isMobile?: boolean
}

export function AIAssistant({ isMobile = false }: Props) {
  const { isOpen, setOpen } = useAIStore()

  if (!isOpen) return null

  if (isMobile) {
    return (
      <>
        <div className="mobile-overlay" onClick={() => setOpen(false)} />
        <div className="mobile-drawer from-right" style={{ width: '92vw', maxWidth: 400 }}>
          <AIChatPanel />
        </div>
      </>
    )
  }

  return (
    <div className="relative flex-shrink-0 panel-slide-right w-[360px] lg:w-[400px]">
      <AIChatPanel />
    </div>
  )
}
