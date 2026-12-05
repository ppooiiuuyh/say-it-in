// 화면 문구 다국어. 화면 언어는 설정의 "내 언어"(nativeLanguage)를 따른다.
// 처음 켜면 기기(시스템) 언어로 정하고, 사용자가 설정에서 고르면 그 값을 저장해 유지한다(settings.ts).
// 지원하지 않는 언어면 영어로 보여 준다.
import { useMemo, useSyncExternalStore } from 'react'
import { de } from './de'
import { en } from './en'
import { es } from './es'
import { fr } from './fr'
import { ja } from './ja'
import { ko, type MessageKey } from './ko'
import type { Messages } from './types'
import { vi } from './vi'
import { zh } from './zh'

export type { MessageKey }
export type Locale = 'ko' | 'en' | 'ja' | 'zh' | 'es' | 'fr' | 'de' | 'vi'

const DICTS: Record<Locale, Messages> = { ko, en, ja, zh, es, fr, de, vi }

/** 언어 id(languages.ts) ↔ 화면 언어 */
const LANGUAGE_LOCALE: Record<string, Locale> = {
  한국어: 'ko',
  English: 'en',
  日本語: 'ja',
  中文: 'zh',
  Español: 'es',
  Français: 'fr',
  Deutsch: 'de',
  'Tiếng Việt': 'vi',
}

/** 날짜·숫자 형식과 <html lang>에 쓰는 태그 */
const LOCALE_TAG: Record<Locale, string> = {
  ko: 'ko-KR',
  en: 'en-US',
  ja: 'ja-JP',
  zh: 'zh-CN',
  es: 'es',
  fr: 'fr-FR',
  de: 'de-DE',
  vi: 'vi-VN',
}

export function localeOf(languageId: string): Locale {
  return LANGUAGE_LOCALE[languageId] ?? 'en'
}

export function localeTag(locale: Locale = current) {
  return LOCALE_TAG[locale]
}

/** 기기 언어에 맞는 언어 id. 지원하지 않으면 English */
export function systemLanguage(): string {
  const prefs = typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language])
  for (const tag of prefs) {
    const code = tag?.toLowerCase().split('-')[0]
    const id = Object.keys(LANGUAGE_LOCALE).find((k) => LANGUAGE_LOCALE[k] === code)
    if (id) return id
  }
  return 'English'
}

// ── 지금 화면 언어 (앱 전체 하나) ──
let current: Locale = 'ko'
const listeners = new Set<() => void>()

export function setLocale(locale: Locale) {
  if (locale === current && document.documentElement.lang === LOCALE_TAG[locale]) return
  current = locale
  document.documentElement.lang = LOCALE_TAG[locale]
  listeners.forEach((l) => l())
}

export function getLocale() {
  return current
}

export type Vars = Record<string, string | number>

/** 문구 꺼내기. vars.count가 1이고 키_one이 있으면 그 형태를 쓴다 */
export function t(key: MessageKey, vars?: Vars, locale: Locale = current): string {
  const dict = DICTS[locale]
  let text: string = dict[key] ?? ko[key]
  if (typeof vars?.count === 'number') {
    const one = dict[`${key}_one`]
    if (one && new Intl.PluralRules(LOCALE_TAG[locale]).select(vars.count) === 'one') text = one
  }
  if (vars) text = text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m))
  return text
}

export type T = (key: MessageKey, vars?: Vars) => string

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 화면 언어를 구독한다. override를 주면 그 언어로(설정 화면에서 고르는 즉시 미리 보기) */
export function useLocale(override?: Locale): Locale {
  const locale = useSyncExternalStore(subscribe, getLocale)
  return override ?? locale
}

export function useT(override?: Locale): T {
  const locale = useLocale(override)
  return useMemo(() => (key: MessageKey, vars?: Vars) => t(key, vars, locale), [locale])
}

// ── 언어·나라 이름 (브라우저 내장 번역을 쓴다) ──
function displayName(type: 'language' | 'region', code: string, locale: Locale) {
  try {
    return new Intl.DisplayNames([LOCALE_TAG[locale]], { type }).of(code) ?? code
  } catch {
    return code
  }
}

/** 언어 id를 화면 언어로 부르는 이름. 예: 화면이 한국어면 English → 영어 */
export function languageName(languageId: string, locale: Locale = current) {
  const code = LANGUAGE_LOCALE[languageId]
  if (!code) return languageId
  const name = displayName('language', code, locale)
  // 베트남어는 문장 중간에 "tiếng Anh"처럼 소문자로 쓴다
  return locale === 'vi' ? name.charAt(0).toLowerCase() + name.slice(1) : name
}

// 브라우저가 주는 정식 국가명이 일상 표현과 다른 경우만 바꾼다 (오스트레일리아 → 호주 등)
const REGION_OVERRIDES: Partial<Record<Locale, Record<string, string>>> = {
  ko: { AU: '호주' },
  ja: { US: 'アメリカ' },
  de: { US: 'USA' },
  vi: { US: 'Mỹ', GB: 'Anh' },
}

/** 나라 이름. 예: US → 미국 */
export function regionName(region: string, locale: Locale = current) {
  return REGION_OVERRIDES[locale]?.[region] ?? displayName('region', region, locale)
}

/** 상대 시각 ("3분 전"). 1분 안쪽은 "방금" */
export function relativeTime(ms: number, locale: Locale = current) {
  const min = Math.round((Date.now() - ms) / 60000)
  if (min < 1) return t('home.justNow', undefined, locale)
  const rtf = new Intl.RelativeTimeFormat(LOCALE_TAG[locale], { numeric: 'auto' })
  if (min < 60) return rtf.format(-min, 'minute')
  const hours = Math.round(min / 60)
  if (hours < 24) return rtf.format(-hours, 'hour')
  const days = Math.round(hours / 24)
  if (days < 7) return rtf.format(-days, 'day')
  return new Date(ms).toLocaleDateString(LOCALE_TAG[locale], { month: 'long', day: 'numeric' })
}
