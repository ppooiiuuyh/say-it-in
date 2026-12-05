import { useEffect, useRef, useState } from 'react'
import { briefScene, type SideMessage } from '../lib/openai'
import { TONES, VOCAB_LEVELS, type Session } from '../lib/session'
import type { Settings } from '../lib/settings'
import { Button } from './ui'

type Props = {
  settings: Settings
  session: Session
  onStart: (session: Session) => void
  onBack: () => void
}

/** 대화 시작 전: 상황을 산문으로 보여 주고, 사용자와 대화하며 다듬는다 */
export function BriefingScreen({ settings, session: initial, onStart, onBack }: Props) {
  const [session, setSession] = useState<Session>(initial)
  const [thread, setThread] = useState<SideMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const started = useRef(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [thread, session.scene])

  async function generate(base: Session, nextThread: SideMessage[], reroll = false) {
    setBusy(true)
    setError('')
    try {
      const b = await briefScene(settings, base, nextThread, { reroll })
      setSession({ ...base, scene: b.scene, tone: b.tone, vocabLevel: b.vocabLevel })
      if (reroll) {
        setThread([...nextThread, { role: 'assistant', content: `🎲 새로 뽑았어요. ${b.reply}`.trim() }])
      } else if (nextThread.length) {
        setThread([...nextThread, { role: 'assistant', content: b.reply || '반영했어요.' }])
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setThread(nextThread)
    } finally {
      setBusy(false)
    }
  }

  // 처음 들어오면 상황 설명 생성
  useEffect(() => {
    if (started.current) return
    started.current = true
    generate(initial, [])
  }, [initial]) // eslint-disable-line react-hooks/exhaustive-deps -- 최초 1회만 생성

  const requestChange = () => {
    const text = input.trim()
    if (!text || busy) return
    const nextThread: SideMessage[] = [...thread, { role: 'user', content: text }]
    setThread(nextThread)
    setInput('')
    generate(session, nextThread)
  }

  // 다시 뽑기: 지금까지의 수정 요청은 유지하고 장면만 새로
  const reroll = () => {
    if (busy) return
    generate(session, thread, true)
  }

  const scene = session.scene

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col bg-white shadow-sm">
      <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <h1 className="text-lg font-bold tracking-tight">상황 설명</h1>
        <button onClick={onBack} className="text-sm text-slate-500 hover:text-slate-900">
          뒤로
        </button>
      </header>

      <main className="flex-1 space-y-4 overflow-y-auto px-5 py-6">
        {scene ? (
          <article className="rounded-2xl border border-brand-100 bg-gradient-to-b from-brand-50 to-white p-5">
            <div className="mb-2 flex justify-end">
              <button
                onClick={reroll}
                disabled={busy}
                title="같은 상황으로 다른 장면 뽑기"
                className="rounded-full bg-white px-3 py-1 text-xs font-medium text-brand-700 ring-1 ring-brand-100 transition hover:ring-brand-500 disabled:opacity-40"
              >
                🎲 다시 뽑기
              </button>
            </div>
            <p className="text-[15px] leading-relaxed text-slate-800">{scene.description}</p>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-slate-500">나</dt>
              <dd>{scene.myRole}</dd>
              <dt className="text-slate-500">상대</dt>
              <dd>{scene.partnerRole}</dd>
              <dt className="text-slate-500">목표</dt>
              <dd>{scene.goal}</dd>
            </dl>
            {/* 톤·어휘는 AI가 고르고, 여기서 바로 바꿀 수 있다 */}
            <div className="mt-4 flex flex-wrap gap-1.5">
              <ChipSelect
                label="대화 톤"
                value={session.tone}
                options={TONES}
                disabled={busy}
                onChange={(tone) => setSession({ ...session, tone })}
              />
              <ChipSelect
                label="어휘 수준"
                value={session.vocabLevel}
                options={VOCAB_LEVELS}
                disabled={busy}
                onChange={(vocabLevel) => setSession({ ...session, vocabLevel })}
              />
            </div>
          </article>
        ) : (
          !error && (
            <div className="flex items-center gap-2 text-sm text-slate-400">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-brand-500" />
              「{session.situation}」 장면을 그리는 중…
            </div>
          )
        )}

        {thread.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
            <div
              className={
                m.role === 'user'
                  ? 'max-w-[80%] rounded-2xl rounded-br-md bg-slate-800 px-4 py-2 text-sm text-white'
                  : 'max-w-[80%] rounded-2xl rounded-bl-md bg-slate-100 px-4 py-2 text-sm'
              }
            >
              {m.content}
            </div>
          </div>
        ))}
        {busy && scene && <div className="text-sm text-slate-400">상황을 다시 쓰는 중…</div>}
        {error && <div className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-600">{error}</div>}
        <div ref={bottomRef} />
      </main>

      <footer className="space-y-2 border-t border-slate-100 px-4 py-3">
        <div className="flex gap-2">
          <input
            value={input}
            placeholder="바꾸고 싶은 점을 말해 보세요 (예: 상대를 좀 더 까칠하게, 장소는 런던으로)"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                requestChange()
              }
            }}
            className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-brand-500"
          />
          <button
            onClick={requestChange}
            disabled={busy || !input.trim()}
            className="rounded-xl bg-slate-800 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
          >
            수정
          </button>
        </div>
        <div className="flex">
          <Button disabled={busy || !scene} onClick={() => onStart(session)}>
            이 상황으로 대화 시작
          </Button>
        </div>
      </footer>
    </div>
  )
}

function ChipSelect<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string
  value: T
  options: readonly { id: T; label: string }[]
  disabled?: boolean
  onChange: (value: T) => void
}) {
  return (
    <select
      aria-label={label}
      title={`${label} 바꾸기`}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as T)}
      className="cursor-pointer rounded-full bg-white py-1 pr-2 pl-3 text-xs text-slate-700 ring-1 ring-slate-200 outline-none hover:ring-brand-500 focus:ring-brand-500 disabled:opacity-50"
    >
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
  )
}
