import { useState } from 'react'
import { keyUsable, type KeyStatus } from '../lib/apiKey'
import { averageScore, deleteSession, listSessions, type SavedSession } from '../lib/history'
import { FREE_HISTORY_LIMIT, historyLimit, usePlan } from '../lib/plan'
import { AccountBadge } from './AccountBadge'
import { IconButton, NotebookIcon, SettingsIcon } from './icons'
import { languageName, relativeTime, useT } from '../i18n'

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

/** 홈: 노트·설정, 최근 대화 기록, 하단 새 대화 시작 */
export function HomeScreen({ keyStatus, onNewSession, onResume, onOpenNotebook, onOpenSettings, onOpenPlans }: Props) {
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

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col bg-white shadow-sm">
      <header className="flex items-center justify-end gap-1 px-4 pt-3 pb-1">
        <AccountBadge onUpgrade={onOpenPlans} onAccount={onOpenSettings} />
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
        {/* 오늘의 대화 제안: 서버가 매일 언어 조합·수준별로 미리 만들어 둘 예정 (TODO(제안): 생성기·API) */}
        <section>
          <h2 className="mb-2 font-bold">{t('home.suggestions')}</h2>
          <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-400">
            {t('home.suggestionsSoon')}
          </p>
        </section>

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
