import { useEffect, useState, type MouseEvent } from 'react'
import { useExplain } from '../lib/explainContext'
import { cachedExplanation, explainPhrase, type Explanation } from '../lib/openai'
import type { Session } from '../lib/session'
import type { Settings } from '../lib/settings'
import { NoteButton } from './NoteButton'
import { useBack } from '../lib/back'
import { SpeakButton } from './SpeakButton'
import { useT } from '../i18n'

/** 📖 버튼: 누르면 옆 패널에 해설을 연다 (같은 문장을 다시 누르면 닫힘) */
export function Explain({ text }: { text: string }) {
  const { current, open } = useExplain()
  const active = current === text
  const t = useT()

  const onClick = (e: MouseEvent) => {
    e.stopPropagation()
    open(text)
  }

  return (
    <button
      onClick={onClick}
      title={active ? t('explain.close') : t('explain.open')}
      aria-label={t('explain.aria')}
      aria-pressed={active}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm transition hover:bg-black/5 ${
        active ? 'bg-brand-100 ring-1 ring-brand-500' : ''
      }`}
    >
      📖
    </button>
  )
}

type PanelProps = { settings: Settings; session: Session; text: string; onClose: () => void }

/** 해설 패널 본문. AI 말풍선 쪽인 왼쪽에 둔다. 넓은 화면에서는 채팅 왼쪽, 좁은 화면에서는 왼쪽에서 밀려 나온다 */
export function ExplainPanel({ settings, session, text, onClose }: PanelProps) {
  const t = useT()
  useBack(onClose)
  return (
    <>
      {/* 좁은 화면: 뒤 배경 누르면 닫힘 */}
      <div className="fixed inset-0 z-20 bg-slate-900/30 md:hidden" onClick={onClose} />
      <aside className="fixed inset-y-0 left-0 z-30 flex w-[88%] max-w-sm flex-col bg-white shadow-2xl md:static md:z-auto md:order-first md:w-96 md:max-w-none md:border-r md:border-slate-100 md:shadow-none">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-bold">{t('explain.title')}</h2>
          <button onClick={onClose} className="text-sm text-slate-500 hover:text-slate-900">
            {t('common.close')}
          </button>
        </div>
        <div className="flex items-start gap-1 border-b border-slate-100 bg-brand-50 px-5 py-3">
          <p className="flex-1 font-medium text-slate-800">{text}</p>
          <SpeakButton settings={settings} session={session} text={text} />
        </div>
        {/* key: 문장이 바뀌면 본문 상태를 새로 */}
        <ExplanationBody key={text} settings={settings} session={session} text={text} />
      </aside>
    </>
  )
}

function ExplanationBody({ settings, session, text }: Omit<PanelProps, 'onClose'>) {
  // 저장된 해설이 있으면 첫 렌더부터 바로 보여 준다
  const [data, setData] = useState<Explanation | null>(() => cachedExplanation(settings, text))
  const [error, setError] = useState('')
  const t = useT()

  useEffect(() => {
    if (data) return
    let cancelled = false
    explainPhrase(settings, session, text)
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      cancelled = true
    }
  }, [data, settings, session, text])

  return (
    <div className="flex-1 overflow-y-auto px-5 py-4 text-sm text-slate-700">
      {!data && !error && <div className="text-slate-400">{t('explain.loading')}</div>}
      {error && <div className="text-red-600">{error}</div>}
      {data && <ExplanationView data={data} text={text} language={settings.targetLanguage} />}
    </div>
  )
}

function ExplanationView({ data, text, language }: { data: Explanation; text: string; language: string }) {
  const t = useT()
  return (
    <div className="space-y-5">
      {/* 문장 전체 → 표현집 */}
      <section className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2">
        <p className="flex-1 text-slate-600">{data.translation ?? t('explain.savePhrase')}</p>
        <NoteButton kind="phrase" text={text} meaning={data.translation ?? ''} note={data.tip} language={language} />
      </section>
      {data.structure?.length > 0 && (
        <section>
          <h4 className="mb-2 text-xs font-semibold text-slate-500">{t('explain.structure')}</h4>
          <div className="flex flex-wrap gap-1.5">
            {data.structure.map((s, i) => (
              <div key={i} className="rounded-lg bg-brand-50 px-2 py-1">
                <div className="flex items-center gap-1">
                  <span className="font-medium text-brand-700">{s.part}</span>
                  <NoteButton compact kind="phrase" text={s.part} meaning={s.role} example={text} language={language} />
                </div>
                <div className="text-xs text-slate-500">{s.role}</div>
              </div>
            ))}
          </div>
        </section>
      )}
      {data.grammar?.length > 0 && (
        <section>
          <h4 className="mb-2 text-xs font-semibold text-slate-500">{t('explain.grammar')}</h4>
          <ul className="space-y-2">
            {data.grammar.map((g, i) => (
              <li key={i}>
                <div className="font-medium">{g.point}</div>
                <div className="text-slate-600">{g.explanation}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.vocabulary?.length > 0 && (
        <section>
          <h4 className="mb-2 text-xs font-semibold text-slate-500">{t('explain.vocab')}</h4>
          <ul className="space-y-2">
            {data.vocabulary.map((v, i) => (
              <li key={i} className="flex items-start gap-2">
                <div className="flex-1">
                  <span className="font-medium">{v.word}</span>
                  <span className="text-slate-600"> {v.meaning}</span>
                  {v.note && <div className="text-xs text-slate-500">{v.note}</div>}
                </div>
                <NoteButton
                  compact
                  kind="word"
                  text={v.word}
                  meaning={v.meaning}
                  note={v.note}
                  example={text}
                  language={language}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.tip && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">💡 {data.tip}</p>}
    </div>
  )
}
