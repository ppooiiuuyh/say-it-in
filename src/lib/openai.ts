// AI 호출 계층. UI는 이 파일의 함수만 쓴다.
// 서버 모드(backend.ts)면 Supabase Edge Function이 프롬프트를 만들어 OpenAI를 부르고,
// 아니면 BYOK로 같은 프롬프트(supabase/functions/_shared/prompts.ts)를 브라우저에서 직접 보낸다.
import OpenAI from 'openai'
import { buildPrompt, type AiRequest } from '../../supabase/functions/_shared/prompts.ts'
import { callAi, serverMode } from './backend'
import { TONES, VOCAB_LEVELS, type Scene, type Session, type Tone, type VocabLevel } from './session'
import type { Settings } from './settings'

export type ChatMessage = {
  role: 'user' | 'assistant'
  content: string
  /** AI 메시지의 사용자 언어 번역 */
  translation?: string
}

function client(settings: Settings) {
  // BYOK: 사용자 본인 키를 브라우저에서 직접 쓰는 구조라 허용한다.
  return new OpenAI({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true })
}

/** 요청 종류별 데이터(profile·session은 여기서 채움) */
type Task = AiRequest extends infer R ? (R extends AiRequest ? Omit<R, 'profile' | 'session'> : never) : never

async function run<T>(settings: Settings, session: Session, task: Task): Promise<T> {
  const request = {
    ...task,
    profile: {
      nativeLanguage: settings.nativeLanguage,
      targetLanguage: settings.targetLanguage,
      level: settings.level,
    },
    session,
  } as AiRequest
  let text: string
  if (serverMode) {
    text = await callAi(request, settings.model)
  } else {
    const { instructions, input } = buildPrompt(request)
    const res = await client(settings).responses.create({
      model: settings.model,
      instructions,
      input,
      // 회화 답장·피드백은 깊은 추론이 필요 없다. 기본(medium)보다 빠르고 추론 토큰 비용이 크게 준다
      reasoning: { effort: 'low' },
    })
    text = res.output_text
  }
  return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as T
}

/** 보조 대화(브리핑 수정, 스케치 코칭)용 메시지 */
export type SideMessage = { role: 'user' | 'assistant'; content: string }

function validTone(tone: string, fallback: Tone): Tone {
  return (TONES as readonly string[]).includes(tone) ? (tone as Tone) : fallback
}

function validVocab(vocab: string, fallback: VocabLevel): VocabLevel {
  return (VOCAB_LEVELS as readonly string[]).includes(vocab) ? (vocab as VocabLevel) : fallback
}

/** 번역은 프롬프트에 필요 없으니 역할·내용만 보낸다 */
const turns = (history: ChatMessage[]) => history.map(({ role, content }) => ({ role, content }))

export type Briefing = { scene: Scene; tone: Tone; vocabLevel: VocabLevel; reply: string }

/**
 * 대화 전 상황 브리핑. thread에 사용자의 수정 요청이 있으면 반영해 다시 쓴다.
 * reroll이면 지금 장면과 다른 새 장면을 뽑되, 사용자가 요청한 조건은 지킨다.
 */
export async function briefScene(settings: Settings, session: Session, thread: SideMessage[], { reroll = false } = {}) {
  const result = await run<Briefing>(settings, session, { task: 'brief', thread, reroll })
  result.tone = validTone(result.tone, session.tone)
  result.vocabLevel = validVocab(result.vocabLevel, session.vocabLevel)
  return result
}

export type SketchAdvice = { reply: string; revised: string }

/** 스케치: 보내기 전에 초안을 두고 코치와 상의 */
export function sketchCoach(
  settings: Settings,
  session: Session,
  history: ChatMessage[],
  thread: SideMessage[],
  draft: string,
) {
  return run<SketchAdvice>(settings, session, { task: 'sketch', history: turns(history), thread, draft })
}

/** 대화 상대(파트너)의 다음 말 + 사용자 언어 번역. history가 비어 있으면 첫 인사 */
export function partnerReply(settings: Settings, session: Session, history: ChatMessage[]) {
  return run<{ text: string; translation: string }>(settings, session, { task: 'partner', history: turns(history) })
}

