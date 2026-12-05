// Say It In AI 프록시. 앱은 OpenAI 키 없이 이 함수만 부른다.
// 1) Supabase 로그인(익명 포함) 사용자 확인 → 2) 하루 사용량 상한 확인
// 3) 프롬프트를 서버에서 만들어 OpenAI 호출 → 4) 사용량 기록 → 5) 모델 응답 텍스트(JSON)를 그대로 돌려줌
// 파싱·화면 표시는 앱이 한다.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { AI_TASKS, buildPrompt, type AiRequest } from '../_shared/prompts.ts'
import {
  dailyPrompt,
  LANGUAGE_IDS,
  LEVEL_IDS,
  localePrompt,
  SUGGESTIONS_PER_DAY,
  turnsPrompt,
  type Brief,
  type Turn,
} from '../_shared/suggestions.ts'

const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY') ?? ''
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

/** 서버가 허용하는 모델. 첫 번째가 기본값. 비싼 모델은 비밀값으로 열 때만 쓴다 */
const ALLOWED_MODELS = (Deno.env.get('AI_ALLOWED_MODELS') ?? 'gpt-6-luna')
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean)
/** 공정 사용 상한: 사용자 1명이 하루(UTC)에 부를 수 있는 횟수. 정상 사용자는 닿지 않는 선 */
const DAILY_LIMIT = Number(Deno.env.get('AI_DAILY_LIMIT') ?? '500')
/**
 * 기기 식별값이 없는 게스트(웹)의 하루 상한. 웹은 브라우저 데이터를 지우면 새 게스트가 되므로 더 낮게 둔다.
 * 앱 게스트는 기기(ANDROID_ID 해시) 기준으로 DAILY_LIMIT를 센다 → 재설치해도 한도가 다시 생기지 않는다.
 * (기기 해시는 앱이 보내는 값이라 위조할 수 있다. 막으려면 Play Integrity 검증을 붙인다: docs/device-id.md)
 */
const WEB_GUEST_DAILY_LIMIT = Number(Deno.env.get('AI_WEB_GUEST_DAILY_LIMIT') ?? '30')
/**
 * 무료 요금제 한도 (구독자는 공정 사용 상한만 적용). 숫자는 아직 확정 전이라 비밀값으로 바꾼다.
 * - 하루 메시지: 사용자가 보낸 대화 메시지 수(상대 답장 요청 중 사용자 입력이 있는 것). 첫 인사·후보·설명 등은 안 셈
 * - 스케치: 대화(채팅) 하나당 횟수. 무료 5회(사용자 결정 2026-12-05), 구독자 30회
 */
const FREE_DAILY_MESSAGES = Number(Deno.env.get('FREE_DAILY_MESSAGES') ?? '20')
const SKETCH_PER_CHAT = Number(Deno.env.get('SKETCH_PER_CHAT') ?? '10')
const SKETCH_PER_CHAT_PRO = Number(Deno.env.get('SKETCH_PER_CHAT_PRO') ?? '30')
// 할 말 후보 다시 뽑기: 무료는 차례마다 1번
const FREE_SUGGEST_REROLLS = Number(Deno.env.get('FREE_SUGGEST_REROLLS') ?? '1')
/**
 * 구독자 고품질 음성(OpenAI TTS). 무료 사용자는 기기 내장 음성만 쓴다.
 * TODO(TTS): gpt-4o-mini-tts는 2027-01-06 종료 예정. 그 전에 Azure 등 다른 TTS로 옮길 것 (docs/tts.md)
 */
const TTS_MODEL = Deno.env.get('TTS_MODEL') ?? 'gpt-4o-mini-tts'
const TTS_VOICES = ['marin', 'cedar', 'coral', 'sage', 'shimmer', 'ash', 'verse', 'ballad']
const TTS_MAX_CHARS = 1000
const KST_OFFSET_MS = 9 * 60 * 60 * 1000

