// 지원 언어 목록. id는 프롬프트에 그대로 들어가는 언어 이름이라 바꾸면 기존 설정과 어긋난다.

export type AccentOption = { id: string; label: string; instruction: string }

export type LanguageInfo = {
  id: string
  label: string
  /** 이 언어로 쓴 글인지 감지할 문자 범위 (라틴 문자 언어는 없음) */
  script?: RegExp
  /** 들을 억양(국적·지역). 첫 번째가 기본값 */
  accents: AccentOption[]
  /** 목소리 미리듣기 문장 */
  preview: string
}

export const LANGUAGES: LanguageInfo[] = [
  {
    id: '한국어',
    label: '한국어',
    script: /[가-힣]/,
    accents: [
      { id: 'ko-seoul', label: '🇰🇷 표준어 (서울)', instruction: 'a standard Seoul Korean accent' },
      { id: 'ko-gyeongsang', label: '🇰🇷 경상도', instruction: 'a Gyeongsang (Busan) dialect accent' },
    ],
    preview: '안녕하세요! 만나서 반가워요. 같이 대화 연습해 볼까요?',
  },
  {
    id: 'English',
    label: 'English (영어)',
    accents: [
      { id: 'american', label: '🇺🇸 미국', instruction: 'a General American English accent' },
      { id: 'british', label: '🇬🇧 영국', instruction: 'a British (Southern English, RP) accent' },
      { id: 'australian', label: '🇦🇺 호주', instruction: 'an Australian English accent' },
      { id: 'canadian', label: '🇨🇦 캐나다', instruction: 'a Canadian English accent' },
      { id: 'irish', label: '🇮🇪 아일랜드', instruction: 'an Irish English accent' },
      { id: 'indian', label: '🇮🇳 인도', instruction: 'an Indian English accent' },
    ],
    preview: 'Hi there! Nice to meet you. Shall we practice a little conversation together?',
  },
  {
    id: '日本語',
    label: '日本語 (일본어)',
    script: /[぀-ヿ]/,
    accents: [
      { id: 'ja-tokyo', label: '🇯🇵 표준어 (도쿄)', instruction: 'a standard Tokyo Japanese accent' },
      { id: 'ja-kansai', label: '🇯🇵 간사이 (오사카)', instruction: 'a Kansai (Osaka) dialect accent' },
    ],
    preview: 'こんにちは！はじめまして。一緒に会話の練習をしましょうか？',
  },
  {
    id: '中文',
    label: '中文 (중국어)',
    script: /[一-鿿]/,
    accents: [
      { id: 'zh-mainland', label: '🇨🇳 표준어 (보통화)', instruction: 'a standard Mainland Mandarin (Putonghua) accent' },
      { id: 'zh-taiwan', label: '🇹🇼 대만', instruction: 'a Taiwanese Mandarin accent' },
    ],
    preview: '你好！很高兴认识你。我们一起练习一下对话吧？',
  },
  {
    id: 'Español',
    label: 'Español (스페인어)',
    accents: [
      { id: 'es-spain', label: '🇪🇸 스페인', instruction: 'a Castilian Spanish (Spain) accent' },
      { id: 'es-mexico', label: '🇲🇽 멕시코', instruction: 'a Mexican Spanish accent' },
      { id: 'es-argentina', label: '🇦🇷 아르헨티나', instruction: 'an Argentine (Rioplatense) Spanish accent' },
    ],
    preview: '¡Hola! Encantado de conocerte. ¿Practicamos un poco de conversación?',
  },
  {
    id: 'Français',
    label: 'Français (프랑스어)',
    accents: [
      { id: 'fr-france', label: '🇫🇷 프랑스', instruction: 'a standard Parisian French accent' },
      { id: 'fr-quebec', label: '🇨🇦 캐나다 (퀘벡)', instruction: 'a Québécois French accent' },
    ],
    preview: 'Bonjour ! Ravi de vous rencontrer. On pratique un peu la conversation ensemble ?',
  },
  {
    id: 'Deutsch',
    label: 'Deutsch (독일어)',
    accents: [
      { id: 'de-germany', label: '🇩🇪 독일', instruction: 'a standard German (Hochdeutsch) accent' },
      { id: 'de-austria', label: '🇦🇹 오스트리아', instruction: 'an Austrian German accent' },
    ],
    preview: 'Hallo! Schön, dich kennenzulernen. Wollen wir ein bisschen Konversation üben?',
  },
  {
    id: 'Tiếng Việt',
    label: 'Tiếng Việt (베트남어)',
    accents: [
      { id: 'vi-north', label: '🇻🇳 북부 (하노이)', instruction: 'a Northern (Hanoi) Vietnamese accent' },
      { id: 'vi-south', label: '🇻🇳 남부 (호찌민)', instruction: 'a Southern (Saigon) Vietnamese accent' },
    ],
    preview: 'Xin chào! Rất vui được gặp bạn. Chúng ta cùng luyện hội thoại nhé?',
  },
]

const STANDARD_ACCENT: AccentOption = {
  id: 'standard',
  label: '🌐 표준',
  instruction: 'the standard native accent of the language',
}

export function findLanguage(id: string): LanguageInfo | undefined {
  const key = id.trim().toLowerCase()
  return LANGUAGES.find((l) => l.id.toLowerCase() === key || l.label.toLowerCase().startsWith(key))
}

/** 셀렉트 옵션. 예전에 직접 입력한 값이 목록에 없으면 그 값도 남겨 둔다 */
export function languageOptions(current: string) {
  const options = LANGUAGES.map((l) => ({ id: l.id, label: l.label }))
  return findLanguage(current) || !current.trim() ? options : [...options, { id: current, label: current }]
}

export function accentsFor(language: string): AccentOption[] {
  return findLanguage(language)?.accents ?? [STANDARD_ACCENT]
}

/** 저장된 억양이 이 언어 것이 아니면(언어를 바꾼 경우) 그 언어의 기본 억양 */
export function resolveAccent(language: string, accentId: string): AccentOption {
  const accents = accentsFor(language)
  return accents.find((a) => a.id === accentId) ?? accents[0]
}

export function previewLine(language: string) {
  return findLanguage(language)?.preview ?? LANGUAGES[1].preview
}