/** 내가 할 수 있는 말 후보 */
export function suggestReplies(settings: Settings, session: Session, history: ChatMessage[]) {
  return run<{ suggestions: { text: string; meaning: string }[] }>(settings, session, {
    task: 'suggest',
    history: turns(history),
  })
}

/** 사용자 언어로 하고 싶은 말 → 목표 언어 표현 제안 */
export function suggestFromNative(settings: Settings, session: Session, history: ChatMessage[], sentence: string) {
  return run<{ suggestions: { text: string; note: string }[] }>(settings, session, {
    task: 'fromNative',
    history: turns(history),
    sentence,
  })
}

export type Feedback = { score: number; corrected: string; comments: string[] }

/** 내 답변 평가·피드백 */
export function evaluateReply(settings: Settings, session: Session, history: ChatMessage[], reply: string) {
  return run<Feedback>(settings, session, { task: 'evaluate', history: turns(history), reply })
}

export type Explanation = {
  /** 문장 구조를 덩어리로 나눈 것 */
  structure: { part: string; role: string }[]
  grammar: { point: string; explanation: string }[]
  vocabulary: { word: string; meaning: string; note: string }[]
  /** 비슷한 상황에서 바꿔 쓸 수 있는 표현·뉘앙스 팁 */
  tip: string
  /** 문장 전체의 사용자 언어 번역 (예전에 저장된 해설에는 없을 수 있음) */
  translation?: string
}

// 해설 캐시: 메모리(진행 중인 요청 포함) + localStorage(새로고침해도 유지)
const EXPLAIN_STORE = 'say-it-in:explanations'
const EXPLAIN_LIMIT = 300
const explanationCache = new Map<string, Promise<Explanation>>()

function explainKey(settings: Settings, text: string) {
  return `${settings.nativeLanguage}|${settings.targetLanguage}|${settings.level}|${text.trim()}`
}

function readStore(): Record<string, Explanation> {
  try {
    return JSON.parse(localStorage.getItem(EXPLAIN_STORE) ?? '{}')
  } catch {
    return {}
  }
}

function writeStore(key: string, value: Explanation) {
  const store = readStore()
  delete store[key]
  store[key] = value
  // 오래된 것부터 지워 개수 제한 (객체 키는 넣은 순서를 유지한다)
  const keys = Object.keys(store)
  for (const k of keys.slice(0, Math.max(0, keys.length - EXPLAIN_LIMIT))) delete store[k]
  try {
    localStorage.setItem(EXPLAIN_STORE, JSON.stringify(store))
  } catch {
    // 저장 공간이 부족하면 메모리 캐시만 쓴다
  }
}

/** 이미 뽑아 둔 해설이 있으면 바로 돌려준다(없으면 null) */
export function cachedExplanation(settings: Settings, text: string): Explanation | null {
  return readStore()[explainKey(settings, text)] ?? null
}

/** 서버가 미리 만든 해설(오늘의 대화 제안)을 기기 캐시에 넣어 둔다. 다시 요청하지 않게 */
export function seedExplanation(settings: Settings, text: string, value: Explanation) {
  if (!value || !Array.isArray(value.grammar)) return
  const key = explainKey(settings, text)
  if (readStore()[key]) return
  writeStore(key, value)
}

/** 제안 문구 해설: 구조, 문법, 단어. 한 번 뽑은 문장은 기기에 저장해 두고 다시 요청하지 않는다 */
export function explainPhrase(settings: Settings, session: Session, text: string) {
  const key = explainKey(settings, text)
  let result = explanationCache.get(key)
  if (!result) {
    const stored = readStore()[key]
    result = stored
      ? Promise.resolve(stored)
      : run<Explanation>(settings, session, { task: 'explain', text }).then((value) => {
          writeStore(key, value)
          return value
        })
    result.catch(() => explanationCache.delete(key))
    explanationCache.set(key, result)
  }
  return result
}
