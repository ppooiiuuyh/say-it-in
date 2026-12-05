import { useEffect, useState } from 'react'
import { keyUsable, type KeyStatus } from '../lib/apiKey'
import { fetchSuggestions, openSuggestion, serverMode, type Suggestion } from '../lib/backend'
import { averageScore, deleteSession, getSession, listSessions, type SavedSession } from '../lib/history'
import { seedExplanation, type Explanation } from '../lib/openai'
import { toneLabel, vocabLabel, type Session } from '../lib/session'
import type { Settings } from '../lib/settings'
import { FREE_HISTORY_LIMIT, historyLimit, usePlan } from '../lib/plan'
import { AccountBadge } from './AccountBadge'
import { IconButton, NotebookIcon, SettingsIcon } from './icons'
import { languageName, relativeTime, useT } from '../i18n'

type Props = {
  settings: Settings
  /** 키가 없거나 거절되면 새 대화를 막고 설정을 강조한다 */
  keyStatus: KeyStatus
  onNewSession: () => void
  onResume: (saved: SavedSession) => void
  onOpenNotebook: () => void
  onOpenSettings: () => void
  /** 플랜(구독) 화면 */
  onOpenPlans: () => void
}

/** 홈: 노트·설정, 최근 대화 기록, 하단 새 대화 시작 */
export function HomeScreen({
  settings,
  keyStatus,
  onNewSession,
  onResume,
  onOpenNotebook,
  onOpenSettings,
  onOpenPlans,
}: Props) {
  // 홈을 열 때 한 번 읽는다 (채팅에서 돌아오면 화면이 새로 그려진다)
  const [sessions, setSessions] = useState(listSessions)
  const t = useT()
  const plan = usePlan()
  const all = sessions.filter((s) => s.messages.length > 0)
  // 무료는 최근 대화 몇 개만 보여 주고 이어 할 수 있다
  const recent = all.slice(0, historyLimit(plan))
  const hidden = all.length - recent.length

  const canStart = keyUsable(keyStatus)
  const needsKey = keyStatus === 'missing' || keyStatus === 'invalid'

  const remove = (s: SavedSession) => {
    if (!confirm(t('home.deleteConfirm', { title: s.session.situation }))) return
    deleteSession(s.id)
    setSessions(listSessions())
  }

  // 로고는 기능 없이 장난: 누르면 흔들흔들, 다섯 번에 한 번쯤은 헤드스핀
  const [logoTaps, setLogoTaps] = useState(0)
  const [logoMove, setLogoMove] = useState('')
  const tapLogo = () => {
    setLogoMove(Math.random() < 0.2 ? 'logo-headspin' : 'logo-wiggle')
    setLogoTaps((n) => n + 1)
  }

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col bg-white shadow-sm">
      <header className="flex items-center justify-end gap-1 px-4 pt-3 pb-1">
        {/* 앱 로고(둥근 네모 안 말풍선)와 이름. 높이는 오른쪽 계정 표시(h-8)에 맞춘다 */}
        <span className="mr-auto flex h-8 items-center gap-1.5">
          <span
            key={logoTaps}
            onClick={tapLogo}
            className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-brand-600 select-none ${logoMove}`}
          >
            <svg viewBox="28 30 52 52" className="h-[18px] w-[18px]" aria-hidden>
              <path
                fill="#fff"
                d="M44 32h20a14 14 0 0 1 14 14v10a14 14 0 0 1-14 14H50l-14 10 2-10.6A14 14 0 0 1 30 56V46a14 14 0 0 1 14-14z"
              />
              <g className="fill-brand-600">
                <circle cx="42" cy="51" r="4" />
                <circle cx="54" cy="51" r="4" />
                <circle cx="66" cy="51" r="4" />
              </g>
            </svg>
          </span>
          <span className="text-base font-bold tracking-tight">Say It In</span>
        </span>
        <AccountBadge onUpgrade={onOpenPlans} onAccount={onOpenSettings} compact />
        <IconButton label={t('common.notes')} onClick={onOpenNotebook} className="ml-1">
          <NotebookIcon />
        </IconButton>
        <IconButton
          label={t('common.settings')}
          onClick={onOpenSettings}
          className={needsKey ? 'bg-amber-100 text-amber-800 ring-2 ring-amber-400 hover:bg-amber-200' : ''}
        >
          <SettingsIcon />
          {needsKey && (
            <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
            </span>
          )}
        </IconButton>
      </header>

      <main className="flex-1 space-y-6 overflow-y-auto px-5 py-3">
        {serverMode && <Suggestions settings={settings} onOpen={onResume} />}

        <section>
          <h2 className="mb-2 font-bold">{t('home.history')}</h2>
          {recent.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">{t('home.empty')}</p>
          ) : (
            // 최근에 이어 한 대화가 위로 (listSessions가 updatedAt 내림차순)
            <ul className="space-y-2">
              {recent.map((s) => {
                const avg = averageScore(s)
                const last = s.messages[s.messages.length - 1]
                return (
                  <li key={s.id}>
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => onResume(s)}
                      onKeyDown={(e) => e.key === 'Enter' && onResume(s)}
                      className="cursor-pointer rounded-2xl border border-slate-200 px-4 py-3 transition hover:border-brand-500"
                    >
                      <div className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate font-semibold">{s.session.situation}</span>
                        {avg !== null && <span className="shrink-0 text-xs text-amber-600">★{avg.toFixed(1)}</span>}
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            remove(s)
                          }}
                          className="shrink-0 text-xs text-slate-400 hover:text-red-600"
                        >
                          {t('common.delete')}
                        </button>
                      </div>
                      <div className="mt-1 flex items-baseline gap-2 text-sm text-slate-500">
                        <span className="min-w-0 flex-1 truncate">{last.content}</span>
                        <span className="shrink-0 text-xs text-slate-400">
                          {languageName(s.targetLanguage)} · {relativeTime(s.updatedAt)}
                        </span>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {hidden > 0 && (
            <button
              onClick={onOpenPlans}
              className="mt-3 block w-full text-center text-xs text-slate-400 hover:text-brand-700"
            >
              {t('home.hiddenNote', { limit: FREE_HISTORY_LIMIT, count: hidden })}
            </button>
          )}
        </section>
      </main>

      <footer className="space-y-2 border-t border-slate-100 px-4 py-3">
        {needsKey && (
          <p className="text-center text-sm text-amber-700">
            {keyStatus === 'missing' ? t('home.needKey') : t('home.invalidKey')}
          </p>
        )}
        <button
          onClick={onNewSession}
          disabled={!canStart}
          className="w-full rounded-2xl bg-brand-600 py-4 text-lg font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
        >
          {keyStatus === 'checking' ? t('home.checkingKey') : t('home.newChat')}
        </button>
      </footer>
    </div>
  )
}

// 같은 날·같은 조합이면 홈을 다시 열어도 다시 부르지 않는다
const suggestionCache = new Map<string, Suggestion[]>()
const kstDay = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)

/** 오늘의 대화 제안: 내 연습 언어·수준에 맞는 3개. 누르면 앞부분이 채워진 대화로 바로 들어간다 */
function Suggestions({ settings, onOpen }: { settings: Settings; onOpen: (saved: SavedSession) => void }) {
  const t = useT()
  const { targetLanguage, level, nativeLanguage } = settings
  const cacheKey = `${kstDay()}|${targetLanguage}|${level}|${nativeLanguage}`
  // 불러온 결과는 조합 키와 함께 둔다. 설정이 바뀌면 키가 달라져 다시 불러온다
  const [result, setResult] = useState<{ key: string; list?: Suggestion[]; failed?: boolean } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [opening, setOpening] = useState<string | null>(null)
  const [openError, setOpenError] = useState('')
  const current = result?.key === cacheKey ? result : null
  const list = suggestionCache.get(cacheKey) ?? current?.list ?? null
  const failed = !list && !!current?.failed

  useEffect(() => {
    if (suggestionCache.has(cacheKey)) return
    let alive = true
    fetchSuggestions(targetLanguage, level, nativeLanguage)
      .then((items) => {
        // 빈 목록은 아직 만드는 중이거나 실패한 것: 저장하지 않고 다시 시도할 수 있게 한다
        if (!items.length) throw new Error('empty')
        suggestionCache.set(cacheKey, items)
        if (alive) setResult({ key: cacheKey, list: items })
      })
      .catch(() => alive && setResult({ key: cacheKey, failed: true }))
    return () => {
      alive = false
    }
  }, [cacheKey, targetLanguage, level, nativeLanguage, attempt])

  const open = async (s: Suggestion) => {
    if (opening) return
    // 이미 시작한 제안이면 이어 한다
    const id = `suggestion-${s.id}-${nativeLanguage}`
    const existing = getSession(id)
    if (existing) return onOpen(existing)
    setOpening(s.id)
    setOpenError('')
    try {
      const data = await openSuggestion(s.id, nativeLanguage)
      for (const [text, value] of Object.entries(data.explanations)) {
        seedExplanation(settings, text, value as Explanation)
      }
      const now = Date.now()
      onOpen({
        id,
        createdAt: now,
        updatedAt: now,
        nativeLanguage,
        targetLanguage,
        session: data.session as Session,
        messages: data.messages,
        feedbacks: {},
      })
    } catch {
      setOpenError(t('home.openFailed'))
    } finally {
      setOpening(null)
    }
  }

  return (
    <section>
      <h2 className="mb-2 font-bold">{t('home.suggestions')}</h2>
      {failed ? (
        <p className="py-4 text-center text-sm text-slate-400">
          {t('home.suggestionsError')}{' '}
          <button
            onClick={() => {
              setResult(null)
              setAttempt((n) => n + 1)
            }}
            className="font-medium text-brand-700 underline"
          >
            {t('home.retry')}
          </button>
        </p>
      ) : !list ? (
        <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-400">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-brand-500" />
          {t('home.suggestionsLoading')}
        </div>
      ) : (
        <ul className="space-y-2">
          {list.map((s) => (
            <li key={s.id}>
              <button
                onClick={() => open(s)}
                disabled={!!opening}
                className="w-full rounded-2xl border border-brand-100 bg-brand-50/60 px-4 py-3 text-left transition hover:border-brand-500 disabled:opacity-60"
              >
                <div className="font-semibold">{s.title}</div>
                <div className="mt-1 text-xs text-slate-500">
                  {opening === s.id ? (
                    <span className="inline-flex items-center gap-1.5 text-brand-700">
                      <span className="h-3 w-3 animate-spin rounded-full border-2 border-brand-100 border-t-brand-500" />
                      {t('home.opening')}
                    </span>
                  ) : (
                    <>
                      {toneLabel(s.tone as Session['tone'])} · {vocabLabel(s.vocabLevel as Session['vocabLevel'])}
                    </>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {openError && <p className="mt-2 text-center text-xs text-red-600">{openError}</p>}
    </section>
  )
}
