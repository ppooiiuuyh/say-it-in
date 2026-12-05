import type { LimitInfo } from '../lib/backend'
import { resetText } from '../lib/backend'

/** 무료 한도를 다 썼을 때 띄우는 안내 창 */
export function LimitModal({
  info,
  onUpgrade,
  onClose,
}: {
  info: LimitInfo
  onUpgrade: () => void
  onClose: () => void
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
      onClick={onClose}
    >
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="text-4xl">🌙</div>
        <h2 className="mt-3 text-xl font-bold">오늘 무료 대화를 다 썼어요</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          무료로는 하루에 메시지 {info.limit ?? ''}개까지 보낼 수 있어요. {resetText(info.resetAt)}에 다시 채워져요.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          구독하면 횟수 걱정 없이 계속 연습하고, 지난 대화도 모두 다시 볼 수 있어요.
        </p>
        <button
          onClick={onUpgrade}
          className="mt-5 w-full rounded-2xl bg-brand-600 py-3.5 font-semibold text-white transition hover:bg-brand-700"
        >
          구독 알아보기
        </button>
        <button onClick={onClose} className="mt-2 w-full py-2 text-sm text-slate-500 hover:text-slate-900">
          내일 다시 할게요
        </button>
      </div>
    </div>
  )
}
