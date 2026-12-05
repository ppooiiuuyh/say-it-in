import { useEffect, useRef, useState } from 'react'
import {
  evaluateReply,
  partnerReply,
  suggestFromNative,
  suggestReplies,
  type ChatMessage,
  type Feedback,
} from '../lib/openai'
import { toneLabel, vocabLabel, type Session } from '../lib/session'
import type { Settings } from '../lib/settings'
import { getSession, saveSession, type SavedSession } from '../lib/history'
import { track } from '../lib/backend'
import { looksNative } from '../lib/language'
import { accentLabel, accentsFor, resolveAccent } from '../lib/languages'
import { languageName, useT } from '../i18n'
import { speak, speechStyle, stopSpeaking } from '../lib/speech'
import { SketchPanel } from './SketchPanel'
import { ExplainContext } from '../lib/explainContext'
import { Explain, ExplainPanel } from './Explain'
import { SpeakButton } from './SpeakButton'
import { AccountBadge } from './AccountBadge'
import { IconButton, NotebookIcon, SettingsIcon } from './icons'

type Props = {
  settings: Settings
  session: Session
  /** 기록 저장용 id */
  sessionId: string
  /** 기록에서 이어 볼 때의 저장본 */
  saved?: SavedSession
  onHome: () => void
  onOpenSettings: () => void
  onOpenNotebook: () => void
  onOpenPlans: () => void
  /** 채팅 화면에서 바꾼 설정(자동 피드백 등)을 저장 */
  onSettingsChange: (settings: Settings) => void
}

type Suggestion = { text: string; sub: string }

