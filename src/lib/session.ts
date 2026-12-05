// 세션(대화 한 판) 설정: 상황, 대화 톤, 어휘 수준

export const TONES = [
  { id: 'casual', label: '편한 반말 · 친구' },
  { id: 'friendly', label: '친근한' },
  { id: 'polite', label: '정중한' },
  { id: 'formal', label: '격식 · 비즈니스' },
] as const

export const VOCAB_LEVELS = [
  { id: 'basic', label: '기초 (쉬운 단어 위주)' },
  { id: 'everyday', label: '일상 (자주 쓰는 표현)' },
  { id: 'rich', label: '풍부 (관용구·구동사 포함)' },
  { id: 'native', label: '원어민 (속어·뉘앙스까지)' },
] as const

export type Tone = (typeof TONES)[number]['id']
export type VocabLevel = (typeof VOCAB_LEVELS)[number]['id']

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

export const SITUATION_PRESETS = [
  '카페에서 주문하기',
  '처음 만난 사람과 자기소개',
  '여행 중 길 묻기',
  '호텔 체크인',
  '회사 회의에서 의견 말하기',
  '친구와 주말 계획 세우기',
]

export function toneLabel(id: Tone) {
  return TONES.find((t) => t.id === id)?.label ?? id
}

export function vocabLabel(id: VocabLevel) {
  return VOCAB_LEVELS.find((v) => v.id === id)?.label ?? id
}
