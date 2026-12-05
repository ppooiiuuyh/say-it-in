import { useEffect, useState } from 'react'
import { fetchLimits, loginWithGoogle, resetText, track, useAccount, type Limits } from '../lib/backend'
import { FREE_HISTORY_LIMIT, planOf, PRO_PRICE_LABEL } from '../lib/plan'

/** 플랜(구독) 화면. 결제는 아직 없고, 구독하려면 구글 로그인이 필요하다(게스트는 무료만) */
export function PlansScreen({ onBack, backLabel = '홈' }: { onBack: () => void; backLabel?: string }) {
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

  const subscribe = async () => {
    track('subscribe_click', { loggedIn: !!account && !account.anonymous })
    // 결제는 로그인한 계정에만 묶는다
    if (!account || account.anonymous) {
      setNotice('구독하려면 먼저 Google로 로그인해 주세요. 지금까지의 기록은 계정으로 그대로 이어져요.')
      return
    }
    // TODO(결제): Google Play 결제를 붙이고, 서버에서 구매를 검증해 subscriptions 행을 만든다
    setNotice('결제 기능은 준비 중이에요. 곧 열릴 거예요!')
  }

  const login = () =>
    loginWithGoogle().catch(() => setNotice('로그인을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.'))

  const rows: [string, string, string][] = [
    ['하루 메시지', freeMessages ? `${freeMessages}개` : '제한 있음', '무제한*'],
    ['대화 기록', `최근 ${FREE_HISTORY_LIMIT}개`, '전체'],
    ['후보 · 표현 · 설명', '✓', '✓'],
    ['스케치', sketch ? `대화당 ${sketch}회` : '✓', sketch ? `대화당 ${sketch}회` : '✓'],
    ['음성 듣기', '기기 음성', '기기 음성 (고품질 음성 예정)'],
  ]

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col gap-5 p-6">
      <button onClick={onBack} className="-ml-1 self-start text-sm font-medium text-slate-500 hover:text-slate-900">
        ‹ {backLabel}
      </button>
      <div>
        <h1 className="text-3xl font-bold tracking-tight">플랜</h1>
        <p className="mt-2 text-sm text-slate-500">
          {plan === 'pro'
            ? '구독 중이에요. 마음껏 연습하세요!'
            : limits
              ? `오늘 무료 메시지 ${limits.messagesUsed}/${limits.freeDailyMessages}개 사용 · ${resetText(limits.resetAt)}에 초기화`
              : '무료로 이용 중이에요.'}
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 text-sm">
        <div className="grid grid-cols-[1fr_auto_auto] bg-slate-50 font-semibold">
          <span className="px-3 py-2" />
          <span className="w-24 px-3 py-2 text-center">무료</span>
          <span className="w-28 bg-brand-50 px-3 py-2 text-center text-brand-700">구독</span>
        </div>
        {rows.map(([label, free, pro]) => (
          <div key={label} className="grid grid-cols-[1fr_auto_auto] border-t border-slate-100">
            <span className="px-3 py-2.5 text-slate-600">{label}</span>
            <span className="w-24 px-3 py-2.5 text-center">{free}</span>
            <span className="w-28 bg-brand-50/50 px-3 py-2.5 text-center font-medium">{pro}</span>
          </div>
        ))}
      </div>
      <p className="-mt-3 text-xs text-slate-400">
        * 정상적인 사용 범위에서 무제한이에요 (자동화·계정 공유 방지를 위한 상한이 있어요).
      </p>

      {plan !== 'pro' && (
        <div className="rounded-2xl border-2 border-brand-500 p-5">
          <div className="text-sm font-semibold text-brand-700">Say It In 구독</div>
          <div className="mt-1 text-2xl font-bold">{PRO_PRICE_LABEL}</div>
          <button
            onClick={subscribe}
            className="mt-4 w-full rounded-2xl bg-brand-600 py-3.5 font-semibold text-white transition hover:bg-brand-700"
          >
            구독하기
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
                  Google로 로그인
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
