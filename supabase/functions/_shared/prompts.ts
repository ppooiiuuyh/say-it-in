// AI 요청별 프롬프트 만들기. 앱(BYOK 모드)과 Edge Function(서버 모드)이 같이 쓴다.
// Deno와 Vite 양쪽에서 읽히도록 다른 모듈에 의존하지 않는다 (타입도 여기서 구조만 정의).

export const TONE_IDS = ['casual', 'friendly', 'polite', 'formal'] as const
export const VOCAB_IDS = ['basic', 'everyday', 'rich', 'native'] as const

export type Profile = { nativeLanguage: string; targetLanguage: string; level: string }
export type PromptScene = { description: string; myRole: string; partnerRole: string; goal: string }
export type PromptSession = { situation: string; tone: string; vocabLevel: string; scene?: PromptScene }
export type Turn = { role: 'user' | 'assistant'; content: string }

type Base = { profile: Profile; session: PromptSession }

/** 앱이 보내는 AI 요청. 서버는 이걸 받아 프롬프트를 직접 만든다 */
export type AiRequest = Base &
  (
    | { task: 'brief'; thread: Turn[]; reroll?: boolean }
    | { task: 'sketch'; history: Turn[]; thread: Turn[]; draft: string }
    | { task: 'partner'; history: Turn[] }
    | { task: 'suggest'; history: Turn[] }
    | { task: 'fromNative'; history: Turn[]; sentence: string }
    | { task: 'evaluate'; history: Turn[]; reply: string }
    | { task: 'explain'; text: string }
  )

export type AiTask = AiRequest['task']
export const AI_TASKS: AiTask[] = ['brief', 'sketch', 'partner', 'suggest', 'fromNative', 'evaluate', 'explain']

function transcript(history: Turn[]) {
  return history.map((m) => `${m.role === 'user' ? 'Learner' : 'Partner'}: ${m.content}`).join('\n')
}

function sideTranscript(thread: Turn[]) {
  return thread.map((m) => `${m.role === 'user' ? 'Learner' : 'You'}: ${m.content}`).join('\n')
}

function context(p: Profile, session: PromptSession) {
  const scene = session.scene
  return (
    `Learner's native language: ${p.nativeLanguage}. Practicing: ${p.targetLanguage}. ` +
    `Learner level: ${p.level}. Situation: ${session.situation}. ` +
    (scene
      ? `Scene: ${scene.description} Learner's role: ${scene.myRole}. Partner's role (you): ${scene.partnerRole}. ` +
        `Learner's goal: ${scene.goal}. `
      : '') +
    `Conversation tone: ${session.tone}. Vocabulary level: ${session.vocabLevel}.`
  )
}

const JSON_ONLY = '\nRespond with JSON only, no code fences.'

