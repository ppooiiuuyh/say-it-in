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
  let body: { request?: unknown; model?: string; sessionId?: unknown }
  try {
    body = JSON.parse(raw)
  } catch {
    return json(400, { error: 'bad_json' })
  }
  if (!valid(body.request)) return json(400, { error: 'bad_request' })
  const req = trim(body.request)
  const model = body.model && ALLOWED_MODELS.includes(body.model) ? body.model : ALLOWED_MODELS[0]
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.slice(0, 64) : null

  // 2) 하루 사용량 상한
  const since = new Date()
  since.setUTCHours(0, 0, 0, 0)
  const { count, error: countError } = await admin
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .eq('ok', true)
    .gte('created_at', since.toISOString())
  if (countError) console.error('usage count failed', countError)
  else if ((count ?? 0) >= DAILY_LIMIT) return json(429, { error: 'daily_limit' })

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
