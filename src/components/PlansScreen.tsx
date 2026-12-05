import { useEffect, useState } from 'react'
import { fetchLimits, loginWithGoogle, resetText, track, useAccount, type Limits } from '../lib/backend'
import { FREE_HISTORY_LIMIT, planOf } from '../lib/plan'
import { useT } from '../i18n'

/** 플랜(구독) 화면. 결제는 아직 없고, 구독하려면 구글 로그인이 필요하다(게스트는 무료만) */
export function PlansScreen({ onBack, backLabel }: { onBack: () => void; backLabel?: string }) {
  const t = useT()
  const account = useAccount()
  const plan = planOf(account)
  const [limits, setLimits] = useState<Limits | null>(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    track('plans_view')
    fetchLimits()
      .then(setLimits)
      .catch(() => {})
  }, [])

  const freeMessages = limits?.freeDailyMessages
  const sketch = limits?.sketchPerChat
  const sketchPro = limits?.sketchPerChatPro

  const subscribe = async () => {
    track('subscribe_click', { loggedIn: !!account && !account.anonymous })
    // 결제는 로그인한 계정에만 묶는다
    if (!account || account.anonymous) {
      setNotice(t('plans.needLogin'))
      return
    }
    // TODO(결제): Google Play 결제를 붙이고, 서버에서 구매를 검증해 subscriptions 행을 만든다
    setNotice(t('plans.comingSoon'))
  }

  const login = () => loginWithGoogle().catch(() => setNotice(t('common.loginFailed')))

  const rows: [string, string, string][] = [
    [
      t('plans.rowMessages'),
      freeMessages ? t('plans.count', { count: freeMessages }) : t('plans.limited'),
      t('plans.unlimited'),
    ],
    [t('plans.rowHistory'), t('plans.recentN', { count: FREE_HISTORY_LIMIT }), t('plans.all')],
    [t('plans.rowTools'), '✓', '✓'],
    [
      t('plans.rowSketch'),
      sketch ? t('plans.perChat', { count: sketch }) : '✓',
      sketchPro ? t('plans.perChat', { count: sketchPro }) : '✓',
    ],
    [t('plans.rowVoice'), t('plans.deviceVoice'), t('plans.hdVoice')],
  ]

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col gap-5 p-6">
      <button onClick={onBack} className="-ml-1 self-start text-sm font-medium text-slate-500 hover:text-slate-900">
        ‹ {backLabel ?? t('common.home')}
      </button>
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t('plans.title')}</h1>
        <p className="mt-2 text-sm text-slate-500">
          {plan === 'pro'
            ? t('plans.subscribedNote')
            : limits
              ? t('plans.usage', {
                  used: limits.messagesUsed,
                  limit: limits.freeDailyMessages,
                  reset: resetText(limits.resetAt),
                })
              : t('plans.freeNote')}
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 text-sm">
        <div className="grid grid-cols-[1fr_auto_auto] bg-slate-50 font-semibold">
          <span className="px-3 py-2" />
          <span className="w-24 px-3 py-2 text-center">{t('plans.colFree')}</span>
          <span className="w-28 bg-brand-50 px-3 py-2 text-center text-brand-700">{t('plans.colPro')}</span>
        </div>
        {rows.map(([label, free, pro]) => (
          <div key={label} className="grid grid-cols-[1fr_auto_auto] border-t border-slate-100">
            <span className="px-3 py-2.5 text-slate-600">{label}</span>
            <span className="w-24 px-3 py-2.5 text-center">{free}</span>
            <span className="w-28 bg-brand-50/50 px-3 py-2.5 text-center font-medium">{pro}</span>
          </div>
        ))}
      </div>
      <p className="-mt-3 text-xs text-slate-400">{t('plans.fairUse')}</p>

      {plan !== 'pro' && (
        <div className="rounded-2xl border-2 border-brand-500 p-5">
          <div className="text-sm font-semibold text-brand-700">{t('plans.productName')}</div>
          <div className="mt-1 text-2xl font-bold">{t('plans.price')}</div>
          <button
            onClick={subscribe}
            className="mt-4 w-full rounded-2xl bg-brand-600 py-3.5 font-semibold text-white transition hover:bg-brand-700"
          >
            {t('plans.subscribe')}
          </button>
          {notice && (
            <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
              {notice}
              {(!account || account.anonymous) && (
                <button
                  onClick={login}
                  className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white font-semibold hover:bg-slate-50"
                >
                  <span aria-hidden className="font-bold text-[#4285F4]">
                    G
                  </span>
                  {t('common.loginGoogle')}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