/** 요청 → OpenAI에 보낼 instructions·input (모든 응답은 JSON) */
export function buildPrompt(req: AiRequest): { instructions: string; input: string } {
  const p = req.profile
  const s = req.session
  const ctx = context(p, s)
  let instructions: string
  let input: string

  switch (req.task) {
    case 'brief': {
      const reroll = !!req.reroll
      instructions =
        `You set up a role-play scene for a learner practicing ${p.targetLanguage}. ${ctx} ` +
        `Write the scene in ${p.nativeLanguage}: description is vivid prose of 3-5 sentences addressed to the learner ` +
        `(where they are, what is happening, who they will talk to). myRole, partnerRole, goal: short phrases in ${p.nativeLanguage}. ` +
        (reroll && s.scene
          ? `Create a NEW scene for the same situation that is clearly different from the current scene ` +
            `(different place details, characters, or twist), while still honoring every learner request in the thread. `
          : `If the learner asked for changes in the thread, revise the current scene to reflect all of them. `) +
        `If the learner asks to swap roles, exchange myRole and partnerRole, rewrite the description from the learner's new role, ` +
        `and give a goal that fits that new role. ` +
        (s.scene
          ? `Change tone (${TONE_IDS.join(', ')}) or vocabLevel (${VOCAB_IDS.join(', ')}) ` +
            `only if the learner asks for it or the revised scene clearly requires it; otherwise keep the current values. `
          : `Choose the tone (${TONE_IDS.join(', ')}) and vocabLevel (${VOCAB_IDS.join(', ')}) ` +
            `that best fit this situation and the learner's level. `) +
        `reply: one short sentence in ${p.nativeLanguage} saying what you changed ` +
        `(for a new scene, what is different; empty string if there were no requests). ` +
        `Format: {"scene":{"description":"...","myRole":"...","partnerRole":"...","goal":"..."},"tone":"...","vocabLevel":"...","reply":"..."}`
      input =
        `Current scene: ${s.scene ? JSON.stringify(s.scene) : '(none yet)'}\n` +
        `Thread:\n${req.thread.length ? sideTranscript(req.thread) : '(no requests)'}`
      break
    }
    case 'sketch':
      instructions =
        `You are a friendly language coach. The learner is drafting their next message in a ${p.targetLanguage} ` +
        `role-play and asks you questions before sending it. ${ctx} ` +
        `The draft and the questions may be written in ${p.nativeLanguage}, ${p.targetLanguage}, or a mix of both. ` +
        `Answer the learner's latest question in ${p.nativeLanguage}, briefly and concretely (2-4 sentences). ` +
        `revised: the full improved draft in ${p.targetLanguage}. If the draft is not entirely in ${p.targetLanguage}, ` +
        `always provide revised as a natural ${p.targetLanguage} version of what the learner means. ` +
        `If the learner asks you to polish or refine it, always give revised: keep their meaning, make it sound ` +
        `natural for this situation and tone at their level, and say in reply what you changed and why. ` +
        `Otherwise, if the draft is already good ${p.targetLanguage} and no change helps, use an empty string. ` +
        `Format: {"reply":"...","revised":"..."}`
      input =
        `Conversation so far:\n${transcript(req.history)}\n\nCurrent draft: ${req.draft || '(empty)'}\n\n` +
        `Coaching thread:\n${sideTranscript(req.thread)}`
      break
    case 'partner':
      instructions =
        `You are a conversation partner helping a learner practice ${p.targetLanguage}. ${ctx} ` +
        `Play your role in the situation. The learner may write in any language (often ${p.nativeLanguage}) ` +
        `when they cannot say it in ${p.targetLanguage} yet; understand them and carry on as if they had said it. ` +
        `Always reply only in ${p.targetLanguage}, 1-3 short sentences, ` +
        `matching the tone and vocabulary level, and keep the conversation going. ` +
        (req.history.length === 0 ? 'This is the opening line, so start the conversation. ' : '') +
        `translation: the same reply translated into ${p.nativeLanguage}. ` +
        `Format: {"text":"...","translation":"..."}`
      input = req.history.length ? transcript(req.history) : '(no messages yet)'
      break
    case 'suggest':
      instructions =
        `${ctx} Suggest 3 natural replies the learner could say next in ${p.targetLanguage}, ` +
        `from simple to more advanced, fitting the tone. meaning: translation in ${p.nativeLanguage}. ` +
        `Format: {"suggestions":[{"text":"...","meaning":"..."}]}`
      input = transcript(req.history)
      break
    case 'fromNative':
      instructions =
        `${ctx} The learner wants to say the sentence below in ${p.targetLanguage}, ` +
        `fitting this conversation and tone. Give 2-3 natural options with a short note on nuance in ${p.nativeLanguage}. ` +
        `Format: {"suggestions":[{"text":"...","note":"..."}]}`
      input = `Conversation:\n${transcript(req.history)}\n\nSentence: ${req.sentence}`
      break
    case 'evaluate':
      instructions =
        `${ctx} Evaluate the learner's reply in context, including whether it fits the tone. ` +
        `If the reply is written in ${p.targetLanguage} (even partly): score 1-5 for naturalness and correctness, ` +
        `corrected: a natural corrected version (same as the reply if already good). ` +
        `If the reply is written entirely in another language: score 0, corrected: how to say it naturally in ` +
        `${p.targetLanguage} for this situation, and comments: tips on key words or patterns to say it next time. ` +
        `comments: up to 3 short tips in ${p.nativeLanguage}. Format: {"score":4,"corrected":"...","comments":["..."]}`
      input = `Conversation:\n${transcript(req.history)}\n\nLearner reply: ${req.reply}`
      break
    case 'explain':
      instructions =
        `You are a ${p.targetLanguage} teacher explaining a sentence to a ${p.level} learner ` +
        `whose native language is ${p.nativeLanguage}. ${ctx} ` +
        `All explanations must be in ${p.nativeLanguage}; keep quoted ${p.targetLanguage} words as they are. ` +
        `structure: split the sentence into meaningful chunks in order (part = exact chunk, role = its function and meaning). ` +
        `grammar: 1-3 key grammar points used. vocabulary: important words or phrases with meaning and a usage note (nuance, register). ` +
        `tip: one short tip on when to use it or a natural alternative. ` +
        `translation: a natural translation of the whole sentence. ` +
        `Format: {"translation":"...","structure":[{"part":"...","role":"..."}],"grammar":[{"point":"...","explanation":"..."}],` +
        `"vocabulary":[{"word":"...","meaning":"...","note":"..."}],"tip":"..."}`
      input = `Sentence: ${req.text.trim()}`
      break
  }
  return { instructions: instructions + JSON_ONLY, input }
}
