import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { Check, Copy, PlusSquare, Bot, User } from 'lucide-react'
import { AIMessageItem, useAIStore } from '../../stores/aiStore'

interface Props {
  message: AIMessageItem
}

function CodeBlockCard({
  language,
  code,
}: {
  language: string
  code: string
}) {
  const [copied, setCopied] = useState(false)
  const { requestInsertCode } = useAIStore()

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="my-2 rounded-lg border border-line bg-surface-primary overflow-hidden">
      <div className="flex items-center justify-between px-2.5 py-1 border-b border-line bg-surface-tertiary/70 text-[11px]">
        <span className="font-mono text-content-muted uppercase">{language || 'code'}</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-surface-secondary text-content-secondary hover:text-content-primary transition-colors"
            title="Copy code block"
          >
            {copied ? <Check size={11} className="text-success" /> : <Copy size={11} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => requestInsertCode(code, language)}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-accent/15 hover:bg-accent/25 text-accent transition-colors font-medium"
            title="Insert into a new notebook cell (asks confirmation)"
          >
            <PlusSquare size={11} />
            <span>Insert into Notebook</span>
          </button>
        </div>
      </div>
      <pre className="p-2.5 overflow-x-auto text-xs font-mono text-content-primary leading-relaxed whitespace-pre">
        <code>{code}</code>
      </pre>
    </div>
  )
}

export function AIMessage({ message }: Props) {
  const [copiedAll, setCopiedAll] = useState(false)
  const { requestInsertCode } = useAIStore()
  const isUser = message.role === 'user'

  const handleCopyResponse = async () => {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopiedAll(true)
      setTimeout(() => setCopiedAll(false), 1800)
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div
      className={`rounded-lg border p-3 text-xs transition-colors ${
        isUser
          ? 'bg-accent-muted border-accent/25 ml-4'
          : 'bg-surface-tertiary/60 border-line mr-1'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-content-primary">
          {isUser ? (
            <>
              <User size={12} className="text-accent" />
              <span>You</span>
            </>
          ) : (
            <>
              <Bot size={12} className="text-accent" />
              <span>AI Assistant</span>
              {message.action !== 'chat' && (
                <span className="px-1.5 py-0.5 rounded bg-surface-secondary text-[10px] font-medium text-content-muted uppercase border border-line">
                  {message.action}
                </span>
              )}
            </>
          )}
        </div>

        {!isUser && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void handleCopyResponse()}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-content-muted hover:text-content-primary hover:bg-surface-secondary transition-colors"
              title="Copy full response"
            >
              {copiedAll ? <Check size={11} className="text-success" /> : <Copy size={11} />}
              <span>{copiedAll ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        )}
      </div>

      <div className="markdown-cell text-xs leading-relaxed text-content-secondary break-words">
        <ReactMarkdown
          components={{
            code({ className, children, ...props }) {
              const match = /language-([a-zA-Z0-9_+-]+)/.exec(className || '')
              const raw = String(children).replace(/\n$/, '')
              const isBlock = Boolean(match) || raw.includes('\n')

              if (!isBlock) {
                return (
                  <code className={className} {...props}>
                    {children}
                  </code>
                )
              }

              if (isUser) {
                return (
                  <pre className="my-1.5 p-2 rounded bg-surface-primary border border-line overflow-x-auto text-[11px] font-mono text-content-primary">
                    <code>{raw}</code>
                  </pre>
                )
              }

              return (
                <CodeBlockCard
                  language={match?.[1] || message.programmingLanguage || 'plaintext'}
                  code={raw}
                />
              )
            },
            pre({ children }) {
              return <>{children}</>
            },
          }}
        >
          {message.content}
        </ReactMarkdown>
      </div>

      {!isUser && message.codeBlocks && message.codeBlocks.length > 0 && (
        <div className="mt-2 pt-2 border-t border-line/60 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() =>
              requestInsertCode(
                message.codeBlocks![0].code,
                message.codeBlocks![0].language || message.programmingLanguage || 'python',
              )
            }
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-surface-secondary hover:bg-line-hover text-accent border border-line transition-colors"
            title="Insert first code block into a new notebook cell"
          >
            <PlusSquare size={12} />
            <span>Insert into Notebook</span>
          </button>
        </div>
      )}
    </div>
  )
}
