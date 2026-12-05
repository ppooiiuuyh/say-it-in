// Say It In AI 프록시. 앱은 OpenAI 키 없이 이 함수만 부른다.
// 1) Supabase 로그인(익명 포함) 사용자 확인 → 2) 하루 사용량 상한 확인
// 3) 프롬프트를 서버에서 만들어 OpenAI 호출 → 4) 사용량 기록 → 5) 모델 응답 텍스트(JSON)를 그대로 돌려줌
// 파싱·화면 표시는 앱이 한다.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { AI_TASKS, buildPrompt, type AiRequest } from '../_shared/prompts.ts'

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
const SKETCH_PER_CHAT = Number(Deno.env.get('SKETCH_PER_CHAT') ?? '5')
const SKETCH_PER_CHAT_PRO = Number(Deno.env.get('SKETCH_PER_CHAT_PRO') ?? '30')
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
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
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
  const subscribed = !guest && (await hasActiveSubscription(user.id))
  return {
    plan: subscribed ? 'pro' : 'free',
    freeDailyMessages: FREE_DAILY_MESSAGES,
    sketchPerChat: SKETCH_PER_CHAT,
    sketchPerChatPro: SKETCH_PER_CHAT_PRO,
    messagesUsed: await messagesToday(user.id, deviceHash, guest, since),
    resetAt,
  }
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
      return null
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
  if (user.is_anonymous || !(await hasActiveSubscription(user.id))) return json(403, { error: 'pro_only' })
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
  const subscribed = !guest && (await hasActiveSubscription(user.id))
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
    const { error } = await admin.from('ai_usage').insert({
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
