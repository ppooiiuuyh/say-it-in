import { useEffect, useRef, useState } from 'react'
import { looksNative } from '../lib/language'
import { resolveAccent } from '../lib/languages'
import { ListenError, listenSupported, startListening } from '../lib/listen'
import { useBack } from '../lib/back'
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
  /** 상대가 답하는 중이면 보내기를 잠깐 막는다 */
  sending: boolean
  /** 초안을 보낸다 */
  onSend: (draft: string) => void
  /** 닫기. 쓰던 초안을 돌려준다 */
  onClose: (draft: string) => void
}

/** revised: 코치가 고친 문장(초안에 바로 들어간다), before: 고치기 전 초안(되돌리기용) */
type CoachMessage = SideMessage & { revised?: string; before?: string }

/** 기본 입력 창: 초안을 쓰고(말로도), 필요하면 코치와 다듬은 뒤 보낸다 */
export function SketchPanel({ settings, session, history, initialDraft, sending, onSend, onClose }: Props) {
  const [draft, setDraft] = useState(initialDraft)
  const [thread, setThread] = useState<CoachMessage[]>([])
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // 코치가 초안을 바꿨을 때 잠깐 테두리를 밝혀 어디가 바뀌었는지 보이게
  const [flash, setFlash] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  // 뒤로가기: 패널만 닫고 초안은 남긴다
  useBack(() => onClose(draft))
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
      const advice = await sketchCoach(
        settings,
        session,
        history,
        next.map(({ role, content }) => ({ role, content })),
        draft,
      )
      const revised = advice.revised?.trim() || undefined
      setThread([...next, { role: 'assistant', content: advice.reply, revised, before: revised ? draft : undefined }])
      // 고친 문장은 버튼 없이 바로 초안에 넣는다 (되돌리기는 기록에서)
      if (revised && revised !== draft.trim()) {
        setDraft(revised)
        setFlash(true)
        setTimeout(() => setFlash(false), 1200)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  // 상대의 마지막 말: 패널이 대화를 가려도 무엇에 답하는지 보이게 맨 위에 둔다
  const partnerLine = [...history].reverse().find((m) => m.role === 'assistant')

  return (
    <div className="absolute inset-0 z-10 flex flex-col justify-end bg-slate-900/30" onClick={() => onClose(draft)}>
      <div className="flex max-h-[92%] flex-col rounded-t-3xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-2 border-b border-slate-100 px-4 pt-3 pb-2.5">
          {partnerLine ? (
            <div className="min-w-0 flex-1 rounded-2xl rounded-bl-md bg-slate-100 px-3 py-2">
              <div className="flex items-start gap-1">
                <p className="line-clamp-3 flex-1 text-sm">{partnerLine.content}</p>
                <span className="-my-1 -mr-1.5 shrink-0">
                  <SpeakButton settings={settings} session={session} text={partnerLine.content} />
                </span>
              </div>
              {partnerLine.translation && (
                <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{partnerLine.translation}</p>
              )}
            </div>
          ) : (
            <h2 className="flex-1 font-bold">{t('sketch.title')}</h2>
          )}
          <button
            onClick={() => onClose(draft)}
            aria-label={t('common.close')}
            title={t('common.close')}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        <div className="space-y-2 px-4 pt-2.5 pb-3">
          {/* 초안: 상대 말 바로 아래 */}
          <div className="relative">
            <textarea
              ref={draftRef}
              rows={2}
              value={draft}
              placeholder={t('sketch.placeholder', { target, native })}
              onChange={(e) => setDraft(e.target.value)}
              // 입력칸을 눌러 열었으니 바로 쓸 수 있게. Enter는 보내기, Shift+Enter는 줄바꿈
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  if (draft.trim() && !sending && !listening) onSend(draft)
                }
              }}
              className={`block w-full resize-none rounded-xl border bg-brand-50 py-2.5 pr-10 pl-3.5 transition-shadow duration-500 outline-none focus:border-brand-500 ${flash ? 'border-brand-500 ring-4 ring-brand-200' : 'border-brand-100'}`}
            />
            {draft && (
              <div className="absolute top-1 right-1 flex flex-col items-center">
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
          </div>

          {/* 말로 입력: 초안 바로 아래 */}
          {listenSupported && (
            <div className="flex items-center gap-2">
              <>
                <button
                  onClick={toggleMic}
                  disabled={busy}
                  aria-label={listening ? t('sketch.micStop') : t('sketch.micStart')}
                  title={listening ? t('sketch.micStop') : t('sketch.micStart')}
                  className={
                    listening
                      ? 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-red-500 px-3 text-xs font-semibold text-white'
                      : 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-slate-100 px-3 text-xs font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-40'
                  }
                >
                  <MicIcon className={listening ? 'animate-pulse' : ''} />
                  {listening ? t('sketch.micStop') : t('sketch.micStart')}
                </button>
                <button
                  onClick={switchMicLang}
                  disabled={listening}
                  title={t('sketch.micSwitch')}
                  aria-label={t('sketch.micSwitch')}
                  className="h-8 shrink-0 rounded-full px-2.5 text-xs text-slate-500 ring-1 ring-slate-200 hover:ring-brand-500 disabled:opacity-40"
                >
                  {t('sketch.micLang', { lang: micLang === 'target' ? target : native })} ⇄
                </button>
              </>
            </div>
          )}
          {micError && <p className="text-xs text-red-600">{micError}</p>}
        </div>

        {/* 코치: 주고받은 말(스크롤) + 팁 + 질문 */}
        <div className="flex min-h-0 flex-col border-t border-slate-100 bg-slate-50/60">
          {/* 코치와 나눈 말: 높이를 정해 두고 그 안에서 스크롤한다 */}
          {(thread.length > 0 || busy || error) && (
            <div className="max-h-[30dvh] min-h-0 shrink space-y-2 overflow-y-auto px-4 py-2.5">
              {thread.map((m, i) => (
                <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex flex-col items-start'}>
                  <div
                    className={
                      m.role === 'user'
                        ? 'max-w-[85%] rounded-2xl rounded-br-md bg-slate-800 px-3 py-1.5 text-sm text-white'
                        : 'max-w-[85%] rounded-2xl rounded-bl-md bg-brand-50 px-3 py-1.5 text-sm'
                    }
                  >
                    {m.content}
                  </div>
                  {m.revised &&
                    (() => {
                      const applied = draft.trim() === m.revised
                      return (
                        <div className="mt-1 max-w-[85%] rounded-xl border border-brand-100 bg-white px-3 py-1.5 text-sm">
                          <div className="flex items-center gap-x-1">
                            <div className="flex-1">
                              <div className="text-xs text-brand-600">
                                {applied ? t('sketch.revisedApplied') : t('sketch.revisedLabel')}
                              </div>
                              <div className="font-medium">{m.revised}</div>
                            </div>
                            <SpeakButton settings={settings} session={session} text={m.revised} />
                            <Explain text={m.revised} />
                          </div>
                          <button
                            onClick={() => setDraft(applied ? (m.before ?? '') : m.revised!)}
                            className="mt-1 text-xs font-semibold text-slate-500 hover:text-brand-600"
                          >
                            {applied ? t('sketch.revert') : t('sketch.reapply')}
                          </button>
                        </div>
                      )
                    })()}
                </div>
              ))}
              {busy && <div className="text-sm text-slate-400">{t('sketch.coachThinking')}</div>}
              {error && <div className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</div>}
              <div ref={bottomRef} />
            </div>
          )}

          <div className="space-y-2 px-4 pt-2.5 pb-3">
            <label htmlFor="sketch-ask" className="block text-xs leading-none font-semibold text-slate-500">
              {t('sketch.askLabel')}
            </label>
            <div className="flex gap-2">
              <input
                id="sketch-ask"
                value={question}
                placeholder={t('sketch.askPlaceholder')}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    ask(question)
                  }
                }}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500"
              />
              <button
                onClick={() => ask(question)}
                disabled={busy || !question.trim()}
                className="shrink-0 rounded-xl bg-slate-800 px-3.5 text-sm font-semibold text-white disabled:opacity-40"
              >
                {t('sketch.ask')}
              </button>
            </div>
            {/* 질문 예시: 질문칸 바로 아래 한 줄, 옆으로 밀어서 더 보기 */}
            <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
              {quickQuestions.map((q) => (
                <button
                  key={q}
                  disabled={busy}
                  onClick={() => ask(q)}
                  className="shrink-0 rounded-full border border-slate-200 px-3 py-1 text-xs whitespace-nowrap text-slate-600 hover:border-brand-500 disabled:opacity-40"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 보내기는 맨 아래 */}
        <div className="border-t border-slate-100 px-4 py-3">
          <button
            onClick={() => onSend(draft)}
            disabled={!draft.trim() || sending || listening}
            className="h-11 w-full rounded-xl bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-40"
          >
            {t('sketch.sendThis')}
          </button>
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
