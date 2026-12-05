// 사용자 설정(BYOK). 키는 이 브라우저의 localStorage에만 저장되고 OpenAI 외의 서버로 보내지 않는다.
import { systemLanguage } from '../i18n'
import type { TtsEngine } from './speech'

export const MODELS = [
  { id: 'gpt-6-luna', label: '6-luna' },
  { id: 'gpt-6.1-terra', label: '6.1-terra' },
] as const

/** 화면 이름은 i18n의 level.<id> */
export const LEVELS = ['beginner', 'intermediate', 'advanced'] as const

export type Level = (typeof LEVELS)[number]

export type Settings = {
  apiKey: string
  model: string
  /** 사용자 언어: 앱 화면·번역·설명·피드백에 쓰는 언어. 처음에는 기기 언어 */
  nativeLanguage: string
  /** 사용자가 설정에서 "내 언어"를 직접 골랐는지. 안 골랐으면 계속 기기 언어를 따른다 */
  nativeLanguagePinned?: boolean
  /** 연습할 언어 */
  targetLanguage: string
  /** 연습 언어 실력(자기 평가) */
  level: Level
  /** 음성 엔진: 기기 내장(무료) 또는 OpenAI */
  ttsEngine: TtsEngine
  /** 음성 듣기 목소리 (OpenAI 엔진만) */
  voice: string
  /** 억양(국적) — speech.ts의 ACCENTS id */
  accent: string
  /** 음성 속도 (0.25~4, 1이 보통) */
  speechSpeed: number
  /** 내 답을 보낼 때마다 자동으로 피드백 받을지 */
  autoFeedback: boolean
}

const STORAGE_KEY = 'say-it-in:settings'

/** 연습 언어 기본값: 영어. 내 언어가 영어면 스페인어 */
export function defaultTargetFor(nativeLanguage: string) {
  return nativeLanguage === 'English' ? 'Español' : 'English'
}

const detected = systemLanguage()

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  model: MODELS[0].id,
  nativeLanguage: detected,
  targetLanguage: defaultTargetFor(detected),
  level: 'beginner',
  ttsEngine: 'device',
  voice: 'marin',
  accent: 'american',
  speechSpeed: 1,
  autoFeedback: true,
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const loaded: Settings = { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) }
    // 없앤 설정(자동 읽기)은 버린다
    delete (loaded as Partial<Settings> & { autoSpeak?: boolean }).autoSpeak
    // 목록에 없는 예전 모델값이면 기본값으로
    if (!MODELS.some((m) => m.id === loaded.model)) loaded.model = DEFAULT_SETTINGS.model
    // 내 언어를 직접 고른 적이 없으면 기기 언어를 따른다 (기기 언어를 바꾸면 앱도 바뀜)
    if (!loaded.nativeLanguagePinned) loaded.nativeLanguage = detected
    if (loaded.targetLanguage === loaded.nativeLanguage) loaded.targetLanguage = defaultTargetFor(loaded.nativeLanguage)
    return loaded
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: Settings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
}
