import { useState } from 'react'
import { useKeyStatus } from '../lib/apiKey'
import { deleteMyData, loginWithGoogle, logout, serverMode, useAccount } from '../lib/backend'
import { LEVELS, MODELS, type Settings } from '../lib/settings'
import { accentsFor, languageOptions, previewLine, resolveAccent } from '../lib/languages'
import { speak, speechStyle, TTS_ENGINES, VOICES } from '../lib/speech'
import { Button, Field, Select, TextInput } from './ui'

type Props = {
  settings: Settings
  onSave: (settings: Settings) => void
  /** 저장하지 않고 돌아가기 */
  onCancel?: () => void
  /** 돌아갈 곳 이름 (홈·대화) */
  backLabel?: string
}

export function SettingsPanel({ settings, onSave, onCancel, backLabel = '홈' }: Props) {
  const [draft, setDraft] = useState(settings)
  const set = (patch: Partial<Settings>) => setDraft({ ...draft, ...patch })
  const sameLanguage = draft.nativeLanguage === draft.targetLanguage
  // 입력이 멈추면 키가 통하는지 확인 (모델 목록 조회, 과금 없음)
  const keyStatus = useKeyStatus(serverMode ? '' : draft.apiKey, 600)
  const keyProblem = !serverMode && (keyStatus === 'missing' || keyStatus === 'invalid')
  const account = useAccount()
  const [authState, setAuthState] = useState<'idle' | 'busy' | 'error'>('idle')
  const login = async () => {
    setAuthState('busy')
    try {
      await loginWithGoogle()
      // 웹은 구글로 이동하고, 앱은 브라우저가 열린다. 돌아오면 계정 상태가 바뀐다
      setAuthState('idle')
    } catch {
      setAuthState('error')
    }
  }
  const signOut = async () => {
    if (!confirm('로그아웃할까요? 이 기기의 대화 기록은 그대로 남아요.')) return
    await logout()
  }
  const [deleting, setDeleting] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const removeServerData = async () => {
    if (!confirm('서버에 저장된 내 대화 내용과 사용 기록을 지울까요? 되돌릴 수 없어요.')) return
    setDeleting('busy')
    try {
      await deleteMyData()
      setDeleting('done')
    } catch {
      setDeleting('error')
    }
  }
  const [previewing, setPreviewing] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle')

  // 지금 고른 목소리·억양·속도로 미리듣기 (같은 조합은 캐시에서 바로 재생)
  const preview = async () => {
    setPreviewing('loading')
    try {
      await speak(draft, previewLine(draft.targetLanguage), speechStyle(draft), {
        onStart: () => setPreviewing('playing'),
      })
      setPreviewing('idle')
    } catch {
      setPreviewing('error')
    }
  }

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col gap-5 p-6">
      {onCancel && (
        <button onClick={onCancel} className="-ml-1 self-start text-sm font-medium text-slate-500 hover:text-slate-900">
          ‹ {backLabel}
        </button>
      )}
      <div>
        <h1 className="text-3xl font-bold tracking-tight">설정</h1>
        {!serverMode && (
          <p className="mt-2 text-sm text-slate-500">
            OpenAI API 키는 이 기기에만 저장되고, OpenAI 외의 어떤 서버로도 보내지 않습니다.
          </p>
        )}
      </div>

      {serverMode && (
        <div className="rounded-2xl border border-slate-200 p-4">
          <p className="text-sm font-semibold">계정</p>
          {account && !account.anonymous ? (
            <div className="mt-1 flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-slate-600">
                {account.name ? `${account.name} · ` : ''}
                {account.email}
              </span>
              <button onClick={signOut} className="shrink-0 font-medium text-slate-500 hover:text-slate-900">
                로그아웃
              </button>
            </div>
          ) : (
            <>
              <p className="mt-1 text-sm text-slate-500">
                로그인하면 지금까지의 사용 기록이 계정에 이어지고, 다른 기기에서도 같은 계정으로 쓸 수 있어요.
              </p>
              <button
                onClick={login}
                disabled={authState === 'busy' || !account}
                className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold transition hover:bg-slate-50 disabled:opacity-50"
              >
                <span aria-hidden className="text-base font-bold text-[#4285F4]">
                  G
                </span>
                {authState === 'busy' ? '구글로 이동 중…' : 'Google로 로그인'}
              </button>
              {authState === 'error' && (
                <p className="mt-2 text-xs text-red-600">로그인을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.</p>
              )}
            </>
          )}
        </div>
      )}

      {!serverMode && (
        <>
          <div
            className={`-mx-3 rounded-2xl px-3 py-3 transition ${keyProblem ? 'bg-amber-50 ring-2 ring-amber-400' : ''}`}
          >
            <Field
              label="OpenAI API 키"
              hint={
                <span
                  className={
                    keyProblem ? 'font-medium text-amber-700' : keyStatus === 'valid' ? 'text-emerald-600' : undefined
                  }
                >
                  {
                    {
                      missing: '키를 넣어야 대화를 시작할 수 있어요.',
                      checking: '키 확인 중…',
                      valid: '✓ 사용할 수 있는 키예요.',
                      invalid: '⚠ OpenAI가 이 키를 거절했어요. 키를 다시 확인해 주세요.',
                      unknown: '지금은 키를 확인할 수 없어요 (네트워크 확인).',
                    }[keyStatus]
                  }
                </span>
              }
            >
              <TextInput
                type="password"
                autoComplete="off"
                placeholder="sk-..."
                autoFocus={keyProblem}
                value={draft.apiKey}
                onChange={(e) => set({ apiKey: e.target.value.trim() })}
              />
            </Field>
          </div>

          <Field label="모델">
            <Select value={draft.model} options={MODELS} onChange={(model) => set({ model })} />
          </Field>
        </>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="내 언어" hint="번역·설명·피드백 언어">
          <Select
            value={draft.nativeLanguage}
            options={languageOptions(draft.nativeLanguage)}
            onChange={(nativeLanguage) => set({ nativeLanguage })}
          />
        </Field>
        <Field label="연습할 언어" hint={sameLanguage ? '내 언어와 다른 언어를 골라 주세요' : undefined}>
          <Select
            value={draft.targetLanguage}
            options={languageOptions(draft.targetLanguage)}
            // 언어가 바뀌면 억양도 그 언어의 기본값으로
            onChange={(targetLanguage) =>
              set({ targetLanguage, accent: resolveAccent(targetLanguage, draft.accent).id })
            }
          />
        </Field>
      </div>

      <Field label="내 실력" hint="세션의 톤·어휘 수준을 추천할 때 씁니다">
        <Select value={draft.level} options={LEVELS} onChange={(level) => set({ level })} />
      </Field>

      <Field
        label="음성"
        hint={
          draft.ttsEngine === 'device'
            ? '휴대폰에 설치된 음성으로 읽어요. 사투리 억양은 표준 발음으로 읽어요.'
            : 'OpenAI 음성은 2027년 1월 6일에 종료될 예정이에요.'
        }
      >
        <Select
          value={draft.ttsEngine}
          // 서버 모드에서는 사용자 OpenAI 키가 없으니 기기 음성만
          options={serverMode ? TTS_ENGINES.filter((e) => e.id === 'device') : TTS_ENGINES}
          onChange={(ttsEngine) => set({ ttsEngine })}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        {draft.ttsEngine === 'openai' && (
          <Field label="목소리">
            <Select value={draft.voice} options={VOICES} onChange={(voice) => set({ voice })} />
          </Field>
        )}
        <Field label="억양 (국적)">
          <Select
            value={resolveAccent(draft.targetLanguage, draft.accent).id}
            options={accentsFor(draft.targetLanguage)}
            onChange={(accent) => set({ accent })}
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 items-end gap-3">
        <Field label={`말하기 속도 ${draft.speechSpeed.toFixed(2)}x`}>
          <input
            type="range"
            min={0.5}
            max={1.5}
            step={0.05}
            value={draft.speechSpeed}
            onChange={(e) => set({ speechSpeed: Number(e.target.value) })}
            className="h-12 accent-brand-600"
          />
        </Field>
        <button
          onClick={preview}
          disabled={
            (draft.ttsEngine === 'openai' && !draft.apiKey) || previewing === 'loading' || previewing === 'playing'
          }
          className="h-12 rounded-xl border border-brand-100 bg-brand-50 text-sm font-semibold text-brand-700 transition hover:border-brand-500 disabled:opacity-50"
        >
          {{ idle: '🔊 미리듣기', loading: '⏳ 만드는 중…', playing: '🔊 재생 중…', error: '⚠️ 다시 시도' }[previewing]}
        </button>
      </div>

      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={draft.autoSpeak}
          onChange={(e) => set({ autoSpeak: e.target.checked })}
          className="h-4 w-4 accent-brand-600"
        />
        AI 답장 자동으로 읽어 주기
      </label>

      <label className="-mt-2 flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={draft.autoFeedback}
          onChange={(e) => set({ autoFeedback: e.target.checked })}
          className="h-4 w-4 accent-brand-600"
        />
        내 답에 자동으로 피드백 받기
      </label>

      {serverMode && (
        <div className="rounded-xl border border-slate-200 p-3 text-sm">
          <p className="text-slate-500">
            서비스 개선을 위해 대화 기록이 서버에 1달간 저장돼요. 음성은 이 기기에만 남아요.
          </p>
          <button
            onClick={removeServerData}
            disabled={deleting === 'busy' || deleting === 'done'}
            className="mt-2 font-semibold text-red-600 disabled:opacity-50"
          >
            {
              {
                idle: '서버에 저장된 내 기록 지우기',
                busy: '지우는 중…',
                done: '✓ 지웠어요',
                error: '⚠ 지우지 못했어요. 다시 시도',
              }[deleting]
            }
          </button>
        </div>
      )}

      <div className="flex gap-2">
        <Button
          disabled={!draft.nativeLanguage.trim() || !draft.targetLanguage.trim() || sameLanguage}
          onClick={() => onSave(draft)}
        >
          저장
        </Button>
      </div>
    </div>
  )
}
