import { useEffect, useRef, useState } from 'react'
import { looksNative } from '../lib/language'
import { resolveAccent } from '../lib/languages'
import { ListenError, listenSupported, startListening } from '../lib/listen'
import { sketchCoach, type ChatMessage, type SideMessage } from '../lib/openai'
import type { Session } from '../lib/session'
import type { Settings } from '../lib/settings'
import { Explain } from './Explain'
import { SpeakButton } from './SpeakButton'
import { languageName, useT } from '../i18n'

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
  const t = useT()
  const target = languageName(settings.targetLanguage)
  const native = languageName(settings.nativeLanguage)
  const draftIsNative = looksNative(draft, settings.nativeLanguage)
  const toTarget = t('sketch.toTarget', { lang: target })
  const quickQuestions = draftIsNative
    ? [toTarget, t('sketch.qPoliteForSituation'), t('sketch.qEasier')]
    : [
        t('sketch.qPolish'),
        t('sketch.qNatural'),
        t('sketch.qMorePolite'),
        t('sketch.qShorter'),
        t('sketch.qAlternatives'),
      ]

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [thread])

  // ── 말로 입력 ──
  // 연습 언어로 말해 보거나, 막히면 내 언어로 말한다. 고른 언어는 기기에 기억한다
  const [micLang, setMicLang] = useState<'target' | 'native'>(() =>
    localStorage.getItem(MIC_LANG_KEY) === 'native' ? 'native' : 'target',
  )
  const [listening, setListening] = useState(false)
  const [micError, setMicError] = useState('')
  const stopRef = useRef<(() => void) | null>(null)
  useEffect(() => () => stopRef.current?.(), [])

  const switchMicLang = () => {
    const next = micLang === 'target' ? 'native' : 'target'
    setMicLang(next)
    localStorage.setItem(MIC_LANG_KEY, next)
  }

  async function toggleMic() {
    if (listening) {
      stopRef.current?.()
      return
    }
    setMicError('')
    // 지금 초안 뒤에 이어 붙인다. 중간 결과가 올 때마다 바꿔 끼운다
    const base = draft.trim() ? draft.trimEnd() + ' ' : ''
    const language = micLang === 'target' ? settings.targetLanguage : settings.nativeLanguage
    const lang = resolveAccent(language, micLang === 'target' ? (settings.accent ?? '') : '').locale
    try {
      setListening(true)
      stopRef.current = await startListening(lang ?? '', {
        onText: (text) => setDraft(base + text),
        onEnd: () => {
          stopRef.current = null
          setListening(false)
        },
        onError: (e) => setMicError(t(e.code === 'denied' ? 'sketch.micDenied' : 'sketch.micFailed')),
      })
    } catch (e) {
      setListening(false)
      const code = e instanceof ListenError ? e.code : 'failed'
      setMicError(t(code === 'denied' ? 'sketch.micDenied' : 'sketch.micFailed'))
    }
  }

  async function ask(text: string) {
    const q = text.trim()
    if (!q || busy) return
    // 질문할 때의 초안을 함께 남겨 둔다
    const next: CoachMessage[] = [
      ...thread,
      { role: 'user', content: draft.trim() ? t('sketch.draftPrefix', { draft: draft.trim(), question: q }) : q },
    ]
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
      <div className="flex max-h-[85%] flex-col rounded-t-3xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 className="font-bold">{t('sketch.title')}</h2>
          <button onClick={onClose} className="text-sm text-slate-500 hover:text-slate-900">
            {t('common.close')}
          </button>
        </div>

        <div className="relative px-5">
          <textarea
            ref={draftRef}
            rows={2}
            value={draft}
            placeholder={t('sketch.placeholder', { target, native })}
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
                title={t('sketch.clear')}
                aria-label={t('sketch.clear')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-sm text-slate-400 transition hover:bg-black/5 hover:text-slate-700"
              >
                ✕
              </button>
            </div>
          )}
          {listenSupported && (
            <div className="mt-1.5 flex items-center gap-2">
              <button
                onClick={toggleMic}
                disabled={busy}
                aria-label={listening ? t('sketch.micStop') : t('sketch.micStart')}
                className={
                  listening
                    ? 'inline-flex items-center gap-1.5 rounded-full bg-red-500 px-3 py-1.5 text-xs font-semibold text-white'
                    : 'inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-40'
                }
              >
                <MicIcon className={listening ? 'animate-pulse' : ''} />
                {listening ? t('sketch.micStop') : t('sketch.micStart')}
              </button>
              <button
                onClick={switchMicLang}
                disabled={listening}
                title={t('sketch.micSwitch')}
                className="rounded-full px-2 py-1 text-xs text-slate-500 ring-1 ring-slate-200 hover:ring-brand-500 disabled:opacity-40"
              >
                {micLang === 'target' ? target : native} ⇄
              </button>
              {micError && <span className="min-w-0 flex-1 text-xs text-red-600">{micError}</span>}
            </div>
          )}
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-3">
          {thread.length === 0 && <p className="text-sm text-slate-500">{t('sketch.intro', { target, native })}</p>}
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
                    <div className="text-xs text-brand-600">{t('sketch.applyRevised')}</div>
                  </div>
                  <SpeakButton settings={settings} session={session} text={m.revised!} />
                  <Explain text={m.revised!} />
                </div>
              )}
            </div>
          ))}
          {busy && <div className="text-sm text-slate-400">{t('sketch.coachThinking')}</div>}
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
              placeholder={t('sketch.askPlaceholder')}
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
              {t('sketch.ask')}
            </button>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => onApply(draft)}
              className="flex-1 rounded-xl bg-slate-200 py-2.5 text-sm font-semibold hover:bg-slate-300"
            >
              {t('sketch.toInput')}
            </button>
            {draftIsNative ? (
              <button
                onClick={() => ask(toTarget)}
                disabled={busy}
                className="flex-1 rounded-xl bg-brand-600 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-40"
              >
                {t('sketch.convert', { lang: target })}
              </button>
            ) : (
              <button
                onClick={() => onSend(draft)}
                disabled={!draft.trim()}
                className="flex-1 rounded-xl bg-brand-600 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-40"
              >
                {t('sketch.sendThis')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

const MIC_LANG_KEY = 'say-it-in:sketch-mic-lang'

function MicIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={className}
    >
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" />
    </svg>
  )
}
