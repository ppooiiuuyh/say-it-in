// 말로 입력하기(음성 인식). 지금은 기기 음성 인식만 쓴다(무료).
// Android: @capacitor-community/speech-recognition (Google 음성 인식, RECORD_AUDIO 권한)
// 웹: 브라우저 Web Speech API (Chrome·Edge·Safari). 지원하지 않는 브라우저면 마이크 버튼을 숨긴다.
// TODO(유료): 서버 음성 인식(OpenAI 전사 등)은 구독자 고품질 옵션으로 붙일 수 있다 (docs/stt.md)
import { Capacitor } from '@capacitor/core'
import { SpeechRecognition } from '@capacitor-community/speech-recognition'

const native = Capacitor.isNativePlatform()

type WebRecognition = {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  start(): void
  stop(): void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}

function webRecognition(): (new () => WebRecognition) | null {
  const w = window as unknown as Record<string, unknown>
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => WebRecognition) | null
}

/** 이 기기에서 말로 입력할 수 있나 (Android는 시작할 때 다시 확인한다) */
export const listenSupported = native ? Capacitor.getPlatform() === 'android' : !!webRecognition()

export class ListenError extends Error {
  code: 'denied' | 'unavailable' | 'failed'
  constructor(code: ListenError['code']) {
    super(code)
    this.code = code
  }
}

type Handlers = {
  /** 지금까지 알아들은 말 전체 (중간 결과 포함) */
  onText: (text: string) => void
  /** 듣기가 끝났다 (말이 끝났거나 멈췄거나) */
  onEnd: () => void
  onError: (e: ListenError) => void
}

/** 듣기 시작. 돌려주는 함수를 부르면 멈춘다 */
export async function startListening(lang: string, h: Handlers): Promise<() => void> {
  return native ? startNative(lang, h) : startWeb(lang, h)
}

async function startNative(lang: string, h: Handlers) {
  const { available } = await SpeechRecognition.available().catch(() => ({ available: false }))
  if (!available) throw new ListenError('unavailable')
  let { speechRecognition } = await SpeechRecognition.checkPermissions()
  if (speechRecognition !== 'granted') ({ speechRecognition } = await SpeechRecognition.requestPermissions())
  if (speechRecognition !== 'granted') throw new ListenError('denied')

  await SpeechRecognition.removeAllListeners()
  let ended = false
  const end = () => {
    if (ended) return
    ended = true
    SpeechRecognition.removeAllListeners()
    h.onEnd()
  }
  await SpeechRecognition.addListener('partialResults', ({ matches }) => {
    if (matches?.[0]) h.onText(matches[0])
  })
  await SpeechRecognition.addListener('listeningState', ({ status }) => {
    if (status === 'stopped') end()
  })
  // partialResults면 start는 바로 돌아오고 결과는 이벤트로 온다
  SpeechRecognition.start({ language: lang, partialResults: true, popup: false, maxResults: 1 }).catch(() => {
    if (!ended) h.onError(new ListenError('failed'))
    end()
  })
  return () => {
    SpeechRecognition.stop().catch(() => {})
    end()
  }
}

async function startWeb(lang: string, h: Handlers) {
  const Recognition = webRecognition()
  if (!Recognition) throw new ListenError('unavailable')
  const rec = new Recognition()
  rec.lang = lang
  rec.interimResults = true
  rec.continuous = false
  rec.maxAlternatives = 1
  rec.onresult = (e) => {
    let text = ''
    for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript
    h.onText(text)
  }
  rec.onerror = (e) => {
    if (e.error === 'aborted' || e.error === 'no-speech') return
    h.onError(new ListenError(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'denied' : 'failed'))
  }
  rec.onend = () => h.onEnd()
  rec.start()
  return () => rec.stop()
}
