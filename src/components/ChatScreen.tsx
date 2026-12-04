import { useEffect, useRef, useState } from 'react'
import {
  evaluateReply,
  partnerReply,
  suggestFromKorean,
  suggestReplies,
  type ChatMessage,
  type Feedback,
} from '../lib/openai'
import type { Settings } from '../lib/settings'

type Props = {
  settings: Settings
  onOpenSettings: () => void
}

type Suggestion = { text: string; sub: string }

const HANGUL = /[가-힣]/

export function ChatScreen({ settings, onOpenSettings }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: "Hi! What would you like to talk about today?" },
  ])
  const [feedbacks, setFeedbacks] = useState<Record<number, Feedback>>({})
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, suggestions])

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  // 할 말 후보
  const loadSuggestions = () =>
    run(async () => {
      const { suggestions } = await suggestReplies(settings, messages)
      setSuggestions(suggestions.map((s) => ({ text: s.text, sub: s.ko })))
    })

  // 한국어 → 표현 제안
  const translateKorean = () =>
    run(async () => {
      const { suggestions } = await suggestFromKorean(settings, messages, input)
      setSuggestions(suggestions.map((s) => ({ text: s.text, sub: s.note })))
    })

  // 보내기: 피드백 + 상대 답장
  const send = () =>
    run(async () => {
      const text = input.trim()
      const history: ChatMessage[] = [...messages, { role: 'user', content: text }]
      const index = history.length - 1
      setMessages(history)
      setInput('')
      setSuggestions([])
      const [feedback, reply] = await Promise.all([
        evaluateReply(settings, messages, text),
        partnerReply(settings, history),
      ])
      setFeedbacks((prev) => ({ ...prev, [index]: feedback }))
      setMessages([...history, { role: 'assistant', content: reply }])
    })

  const isKorean = HANGUL.test(input)

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col bg-white shadow-sm">
      <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <h1 className="text-lg font-bold tracking-tight">Say It In · {settings.targetLanguage}</h1>
        <button onClick={onOpenSettings} className="text-sm text-slate-500 hover:text-slate-900">
          설정
        </button>
      </header>

      <main className="flex-1 space-y-3 overflow-y-auto px-5 py-6">
        {messages.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'flex flex-col items-end' : 'flex flex-col items-start'}>
            <div
              className={
                m.role === 'user'
                  ? 'max-w-[80%] rounded-2xl rounded-br-md bg-brand-600 px-4 py-2.5 text-white'
                  : 'max-w-[80%] rounded-2xl rounded-bl-md bg-slate-100 px-4 py-2.5'
              }
            >
              {m.content}
            </div>
            {feedbacks[i] && <FeedbackCard feedback={feedbacks[i]} />}
          </div>
        ))}
        {busy && <div className="text-sm text-slate-400">생각 중…</div>}
        {error && <div className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-600">{error}</div>}
        <div ref={bottomRef} />
      </main>

      {suggestions.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-slate-100 px-5 py-3">
          {suggestions.map((s, i) => (
            <button
              key={i}
              onClick={() => {
                setInput(s.text)
                setSuggestions([])
              }}
              className="rounded-xl border border-brand-100 bg-brand-50 px-4 py-2 text-left transition hover:border-brand-500"
            >
              <div className="font-medium">{s.text}</div>
              <div className="text-xs text-slate-500">{s.sub}</div>
            </button>
          ))}
        </div>
      )}

      <footer className="flex items-end gap-2 border-t border-slate-100 px-4 py-3">
        <button
          onClick={loadSuggestions}
          disabled={busy}
          title="할 말 후보 보기"
          className="rounded-xl bg-slate-100 px-3 py-3 text-sm font-medium disabled:opacity-40"
        >
          💡 후보
        </button>
        <textarea
          rows={1}
          value={input}
          placeholder={`${settings.targetLanguage}로 답하거나, 한국어로 하고 싶은 말을 적어 보세요`}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              if (input.trim() && !busy) (isKorean ? translateKorean : send)()
            }
          }}
          className="flex-1 resize-none rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-brand-500"
        />
        <button
          onClick={isKorean ? translateKorean : send}
          disabled={busy || !input.trim()}
          className="rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          {isKorean ? '표현 제안' : '보내기'}
        </button>
      </footer>
    </div>
  )
}

function FeedbackCard({ feedback }: { feedback: Feedback }) {
  return (
    <div className="mt-1.5 max-w-[80%] rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm">
      <div className="font-semibold text-amber-700">{'★'.repeat(feedback.score)}{'☆'.repeat(5 - feedback.score)}</div>
      <div className="mt-1">
        <span className="text-slate-500">자연스러운 표현: </span>
        {feedback.corrected}
      </div>
      {feedback.comments.map((c, i) => (
        <div key={i} className="mt-0.5 text-slate-600">· {c}</div>
      ))}
    </div>
  )
}
