// 오늘의 대화 제안 프롬프트 (Edge Function 전용).
// 1) daily: 연습 언어 × 수준마다 상황 3개 (설정은 영어, 제목은 모든 사용자 언어로)
// 2) turns: 처음 열 때 한 번, 연습 언어로 된 앞부분 대화
// 3) locale: 처음 열 때 사용자 언어마다 한 번, 장면·번역·문장별 설명
import { TONE_IDS, VOCAB_IDS } from './prompts.ts'

export const LANGUAGE_IDS = ['한국어', 'English', '日本語', '中文', 'Español', 'Français', 'Deutsch', 'Tiếng Việt']
export const LEVEL_IDS = ['beginner', 'intermediate', 'advanced']
export const SUGGESTIONS_PER_DAY = 3

export type Brief = {
  situation: string
  titles: Record<string, string>
  tone: string
  vocabLevel: string
  setting: string
  myRole: string
  partnerRole: string
  goal: string
}
export type Turn = { role: 'user' | 'assistant'; content: string }

const JSON_ONLY = '\nRespond with JSON only, no code fences.'

export function dailyPrompt(target: string, level: string, recent: string[]) {
  const instructions =
    `You plan role-play speaking practice for a ${level} learner of ${target}. ` +
    `Create ${SUGGESTIONS_PER_DAY} distinct, realistic everyday situations that suit this level, ` +
    `mixing areas such as daily life, travel, work, school, shopping, health and social life. ` +
    `Make them specific and fresh (a concrete place and a small twist), not generic. ` +
    `For each: situation = short English title; titles = an object with a short, natural title for each of these ` +
    `app languages, written the way a native app would phrase it: ${LANGUAGE_IDS.join(', ')}; ` +
    `tone (${TONE_IDS.join(', ')}) and vocabLevel (${VOCAB_IDS.join(', ')}) that fit the situation and the level; ` +
    `setting = 2-3 English sentences describing where the learner is and what is happening; ` +
    `myRole, partnerRole, goal = short English phrases (the learner's role, the partner's role, the learner's goal). ` +
    `Format: {"scenarios":[{"situation":"...","titles":{"한국어":"...",...},"tone":"...","vocabLevel":"...",` +
    `"setting":"...","myRole":"...","partnerRole":"...","goal":"..."}]}`
  const input = recent.length
    ? `Avoid repeating these recent situations:\n${recent.map((s) => `- ${s}`).join('\n')}`
    : '(no recent situations)'
  return { instructions: instructions + JSON_ONLY, input }
}

export function turnsPrompt(target: string, level: string, b: Brief) {
  const instructions =
    `Write the opening of a role-play conversation in ${target} for a ${level} learner. ` +
    `Situation: ${b.situation}. Scene: ${b.setting} Learner: ${b.myRole}. Partner: ${b.partnerRole}. ` +
    `Learner's goal: ${b.goal}. Tone: ${b.tone}. Vocabulary level: ${b.vocabLevel}. ` +
    `Write exactly 5 lines alternating Partner, Learner, Partner, Learner, Partner, so the learner speaks next. ` +
    `Learner lines are natural model answers at the learner's level. Each line is 1-2 short sentences, ` +
    `only in ${target}. Stop before the goal is reached so the learner can continue. ` +
    `Format: {"turns":[{"role":"assistant","content":"..."},{"role":"user","content":"..."},...]} ` +
    `(assistant = Partner, user = Learner)`
  return { instructions: instructions + JSON_ONLY, input: '(write the opening)' }
}

export function localePrompt(target: string, level: string, native: string, b: Brief, turns: Turn[]) {
  const instructions =
    `You prepare a ${target} role-play lesson for a ${level} learner whose native language is ${native}. ` +
    `Write everything in natural, native-sounding ${native} (not a literal translation); ` +
    `keep quoted ${target} words as they are. ` +
    `scene: description = 3-5 vivid sentences addressed to the learner (where they are, what is happening, ` +
    `who they talk to); myRole, partnerRole, goal = short phrases. ` +
    `lines: for each conversation line, in the same order: translation = natural ${native} translation; ` +
    `explanation = {"structure":[{"part":"exact chunk","role":"its function and meaning"}],` +
    `"grammar":[{"point":"...","explanation":"..."}] (1-3 key points),` +
    `"vocabulary":[{"word":"...","meaning":"...","note":"nuance or register"}],` +
    `"tip":"one short tip on when to use it or a natural alternative"}. ` +
    `Format: {"scene":{"description":"...","myRole":"...","partnerRole":"...","goal":"..."},` +
    `"lines":[{"translation":"...","explanation":{...}}]}`
  const input =
    `Situation: ${b.situation}\nScene: ${b.setting}\nLearner: ${b.myRole}\nPartner: ${b.partnerRole}\nGoal: ${b.goal}\n` +
    `Conversation:\n${turns.map((t, i) => `${i + 1}. ${t.role === 'user' ? 'Learner' : 'Partner'}: ${t.content}`).join('\n')}`
  return { instructions: instructions + JSON_ONLY, input }
}
