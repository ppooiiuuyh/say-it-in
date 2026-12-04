// 사용자 설정(BYOK). 키는 이 브라우저의 localStorage에만 저장되고 서버로 보내지 않는다.

export type Settings = {
  apiKey: string
  model: string
  targetLanguage: string
}

const STORAGE_KEY = 'say-it-in:settings'

// 사용 가능한 최신 모델명으로 바꿔 쓰면 된다. 설정 화면에서도 변경 가능.
export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  model: 'gpt-5-mini',
  targetLanguage: 'English',
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: Settings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
}
