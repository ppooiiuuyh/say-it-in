// 사용자 언어 문자로 쓴 글인지 감지 (문자 체계가 뚜렷한 언어만 지원, 나머지는 null)
import { findLanguage } from './languages'

export function nativeScript(nativeLanguage: string): RegExp | null {
  return findLanguage(nativeLanguage)?.script ?? null
}

export function looksNative(text: string, nativeLanguage: string) {
  return nativeScript(nativeLanguage)?.test(text) ?? false
}
