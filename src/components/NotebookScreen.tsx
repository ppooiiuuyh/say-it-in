import { useState } from 'react'
import { NOTE_KINDS, removeNote, useNotebook, type NoteKind } from '../lib/notebook'
import type { Settings } from '../lib/settings'
import { SpeakButton } from './SpeakButton'
import { languageName, useT } from '../i18n'

type Props = {
  settings: Settings
  onBack: () => void
  /** 돌아갈 곳 이름 (홈·대화) */
  backLabel: string
}

/** 용어집·표현집. 지금 연습 중인 언어의 항목만 보여 준다 */
export function NotebookScreen({ settings, onBack, backLabel }: Props) {
  const all = useNotebook()
  const t = useT()
  const [kind, setKind] = useState<NoteKind>('word')
  const [query, setQuery] = useState('')

  const inLanguage = all.filter((e) => e.language === settings.targetLanguage)
  const q = query.trim().toLowerCase()
  const items = inLanguage
    .filter((e) => e.kind === kind)
    .filter((e) => !q || e.text.toLowerCase().includes(q) || e.meaning.toLowerCase().includes(q))

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col bg-white shadow-sm">
      <header className="border-b border-slate-100 px-5 pt-4">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="-ml-1 text-sm font-medium text-slate-500 hover:text-slate-900">
            ‹ {backLabel}
          </button>
          <h1 className="text-lg font-bold tracking-tight">
            {t('notebook.title', { lang: languageName(settings.targetLanguage) })}
          </h1>
        </div>
        <nav className="mt-3 flex gap-1">
          {NOTE_KINDS.map((k) => {
            const count = inLanguage.filter((e) => e.kind === k.id).length
            return (
              <button
                key={k.id}
                onClick={() => setKind(k.id)}
                className={`border-b-2 px-3 pb-2 text-sm font-semibold transition ${
                  kind === k.id ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-400'
                }`}
              >
                {k.icon} {t(`noteKind.${k.id}`)} <span className="font-normal">{count}</span>
              </button>
            )
          })}
        </nav>
      </header>

      <div className="border-b border-slate-100 px-5 py-2">
        <input
          value={query}
          placeholder={t('notebook.search')}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full rounded-lg bg-slate-50 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-100"
        />
      </div>

      <main className="flex-1 overflow-y-auto px-5 py-3">
        {items.length === 0 ? (
          <p className="py-16 text-center text-sm leading-relaxed text-slate-400">
            {q ? (
              t('notebook.noResults')
            ) : (
              <>
                {t('notebook.empty')}
                <br />
                {t('notebook.emptyHint')}
              </>
            )}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((e) => (
              <li key={e.id} className="flex items-start gap-2 py-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{e.text}</div>
                  {e.meaning && <div className="text-sm text-slate-600">{e.meaning}</div>}
                  {e.note && <div className="mt-0.5 text-xs text-slate-500">{e.note}</div>}
                  {e.example && e.example !== e.text && (
                    <div className="mt-1 border-l-2 border-slate-200 pl-2 text-xs text-slate-500 italic">
                      {e.example}
                    </div>
                  )}
                </div>
                <SpeakButton settings={settings} text={e.text} />
                <button
                  onClick={() => removeNote(e.id)}
                  className="h-7 shrink-0 px-1 text-xs text-slate-400 hover:text-red-600"
                >
                  {t('common.delete')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  )
}
