import { useEffect, useRef, useState } from 'react'
import { briefScene, type SideMessage } from '../lib/openai'
import { toneLabel, TONES, VOCAB_LEVELS, vocabLabel, type Session } from '../lib/session'
import { useT } from '../i18n'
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
  const t = useT()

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
        setThread([...nextThread, { role: 'assistant', content: t('briefing.rerolled', { reply: b.reply }).trim() }])
      } else if (nextThread.length) {
        setThread([...nextThread, { role: 'assistant', content: b.reply || t('briefing.applied') }])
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

  const requestChange = (raw: string = input) => {
    const text = raw.trim()
    if (!text || busy) return
    const nextThread: SideMessage[] = [...thread, { role: 'user', content: text }]
    setThread(nextThread)
    // 팁 버튼으로 보낸 경우에는 적어 두던 입력을 지우지 않는다
    if (raw === input) setInput('')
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
        <h1 className="text-lg font-bold tracking-tight">{t('briefing.title')}</h1>
        <button onClick={onBack} className="text-sm text-slate-500 hover:text-slate-900">
          {t('common.back')}
        </button>
      </header>

      <main className="flex-1 space-y-4 overflow-y-auto px-5 py-6">
        {scene ? (
          <article className="rounded-2xl border border-brand-100 bg-gradient-to-b from-brand-50 to-white p-5">
            <div className="mb-2 flex justify-end">
              <button
                onClick={reroll}
                disabled={busy}
                title={t('briefing.rerollTitle')}
                className="rounded-full bg-white px-3 py-1 text-xs font-medium text-brand-700 ring-1 ring-brand-100 transition hover:ring-brand-500 disabled:opacity-40"
              >
                {t('briefing.reroll')}
              </button>
            </div>
            <p className="text-[15px] leading-relaxed text-slate-800">{scene.description}</p>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-slate-500">{t('briefing.me')}</dt>
              <dd>{scene.myRole}</dd>
              <dt className="text-slate-500">{t('briefing.partner')}</dt>
              <dd>{scene.partnerRole}</dd>
              <dt className="text-slate-500">{t('briefing.goal')}</dt>
              <dd>{scene.goal}</dd>
            </dl>
            {/* 톤·어휘는 AI가 고르고, 여기서 바로 바꿀 수 있다 */}
            <div className="mt-4 flex flex-wrap gap-1.5">
              <ChipSelect
                label={t('briefing.tone')}
                value={session.tone}
                options={TONES.map((id) => ({ id, label: toneLabel(id) }))}
                disabled={busy}
                onChange={(tone) => setSession({ ...session, tone })}
              />
              <ChipSelect
                label={t('briefing.vocab')}
                value={session.vocabLevel}
                options={VOCAB_LEVELS.map((id) => ({ id, label: vocabLabel(id) }))}
                disabled={busy}
                onChange={(vocabLevel) => setSession({ ...session, vocabLevel })}
              />
            </div>
          </article>
        ) : (
          !error && (
            <div className="flex items-center gap-2 text-sm text-slate-400">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-brand-500" />
              {t('briefing.drawing', { situation: session.situation })}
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
        {busy && scene && <div className="text-sm text-slate-400">{t('briefing.rewriting')}</div>}
        {error && <div className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-600">{error}</div>}
        <div ref={bottomRef} />
      </main>

      <footer className="space-y-2 border-t border-slate-100 px-4 py-3">
        {/* 자주 쓰는 수정 요청 팁 */}
        {scene && (
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => requestChange(t('briefing.swapRequest'))}
              disabled={busy}
              className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:border-brand-500 disabled:opacity-40"
            >
              {t('briefing.swapRoles')}
            </button>
          </div>
        )}
        <div className="flex gap-2">
          <input
            value={input}
            placeholder={t('briefing.placeholder')}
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
            onClick={() => requestChange()}
            disabled={busy || !input.trim()}
            className="rounded-xl bg-slate-800 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
          >
            {t('briefing.edit')}
          </button>
        </div>
        <div className="flex">
          <Button disabled={busy || !scene} onClick={() => onStart(session)}>
            {t('briefing.start')}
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
  const t = useT()
  return (
    <select
      aria-label={label}
      title={t('briefing.change', { label })}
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