export function ChatScreen({
  settings,
  session,
  sessionId,
  saved,
  onHome,
  onOpenSettings,
  onOpenNotebook,
  onOpenPlans,
  onSettingsChange,
}: Props) {
  // 기록에서 열었거나, 설정 화면 등에 다녀왔으면 저장된 대화를 이어 쓴다
  const [restored] = useState(() => saved ?? getSession(sessionId))
  const [messages, setMessages] = useState<ChatMessage[]>(restored?.messages ?? [])
  const [feedbacks, setFeedbacks] = useState<Record<number, Feedback>>(restored?.feedbacks ?? {})
  // 피드백을 받는 중인 메시지 index
  const [feedbackLoading, setFeedbackLoading] = useState<Record<number, boolean>>({})
  const [createdAt] = useState(() => restored?.createdAt ?? Date.now())
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [showTranslation, setShowTranslation] = useState(true)
  const [sketching, setSketching] = useState(false)
  // 옆 패널에 해설을 띄울 문장
  const [explaining, setExplaining] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const started = useRef(false)
  const t = useT()
  const target = languageName(settings.targetLanguage)
  const native = languageName(settings.nativeLanguage)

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

  // 자동 읽기 설정이면 AI 답장을 읽어 준다 (실패해도 대화는 계속)
  const autoSpeak = (text: string) => {
    if (settings.autoSpeak) speak(settings, text, speechStyle(settings, session)).catch(() => {})
  }

  // 화면을 떠나면 읽던 음성을 멈춘다
  useEffect(() => stopSpeaking, [])

  // 대화가 바뀔 때마다 기록에 저장
  useEffect(() => {
    if (messages.length === 0) return
    saveSession({
      id: sessionId,
      createdAt,
      updatedAt: Date.now(),
      nativeLanguage: settings.nativeLanguage,
      targetLanguage: settings.targetLanguage,
      session,
      messages,
      feedbacks,
    })
  }, [messages, feedbacks, sessionId, createdAt, session, settings.nativeLanguage, settings.targetLanguage])

  // 첫 인사: 상황에 맞춰 AI가 먼저 말을 건다 (기록에서 이어 볼 때는 생략)
  useEffect(() => {
    if (started.current || messages.length > 0) return
    started.current = true
    run(async () => {
      const opening = await partnerReply(settings, session, [])
      setMessages([{ role: 'assistant', content: opening.text, translation: opening.translation }])
      autoSpeak(opening.text)
    })
  }, [settings, session]) // eslint-disable-line react-hooks/exhaustive-deps -- 최초 1회만

  // 할 말 후보
  const loadSuggestions = () =>
    run(async () => {
      const { suggestions } = await suggestReplies(settings, session, messages)
      setSuggestions(suggestions.map((s) => ({ text: s.text, sub: s.meaning })))
    })

  // 내 언어 → 표현 제안
  const askExpression = () =>
    run(async () => {
      const { suggestions } = await suggestFromNative(settings, session, messages, input.trim())
      setSuggestions(suggestions.map((s) => ({ text: s.text, sub: s.note })))
    })

  // 보내기: 피드백 + 상대 답장
  // 내 답 하나에 대한 피드백 요청 (자동이든 수동이든). 실패하면 버튼이 남아 다시 누를 수 있다
  async function requestFeedback(index: number, before: ChatMessage[], text: string) {
    setFeedbackLoading((prev) => ({ ...prev, [index]: true }))
    try {
      const feedback = await evaluateReply(settings, session, before, text)
      setFeedbacks((prev) => ({ ...prev, [index]: feedback }))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setFeedbackLoading((prev) => {
        const next = { ...prev }
        delete next[index]
        return next
      })
    }
  }

  // 보내기: 상대 답장 + (자동 피드백이 켜져 있으면) 피드백을 따로 받아 붙인다
  const send = (raw: string = input) =>
    run(async () => {
      const text = raw.trim()
      if (!text) return
      const history: ChatMessage[] = [...messages, { role: 'user', content: text }]
      const index = history.length - 1
      setMessages(history)
      setInput('')
      track('message_sent', { turn: index, length: text.length, native: looksNative(text, settings.nativeLanguage) })
      setSuggestions([])
      if (settings.autoFeedback) requestFeedback(index, messages, text)
      const reply = await partnerReply(settings, session, history)
      setMessages([...history, { role: 'assistant', content: reply.text, translation: reply.translation }])
      autoSpeak(reply.text)
    })

  // 사용자 언어로 써도 그대로 보낼 수 있다. 표현만 먼저 보고 싶으면 🌐 버튼
  const inputIsNative = looksNative(input, settings.nativeLanguage)
  const accents = accentsFor(settings.targetLanguage)
  // 후보·표현·스케치 버튼: 좁은 화면에서는 윗줄에 균등 배치, 넓은 화면에서는 입력창 양옆
  const toolButton =
    'flex-1 rounded-xl bg-slate-100 px-3 py-2 text-sm font-medium transition disabled:opacity-40 sm:flex-none sm:py-3'
  const accent = resolveAccent(settings.targetLanguage, settings.accent)

  return (
    <ExplainContext.Provider
      value={{ current: explaining, open: (text) => setExplaining((prev) => (prev === text ? null : text)) }}
    >
      <div className="flex h-full justify-center">
        <div className="relative flex h-full w-full max-w-2xl min-w-0 flex-col bg-white shadow-sm">
          <header className="border-b border-slate-100 px-5 py-3">
            <div className="flex items-center gap-2">
              <button
                onClick={onHome}
                aria-label={t('chat.homeAria')}
                title={t('chat.homeAria')}
                className="-ml-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
              >
                ‹
              </button>
              <h1 className="min-w-0 flex-1 truncate text-lg font-bold tracking-tight">{session.situation}</h1>
              <div className="-mr-2 flex shrink-0 items-center gap-0.5">
                <AccountBadge onUpgrade={onOpenPlans} onAccount={onOpenSettings} compact />
                <IconButton label={t('common.notes')} onClick={onOpenNotebook} className="ml-1">
                  <NotebookIcon />
                </IconButton>
                <IconButton label={t('common.settings')} onClick={onOpenSettings}>
                  <SettingsIcon />
                </IconButton>
              </div>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs whitespace-nowrap text-slate-500">
              <span className="rounded-full bg-slate-100 px-2 py-0.5">{target}</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5">{toneLabel(session.tone)}</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5">{vocabLabel(session.vocabLevel)}</span>
              {/* 들을 억양은 대화 중에도 바꿀 수 있다 (설정에 저장) */}
              {accents.length > 1 && (
                <select
                  value={accent.id}
                  onChange={(e) => onSettingsChange({ ...settings, accent: e.target.value })}
                  title={t('chat.accentTitle')}
                  aria-label={t('chat.accentTitle')}
                  className="cursor-pointer rounded-full bg-slate-100 py-0.5 pr-1 pl-2 outline-none hover:bg-slate-200"
                >
                  {accents.map((a) => (
                    <option key={a.id} value={a.id}>
                      🔊 {accentLabel(a)}
                    </option>
                  ))}
                </select>
              )}
              <label className="ml-auto flex cursor-pointer items-center gap-1">
                <input
                  type="checkbox"
                  checked={settings.autoFeedback}
                  onChange={(e) => onSettingsChange({ ...settings, autoFeedback: e.target.checked })}
                />
                {t('chat.autoFeedback')}
              </label>
              <label className="flex cursor-pointer items-center gap-1">
                <input
                  type="checkbox"
                  checked={showTranslation}
                  onChange={(e) => setShowTranslation(e.target.checked)}
                />
                {t('chat.showTranslation')}
              </label>
            </div>
          </header>

          <main className="flex-1 space-y-3 overflow-y-auto px-5 py-6">
            {session.scene && (
              <details className="rounded-xl bg-slate-50 px-4 py-2.5 text-sm text-slate-600">
                <summary className="cursor-pointer font-medium text-slate-700">
                  {t('chat.sceneSummary', { goal: session.scene.goal })}
                </summary>
                <p className="mt-2 leading-relaxed">{session.scene.description}</p>
                <p className="mt-1.5 text-xs text-slate-500">
                  {t('chat.roles', { me: session.scene.myRole, partner: session.scene.partnerRole })}
                </p>
              </details>
            )}
            {messages.map((m, i) => (
              <div key={i}>
                <div className={m.role === 'user' ? 'flex flex-col items-end' : 'flex flex-col items-start'}>
                  <div
                    className={
                      m.role === 'user'
                        ? 'max-w-[80%] rounded-2xl rounded-br-md bg-brand-600 px-4 py-2.5 text-white'
                        : 'max-w-[80%] rounded-2xl rounded-bl-md bg-slate-100 px-4 py-2.5'
                    }
                  >
                    {m.role === 'assistant' ? (
                      <div className="flex flex-wrap items-start gap-1">
                        <span className="flex-1">{m.content}</span>
                        <span className="-mt-0.5 -mr-2 flex">
                          <SpeakButton settings={settings} session={session} text={m.content} />
                        </span>
                        <Explain text={m.content} />
                      </div>
                    ) : (
                      m.content
                    )}
                    {m.role === 'assistant' && showTranslation && m.translation && (
                      <div className="mt-1.5 border-t border-slate-200 pt-1.5 text-sm text-slate-500">
                        {m.translation}
                      </div>
                    )}
                  </div>
                  {feedbacks[i] ? (
                    <FeedbackCard
                      feedback={feedbacks[i]}
                      settings={settings}
                      session={session}
                      className="mt-1.5 max-w-[80%]"
                    />
                  ) : (
                    m.role === 'user' && (
                      // 자동으로 안 받은 답은 직접 받기. 받으면 카드로 바뀌며 버튼은 사라진다
                      <button
                        onClick={() => requestFeedback(i, messages.slice(0, i), m.content)}
                        disabled={!!feedbackLoading[i]}
                        className="mt-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-slate-500 transition hover:bg-amber-50 hover:text-amber-700 disabled:hover:bg-transparent"
                      >
                        {feedbackLoading[i] ? (
                          <>
                            <span className="h-3 w-3 animate-spin rounded-full border-2 border-amber-200 border-t-amber-600" />
                            {t('chat.gettingFeedback')}
                          </>
                        ) : (
                          t('chat.getFeedback')
                        )}
                      </button>
                    )
                  )}
                </div>
              </div>
            ))}
            {busy && <div className="text-sm text-slate-400">{t('chat.thinking')}</div>}
            {error && <div className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-600">{error}</div>}
            <div ref={bottomRef} />
          </main>

          {suggestions.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-slate-100 px-5 py-3">
              {suggestions.map((s, i) => (
                <div
                  key={i}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setInput(s.text)
                    setSuggestions([])
                  }}
                  className="flex cursor-pointer flex-wrap items-center gap-x-1 gap-y-2 rounded-xl border border-brand-100 bg-brand-50 px-4 py-2 text-left transition hover:border-brand-500"
                >
                  <div className="flex-1">
                    <div className="font-medium">{s.text}</div>
                    <div className="text-xs text-slate-500">{s.sub}</div>
                  </div>
                  <SpeakButton settings={settings} session={session} text={s.text} />
                  <Explain text={s.text} />
                </div>
              ))}
            </div>
          )}

          {/* 좁은 화면: 도구 버튼을 윗줄로 올리고 입력창은 한 줄 전체를 쓴다. 넓은 화면(sm 이상): 한 줄 */}
          <footer className="flex flex-col gap-2 border-t border-slate-100 px-4 py-3 sm:flex-row sm:items-end">
            <div className="flex gap-2 sm:contents">
              <button
                onClick={loadSuggestions}
                disabled={busy || messages.length === 0}
                title={t('chat.suggestTitle')}
                className={`${toolButton} sm:order-1`}
              >
                {t('chat.suggest')}
              </button>
              <button
                onClick={askExpression}
                disabled={busy || !input.trim()}
                title={t('chat.expressTitle', { lang: target })}
                className={`${toolButton} sm:order-2 ${
                  inputIsNative ? 'bg-brand-100 text-brand-700 ring-1 ring-brand-500' : ''
                }`}
              >
                {t('chat.express')}
              </button>
              <button
                onClick={() => setSketching(true)}
                disabled={busy || messages.length === 0}
                title={t('chat.sketchTitle')}
                className={`${toolButton} sm:order-4`}
              >
                {t('chat.sketch')}
              </button>
            </div>
            <div className="flex items-end gap-2 sm:contents">
              {/* 입력창 + 지우기(✕) */}
              <div className="relative min-w-0 flex-1 sm:order-3">
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  placeholder={t('chat.placeholder', { target, native })}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      if (input.trim() && !busy) send()
                    }
                  }}
                  className="block w-full resize-none rounded-xl border border-slate-200 py-3 pr-10 pl-4 outline-none focus:border-brand-500"
                />
                {input && (
                  <button
                    onClick={() => {
                      setInput('')
                      inputRef.current?.focus()
                    }}
                    title={t('chat.clear')}
                    aria-label={t('chat.clear')}
                    className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-sm text-slate-400 transition hover:bg-black/5 hover:text-slate-700"
                  >
                    ✕
                  </button>
                )}
              </div>
              <button
                onClick={() => send()}
                disabled={busy || !input.trim()}
                className="shrink-0 rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40 sm:order-5"
              >
                {t('chat.send')}
              </button>
            </div>
          </footer>

          {sketching && (
            <SketchPanel
              settings={settings}
              session={session}
              history={messages}
              initialDraft={input}
              onClose={() => setSketching(false)}
              onApply={(draft) => {
                setInput(draft)
                setSketching(false)
              }}
              onSend={(draft) => {
                setSketching(false)
                send(draft)
              }}
            />
          )}
        </div>
        {explaining && (
          <ExplainPanel settings={settings} session={session} text={explaining} onClose={() => setExplaining(null)} />
        )}
      </div>
    </ExplainContext.Provider>
  )
}

function FeedbackCard({
  feedback,
  settings,
  session,
  className = '',
}: {
  feedback: Feedback
  settings: Settings
  session: Session
  className?: string
}) {
  const score = Math.max(0, Math.min(5, Math.round(feedback.score)))
  // 0점 = 연습 언어가 아닌 말로 보낸 경우: 점수 대신 "이렇게 말하면 돼요"
  const translated = score === 0
  const t = useT()
  return (
    <div className={`rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm ${className}`}>
      <div className="font-semibold text-amber-700">
        {translated
          ? t('feedback.sayItLike', { lang: languageName(settings.targetLanguage) })
          : '★'.repeat(score) + '☆'.repeat(5 - score)}
      </div>
      <div className="mt-1 flex flex-wrap items-start gap-x-0.5 gap-y-1.5">
        <div className="flex-1">
          {!translated && <span className="text-slate-500">{t('feedback.natural')}</span>}
          {feedback.corrected}
        </div>
        <SpeakButton settings={settings} session={session} text={feedback.corrected} className="-mt-1" />
        <Explain text={feedback.corrected} />
      </div>
      {feedback.comments.map((c, i) => (
        <div key={i} className="mt-0.5 text-slate-600">
          · {c}
        </div>
      ))}
    </div>
  )
}
