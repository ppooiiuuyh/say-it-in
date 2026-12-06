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
      const fresh = reroll || !s.scene
      instructions =
        `You set up a role-play scene for a learner practicing ${p.targetLanguage}. ${ctx} ` +
        `Write the scene in ${p.nativeLanguage}: description is vivid prose of 3-5 sentences addressed to the learner ` +
        `(where they are, what is happening, who they will talk to). myRole, partnerRole, goal: short phrases in ${p.nativeLanguage}. ` +
        (reroll && s.scene
          ? `Throw away the current scene and create a completely NEW one for the same situation: a different topic or premise, setting and characters. ` +
            `Do not reuse anything from the current scene except the learner's requests in the thread. `
          : `If the learner asked for changes in the thread, revise the current scene to reflect all of them. `) +
        (fresh
          ? `Avoid the most obvious, cliché take on this situation (the first idea anyone would think of), ` +
            `but keep it believable: something real people would genuinely run into or argue about, specific and fun to talk through, ` +
            `never random or absurd for its own sake. ` +
            `If the situation is a chat, debate, or small talk between friends, ${topicInstruction()} ` +
            `Keep it wholesome and safe in any culture: no crime, violence, death, ghosts or the supernatural, religion, politics, ` +
            `alcohol, gambling, dating or romance, bodies or gender, sexuality or LGBTQ themes, diets or veganism ` +
            `(e.g. eating plants or animals), or making fun of real people. If you add a food, pick one with no religious or ` +
            `cultural taboo (e.g. no pork, beef, or alcohol). ` +
            `Keep the setting plain (friends hanging out) with no extra twists, and have the friend ask or claim it in one ` +
            `short, instantly understandable line in the description, then take a strong, funny stance on it. ` +
            `Otherwise, use this angle for the scene: ${pick(SCENE_ANGLES)}. `
          : '') +
        `If the learner asks to swap roles, exchange myRole and partnerRole, rewrite the description from the learner's new role, ` +
        `and give a goal that fits that new role. ` +
        (s.scene
          ? `Change tone (${TONE_IDS.join(', ')}) or vocabLevel (${VOCAB_IDS.join(', ')}) ` +
            `only if the learner asks for it or the revised scene clearly requires it; otherwise keep the current values. `
          : `Choose the tone (${TONE_IDS.join(', ')}) and vocabLevel (${VOCAB_IDS.join(', ')}) ` +
            `that best fit this situation and the learner's level. `) +
        `goal: one concrete, specific task for this scene in plain words (e.g. "pick one side and give two reasons", ` +
        `"order a drink with less ice"); no filler like "have fun", "enjoyably", or "playfully". ` +
        `description, myRole, partnerRole, goal, and reply are app text addressed to the learner: always write them in a ` +
        `consistent polite, friendly register (in Korean, 해요체 with "당신" or no pronoun; never 반말), whatever the scene's tone. ` +
        `The tone applies only to the role-play dialogue itself, including any line the partner says in quotes inside the description. ` +
        `reply: one short sentence in ${p.nativeLanguage} saying what you changed ` +
        `(for a new scene, what is different; empty string if there were no requests). ` +
        `Format: {"scene":{"description":"...","myRole":"...","partnerRole":"...","goal":"..."},"tone":"...","vocabLevel":"...","reply":"..."}`
      input =
        (reroll && s.scene
          ? `Scene to replace (do not reuse): ${JSON.stringify(s.scene)}\n`
          : `Current scene: ${s.scene ? JSON.stringify(s.scene) : '(none yet)'}\n`) +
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

