import { useState } from 'react'
import { loginWithGoogle, serverMode, useAccount } from '../lib/backend'
import { planOf } from '../lib/plan'
import { useT } from '../i18n'
import { ArrowUpIcon, UserIcon } from './icons'

/**
 * 화면 우상단 계정 칩: [아바타 이름 · 플랜].
 * 아바타·이름: 게스트면 눌러서 구글 로그인(게스트 기록이 계정으로 이어짐), 로그인했으면 설정(계정)으로.
 * 플랜: 누르면 플랜(구독) 화면으로. 무료면 작은 ↑로 업그레이드할 수 있다는 것만 보여 준다.
 * compact(대화 화면): 이름을 빼고 아바타와 플랜만.
 */
export function AccountBadge({
  onUpgrade,
  onAccount,
  compact = false,
}: {
  onUpgrade: () => void
  onAccount: () => void
  compact?: boolean
}) {
  const account = useAccount()
  const [busy, setBusy] = useState(false)
  const [photoFailed, setPhotoFailed] = useState(false)
  const t = useT()
  if (!serverMode) return null
  const guest = !account || account.anonymous
  const onName = () => {
    if (!guest) return onAccount()
    setBusy(true)
    loginWithGoogle()
      .catch(() => alert(t('common.loginFailed')))
      .finally(() => setBusy(false))
  }
  const pro = planOf(account) === 'pro'
  const name = guest ? t('account.guest') : (account.name ?? account.email ?? t('account.myAccount'))
  const photo = !guest && !photoFailed ? account.avatarUrl : null
  const nameTitle = guest ? t('common.loginGoogle') : t('account.settingsTitle')

  return (
    <span className="flex min-w-0 items-center rounded-full bg-slate-100 p-0.5 text-sm">
      <button
        onClick={onName}
        disabled={busy || !account}
        title={nameTitle}
        aria-label={compact ? `${name} · ${nameTitle}` : undefined}
        className="flex min-w-0 items-center gap-1.5 rounded-full py-0.5 pr-1.5 pl-0.5 text-slate-700 transition hover:bg-white disabled:opacity-50"
      >
        {photo ? (
          <img
            src={photo}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setPhotoFailed(true)}
            className="h-6 w-6 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-slate-400">
            <UserIcon width={16} height={16} />
          </span>
        )}
        {!compact && <span className="max-w-[7rem] truncate">{busy ? t('account.redirecting') : name}</span>}
      </button>
      <button
        onClick={onUpgrade}
        title={t('account.viewPlans')}
        className={`flex shrink-0 items-center gap-0.5 rounded-full px-2 py-1 text-xs font-semibold transition ${
          pro ? 'bg-brand-600 text-white' : 'text-amber-700 hover:bg-amber-100'
        }`}
      >
        {pro ? t('account.subscribed') : t('account.free')}
        {!pro && <ArrowUpIcon width={12} height={12} />}
      </button>
    </span>
  )
}
