import { useState } from 'react'
import { loginWithGoogle, serverMode, useAccount } from '../lib/backend'
import { planOf } from '../lib/plan'
import { useT } from '../i18n'

/**
 * 화면 우상단: 이름 + 구독 상태.
 * 이름: 게스트면 눌러서 구글 로그인(게스트 기록이 계정으로 이어짐), 로그인했으면 눌러서 설정(계정)으로.
 * 상태: 누르면 플랜(구독) 화면으로.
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
  const plan = planOf(account)
  const name = guest ? t('account.guestLogin') : (account.name ?? account.email ?? t('account.myAccount'))
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <button
        onClick={onName}
        disabled={busy || !account}
        title={guest ? t('common.loginGoogle') : t('account.settingsTitle')}
        className={`${compact ? 'max-w-[5rem]' : 'max-w-[8rem]'} truncate text-slate-600 hover:text-slate-900 disabled:opacity-50`}
      >
        {busy ? t('account.redirecting') : name}
      </button>
      <button
        onClick={onUpgrade}
        title={t('account.viewPlans')}
        className={
          plan === 'pro'
            ? 'shrink-0 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white'
            : 'shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 hover:bg-amber-200'
        }
      >
        {plan === 'pro' ? t('account.subscribed') : t('account.freeUpgrade')}
      </button>
    </span>
  )
}
