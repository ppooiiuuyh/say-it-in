// 서버 모드: VITE_SUPABASE_URL·VITE_SUPABASE_PUBLISHABLE_KEY가 있으면 OpenAI를 Supabase Edge Function(ai)으로만 부른다.
// 둘 다 공개해도 되는 값이다(키는 publishable/anon). 없으면 예전처럼 BYOK(사용자 OpenAI 키)로 동작한다.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { AiRequest } from '../../supabase/functions/_shared/prompts.ts'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

export const serverMode = !!(url && key)

let client: SupabaseClient | null = null
function supabase() {
  if (!client) client = createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true } })
  return client
}

let signingIn: Promise<void> | null = null

/** 로그인 세션이 없으면 익명 계정으로 로그인한다 (기기마다 계정 하나, 기기에 저장됨) */
function ensureSession() {
  if (!signingIn) {
    signingIn = (async () => {
      const { data } = await supabase().auth.getSession()
      if (data.session) return
      const { error } = await supabase().auth.signInAnonymously()
      if (error) throw error
    })()
    signingIn.catch(() => (signingIn = null))
  }
  return signingIn
}

export class AiError extends Error {
  code: string
  constructor(code: string) {
    super(
      {
        daily_limit: '오늘 사용할 수 있는 양을 다 썼어요. 내일 다시 이용해 주세요.',
        unauthorized: '로그인이 풀렸어요. 앱을 다시 열어 주세요.',
        upstream: 'AI 서버가 잠시 응답하지 않아요. 잠시 뒤에 다시 시도해 주세요.',
      }[code] ?? `요청을 처리하지 못했어요 (${code})`,
    )
    this.code = code
  }
}

// 지금 열려 있는 대화 id. AI 호출 기록과 이벤트를 대화 단위로 묶는 데 쓴다
let currentSessionId: string | null = null
export function setCurrentSession(id: string | null) {
  currentSessionId = id
}

/**
 * 행동 이벤트 기록 (화면 이동, 대화 시작 등). 서버 모드에서만 보내고, 실패해도 앱 동작에는 영향이 없다.
 * props에는 짧은 값만 넣는다 (서버에서 4KB 제한).
 */
export function track(type: string, props: Record<string, unknown> = {}) {
  if (!serverMode) return
  ensureSession()
    .then(() => supabase().from('events').insert({ type, props, session_id: currentSessionId }))
    .then(({ error }) => error && console.warn('track failed', error.message))
    .catch(() => {})
}

/** 서버에 남은 내 대화 내용과 이벤트를 지운다 */
export async function deleteMyData() {
  await ensureSession()
  const { error } = await supabase().rpc('delete_my_data')
  if (error) throw error
}

/** Edge Function에 AI 요청을 보내고 모델 응답 텍스트(JSON 문자열)를 받는다 */
export async function callAi(request: AiRequest, model: string): Promise<string> {
  await ensureSession()
  const { data, error } = await supabase().functions.invoke<{ text: string }>('ai', {
    body: { request, model, sessionId: currentSessionId },
  })
  if (error) {
    // FunctionsHttpError면 서버가 보낸 { error } 코드를 꺼낸다
    const ctx = (error as { context?: Response }).context
    const code = ctx
      ? await ctx.json().then(
          (b: { error?: string }) => b.error ?? 'unknown',
          () => 'unknown',
        )
      : 'network'
    throw new AiError(code)
  }
  return data?.text ?? ''
}
