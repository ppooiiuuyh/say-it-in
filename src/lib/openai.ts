// OpenAI 호출 계층. UI는 이 파일의 함수만 쓰도록 해서,
// 나중에 모바일(Capacitor/Expo)로 옮기거나 서버 프록시로 바꿀 때 여기만 고치면 되게 한다.
import OpenAI from 'openai'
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

async function ask(settings: Settings, instructions: string, input: string) {
  const res = await client(settings).responses.create({
    model: settings.model,
    instructions,
    input,
    // 회화 답장·피드백은 깊은 추론이 필요 없다. 기본(medium)보다 빠르고 추론 토큰 비용이 크게 준다
    reasoning: { effort: 'low' },
  })
  return res.output_text
}

async function askJson<T>(settings: Settings, instructions: string, input: string): Promise<T> {
  const text = await ask(settings, `${instructions}\nRespond with JSON only, no code fences.`, input)
  return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as T
}

function transcript(history: ChatMessage[]) {
  return history.map((m) => `${m.role === 'user' ? 'Learner' : 'Partner'}: ${m.content}`).join('\n')
}

function context(settings: Settings, session: Session) {
  const scene = session.scene
  return (
    `Learner's native language: ${settings.nativeLanguage}. Practicing: ${settings.targetLanguage}. ` +
    `Learner level: ${settings.level}. Situation: ${session.situation}. ` +
    (scene
      ? `Scene: ${scene.description} Learner's role: ${scene.myRole}. Partner's role (you): ${scene.partnerRole}. ` +
        `Learner's goal: ${scene.goal}. `
      : '') +
    `Conversation tone: ${session.tone}. Vocabulary level: ${session.vocabLevel}.`
  )
}

/** 보조 대화(브리핑 수정, 스케치 코칭)용 메시지 */
export type SideMessage = { role: 'user' | 'assistant'; content: string }

function sideTranscript(thread: SideMessage[]) {
  return thread.map((m) => `${m.role === 'user' ? 'Learner' : 'You'}: ${m.content}`).join('\n')
}

function validTone(tone: string, fallback: Tone): Tone {
  return TONES.some((t) => t.id === tone) ? (tone as Tone) : fallback
}

function validVocab(vocab: string, fallback: VocabLevel): VocabLevel {
  return VOCAB_LEVELS.some((v) => v.id === vocab) ? (vocab as VocabLevel) : fallback
}

export type Briefing = { scene: Scene; tone: Tone; vocabLevel: VocabLevel; reply: string }

/**
 * 대화 전 상황 브리핑. thread에 사용자의 수정 요청이 있으면 반영해 다시 쓴다.
 * reroll이면 지금 장면과 다른 새 장면을 뽑되, 사용자가 요청한 조건은 지킨다.
 */
export async function briefScene(
  settings: Settings,
  session: Session,
  thread: SideMessage[],
  { reroll = false } = {},
) {
  const result = await askJson<Briefing>(
    settings,
    `You set up a role-play scene for a learner practicing ${settings.targetLanguage}. ${context(settings, session)} ` +
      `Write the scene in ${settings.nativeLanguage}: description is vivid prose of 3-5 sentences addressed to the learner ` +
      `(where they are, what is happening, who they will talk to). myRole, partnerRole, goal: short phrases in ${settings.nativeLanguage}. ` +
      (reroll && session.scene
        ? `Create a NEW scene for the same situation that is clearly different from the current scene ` +
          `(different place details, characters, or twist), while still honoring every learner request in the thread. `
        : `If the learner asked for changes in the thread, revise the current scene to reflect all of them. `) +
      (session.scene
        ? `Change tone (${TONES.map((t) => t.id).join(', ')}) or vocabLevel (${VOCAB_LEVELS.map((v) => v.id).join(', ')}) ` +
          `only if the learner asks for it or the revised scene clearly requires it; otherwise keep the current values. `
        : `Choose the tone (${TONES.map((t) => t.id).join(', ')}) and vocabLevel (${VOCAB_LEVELS.map((v) => v.id).join(', ')}) ` +
          `that best fit this situation and the learner's level. `) +
      `reply: one short sentence in ${settings.nativeLanguage} saying what you changed ` +
      `(for a new scene, what is different; empty string if there were no requests). ` +
      `Format: {"scene":{"description":"...","myRole":"...","partnerRole":"...","goal":"..."},"tone":"...","vocabLevel":"...","reply":"..."}`,
    `Current scene: ${session.scene ? JSON.stringify(session.scene) : '(none yet)'}\n` +
      `Thread:\n${thread.length ? sideTranscript(thread) : '(no requests)'}`,
  )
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
  return askJson<SketchAdvice>(
    settings,
    `You are a friendly language coach. The learner is drafting their next message in a ${settings.targetLanguage} ` +
      `role-play and asks you questions before sending it. ${context(settings, session)} ` +
      `The draft and the questions may be written in ${settings.nativeLanguage}, ${settings.targetLanguage}, or a mix of both. ` +
      `Answer the learner's latest question in ${settings.nativeLanguage}, briefly and concretely (2-4 sentences). ` +
      `revised: the full improved draft in ${settings.targetLanguage}. If the draft is not entirely in ${settings.targetLanguage}, ` +
      `always provide revised as a natural ${settings.targetLanguage} version of what the learner means. ` +
      `If the draft is already good ${settings.targetLanguage} and no change helps, use an empty string. ` +
      `Format: {"reply":"...","revised":"..."}`,
    `Conversation so far:\n${transcript(history)}\n\nCurrent draft: ${draft || '(empty)'}\n\n` +
      `Coaching thread:\n${sideTranscript(thread)}`,
  )
}