/** 새 장면을 뽑을 때마다 다른 쪽으로 가도록 주는 방향. 억지 소재가 아니라 실제로 있을 법한 것만 */
// 수다·논쟁형 상황: 친구끼리 실제로 진지하게 붙는 흔한 논쟁 유형
const TOPIC_IDEAS = [
  'If we were in a disaster movie, which of us would be the one who trips while running?',
  'Would you rather have 100 chicken-sized horses or one horse-sized chicken as pets?',
  'If you went back to being 8 years old with all your memories, what would you do first?',
  'If animals could talk, which one would be the rudest?',
  'Could you win a staring contest with a goose? Be honest.',
  'If you had to eat only one food for the rest of your life, what would it be?',
  'Would you rather always have to sing instead of talk, or dance everywhere you walk?',
  'What is the most useless superpower you would still want?',
  'If your pet could talk for one minute, what would it say about you?',
  'Is cereal a soup?',
  'Would you rather have fingers as long as your legs or legs as short as your fingers?',
  'If you could shrink and live inside a snow globe (a glass ball with a tiny snowy town), what would you put in it?',
  'What would you name your band if you started one tomorrow?',
  'Would you rather sneeze confetti or hiccup bubbles?',
  'If you could only keep one app on your phone, which one?',
  'How long could you survive in the wild with just the stuff in your pockets right now?',
  'Which cartoon character would be the worst roommate?',
  'If you woke up 10 centimeters tall for a day, what is the first thing you would do?',
  'Would you rather know every language or be able to talk to animals?',
  'If the two of us opened a tiny restaurant, what would be on the menu?',
  'What is the dumbest way you could win a million dollars?',
  'Would you rather be a giant hamster or a tiny elephant?',
  'If you could ban one annoying sound from the world forever, what goes?',
  'Who would win a cooking contest: a bear or a raccoon?',
  'If you were a sidekick in a movie, what would your useless special skill be?',
  'Would you rather never use the internet again or never eat your favorite food again?',
  'What silly thing would you do if you were invisible for one hour?',
  'If you had to be stuck in a video game world forever, which game?',
  'Is a hot dog a sandwich?',
  'Is a taco a sandwich?',
  'Is a pancake a kind of bread or a kind of cake?',
  'Is water wet?',
  'Is a tomato a fruit or a vegetable when it is on a pizza?',
  'Does a straw have one hole or two?',
  'Is a strawberry still a strawberry if you blend it into a smoothie?',
  'Which of our friends would survive the longest on a desert island?',
  // 망상형 (INFP 감성)
  'If you lived one day as a cat, what would you do?',
  'If our lives were a movie, how many minutes in are we right now?',
  'What if dreams are the real world and this is the dream?',
  'If you could live inside any painting, which one and what would you do there?',
  'If your life had a soundtrack, what song plays when you walk into a room?',
  'If you met your 80-year-old self, what would you ask first?',
  'If the moon disappeared tonight, what would you miss most?',
  'If you could hear what clouds are thinking, what would they be talking about?',
  'If there is a parallel universe, what is the other you doing right now?',
  'If you could live in a world from a book or movie, but only as a background extra, which one?',
  'If memories could be sold, which one would you never sell?',
  'If you were a season, which one and why?',
]
// 그 밖의 상황: 장면에 생기는 일
const SCENE_ANGLES = [
  'a small unexpected problem that comes up on the spot',
  'a bit of time pressure',
  'a harmless misunderstanding',
  'a special occasion that shapes the conversation',
  'a local or cultural detail that matters',
  'the other person is unusually chatty, tired, or in a hurry',
  'something the learner wants is sold out or unavailable',
  'the learner has a specific preference or restriction to explain',
]

const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)]

/** 절반은 목록에서 그대로, 절반은 목록 몇 개를 예시로 주고 같은 결의 새 질문을 만들게 한다 (같은 주제가 자주 반복되지 않게) */
function topicInstruction() {
  if (Math.random() < 0.5)
    return `the topic is exactly this silly or daydream-like question (translate it naturally): "${pick(TOPIC_IDEAS)}".`
  const examples = [...TOPIC_IDEAS].sort(() => Math.random() - 0.5).slice(0, 4)
  return (
    `invent a brand-new silly or daydream-like question in the same spirit as these examples, but not one of them ` +
    `(short, instantly understandable, the kind friends actually toss around): ${examples.map((e) => `"${e}"`).join(' ')}.`
  )
}