/** 한국 시간 기준 오늘 0시와 내일 0시 (하루 한도는 한국 자정에 초기화) */
function kstDay() {
  const now = Date.now()
  const start = Math.floor((now + KST_OFFSET_MS) / 86_400_000) * 86_400_000 - KST_OFFSET_MS
  return { since: new Date(start).toISOString(), resetAt: new Date(start + 86_400_000).toISOString() }
}
/** 요청 본문 최대 크기와, 프롬프트에 넣을 최근 대화 수 */
const MAX_BODY_BYTES = 64_000
const MAX_TURNS = 40

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

function deviceHashOf(body: { device?: { hash?: unknown } }) {
  const hash = body.device?.hash
  return typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash) ? hash : null
}

/** 오늘 보낸 메시지 수 (무료 한도용). 게스트는 기기 기준 */
async function messagesToday(userId: string, deviceHash: string | null, guest: boolean, since: string) {
  let q = admin
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('ok', true)
    .eq('task', 'partner')
    .not('input', 'is', null)
    .gte('created_at', since)
  q = guest && deviceHash ? q.eq('device_hash', deviceHash) : q.eq('user_id', userId)
  const { count, error } = await q
  if (error) console.error('message count failed', error)
  return error ? 0 : (count ?? 0)
}

async function limitsFor(user: { id: string; is_anonymous?: boolean }, deviceHash: string | null) {
  const guest = !!user.is_anonymous
  const { since, resetAt } = kstDay()
  const subscribed = await isPro(user)
  return {
    plan: subscribed ? 'pro' : 'free',
    freeDailyMessages: FREE_DAILY_MESSAGES,
    sketchPerChat: SKETCH_PER_CHAT,
    sketchPerChatPro: SKETCH_PER_CHAT_PRO,
    freeSuggestRerolls: FREE_SUGGEST_REROLLS,
    messagesUsed: await messagesToday(user.id, deviceHash, guest, since),
    resetAt,
  }
}

/** 개발자 명단(dev_testers)에 있으면 그 행, 없으면 null */
async function devTester(userId: string) {
  const { data, error } = await admin.from('dev_testers').select('plan_override').eq('user_id', userId).maybeSingle()
  if (error) console.error('dev tester check failed', error)
  return data as { plan_override: 'free' | 'pro' | null } | null
}

/** 유료 혜택을 줄지. 개발자 테스트 설정이 있으면 그것이 먼저, 없으면 실제 구독 (게스트는 구독이 없다) */
async function isPro(user: { id: string; is_anonymous?: boolean }) {
  const override = (await devTester(user.id))?.plan_override
  if (override) return override === 'pro'
  return !user.is_anonymous && (await hasActiveSubscription(user.id))
}

/** 개발자 버전에서 요금제 바꾸기. 명단에 있는 계정만 된다. plan이 'real'이면 실제 구독 상태로 돌아간다 */
async function setDevPlan(user: { id: string }, plan: unknown) {
  if (plan !== 'free' && plan !== 'pro' && plan !== 'real') return json(400, { error: 'bad_request' })
  if (!(await devTester(user.id))) return json(403, { error: 'not_dev_tester' })
  const { error } = await admin
    .from('dev_testers')
    .update({ plan_override: plan === 'real' ? null : plan, updated_at: new Date().toISOString() })
    .eq('user_id', user.id)
  if (error) return json(500, { error: 'update_failed' })
  return json(200, { plan })
}

/** 결제가 붙으면 subscriptions에 행이 생긴다. 지금은 아무도 없어 모두 무료 */
async function hasActiveSubscription(userId: string) {
  const { data, error } = await admin
    .from('subscriptions')
    .select('status, current_period_end')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) {
    console.error('subscription check failed', error)
    return false
  }
  return (
    !!data &&
    data.status === 'active' &&
    (!data.current_period_end || data.current_period_end > new Date().toISOString())
  )
}

