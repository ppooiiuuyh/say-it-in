// 지원 언어 목록. id는 프롬프트에 그대로 들어가는 언어 이름이라 바꾸면 기존 설정과 어긋난다.
// 화면에 보이는 언어·나라 이름은 화면 언어로 바꿔 보여 준다(i18n).
import { getLocale, languageName, localeOf, regionName, t, type Locale, type MessageKey } from '../i18n'

export type AccentOption = {
  id: string
  /** 기기 내장 음성에 넘길 BCP 47 언어 태그. 없으면 기기 기본 음성 */
  locale?: string
  flag: string
  /** 나라 코드. 있으면 나라 이름을 화면 언어로 보여 주고, 없으면 i18n의 accent.<id> 문구 */
  region?: string
  instruction: string
}

export type LanguageInfo = {
  id: string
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
    script: /[가-힣]/,
    accents: [
      { id: 'ko-seoul', locale: 'ko-KR', flag: '🇰🇷', instruction: 'a standard Seoul Korean accent' },
      { id: 'ko-gyeongsang', locale: 'ko-KR', flag: '🇰🇷', instruction: 'a Gyeongsang (Busan) dialect accent' },
    ],
    preview: '안녕하세요! 만나서 반가워요. 같이 대화 연습해 볼까요?',
  },
  {
    id: 'English',
    accents: [
      { id: 'american', locale: 'en-US', flag: '🇺🇸', region: 'US', instruction: 'a General American English accent' },
      {
        id: 'british',
        locale: 'en-GB',
        flag: '🇬🇧',
        region: 'GB',
        instruction: 'a British (Southern English, RP) accent',
      },
      { id: 'australian', locale: 'en-AU', flag: '🇦🇺', region: 'AU', instruction: 'an Australian English accent' },
      { id: 'canadian', locale: 'en-CA', flag: '🇨🇦', region: 'CA', instruction: 'a Canadian English accent' },
      { id: 'irish', locale: 'en-IE', flag: '🇮🇪', region: 'IE', instruction: 'an Irish English accent' },
      { id: 'indian', locale: 'en-IN', flag: '🇮🇳', region: 'IN', instruction: 'an Indian English accent' },
    ],
    preview: 'Hi there! Nice to meet you. Shall we practice a little conversation together?',
  },
  {
    id: '日本語',
    script: /[぀-ヿ]/,
    accents: [
      { id: 'ja-tokyo', locale: 'ja-JP', flag: '🇯🇵', instruction: 'a standard Tokyo Japanese accent' },
      { id: 'ja-kansai', locale: 'ja-JP', flag: '🇯🇵', instruction: 'a Kansai (Osaka) dialect accent' },
    ],
    preview: 'こんにちは！はじめまして。一緒に会話の練習をしましょうか？',
  },
  {
    id: '中文',
    script: /[一-鿿]/,
    accents: [
      {
        id: 'zh-mainland',
        locale: 'zh-CN',
        flag: '🇨🇳',
        instruction: 'a standard Mainland Mandarin (Putonghua) accent',
      },
      { id: 'zh-taiwan', locale: 'zh-TW', flag: '🇹🇼', region: 'TW', instruction: 'a Taiwanese Mandarin accent' },
    ],
    preview: '你好！很高兴认识你。我们一起练习一下对话吧？',
  },
  {
    id: 'Español',
    accents: [
      { id: 'es-spain', locale: 'es-ES', flag: '🇪🇸', region: 'ES', instruction: 'a Castilian Spanish (Spain) accent' },
      { id: 'es-mexico', locale: 'es-MX', flag: '🇲🇽', region: 'MX', instruction: 'a Mexican Spanish accent' },
      {
        id: 'es-argentina',
        locale: 'es-AR',
        flag: '🇦🇷',
        region: 'AR',
        instruction: 'an Argentine (Rioplatense) Spanish accent',
      },
    ],
    preview: '¡Hola! Encantado de conocerte. ¿Practicamos un poco de conversación?',
  },
  {
    id: 'Français',
    accents: [
      { id: 'fr-france', locale: 'fr-FR', flag: '🇫🇷', region: 'FR', instruction: 'a standard Parisian French accent' },
      { id: 'fr-quebec', locale: 'fr-CA', flag: '🇨🇦', instruction: 'a Québécois French accent' },
    ],
    preview: 'Bonjour ! Ravi de vous rencontrer. On pratique un peu la conversation ensemble ?',
  },
  {
    id: 'Deutsch',
    accents: [
      {
        id: 'de-germany',
        locale: 'de-DE',
        flag: '🇩🇪',
        region: 'DE',
        instruction: 'a standard German (Hochdeutsch) accent',
      },
      { id: 'de-austria', locale: 'de-AT', flag: '🇦🇹', region: 'AT', instruction: 'an Austrian German accent' },
    ],
    preview: 'Hallo! Schön, dich kennenzulernen. Wollen wir ein bisschen Konversation üben?',
  },
  {
    id: 'Tiếng Việt',
    accents: [
      { id: 'vi-north', locale: 'vi-VN', flag: '🇻🇳', instruction: 'a Northern (Hanoi) Vietnamese accent' },
      { id: 'vi-south', locale: 'vi-VN', flag: '🇻🇳', instruction: 'a Southern (Saigon) Vietnamese accent' },
    ],
    preview: 'Xin chào! Rất vui được gặp bạn. Chúng ta cùng luyện hội thoại nhé?',
  },
]

const STANDARD_ACCENT: AccentOption = {
  id: 'standard',
  flag: '🌐',
  instruction: 'the standard native accent of the language',
}

export function findLanguage(id: string): LanguageInfo | undefined {
  const key = id.trim().toLowerCase()
  return LANGUAGES.find((l) => l.id.toLowerCase() === key)
}

/** 셀렉트에 보일 이름: 그 언어로 쓴 이름 + 화면 언어 이름. 예: 화면이 한국어면 "English (영어)" */
export function languageLabel(id: string, locale: Locale = getLocale()) {
  if (!findLanguage(id) || localeOf(id) === locale) return id
  return `${id} (${languageName(id, locale)})`
}

/** 셀렉트 옵션. 예전에 직접 입력한 값이 목록에 없으면 그 값도 남겨 둔다 */
export function languageOptions(current: string, locale: Locale = getLocale()) {
  const options = LANGUAGES.map((l) => ({ id: l.id, label: languageLabel(l.id, locale) }))
  return findLanguage(current) || !current.trim() ? options : [...options, { id: current, label: current }]
}

export function accentLabel(accent: AccentOption, locale: Locale = getLocale()) {
  const name = accent.region
    ? regionName(accent.region, locale)
    : t(`accent.${accent.id}` as MessageKey, undefined, locale)
  return `${accent.flag} ${name}`
}

/** 셀렉트 옵션용 억양 목록 (이름은 화면 언어로) */
export function accentOptions(language: string, locale: Locale = getLocale()) {
  return accentsFor(language).map((a) => ({ id: a.id, label: accentLabel(a, locale) }))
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
