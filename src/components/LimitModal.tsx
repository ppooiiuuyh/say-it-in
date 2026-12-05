import type { LimitInfo } from '../lib/backend'
import { resetText } from '../lib/backend'
import { useT } from '../i18n'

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
  const t = useT()
  const reroll = info.kind === 'reroll'
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
      onClick={onClose}
    >
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        {/* kind 'reroll': 할 말 후보 다시 뽑기 (무료는 차례마다 1번) */}
        <div className="text-4xl">{reroll ? '🔄' : '🌙'}</div>
        <h2 className="mt-3 text-xl font-bold">{reroll ? t('limit.rerollTitle') : t('limit.title')}</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {reroll
            ? t('limit.rerollBody', { count: info.limit ?? 1 })
            : t('limit.body', { count: info.limit ?? '', reset: resetText(info.resetAt) })}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{t('limit.pitch')}</p>
        <button
          onClick={onUpgrade}
          className="mt-5 w-full rounded-2xl bg-brand-600 py-3.5 font-semibold text-white transition hover:bg-brand-700"
        >
          {t('limit.upgrade')}
        </button>
        <button onClick={onClose} className="mt-2 w-full py-2 text-sm text-slate-500 hover:text-slate-900">
          {reroll ? t('limit.rerollLater') : t('limit.later')}
        </button>
      </div>
    </div>
  )
}
