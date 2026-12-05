import { useState } from 'react'
import { loginWithGoogle, serverMode, useAccount } from '../lib/backend'
import { planOf } from '../lib/plan'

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
  if (!serverMode) return null
  const guest = !account || account.anonymous
  const onName = () => {
    if (!guest) return onAccount()
    setBusy(true)
    loginWithGoogle()
      .catch(() => alert('로그인을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.'))
      .finally(() => setBusy(false))
  }
  const plan = planOf(account)
  const name = guest ? '게스트' : (account.name ?? account.email ?? '내 계정')
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <button
        onClick={onName}
        disabled={busy || !account}
        title={guest ? 'Google로 로그인' : '계정 설정'}
        className={`${compact ? 'max-w-[5rem]' : 'max-w-[8rem]'} truncate text-slate-600 hover:text-slate-900 disabled:opacity-50`}
      >
        {busy ? '이동 중…' : guest ? `${name} · 로그인` : name}
      </button>
      <button
        onClick={onUpgrade}
        title="플랜 보기"
        className={
          plan === 'pro'
            ? 'shrink-0 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white'
            : 'shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 hover:bg-amber-200'
        }
      >
        {plan === 'pro' ? '구독 중' : '무료 · 업그레이드'}
      </button>
    </span>
  )
}
