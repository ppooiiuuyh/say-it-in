// 사용자 설정(BYOK). 키는 이 브라우저의 localStorage에만 저장되고 OpenAI 외의 서버로 보내지 않는다.
import type { TtsEngine } from './speech'

export const MODELS = [
  { id: 'gpt-6-luna', label: '6-luna' },
  { id: 'gpt-6.1-terra', label: '6.1-terra' },
] as const

export const LEVELS = [
  { id: 'beginner', label: '초급' },
  { id: 'intermediate', label: '중급' },
  { id: 'advanced', label: '고급' },
] as const

export type Level = (typeof LEVELS)[number]['id']

export type Settings = {
  apiKey: string
  model: string
  /** 사용자 언어: 번역·설명·피드백에 쓰는 언어 */
  nativeLanguage: string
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
  /** AI 답장을 자동으로 읽어 줄지 */
  autoSpeak: boolean
}

const STORAGE_KEY = 'say-it-in:settings'

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  model: MODELS[0].id,
  nativeLanguage: '한국어',
  targetLanguage: 'English',
  level: 'beginner',
  ttsEngine: 'device',
  voice: 'marin',
  accent: 'american',
  speechSpeed: 1,
  autoSpeak: false,
  autoFeedback: true,
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const loaded = raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS
    // 목록에 없는 예전 모델값이면 기본값으로
    if (!MODELS.some((m) => m.id === loaded.model)) loaded.model = DEFAULT_SETTINGS.model
    return loaded
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: Settings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
}