/** 대화 기록은 최근 것만 남긴다 (긴 대화의 원가 증가 방지) */
function trim(req: AiRequest): AiRequest {
  const r = { ...req } as Record<string, unknown>
  for (const key of ['history', 'thread']) {
    const list = r[key]
    if (Array.isArray(list)) r[key] = list.slice(-MAX_TURNS)
  }
  return r as AiRequest
}

function valid(req: unknown): req is AiRequest {
  const r = req as AiRequest
  return (
    !!r &&
    AI_TASKS.includes(r.task) &&
    typeof r.profile?.nativeLanguage === 'string' &&
    typeof r.profile?.targetLanguage === 'string' &&
    typeof r.session?.situation === 'string'
  )
}

/** 이번 호출에서 새로 들어온 사용자 입력만 (앞 대화 전체는 매번 다시 오므로 저장하지 않는다) */
function newInput(req: AiRequest): string | null {
  const lastUser = (list: { role: string; content: string }[]) => {
    const last = list.at(-1)
    return last?.role === 'user' ? last.content : null
  }
  switch (req.task) {
    case 'partner':
      // 첫 인사면 입력이 없다. 장면 정보는 brief 기록에 있다
      return lastUser(req.history)
    case 'brief':
      return lastUser(req.thread) ?? (req.reroll ? '(reroll)' : `(situation) ${req.session.situation}`)
    case 'sketch':
      return JSON.stringify({ draft: req.draft, question: lastUser(req.thread) })
    case 'fromNative':
      return req.sentence
    case 'evaluate':
      return req.reply
    case 'explain':
      return req.text
    case 'suggest':
      // 차례마다 후보를 몇 번 뽑았는지 세려고, 대화 길이를 차례 표시로 남긴다
      return `turn:${req.history.length}`
  }
}

type OpenAIResponse = {
  output?: { type: string; content?: { type: string; text?: string }[] }[]
  usage?: { input_tokens?: number; output_tokens?: number; output_tokens_details?: { reasoning_tokens?: number } }
}

function outputText(res: OpenAIResponse) {
  return (res.output ?? [])
    .filter((o) => o.type === 'message')
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === 'output_text')
    .map((c) => c.text ?? '')
    .join('')
}

// ── 오늘의 대화 제안 ──
// 매일 상황만 미리 만들고(cron → action 'daily'), 앞부분 대화·사용자 언어별 설명은 처음 열 때 만들어 저장한다.
// 같은 것을 동시에 처음 열면 먼저 온 요청이 잠금을 잡고 만들고, 나머지는 결과가 저장될 때까지 기다린다.
const LOCK_STALE_MS = 90_000
const WAIT_MS = 60_000

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const staleCutoff = () => new Date(Date.now() - LOCK_STALE_MS).toISOString()

/** 기다리며 다시 확인. 결과가 생기면 돌려주고, 시간이 지나면 null */
async function waitFor<T>(check: () => Promise<T | null>): Promise<T | null> {
  const until = Date.now() + WAIT_MS
  while (Date.now() < until) {
    const value = await check()
    if (value) return value
    await sleep(1500)
  }
  return null
}

/** 제안 생성용 OpenAI 호출. 비용은 사용자 없이(user_id null) ai_usage에 남긴다 */
/** 깨진 JSON이 오면 한 번 더 만든다 */
async function generate<T>(task: string, prompt: { instructions: string; input: string }, logInput: string) {
  try {
    return await generateOnce<T>(task, prompt, logInput)
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e
    console.error('bad json, retrying', task, logInput)
    return await generateOnce<T>(task, prompt, logInput)
  }
}