/** 대화 상대(파트너)의 다음 말 + 사용자 언어 번역. history가 비어 있으면 첫 인사 */
export function partnerReply(settings: Settings, session: Session, history: ChatMessage[]) {
  return askJson<{ text: string; translation: string }>(
    settings,
    `You are a conversation partner helping a learner practice ${settings.targetLanguage}. ${context(settings, session)} ` +
      `Play your role in the situation. The learner may write in any language (often ${settings.nativeLanguage}) ` +
      `when they cannot say it in ${settings.targetLanguage} yet; understand them and carry on as if they had said it. ` +
      `Always reply only in ${settings.targetLanguage}, 1-3 short sentences, ` +
      `matching the tone and vocabulary level, and keep the conversation going. ` +
      (history.length === 0 ? 'This is the opening line, so start the conversation. ' : '') +
      `translation: the same reply translated into ${settings.nativeLanguage}. ` +
      `Format: {"text":"...","translation":"..."}`,
    history.length ? transcript(history) : '(no messages yet)',
  )
}

/** 내가 할 수 있는 말 후보 */
export function suggestReplies(settings: Settings, session: Session, history: ChatMessage[]) {
  return askJson<{ suggestions: { text: string; meaning: string }[] }>(
    settings,
    `${context(settings, session)} Suggest 3 natural replies the learner could say next in ${settings.targetLanguage}, ` +
      `from simple to more advanced, fitting the tone. meaning: translation in ${settings.nativeLanguage}. ` +
      `Format: {"suggestions":[{"text":"...","meaning":"..."}]}`,
    transcript(history),
  )
}

/** 사용자 언어로 하고 싶은 말 → 목표 언어 표현 제안 */
export function suggestFromNative(
  settings: Settings,
  session: Session,
  history: ChatMessage[],
  sentence: string,
) {
  return askJson<{ suggestions: { text: string; note: string }[] }>(
    settings,
    `${context(settings, session)} The learner wants to say the sentence below in ${settings.targetLanguage}, ` +
      `fitting this conversation and tone. Give 2-3 natural options with a short note on nuance in ${settings.nativeLanguage}. ` +
      `Format: {"suggestions":[{"text":"...","note":"..."}]}`,
    `Conversation:\n${transcript(history)}\n\nSentence: ${sentence}`,
  )
}

export type Feedback = {
  score: number
  corrected: string
  comments: string[]
}

/** 내 답변 평가·피드백 */
export function evaluateReply(
  settings: Settings,
  session: Session,
  history: ChatMessage[],
  reply: string,
) {
  return askJson<Feedback>(
    settings,
    `${context(settings, session)} Evaluate the learner's reply in context, including whether it fits the tone. ` +
      `If the reply is written in ${settings.targetLanguage} (even partly): score 1-5 for naturalness and correctness, ` +
      `corrected: a natural corrected version (same as the reply if already good). ` +
      `If the reply is written entirely in another language: score 0, corrected: how to say it naturally in ` +
      `${settings.targetLanguage} for this situation, and comments: tips on key words or patterns to say it next time. ` +
      `comments: up to 3 short tips in ${settings.nativeLanguage}. Format: {"score":4,"corrected":"...","comments":["..."]}`,
    `Conversation:\n${transcript(history)}\n\nLearner reply: ${reply}`,
  )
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

/** 제안 문구 해설: 구조, 문법, 단어. 한 번 뽑은 문장은 기기에 저장해 두고 다시 요청하지 않는다 */
export function explainPhrase(settings: Settings, session: Session, text: string) {
  const key = explainKey(settings, text)
  let result = explanationCache.get(key)
  if (!result) {
    const stored = readStore()[key]
    result = stored
      ? Promise.resolve(stored)
      : askJson<Explanation>(
          settings,
          `You are a ${settings.targetLanguage} teacher explaining a sentence to a ${settings.level} learner ` +
            `whose native language is ${settings.nativeLanguage}. ${context(settings, session)} ` +
            `All explanations must be in ${settings.nativeLanguage}; keep quoted ${settings.targetLanguage} words as they are. ` +
            `structure: split the sentence into meaningful chunks in order (part = exact chunk, role = its function and meaning). ` +
            `grammar: 1-3 key grammar points used. vocabulary: important words or phrases with meaning and a usage note (nuance, register). ` +
            `tip: one short tip on when to use it or a natural alternative. ` +
            `translation: a natural translation of the whole sentence. ` +
            `Format: {"translation":"...","structure":[{"part":"...","role":"..."}],"grammar":[{"point":"...","explanation":"..."}],` +
            `"vocabulary":[{"word":"...","meaning":"...","note":"..."}],"tip":"..."}`,
          `Sentence: ${text.trim()}`,
        ).then((value) => {
          writeStore(key, value)
          return value
        })
    result.catch(() => explanationCache.delete(key))
    explanationCache.set(key, result)
  }
  return result
}
