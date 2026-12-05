import { useState } from 'react'
import { presetLabel, SITUATION_PRESETS } from '../lib/session'
import { languageName, useT } from '../i18n'
import type { Settings } from '../lib/settings'

type Props = {
  settings: Settings
  initial?: string
  /** 상황을 정하면 브리핑으로. 톤·어휘는 브리핑에서 AI가 장면과 함께 고른다 */
  onNext: (situation: string) => void
  onBack: () => void
}

/** 새 대화: 연습할 상황만 고른다 */
export function NewSessionScreen({ settings, initial = '', onNext, onBack }: Props) {
  const [situation, setSituation] = useState(initial)
  const t = useT()
  const next = (text: string) => {
    const s = text.trim()
    if (s) onNext(s)
  }

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col bg-white shadow-sm">
      <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <h1 className="text-lg font-bold tracking-tight">{t('new.title')}</h1>
        <button onClick={onBack} className="text-sm text-slate-500 hover:text-slate-900">
          {t('common.back')}
        </button>
      </header>

      <main className="flex-1 space-y-4 overflow-y-auto px-5 py-6">
        <div>
          <h2 className="text-xl font-bold">{t('new.heading')}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {t('new.desc', { lang: languageName(settings.targetLanguage) })}
          </p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            next(situation)
          }}
        >
          <input
            autoFocus
            value={situation}
            onChange={(e) => setSituation(e.target.value)}
            placeholder={t('new.placeholder')}
            aria-label={t('new.inputLabel')}
            className="w-full rounded-2xl border border-slate-200 px-4 py-3.5 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
          />
        </form>
        <div className="flex flex-wrap gap-2">
          {SITUATION_PRESETS.map(presetLabel).map((p) => (
            <button
              key={p}
              onClick={() => next(p)}
              className="rounded-full border border-slate-200 px-3.5 py-2 text-sm text-slate-600 transition hover:border-brand-500 hover:text-brand-700"
            >
              {p}
            </button>
          ))}
        </div>
      </main>

      <footer className="border-t border-slate-100 px-4 py-3">
        <button
          onClick={() => next(situation)}
          disabled={!situation.trim()}
          className="w-full rounded-xl bg-brand-600 py-3 font-semibold text-white transition hover:bg-brand-700 disabled:opacity-40"
        >
          {t('new.next')}
        </button>
      </footer>
    </div>
  )
}
