import { useState } from 'react'
import { keyUsable, type KeyStatus } from '../lib/apiKey'
import { averageScore, deleteSession, listSessions, type SavedSession } from '../lib/history'
import { FREE_HISTORY_LIMIT, historyLimit, usePlan } from '../lib/plan'
import { AccountBadge } from './AccountBadge'

type Props = {
  /** 키가 없거나 거절되면 새 대화를 막고 설정을 강조한다 */
  keyStatus: KeyStatus
  onNewSession: () => void
  onResume: (saved: SavedSession) => void
  onOpenNotebook: () => void
  onOpenSettings: () => void
  /** 플랜(구독) 화면 */
  onOpenPlans: () => void
}

function relativeTime(ms: number) {
  const min = Math.round((Date.now() - ms) / 60000)
  if (min < 1) return '방금'
  if (min < 60) return `${min}분 전`
  const hours = Math.round(min / 60)
  if (hours < 24) return `${hours}시간 전`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days}일 전`
  return new Date(ms).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })
}

/** 홈: 노트·설정, 최근 대화 기록, 하단 새 대화 시작 */
export function HomeScreen({ keyStatus, onNewSession, onResume, onOpenNotebook, onOpenSettings, onOpenPlans }: Props) {
  // 홈을 열 때 한 번 읽는다 (채팅에서 돌아오면 화면이 새로 그려진다)
  const [sessions, setSessions] = useState(listSessions)
  const plan = usePlan()
  const all = sessions.filter((s) => s.messages.length > 0)
  // 무료는 최근 대화 몇 개만 보여 주고 이어 할 수 있다
  const recent = all.slice(0, historyLimit(plan))
  const hidden = all.length - recent.length

  const canStart = keyUsable(keyStatus)
  const needsKey = keyStatus === 'missing' || keyStatus === 'invalid'

  const remove = (s: SavedSession) => {
    if (!confirm(`"${s.session.situation}" 대화 기록을 지울까요? 되돌릴 수 없어요.`)) return
    deleteSession(s.id)
    setSessions(listSessions())
  }

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col bg-white shadow-sm">
      <header className="flex items-center justify-end gap-4 px-5 pt-4 pb-2 text-sm text-slate-500">
        <span className="mr-auto" />
        <AccountBadge onUpgrade={onOpenPlans} onAccount={onOpenSettings} />
        <button onClick={onOpenNotebook} className="hover:text-slate-900">
          노트
        </button>
        <button
          onClick={onOpenSettings}
          className={
            needsKey
              ? 'relative rounded-full bg-amber-100 px-3 font-semibold text-amber-800 ring-2 ring-amber-400 hover:bg-amber-200'
              : 'hover:text-slate-900'
          }
        >
          설정
          {needsKey && (
            <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
            </span>
          )}
        </button>
      </header>

      <main className="flex-1 overflow-y-auto px-5 py-3">
        {recent.length === 0 ? (
          <p className="py-16 text-center text-sm text-slate-400">아직 대화가 없어요.</p>
        ) : (
          <section>
            <h2 className="mb-2 font-bold">대화 기록</h2>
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
                          삭제
                        </button>
                      </div>
                      <div className="mt-1 flex items-baseline gap-2 text-sm text-slate-500">
                        <span className="min-w-0 flex-1 truncate">{last.content}</span>
                        <span className="shrink-0 text-xs text-slate-400">
                          {s.targetLanguage} · {relativeTime(s.updatedAt)}
                        </span>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
            {hidden > 0 && (
              <button
                onClick={onOpenPlans}
                className="mt-3 block w-full text-center text-xs text-slate-400 hover:text-brand-700"
              >
                무료 이용 중에는 최근 대화 {FREE_HISTORY_LIMIT}개까지만 볼 수 있어요. 이전 대화 {hidden}개는 구독하면
                다시 볼 수 있어요 ›
              </button>
            )}
          </section>
        )}
      </main>

      <footer className="space-y-2 border-t border-slate-100 px-4 py-3">
        {needsKey && (
          <p className="text-center text-sm text-amber-700">
            {keyStatus === 'missing'
              ? '설정에서 OpenAI API 키를 넣으면 대화를 시작할 수 있어요.'
              : 'API 키가 유효하지 않아요. 설정에서 키를 확인해 주세요.'}
          </p>
        )}
        <button
          onClick={onNewSession}
          disabled={!canStart}
          className="w-full rounded-2xl bg-brand-600 py-4 text-lg font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
        >
          {keyStatus === 'checking' ? 'API 키 확인 중…' : '+ 새 대화 시작'}
        </button>
      </footer>
    </div>
  )
}
