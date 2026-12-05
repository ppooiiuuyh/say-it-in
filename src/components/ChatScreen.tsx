import { useEffect, useRef, useState } from 'react'
import { evaluateReply, partnerReply, suggestReplies, type ChatMessage, type Feedback } from '../lib/openai'
import { toneLabel, vocabLabel, type Session } from '../lib/session'
import type { Settings } from '../lib/settings'
import { getSession, saveSession, type Candidate, type SavedSession } from '../lib/history'
import { AiError, LIMIT_EVENT, serverMode, track } from '../lib/backend'
import { usePlan } from '../lib/plan'
import { useBack } from '../lib/back'
import { looksNative } from '../lib/language'
import { accentLabel, accentsFor, resolveAccent } from '../lib/languages'
import { languageName, useT } from '../i18n'
import { stopSpeaking } from '../lib/speech'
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
  // 할 말 후보: 차례(메시지 수)마다 뽑아 둔 것을 기록과 함께 저장한다
  const [candidates, setCandidates] = useState<Record<number, Candidate[]>>(restored?.candidates ?? {})
  const [rerolls, setRerolls] = useState<Record<number, number>>(restored?.rerolls ?? {})
  const [showCandidates, setShowCandidates] = useState(false)
  const [showTranslation, setShowTranslation] = useState(true)
  // 스케치가 기본 입력 창이다. 입력칸을 누르면 열린다
  const [sketching, setSketching] = useState(false)
  const plan = usePlan()
  // 뒤로가기: 펼친 후보부터 접는다 (스케치·설명 패널은 각자 닫힌다)
  useBack(showCandidates ? () => setShowCandidates(false) : null)
  // 옆 패널에 해설을 띄울 문장
  const [explaining, setExplaining] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const started = useRef(false)
  const t = useT()
  const target = languageName(settings.targetLanguage)
  const native = languageName(settings.nativeLanguage)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, showCandidates])

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (e) {
      // 무료 한도는 안내 창이 따로 뜬다
      if (e instanceof AiError && e.info.error === 'free_limit' && e.info.kind === 'reroll') return
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  // 자동 읽기 설정이면 AI 답장을 읽어 준다 (실패해도 대화는 계속)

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
      candidates,
      rerolls,
    })
  }, [
    messages,
    feedbacks,
    candidates,
    rerolls,
    sessionId,
    createdAt,
    session,
    settings.nativeLanguage,
    settings.targetLanguage,
  ])

  // 첫 인사: 상황에 맞춰 AI가 먼저 말을 건다 (기록에서 이어 볼 때는 생략)
  useEffect(() => {
    if (started.current || messages.length > 0) return
    started.current = true
    run(async () => {
      const opening = await partnerReply(settings, session, [])
      setMessages([{ role: 'assistant', content: opening.text, translation: opening.translation }])
    })
  }, [settings, session]) // eslint-disable-line react-hooks/exhaustive-deps -- 최초 1회만

  // 할 말 후보: 이번 차례에 뽑아 둔 게 있으면 그대로 보여 준다
  const turn = messages.length
  const current = candidates[turn]
  const fetchCandidates = () =>
    run(async () => {
      const { suggestions } = await suggestReplies(settings, session, messages)
      setCandidates((prev) => ({ ...prev, [turn]: suggestions.map((s) => ({ text: s.text, sub: s.meaning })) }))
      setShowCandidates(true)
    })
  const openCandidates = () => {
    if (current) setShowCandidates((v) => !v)
    else fetchCandidates()
  }
  // 다시 뽑기: 무료는 차례마다 1번, 구독은 무제한 (서버도 같은 규칙으로 막는다)
  const used = rerolls[turn] ?? 0
  const rerollLocked = serverMode && plan !== 'pro' && used >= FREE_REROLLS
  const reroll = () => {
    if (rerollLocked) {
      window.dispatchEvent(
        new CustomEvent(LIMIT_EVENT, { detail: { error: 'free_limit', kind: 'reroll', limit: FREE_REROLLS } }),
      )
      return
    }
    setRerolls((prev) => ({ ...prev, [turn]: used + 1 }))
    fetchCandidates()
  }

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
  // AI 말 뒤를 지우고 그 지점부터 다시 이어 간다. 그때까지의 후보·리롤 기록은 그대로 둔다
  const rewind = (index: number) => {
    if (busy || !confirm(t('chat.rewindConfirm'))) return
    const keep = <T,>(r: Record<number, T>, max: number) =>
      Object.fromEntries(Object.entries(r).filter(([k]) => Number(k) <= max)) as Record<number, T>
    setMessages(messages.slice(0, index + 1))
    setFeedbacks(keep(feedbacks, index))
    setFeedbackLoading({})
    setCandidates(keep(candidates, index + 1))
    setRerolls(keep(rerolls, index + 1))
    setShowCandidates(false)
    setError('')
  }

  const send = (raw: string = input) =>
    run(async () => {
      const text = raw.trim()
      if (!text) return
      const history: ChatMessage[] = [...messages, { role: 'user', content: text }]
      const index = history.length - 1
      setMessages(history)
      setInput('')
      setSketching(false)
      track('message_sent', { turn: index, length: text.length, native: looksNative(text, settings.nativeLanguage) })
      setShowCandidates(false)
      if (settings.autoFeedback) requestFeedback(index, messages, text)
      const reply = await partnerReply(settings, session, history)
      setMessages([...history, { role: 'assistant', content: reply.text, translation: reply.translation }])
    })

  const accents = accentsFor(settings.targetLanguage)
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
                  ) : m.role === 'assistant' ? (
                    i < messages.length - 1 && (
                      <button
                        onClick={() => rewind(i)}
                        disabled={busy}
                        className="mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
                      >
                        {t('chat.rewind')}
                      </button>
                    )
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

          {showCandidates && current && (
            <div className="flex flex-col gap-2 border-t border-slate-100 px-5 py-3">
              {current.map((c, i) => (
                <div
                  key={i}
                  role="button"
                  tabIndex={0}
                  // 후보를 누르면 스케치에 초안으로 넣는다. 거기서 다듬거나 바로 보낸다
                  onClick={() => {
                    setInput(c.text)
                    setShowCandidates(false)
                    setSketching(true)
                  }}
                  className="flex cursor-pointer flex-wrap items-center gap-x-1 gap-y-2 rounded-xl border border-brand-100 bg-brand-50 px-4 py-2 text-left transition hover:border-brand-500"
                >
                  <div className="flex-1">
                    <div className="font-medium">{c.text}</div>
                    <div className="text-xs text-slate-500">{c.sub}</div>
                  </div>
                  <SpeakButton settings={settings} session={session} text={c.text} />
                  <Explain text={c.text} />
                </div>
              ))}
              <button
                onClick={reroll}
                disabled={busy}
                className="self-end rounded-full px-3 py-1 text-xs text-slate-500 ring-1 ring-slate-200 hover:ring-brand-500 disabled:opacity-40"
              >
                {rerollLocked ? t('chat.rerollPro') : t('chat.reroll')}
              </button>
            </div>
          )}

          {/* 입력칸을 누르면 스케치가 열린다(기본 입력 창). 보내기는 스케치의 "이걸로 보내기" 하나 */}
          <footer className="flex items-center gap-2 border-t border-slate-100 px-4 py-3">
            <button
              onClick={openCandidates}
              disabled={busy || messages.length === 0}
              title={t('chat.suggestTitle')}
              className={`shrink-0 rounded-xl px-3 py-3 text-sm font-medium transition disabled:opacity-40 ${
                showCandidates ? 'bg-brand-100 text-brand-700' : 'bg-slate-100'
              }`}
            >
              {t('chat.suggest')}
            </button>
            <button
              onClick={() => setSketching(true)}
              disabled={messages.length === 0}
              className={`min-w-0 flex-1 truncate rounded-xl border border-slate-200 px-4 py-3 text-left transition hover:border-brand-500 disabled:opacity-40 ${
                input ? 'text-slate-900' : 'text-slate-400'
              }`}
            >
              {input || t('chat.placeholder', { target, native })}
            </button>
          </footer>

          {sketching && (
            <SketchPanel
              settings={settings}
              session={session}
              history={messages}
              initialDraft={input}
              sending={busy}
              // 닫아도 쓰던 초안은 입력칸에 남는다
              onClose={(draft) => {
                setInput(draft)
                setSketching(false)
              }}
              onSend={(draft) => send(draft)}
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

const FREE_REROLLS = 1
