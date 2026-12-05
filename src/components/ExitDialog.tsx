import { useT } from '../i18n'
import { useBack } from '../lib/back'

/** 홈에서 뒤로가기를 두 번 누르면: 앱을 끌지 묻는다. 대화는 저장돼 있어 다음에 이어 할 수 있다 */
export function ExitDialog({ onExit, onStay }: { onExit: () => void; onStay: () => void }) {
  const t = useT()
  // 여기서 한 번 더 뒤로가기 = 계속하기
  useBack(onStay)
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
      onClick={onStay}
    >
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold">{t('exit.title')}</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{t('exit.body')}</p>
        <div className="mt-5 flex gap-2">
          <button onClick={onStay} className="flex-1 rounded-2xl bg-slate-100 py-3 font-semibold hover:bg-slate-200">
            {t('exit.stay')}
          </button>
          <button
            onClick={onExit}
            className="flex-1 rounded-2xl bg-brand-600 py-3 font-semibold text-white hover:bg-brand-700"
          >
            {t('exit.exit')}
          </button>
        </div>
      </div>
    </div>
  )
}
