import { useState } from 'react'
import type { Settings } from '../lib/settings'

type Props = {
  settings: Settings
  onSave: (settings: Settings) => void
  onCancel?: () => void
}

export function SettingsPanel({ settings, onSave, onCancel }: Props) {
  const [draft, setDraft] = useState(settings)

  return (
    <div className="mx-auto flex h-full max-w-md flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Say It In</h1>
        <p className="mt-2 text-sm text-slate-500">
          OpenAI API 키는 이 기기에만 저장되고, OpenAI 외의 어떤 서버로도 보내지 않습니다.
        </p>
      </div>

      <label className="flex flex-col gap-1.5 text-sm font-medium">
        OpenAI API 키
        <input
          type="password"
          autoComplete="off"
          placeholder="sk-..."
          value={draft.apiKey}
          onChange={(e) => setDraft({ ...draft, apiKey: e.target.value.trim() })}
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
        />
      </label>

      <label className="flex flex-col gap-1.5 text-sm font-medium">
        연습할 언어
        <input
          value={draft.targetLanguage}
          onChange={(e) => setDraft({ ...draft, targetLanguage: e.target.value })}
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
        />
      </label>

      <label className="flex flex-col gap-1.5 text-sm font-medium">
        모델
        <input
          value={draft.model}
          onChange={(e) => setDraft({ ...draft, model: e.target.value.trim() })}
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
        />
      </label>

      <div className="flex gap-2">
        {onCancel && (
          <button onClick={onCancel} className="flex-1 rounded-xl bg-slate-200 py-3 font-semibold">
            취소
          </button>
        )}
        <button
          disabled={!draft.apiKey}
          onClick={() => onSave(draft)}
          className="flex-1 rounded-xl bg-brand-600 py-3 font-semibold text-white transition hover:bg-brand-700 disabled:opacity-40"
        >
          시작하기
        </button>
      </div>
    </div>
  )
}
