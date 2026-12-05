// 음성 듣기. 기본은 기기 내장 음성(무료, 오프라인 가능)이고, OpenAI TTS는 선택 사항이다.
// OpenAI 쪽은 같은 문장을 한 번만 생성하고 재생은 캐시에서 한다.
import { Capacitor } from '@capacitor/core'
import { QueueStrategy, TextToSpeech } from '@capacitor-community/text-to-speech'
import OpenAI from 'openai'
import { t } from '../i18n'
import { serverMode, serverSpeech } from './backend'
import { resolveAccent } from './languages'
import type { Session } from './session'
import type { Settings } from './settings'

// gpt-4o-mini-tts는 2027-01-06 종료 예정. 그 뒤로는 기기 음성만 쓰거나 다른 TTS로 옮겨야 한다.
export const TTS_MODEL = 'gpt-4o-mini-tts'

/** 화면 이름은 i18n의 tts.<id> */
export const TTS_ENGINES = ['device', 'openai'] as const

export type TtsEngine = (typeof TTS_ENGINES)[number]

// OpenAI 목소리는 국적이 정해져 있지 않다(기본은 미국식 영어로 들림).
// 그래서 목소리(음색)와 억양(국적)을 따로 고르게 하고, 억양은 TTS 지시문으로 입힌다. 억양 목록은 languages.ts
// gender·style은 i18n의 voice.<값>으로 화면 언어에 맞춰 보여 준다
export const VOICES = [
  { id: 'marin', name: 'Marin', gender: 'female', style: 'natural' },
  { id: 'cedar', name: 'Cedar', gender: 'male', style: 'natural' },
  { id: 'coral', name: 'Coral', gender: 'female', style: 'bright' },
  { id: 'sage', name: 'Sage', gender: 'female', style: 'calm' },
  { id: 'shimmer', name: 'Shimmer', gender: 'female', style: 'soft' },
  { id: 'ash', name: 'Ash', gender: 'male', style: 'clear' },
  { id: 'verse', name: 'Verse', gender: 'male', style: 'expressive' },
  { id: 'ballad', name: 'Ballad', gender: 'male', style: 'gentle' },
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

// 서버 모드에서 구독자면 고품질 음성(서버 경유 OpenAI). App이 요금제에 맞춰 켠다
let hdVoice = false
export function setHdVoice(on: boolean) {
  hdVoice = on
}

function audioUrl(settings: Settings, text: string, style: string) {
  const key = `${serverMode ? 'server' : 'byok'}|${settings.voice}|${settings.speechSpeed}|${style}|${text}`
  let url = cache.get(key)
  if (!url) {
    const blob = serverMode
      ? serverSpeech({ text, voice: settings.voice, instructions: style, speed: settings.speechSpeed })
      : new OpenAI({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true }).audio.speech
          .create({
            model: TTS_MODEL,
            voice: settings.voice,
            input: text,
            instructions: style,
            speed: settings.speechSpeed,
            response_format: 'mp3',
          })
          .then((res) => res.blob())
    url = blob.then((b) => URL.createObjectURL(b))
    // 실패한 요청은 캐시에 남기지 않는다
    url.catch(() => cache.delete(key))
    cache.set(key, url)
  }
  return url
}

// ── 기기 내장 음성 ──
// 앱(Android)에서는 네이티브 TTS 플러그인, 브라우저에서는 Web Speech API를 쓴다.
const native = Capacitor.isNativePlatform()
// 읽는 중인 기기 음성을 끝내는 함수 (멈추기 버튼·다른 음성 재생 시)
let endDevice: (() => void) | null = null

async function speakDevice(settings: Settings, text: string, onStart?: () => void) {
  const lang = resolveAccent(settings.targetLanguage, settings.accent).locale
  stopSpeaking()
  if (native) {
    const done = new Promise<void>((resolve) => (endDevice = resolve))
    onStart?.()
    await Promise.race([
      TextToSpeech.speak({ text, lang, rate: settings.speechSpeed, queueStrategy: QueueStrategy.Flush }),
      done,
    ])
    endDevice = null
    return
  }
  if (!('speechSynthesis' in window)) throw new Error(t('err.noSpeech'))
  const utter = new SpeechSynthesisUtterance(text)
  if (lang) {
    utter.lang = lang
    const voice = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === lang)
    if (voice) utter.voice = voice
  }
  utter.rate = settings.speechSpeed
  await new Promise<void>((resolve, reject) => {
    endDevice = resolve
    utter.onstart = () => onStart?.()
    utter.onend = () => resolve()
    utter.onerror = (e) => (e.error === 'interrupted' || e.error === 'canceled' ? resolve() : reject(e))
    speechSynthesis.speak(utter)
  })
  endDevice = null
}

/** text를 읽어 준다. 재생 중인 다른 음성은 멈춘다. 재생이 끝나면 resolve */
export async function speak(
  settings: Settings,
  text: string,
  style: string,
  { onStart }: { onStart?: () => void } = {},
) {
  // 서버 모드: 구독자는 고품질, 무료는 기기 음성. BYOK 모드: 설정에서 고른 엔진
  const useOpenAi = serverMode ? hdVoice : settings.ttsEngine === 'openai'
  if (!useOpenAi) return speakDevice(settings, text, onStart)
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
  if (endDevice) {
    if (native) TextToSpeech.stop().catch(() => {})
    else speechSynthesis.cancel()
    endDevice()
    endDevice = null
  }
}
