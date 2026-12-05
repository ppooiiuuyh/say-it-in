// 음성 듣기(OpenAI TTS). 같은 문장은 한 번만 생성하고 재생은 캐시에서 한다.
import OpenAI from 'openai'
import { resolveAccent } from './languages'
import type { Session } from './session'
import type { Settings } from './settings'

export const TTS_MODEL = 'gpt-4o-mini-tts'

// OpenAI 목소리는 국적이 정해져 있지 않다(기본은 미국식 영어로 들림).
// 그래서 목소리(음색)와 억양(국적)을 따로 고르게 하고, 억양은 TTS 지시문으로 입힌다. 억양 목록은 languages.ts
export const VOICES = [
  { id: 'marin', label: 'Marin · 여성 · 자연스러운' },
  { id: 'cedar', label: 'Cedar · 남성 · 자연스러운' },
  { id: 'coral', label: 'Coral · 여성 · 밝은' },
  { id: 'sage', label: 'Sage · 여성 · 차분한' },
  { id: 'shimmer', label: 'Shimmer · 여성 · 부드러운' },
  { id: 'ash', label: 'Ash · 남성 · 또렷한' },
  { id: 'verse', label: 'Verse · 남성 · 표현력 있는' },
  { id: 'ballad', label: 'Ballad · 남성 · 잔잔한' },
] as const

export function speechStyle(settings: Settings, session?: Session) {
  const accent = resolveAccent(settings.targetLanguage, settings.accent)
  return (
    `Speak naturally in ${settings.targetLanguage} with ${accent.instruction}` +
    (session ? `, with a ${session.tone} tone that fits this situation: ${session.situation}` : '') +
    `. Pronounce clearly for a ${settings.level} learner.`
  )
}

const cache = new Map<string, Promise<string>>()
let current: HTMLAudioElement | null = null

function audioUrl(settings: Settings, text: string, style: string) {
  const key = `${settings.voice}|${settings.speechSpeed}|${style}|${text}`
  let url = cache.get(key)
  if (!url) {
    url = new OpenAI({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true }).audio.speech
      .create({
        model: TTS_MODEL,
        voice: settings.voice,
        input: text,
        instructions: style,
        speed: settings.speechSpeed,
        response_format: 'mp3',
      })
      .then((res) => res.blob())
      .then((blob) => URL.createObjectURL(blob))
    // 실패한 요청은 캐시에 남기지 않는다
    url.catch(() => cache.delete(key))
    cache.set(key, url)
  }
  return url
}

/** text를 읽어 준다. 재생 중인 다른 음성은 멈춘다. 재생이 끝나면 resolve */
export async function speak(
  settings: Settings,
  text: string,
  style: string,
  { onStart }: { onStart?: () => void } = {},
) {
  const url = await audioUrl(settings, text, style)
  stopSpeaking()
  const audio = new Audio(url)
  current = audio
  await audio.play()
  onStart?.()
  await new Promise<void>((resolve) => {
    audio.onended = () => resolve()
    audio.onpause = () => resolve()
  })
  if (current === audio) current = null
}

export function stopSpeaking() {
  current?.pause()
  current = null
}
