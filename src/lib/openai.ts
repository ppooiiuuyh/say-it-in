// OpenAI 호출 계층. UI는 이 파일의 함수만 쓰도록 해서,
// 나중에 모바일(Capacitor/Expo)로 옮기거나 서버 프록시로 바꿀 때 여기만 고치면 되게 한다.
import OpenAI from 'openai'
import type { Settings } from './settings'

export type ChatMessage = { role: 'user' | 'assistant'; content: string }

function client(settings: Settings) {
  // BYOK: 사용자 본인 키를 브라우저에서 직접 쓰는 구조라 허용한다.
  return new OpenAI({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true })
}

async function ask(settings: Settings, instructions: string, input: string) {
  const res = await client(settings).responses.create({
    model: settings.model,
    instructions,
    input,
  })
  return res.output_text
}

async function askJson<T>(settings: Settings, instructions: string, input: string): Promise<T> {
  const text = await ask(settings, `${instructions}\nRespond with JSON only, no code fences.`, input)
  return JSON.parse(text) as T
}

function transcript(history: ChatMessage[]) {
  return history.map((m) => `${m.role === 'user' ? 'Learner' : 'Partner'}: ${m.content}`).join('\n')
}

/** 대화 상대(파트너)의 다음 말 */
export function partnerReply(settings: Settings, history: ChatMessage[]) {
  return ask(
    settings,
    `You are a friendly conversation partner helping a Korean learner practice ${settings.targetLanguage}. ` +
      `Reply naturally in ${settings.targetLanguage}, 1-3 short sentences, and keep the conversation going.`,
    transcript(history),
  )
}

/** 내가 할 수 있는 말 후보 */
export function suggestReplies(settings: Settings, history: ChatMessage[]) {
  return askJson<{ suggestions: { text: string; ko: string }[] }>(
    settings,
    `Suggest 3 natural replies the learner could say next in ${settings.targetLanguage}, ` +
      `from simple to more advanced. Format: {"suggestions":[{"text":"...","ko":"한국어 뜻"}]}`,
    transcript(history),
  )
}

/** 한국어로 하고 싶은 말 → 목표 언어 표현 제안 */
export function suggestFromKorean(settings: Settings, history: ChatMessage[], korean: string) {
  return askJson<{ suggestions: { text: string; note: string }[] }>(
    settings,
    `The learner wants to say the Korean sentence below in ${settings.targetLanguage}, fitting this conversation. ` +
      `Give 2-3 natural options with a short Korean note on nuance. ` +
      `Format: {"suggestions":[{"text":"...","note":"뉘앙스 설명"}]}`,
    `Conversation:\n${transcript(history)}\n\nKorean: ${korean}`,
  )
}

export type Feedback = {
  score: number
  corrected: string
  comments: string[]
}

/** 내 답변 평가·피드백 */
export function evaluateReply(settings: Settings, history: ChatMessage[], reply: string) {
  return askJson<Feedback>(
    settings,
    `Evaluate the learner's ${settings.targetLanguage} reply in context. ` +
      `score: 1-5 for naturalness and correctness. corrected: a natural corrected version (same as the reply if already good). ` +
      `comments: up to 3 short tips in Korean. Format: {"score":4,"corrected":"...","comments":["..."]}`,
    `Conversation:\n${transcript(history)}\n\nLearner reply: ${reply}`,
  )
}
