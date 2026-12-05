// 개발자 버전(VITE_DEV_TOOLS=1로 빌드한 APK)에만 보이는 요금제 바꾸기. 출시 빌드에는 들어가지 않는다.
// 서버도 개발자 명단(dev_testers)에 있는 계정만 바꿔 준다. 화면 글은 개발자용이라 번역하지 않는다.
import { useEffect, useState } from 'react'
import { devStatus, setDevPlan } from '../lib/backend'

type DevPlan = 'free' | 'pro' | 'real'
const LABELS: Record<DevPlan, string> = { free: '무료', pro: '유료', real: '실제 구독' }

export function DevPlanPanel() {
  const [status, setStatus] = useState<Awaited<ReturnType<typeof devStatus>> | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    devStatus()
      .then((s) => {
        setStatus(s)
        // 명단 등록할 때 쓰라고 로그에도 남긴다 (adb logcat)
        console.info('[dev] user id', s.userId)
      })
      .catch(() => setError('상태를 불러오지 못했어요'))
  }, [])

  const choose = async (plan: DevPlan) => {
    setBusy(true)
    setError('')
    try {
      await setDevPlan(plan)
      setStatus((s) => s && { ...s, plan })
    } catch {
      setError('바꾸지 못했어요 (개발자 명단에 없는 계정일 수 있어요)')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border border-dashed border-amber-400 bg-amber-50/50 p-4">
      <p className="text-sm font-semibold text-amber-800">개발자 도구 · 요금제 테스트</p>
      {status && !status.registered ? (
        <p className="mt-1 text-xs text-amber-800">개발자 명단에 없는 계정이에요. 아래 id를 등록해야 바꿀 수 있어요.</p>
      ) : (
        <div className="mt-2 flex gap-1.5">
          {(Object.keys(LABELS) as DevPlan[]).map((p) => (
            <button
              key={p}
              disabled={busy || !status}
              onClick={() => choose(p)}
              className={`flex-1 rounded-xl border px-2 py-2 text-sm font-medium transition disabled:opacity-50 ${
                status?.plan === p
                  ? 'border-amber-600 bg-amber-600 text-white'
                  : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100'
              }`}
            >
              {LABELS[p]}
            </button>
          ))}
        </div>
      )}
      {status && <p className="mt-2 font-mono text-[11px] break-all text-amber-700 select-all">{status.userId}</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}
