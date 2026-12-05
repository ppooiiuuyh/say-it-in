import { useState } from 'react'
import { useKeyStatus } from '../lib/apiKey'
import { deleteMyData, devTools, loginWithGoogle, logout, serverMode, useAccount } from '../lib/backend'
import { DevPlanPanel } from './DevPlanPanel'
import { LEVELS, MODELS, type Settings } from '../lib/settings'
import { accentOptions, languageOptions, previewLine, resolveAccent } from '../lib/languages'
import { speak, speechStyle, TTS_ENGINES, VOICES } from '../lib/speech'
import { Button, Field, Select, TextInput } from './ui'
import { localeOf, useT } from '../i18n'
import { usePlan } from '../lib/plan'

type Props = {
  settings: Settings
  onSave: (settings: Settings) => void
  /** 저장하지 않고 돌아가기 */
  onCancel?: () => void
  /** 돌아갈 곳 (홈·대화). 이름은 이 화면의 언어로 보여 준다 */
  backTo?: 'home' | 'chat'
}

export function SettingsPanel({ settings, onSave, onCancel, backTo = 'home' }: Props) {
  const [draft, setDraft] = useState(settings)
  // "내 언어"를 고르면 저장 전에도 이 화면부터 그 언어로 보여 준다
  const locale = localeOf(draft.nativeLanguage)
  const t = useT(locale)
  // 구독자는 고품질 음성 (서버 경유 OpenAI)
  const hdVoice = usePlan() === 'pro'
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
    if (!confirm(t('settings.logoutConfirm'))) return
    await logout()
  }
  const [deleting, setDeleting] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const removeServerData = async () => {
    if (!confirm(t('settings.deleteConfirm'))) return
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
          ‹ {t(backTo === 'chat' ? 'common.chat' : 'common.home')}
        </button>
      )}
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t('settings.title')}</h1>
        {!serverMode && <p className="mt-2 text-sm text-slate-500">{t('settings.byokNote')}</p>}
      </div>

      {serverMode && (
        <div className="rounded-2xl border border-slate-200 p-4">
          <p className="text-sm font-semibold">{t('settings.account')}</p>
          {account && !account.anonymous ? (
            <div className="mt-1 flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-slate-600">
                {account.name ? `${account.name} · ` : ''}
                {account.email}
              </span>
              <button onClick={signOut} className="shrink-0 font-medium text-slate-500 hover:text-slate-900">
                {t('settings.logout')}
              </button>
            </div>
          ) : (
            <>
              <p className="mt-1 text-sm text-slate-500">{t('settings.loginPitch')}</p>
              <button
                onClick={login}
                disabled={authState === 'busy' || !account}
                className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold transition hover:bg-slate-50 disabled:opacity-50"
              >
                <span aria-hidden className="text-base font-bold text-[#4285F4]">
                  G
                </span>
                {authState === 'busy' ? t('settings.redirectingGoogle') : t('common.loginGoogle')}
              </button>
              {authState === 'error' && <p className="mt-2 text-xs text-red-600">{t('common.loginFailed')}</p>}
            </>
          )}
        </div>
      )}

      {serverMode && devTools && <DevPlanPanel />}

      {!serverMode && (
        <>
          <div
            className={`-mx-3 rounded-2xl px-3 py-3 transition ${keyProblem ? 'bg-amber-50 ring-2 ring-amber-400' : ''}`}
          >
            <Field
              label={t('settings.apiKey')}
              hint={
                <span
                  className={
                    keyProblem ? 'font-medium text-amber-700' : keyStatus === 'valid' ? 'text-emerald-600' : undefined
                  }
                >
                  {t(`key.${keyStatus}`)}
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

          <Field label={t('settings.model')}>
            <Select value={draft.model} options={MODELS} onChange={(model) => set({ model })} />
          </Field>
        </>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label={t('settings.myLanguage')} hint={t('settings.myLanguageHint')}>
          <Select
            value={draft.nativeLanguage}
            options={languageOptions(draft.nativeLanguage, locale)}
            // 직접 고른 언어는 기기 언어가 바뀌어도 유지한다
            onChange={(nativeLanguage) => set({ nativeLanguage, nativeLanguagePinned: true })}
          />
        </Field>
        <Field label={t('settings.targetLanguage')} hint={sameLanguage ? t('settings.sameLanguage') : undefined}>
          <Select
            value={draft.targetLanguage}
            options={languageOptions(draft.targetLanguage, locale)}
            // 언어가 바뀌면 억양도 그 언어의 기본값으로
            onChange={(targetLanguage) =>
              set({ targetLanguage, accent: resolveAccent(targetLanguage, draft.accent).id })
            }
          />
        </Field>
      </div>

      <Field label={t('settings.level')} hint={t('settings.levelHint')}>
        <Select
          value={draft.level}
          options={LEVELS.map((id) => ({ id, label: t(`level.${id}`) }))}
          onChange={(level) => set({ level })}
        />
      </Field>

      {serverMode ? (
        // 서버 모드: 고를 것 없이 구독자는 고품질 음성, 무료는 기기 음성
        <div className="flex flex-col gap-1.5 text-sm font-medium">
          {t('settings.voice')}
          <span className="text-xs font-normal text-slate-500">
            {hdVoice ? t('settings.hdVoiceHint') : t('settings.freeVoiceHint')}
          </span>
        </div>
      ) : (
        <Field
          label={t('settings.voice')}
          hint={draft.ttsEngine === 'device' ? t('settings.deviceVoiceHint') : t('settings.openaiVoiceHint')}
        >
          <Select
            value={draft.ttsEngine}
            options={TTS_ENGINES.map((id) => ({ id, label: t(`tts.${id}`) }))}
            onChange={(ttsEngine) => set({ ttsEngine })}
          />
        </Field>
      )}

      <div className="grid grid-cols-2 gap-3">
        {((serverMode && hdVoice) || (!serverMode && draft.ttsEngine === 'openai')) && (
          <Field label={t('settings.voiceTimbre')}>
            <Select
              value={draft.voice}
              options={VOICES.map((v) => ({
                id: v.id,
                label: `${v.name} · ${t(`voice.${v.gender}`)} · ${t(`voice.${v.style}`)}`,
              }))}
              onChange={(voice) => set({ voice })}
            />
          </Field>
        )}
        <Field label={t('settings.accent')}>
          <Select
            value={resolveAccent(draft.targetLanguage, draft.accent).id}
            options={accentOptions(draft.targetLanguage, locale)}
            onChange={(accent) => set({ accent })}
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 items-end gap-3">
        <Field label={t('settings.speed', { speed: draft.speechSpeed.toFixed(2) })}>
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
            (!serverMode && draft.ttsEngine === 'openai' && !draft.apiKey) ||
            previewing === 'loading' ||
            previewing === 'playing'
          }
          className="h-12 rounded-xl border border-brand-100 bg-brand-50 text-sm font-semibold text-brand-700 transition hover:border-brand-500 disabled:opacity-50"
        >
          {t(`preview.${previewing}`)}
        </button>
      </div>

      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={draft.autoFeedback}
          onChange={(e) => set({ autoFeedback: e.target.checked })}
          className="h-4 w-4 accent-brand-600"
        />
        {t('settings.autoFeedback')}
      </label>

      {serverMode && (
        <div className="rounded-xl border border-slate-200 p-3 text-sm">
          <p className="text-slate-500">{t('settings.retention')}</p>
          <button
            onClick={removeServerData}
            disabled={deleting === 'busy' || deleting === 'done'}
            className="mt-2 font-semibold text-red-600 disabled:opacity-50"
          >
            {t(`deleteData.${deleting}`)}
          </button>
        </div>
      )}

      <div className="flex gap-2">
        <Button
          disabled={!draft.nativeLanguage.trim() || !draft.targetLanguage.trim() || sameLanguage}
          onClick={() => onSave(draft)}
        >
          {t('settings.save')}
        </Button>
      </div>
    </div>
  )
}
