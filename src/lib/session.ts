// 세션(대화 한 판) 설정: 상황, 대화 톤, 어휘 수준
// 화면 이름은 i18n의 tone.<id>, vocab.<id>, preset.<id>
import { t, type MessageKey } from '../i18n'

export const TONES = ['casual', 'friendly', 'polite', 'formal'] as const
export const VOCAB_LEVELS = ['basic', 'everyday', 'rich', 'native'] as const

export type Tone = (typeof TONES)[number]
export type VocabLevel = (typeof VOCAB_LEVELS)[number]

/** 대화 시작 전 브리핑에서 확정한 장면 */
export type Scene = {
  /** 사용자 언어로 쓴 상황 설명(산문) */
  description: string
  myRole: string
  partnerRole: string
  goal: string
}

export type Session = {
  situation: string
  tone: Tone
  vocabLevel: VocabLevel
  scene?: Scene
}

/** 상황 예시 (문구는 화면 언어로. AI에는 고른 문구가 그대로 상황으로 간다) */
export const SITUATION_PRESETS = ['cafe', 'intro', 'directions', 'hotel', 'meeting', 'weekend', 'chitchat'] as const

export function presetLabel(id: (typeof SITUATION_PRESETS)[number]) {
  return t(`preset.${id}` as MessageKey)
}

export function toneLabel(id: Tone) {
  return TONES.includes(id) ? t(`tone.${id}` as MessageKey) : id
}

export function vocabLabel(id: VocabLevel) {
  return VOCAB_LEVELS.includes(id) ? t(`vocab.${id}` as MessageKey) : id
}