async function generateOnce<T>(task: string, prompt: { instructions: string; input: string }, logInput: string) {
  const model = ALLOWED_MODELS[0]
  const started = Date.now()
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    // json_object: 모델이 괄호를 틀려 깨진 JSON을 내는 일을 막는다
    body: JSON.stringify({
      model,
      instructions: prompt.instructions,
      // json_object 형식은 input에 'JSON'이라는 말이 있어야 한다
      input: `${prompt.input}\n\n(Respond in JSON.)`,
      reasoning: { effort: 'low' },
      text: { format: { type: 'json_object' } },
    }),
  })
  const base = { user_id: null, task, model, input: logInput, latency_ms: 0 }
  if (!res.ok) {
    const detail = await res.text()
    await admin
      .from('ai_usage')
      .insert({
        ...base,
        latency_ms: Date.now() - started,
        ok: false,
        error: `openai ${res.status}: ${detail.slice(0, 500)}`,
      })
    throw new Error(`openai ${res.status}`)
  }
  const result = (await res.json()) as OpenAIResponse
  const text = outputText(result)
  await admin
    .from('ai_usage')
    .insert({
      ...base,
      latency_ms: Date.now() - started,
      output: text,
      input_tokens: result.usage?.input_tokens ?? 0,
      output_tokens: result.usage?.output_tokens ?? 0,
      reasoning_tokens: result.usage?.output_tokens_details?.reasoning_tokens ?? 0,
    })
  return JSON.parse(text) as T
}

type ScenarioRow = {
  id: string
  day: string
  target_language: string
  level: string
  idx: number
  brief: Brief
  turns: Turn[] | null
}

const kstToday = () => new Date(Date.now() + KST_OFFSET_MS).toISOString().slice(0, 10)

async function scenariosOf(day: string, target: string, level: string) {
  const { data } = await admin
    .from('daily_scenarios')
    .select('id, day, target_language, level, idx, brief, turns')
    .eq('day', day)
    .eq('target_language', target)
    .eq('level', level)
    .order('idx')
  return (data ?? []) as ScenarioRow[]
}

/** 오늘의 상황 3개를 돌려준다. 없으면 만든다(잠금) */
async function ensureDaily(target: string, level: string) {
  const day = kstToday()
  const existing = await scenariosOf(day, target, level)
  if (existing.length >= SUGGESTIONS_PER_DAY) return existing

  // 잠금 잡기: 처음이면 insert, 오래된 잠금(실패한 생성)이면 넘겨받는다
  const { data: inserted } = await admin
    .from('daily_batches')
    .upsert(
      { day, target_language: target, level },
      { onConflict: 'day,target_language,level', ignoreDuplicates: true },
    )
    .select()
  let mine = !!inserted?.length
  if (!mine) {
    const { data: taken } = await admin
      .from('daily_batches')
      .update({ locked_at: new Date().toISOString() })
      .eq('day', day)
      .eq('target_language', target)
      .eq('level', level)
      .eq('done', false)
      .lt('locked_at', staleCutoff())
      .select()
    mine = !!taken?.length
  }
  if (!mine) {
    return (
      (await waitFor(async () => {
        const rows = await scenariosOf(day, target, level)
        return rows.length >= SUGGESTIONS_PER_DAY ? rows : null
      })) ?? []
    )
  }

  // 최근 7일 상황은 피한다
  const since = new Date(Date.now() + KST_OFFSET_MS - 7 * 86_400_000).toISOString().slice(0, 10)
  const { data: recentRows } = await admin
    .from('daily_scenarios')
    .select('brief')
    .eq('target_language', target)
    .eq('level', level)
    .gte('day', since)
  const recent = (recentRows ?? []).map((r) => (r.brief as Brief).situation)
  const out = await generate<{ scenarios: Brief[] }>(
    'daily_scenarios',
    dailyPrompt(target, level, recent),
    `${target}|${level}`,
  )
  const rows = out.scenarios
    .slice(0, SUGGESTIONS_PER_DAY)
    .map((brief, idx) => ({ day, target_language: target, level, idx, brief }))
  const { error } = await admin.from('daily_scenarios').upsert(rows, { onConflict: 'day,target_language,level,idx' })
  if (error) throw error
  await admin
    .from('daily_batches')
    .update({ done: true })
    .eq('day', day)
    .eq('target_language', target)
    .eq('level', level)
  return await scenariosOf(day, target, level)
}

