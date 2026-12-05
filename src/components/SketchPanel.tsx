import { useEffect, useRef, useState } from 'react'
import { looksNative } from '../lib/language'
import { sketchCoach, type ChatMessage, type SideMessage } from '../lib/openai'
import type { Session } from '../lib/session'
import type { Settings } from '../lib/settings'
import { Explain } from './Explain'
import { SpeakButton } from './SpeakButton'

type Props = {
  settings: Settings
  session: Session
  history: ChatMessage[]
  initialDraft: string
  /** 다듬은 초안을 입력창으로 돌려보낸다 */
  onApply: (draft: string) => void
  /** 다듬은 초안을 바로 보낸다 */
  onSend: (draft: string) => void
  onClose: () => void
}

type CoachMessage = SideMessage & { revised?: string }


/** 보내기 전에 초안을 두고 코치와 상의하는 패널 */
export function SketchPanel({ settings, session, history, initialDraft, onApply, onSend, onClose }: Props) {
  const [draft, setDraft] = useState(initialDraft)
  const [thread, setThread] = useState<CoachMessage[]>([])
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const draftRef = useRef<HTMLTextAreaElement>(null)

  // 초안이 사용자 언어로 쓰여 있으면 먼저 목표 언어로 바꾸도록 안내
  const draftIsNative = looksNative(draft, settings.nativeLanguage)
  const toTarget = `${settings.targetLanguage}로 바꿔줘`
  const quickQuestions = draftIsNative
    ? [toTarget, '상황에 맞게 정중하게', '쉬운 표현으로']
    : ['이거 자연스러워?', '더 정중하게', '더 짧고 쉽게', '다른 표현도 알려줘']

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [thread])

  async function ask(text: string) {
    const q = text.trim()
    if (!q || busy) return
    // 질문할 때의 초안을 함께 남겨 둔다
    const next: CoachMessage[] = [...thread, { role: 'user', content: draft.trim() ? `[초안: ${draft.trim()}] ${q}` : q }]
    setThread(next)
    setQuestion('')
    setBusy(true)
    setError('')
    try {
      const advice = await sketchCoach(settings, session, history, next, draft)
      setThread([...next, { role: 'assistant', content: advice.reply, revised: advice.revised || undefined }])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="absolute inset-0 z-10 flex flex-col justify-end bg-slate-900/30" onClick={onClose}>
      <div
        className="flex max-h-[85%] flex-col rounded-t-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 className="font-bold">✏️ 스케치</h2>
          <button onClick={onClose} className="text-sm text-slate-500 hover:text-slate-900">
            닫기
          </button>
        </div>

        <div className="relative px-5">
          <textarea
            ref={draftRef}
            rows={2}
            value={draft}
            placeholder={`${settings.targetLanguage}나 ${settings.nativeLanguage}로 하고 싶은 말을 적어 보세요`}
            onChange={(e) => setDraft(e.target.value)}
            className="w-full resize-none rounded-xl border border-brand-100 bg-brand-50 py-3 pr-11 pl-4 outline-none focus:border-brand-500"
          />
          {draft && (
            <div className="absolute top-1.5 right-6 flex flex-col items-center">
              {draft.trim() && !draftIsNative && (
                <SpeakButton settings={settings} session={session} text={draft.trim()} />
              )}
              <button
                onClick={() => {
                  setDraft('')
                  draftRef.current?.focus()
                }}
                title="초안 지우기"
                aria-label="초안 지우기"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-sm text-slate-400 transition hover:bg-black/5 hover:text-slate-700"
              >
                ✕
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-3">
          {thread.length === 0 && (
            <p className="text-sm text-slate-500">
              {settings.nativeLanguage}로 써도, {settings.targetLanguage}로 써도 괜찮아요. 궁금한 걸 아무 언어로나
              물어보면 다듬은 문장을 바로 초안에 반영할 수 있어요.
            </p>
          )}
          {thread.map((m, i) => (
            <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex flex-col items-start'}>
              <div
                className={
                  m.role === 'user'
                    ? 'max-w-[85%] rounded-2xl rounded-br-md bg-slate-800 px-3.5 py-2 text-sm text-white'
                    : 'max-w-[85%] rounded-2xl rounded-bl-md bg-slate-100 px-3.5 py-2 text-sm'
                }
              >
                {m.content}
              </div>
              {m.revised && (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setDraft(m.revised!)}
                  className="mt-1.5 flex max-w-[85%] cursor-pointer flex-wrap items-center gap-x-1 gap-y-2 rounded-xl border border-brand-100 bg-white px-3.5 py-2 text-left text-sm transition hover:border-brand-500"
                >
                  <div className="flex-1">
                    <div className="font-medium">{m.revised}</div>
                    <div className="text-xs text-brand-600">초안에 반영</div>
                  </div>
                  <SpeakButton settings={settings} session={session} text={m.revised!} />
                  <Explain text={m.revised!} />
                </div>
              )}
            </div>
          ))}
          {busy && <div className="text-sm text-slate-400">코치가 보는 중…</div>}
          {error && <div className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>}
          <div ref={bottomRef} />
        </div>

        <div className="space-y-2 border-t border-slate-100 px-4 py-3">
          <div className="flex flex-wrap gap-1.5">
            {quickQuestions.map((q) => (
              <button
                key={q}
                disabled={busy}
                onClick={() => ask(q)}
                className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:border-brand-500 disabled:opacity-40"
              >
                {q}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={question}
              placeholder="코치에게 물어보기"
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  ask(question)
                }
              }}
              className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500"
            />
            <button
              onClick={() => ask(question)}
              disabled={busy || !question.trim()}
              className="rounded-xl bg-slate-800 px-4 text-sm font-semibold text-white disabled:opacity-40"
            >
              묻기
            </button>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => onApply(draft)}
              className="flex-1 rounded-xl bg-slate-200 py-2.5 text-sm font-semibold hover:bg-slate-300"
            >
              입력창에 넣기
            </button>
            {draftIsNative ? (
              <button
                onClick={() => ask(toTarget)}
                disabled={busy}
                className="flex-1 rounded-xl bg-brand-600 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-40"
              >
                {settings.targetLanguage}로 바꾸기
              </button>
            ) : (
              <button
                onClick={() => onSend(draft)}
                disabled={!draft.trim()}
                className="flex-1 rounded-xl bg-brand-600 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-40"
              >
                이걸로 보내기
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