async function scenarioById(id: string) {
  const { data } = await admin
    .from('daily_scenarios')
    .select('id, day, target_language, level, idx, brief, turns')
    .eq('id', id)
    .maybeSingle()
  return data as ScenarioRow | null
}

/** 앞부분 대화(연습 언어). 없으면 만든다(잠금) */
async function ensureTurns(s: ScenarioRow): Promise<Turn[]> {
  if (s.turns) return s.turns
  const { data: taken } = await admin
    .from('daily_scenarios')
    .update({ turns_locked_at: new Date().toISOString() })
    .eq('id', s.id)
    .is('turns', null)
    .or(`turns_locked_at.is.null,turns_locked_at.lt."${staleCutoff()}"`)
    .select('id')
  if (!taken?.length) {
    const turns = await waitFor(async () => (await scenarioById(s.id))?.turns ?? null)
    if (!turns) throw new Error('turns timeout')
    return turns
  }
  const out = await generate<{ turns: Turn[] }>(
    'suggestion_turns',
    turnsPrompt(s.target_language, s.level, s.brief),
    s.id,
  )
  const turns = out.turns
    .filter((t) => (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string')
    .slice(0, 7)
  await admin.from('daily_scenarios').update({ turns }).eq('id', s.id)
  return turns
}

type LocaleContent = {
  scene: { description: string; myRole: string; partnerRole: string; goal: string }
  lines: { translation: string; explanation: Record<string, unknown> }[]
}

/** 사용자 언어별 장면·번역·설명. 없으면 만든다(잠금) */
async function ensureLocale(s: ScenarioRow, turns: Turn[], native: string): Promise<LocaleContent> {
  const read = async () => {
    const { data } = await admin
      .from('daily_scenario_locales')
      .select('content, locked_at')
      .eq('scenario_id', s.id)
      .eq('native_language', native)
      .maybeSingle()
    return data as { content: LocaleContent | null; locked_at: string } | null
  }
  const current = await read()
  if (current?.content) return current.content

  let mine = false
  if (!current) {
    const { data } = await admin
      .from('daily_scenario_locales')
      .upsert(
        { scenario_id: s.id, native_language: native },
        { onConflict: 'scenario_id,native_language', ignoreDuplicates: true },
      )
      .select()
    mine = !!data?.length
  } else if (current.locked_at < staleCutoff()) {
    const { data } = await admin
      .from('daily_scenario_locales')
      .update({ locked_at: new Date().toISOString() })
      .eq('scenario_id', s.id)
      .eq('native_language', native)
      .is('content', null)
      .lt('locked_at', staleCutoff())
      .select()
    mine = !!data?.length
  }
  if (!mine) {
    const content = await waitFor(async () => (await read())?.content ?? null)
    if (!content) throw new Error('locale timeout')
    return content
  }
  const content = await generate<LocaleContent>(
    'suggestion_locale',
    localePrompt(s.target_language, s.level, native, s.brief, turns),
    `${s.id}|${native}`,
  )
  await admin.from('daily_scenario_locales').update({ content }).eq('scenario_id', s.id).eq('native_language', native)
  return content
}

type SuggestBody = {
  action?: string
  targetLanguage?: unknown
  level?: unknown
  nativeLanguage?: unknown
  id?: unknown
}

/** 홈 목록: 내 연습 언어·수준의 오늘 제안 3개 (제목은 내 언어) */
async function listSuggestions(body: SuggestBody) {
  const target = String(body.targetLanguage)
  const level = String(body.level)
  const native = String(body.nativeLanguage)
  if (!LANGUAGE_IDS.includes(target) || !LEVEL_IDS.includes(level)) return json(200, { suggestions: [] })
  const rows = await ensureDaily(target, level)
  return json(200, {
    suggestions: rows.map((r) => ({
      id: r.id,
      title: r.brief.titles?.[native] ?? r.brief.titles?.English ?? r.brief.situation,
      tone: r.brief.tone,
      vocabLevel: r.brief.vocabLevel,
    })),
  })
}

/** 제안 열기: 장면 + 앞부분 대화(번역) + 문장별 설명 */
async function openSuggestion(body: SuggestBody) {
  const native = String(body.nativeLanguage)
  if (typeof body.id !== 'string' || !LANGUAGE_IDS.includes(native)) return json(400, { error: 'bad_request' })
  const s = await scenarioById(body.id)
  if (!s) return json(404, { error: 'not_found' })
  const turns = await ensureTurns(s)
  const locale = await ensureLocale(s, turns, native)
  return json(200, {
    session: {
      situation: s.brief.titles?.[native] ?? s.brief.situation,
      tone: s.brief.tone,
      vocabLevel: s.brief.vocabLevel,
      scene: locale.scene,
    },
    messages: turns.map((t, i) => ({ ...t, translation: locale.lines[i]?.translation })),
    explanations: Object.fromEntries(
      turns.map((t, i) => [t.content, { ...locale.lines[i]?.explanation, translation: locale.lines[i]?.translation }]),
    ),
  })
}

type TtsBody = {
  text?: unknown
  voice?: unknown
  instructions?: unknown
  speed?: unknown
  sessionId?: unknown
  device?: { platform?: unknown; hash?: unknown }
}

/** 구독자 고품질 음성: OpenAI TTS mp3를 그대로 돌려준다. 앱이 기기에서 캐시한다. 공정 사용 상한에 같이 센다 */
async function tts(user: { id: string; is_anonymous?: boolean }, body: TtsBody) {
  if (!(await isPro(user))) return json(403, { error: 'pro_only' })
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, TTS_MAX_CHARS) : ''
  if (!text) return json(400, { error: 'bad_request' })
  const voice = typeof body.voice === 'string' && TTS_VOICES.includes(body.voice) ? body.voice : TTS_VOICES[0]
  const instructions = typeof body.instructions === 'string' ? body.instructions.slice(0, 500) : undefined
  const speed = Math.min(1.5, Math.max(0.5, Number(body.speed) || 1))

  const { since, resetAt } = kstDay()
  const { count } = await admin
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .eq('ok', true)
    .gte('created_at', since)
  if ((count ?? 0) >= DAILY_LIMIT) return json(429, { error: 'daily_limit', resetAt })

  const started = Date.now()
  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: TTS_MODEL, voice, input: text, instructions, speed, response_format: 'mp3' }),
  })
  const log = async (fields: Record<string, unknown>) => {
    const { error } = await admin.from('ai_usage').insert({
      user_id: user.id,
      session_id: typeof body.sessionId === 'string' ? body.sessionId.slice(0, 64) : null,
      device_hash: deviceHashOf(body),
      platform: typeof body.device?.platform === 'string' ? body.device.platform.slice(0, 16) : null,
      task: 'tts',
      model: TTS_MODEL,
      input: text,
      // 음성 원가는 글자 수로 계산된다. 토큰 칸에 글자 수를 적어 둔다
      input_tokens: text.length,
      latency_ms: Date.now() - started,
      ...fields,
    })
    if (error) console.error('usage log failed', error)
  }
  if (!res.ok) {
    const detail = await res.text()
    console.error('openai tts error', res.status, detail)
    await log({ ok: false, error: `openai ${res.status}: ${detail.slice(0, 500)}` })
    return json(502, { error: 'upstream', status: res.status })
  }
  const audio = await res.arrayBuffer()
  await log({})
  return new Response(audio, { status: 200, headers: { ...CORS, 'Content-Type': 'application/octet-stream' } })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  if (!OPENAI_API_KEY) return json(500, { error: 'server_not_configured' })

  // 매일 제안 생성 (pg_cron이 부른다. 사용자 대신 DB Vault의 비밀값으로 확인)
  const cronSecret = request.headers.get('x-cron-secret')
  if (cronSecret) {
    const { data: ok, error: verifyError } = await admin.rpc('verify_cron_secret', { secret: cronSecret })
    if (verifyError) {
      console.error('cron secret check failed', verifyError)
      return json(500, { error: 'verify_failed' })
    }
    if (!ok) return json(401, { error: 'bad_cron_secret' })
    const body = (await request.json().catch(() => ({}))) as SuggestBody
    if (body.action !== 'daily') return json(400, { error: 'bad_request' })
    const target = String(body.targetLanguage)
    const level = String(body.level)
    if (!LANGUAGE_IDS.includes(target) || !LEVEL_IDS.includes(level)) return json(400, { error: 'bad_request' })
    try {
      const rows = await ensureDaily(target, level)
      return json(200, { count: rows.length })
    } catch (e) {
      console.error('daily generation failed', target, level, e)
      return json(500, { error: 'generation_failed' })
    }
  }

  // 1) 로그인 사용자 확인
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return json(401, { error: 'unauthorized' })
  const { data: userData, error: userError } = await admin.auth.getUser(token)
  const user = userData?.user
  if (userError || !user) return json(401, { error: 'unauthorized' })

  // 요청 읽기
  const raw = await request.text()
  if (raw.length > MAX_BODY_BYTES) return json(413, { error: 'too_large' })
  let body: { request?: unknown; model?: string; sessionId?: unknown; device?: { platform?: unknown; hash?: unknown } }
  try {
    body = JSON.parse(raw)
  } catch {
    return json(400, { error: 'bad_json' })
  }
  // 한도 조회 (구독 페이지·남은 횟수 표시용). AI는 부르지 않는다
  if ((body as { action?: string }).action === 'limits') return json(200, await limitsFor(user, deviceHashOf(body)))
  // 오늘의 대화 제안 (목록·열기). 만든 결과는 모두가 같이 쓰는 캐시라 사용자 한도에는 세지 않는다
  const action = (body as { action?: string }).action
  if (action === 'suggestions' || action === 'suggestion') {
    try {
      return action === 'suggestions'
        ? await listSuggestions(body as SuggestBody)
        : await openSuggestion(body as SuggestBody)
    } catch (e) {
      console.error('suggestion failed', e)
      return json(502, { error: 'upstream' })
    }
  }
  // 개발자 버전: 요금제 바꾸기 (명단에 있는 계정만)
  if (action === 'devPlan') return await setDevPlan(user, (body as { plan?: unknown }).plan)
  // 고품질 음성 (구독자만)
  if ((body as { action?: string }).action === 'tts') return await tts(user, body as TtsBody)
  if (!valid(body.request)) return json(400, { error: 'bad_request' })
  const req = trim(body.request)
  const model = body.model && ALLOWED_MODELS.includes(body.model) ? body.model : ALLOWED_MODELS[0]
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.slice(0, 64) : null
  const platform = typeof body.device?.platform === 'string' ? body.device.platform.slice(0, 16) : null
  const deviceHash = deviceHashOf(body)

  // 2) 한도 확인
  //    누구를 세나: 로그인 사용자는 계정, 앱 게스트는 기기(재설치 우회 방지), 웹 게스트는 계정(낮은 상한)
  const guest = !!user.is_anonymous
  const byDevice = guest && !!deviceHash
  const { since, resetAt } = kstDay()
  const todays = () => {
    const q = admin
      .from('ai_usage')
      .select('id', { count: 'exact', head: true })
      .eq('ok', true)
      .gte('created_at', since)
    return byDevice ? q.eq('device_hash', deviceHash) : q.eq('user_id', user.id)
  }
  const countOf = async (q: ReturnType<typeof todays>) => {
    const { count, error } = await q
    if (error) console.error('usage count failed', error)
    return error ? 0 : (count ?? 0)
  }

  // 2-1) 공정 사용 상한 (모든 사용자, 호출 수 기준)
  const fairLimit = guest && !deviceHash ? WEB_GUEST_DAILY_LIMIT : DAILY_LIMIT
  if ((await countOf(todays())) >= fairLimit) return json(429, { error: 'daily_limit', resetAt })

  // 2-2) 무료 요금제: 하루 메시지 수 (구독자는 건너뜀). 게스트는 구독이 없다
  const subscribed = await isPro(user)
  const newMessage = req.task === 'partner' && !!newInput(req)
  if (!subscribed && newMessage) {
    const used = await messagesToday(user.id, deviceHash, guest, since)
    if (used >= FREE_DAILY_MESSAGES)
      return json(402, { error: 'free_limit', kind: 'messages', limit: FREE_DAILY_MESSAGES, resetAt })
  }

  // 2-3) 스케치: 채팅당 횟수 (무료 5회, 구독 30회)
  if (req.task === 'sketch' && sessionId) {
    const sketchLimit = subscribed ? SKETCH_PER_CHAT_PRO : SKETCH_PER_CHAT
    const { count } = await admin
      .from('ai_usage')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('session_id', sessionId)
      .eq('task', 'sketch')
      .eq('ok', true)
    if ((count ?? 0) >= sketchLimit) return json(429, { error: 'sketch_limit', limit: sketchLimit })
  }

  // 2-4) 할 말 후보: 차례마다 처음 1번 + 다시 뽑기 무료 1번 (구독은 무제한). 앱이 뽑은 후보를 기기에 저장해 둔다
  if (req.task === 'suggest' && sessionId && !subscribed) {
    const { count } = await admin
      .from('ai_usage')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('session_id', sessionId)
      .eq('task', 'suggest')
      .eq('input', `turn:${req.history.length}`)
      .eq('ok', true)
    if ((count ?? 0) >= 1 + FREE_SUGGEST_REROLLS)
      return json(402, { error: 'free_limit', kind: 'reroll', limit: FREE_SUGGEST_REROLLS })
  }

  // 3) OpenAI 호출
  const { instructions, input } = buildPrompt(req)
  const started = Date.now()
  const ai = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    // 회화 답장·피드백은 깊은 추론이 필요 없다. low가 빠르고 추론 토큰 비용이 크게 준다
    body: JSON.stringify({ model, instructions, input, reasoning: { effort: 'low' } }),
  })
  // 4) 기록 (실패한 호출도 남긴다. 기록이 실패해도 응답은 돌려준다)
  const log = async (fields: Record<string, unknown>) => {
    const { error } = await admin
      .from('ai_usage')
      .insert({
        user_id: user.id,
        session_id: sessionId,
        device_hash: deviceHash,
        platform,
        task: req.task,
        model,
        input: newInput(req),
        latency_ms: Date.now() - started,
        ...fields,
      })
    if (error) console.error('usage log failed', error)
  }

  if (!ai.ok) {
    const detail = await ai.text()
    console.error('openai error', ai.status, detail)
    await log({ ok: false, error: `openai ${ai.status}: ${detail.slice(0, 500)}` })
    return json(502, { error: 'upstream', status: ai.status })
  }
  const result = (await ai.json()) as OpenAIResponse
  const text = outputText(result)
  await log({
    output: text,
    input_tokens: result.usage?.input_tokens ?? 0,
    output_tokens: result.usage?.output_tokens ?? 0,
    reasoning_tokens: result.usage?.output_tokens_details?.reasoning_tokens ?? 0,
  })

  // 5) 응답
  return json(200, { text })
})
