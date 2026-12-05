// 서버 모드: VITE_SUPABASE_URL·VITE_SUPABASE_PUBLISHABLE_KEY가 있으면 OpenAI를 Supabase Edge Function(ai)으로만 부른다.
// 둘 다 공개해도 되는 값이다(키는 publishable/anon). 없으면 예전처럼 BYOK(사용자 OpenAI 키)로 동작한다.
import { App as CapApp } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'
import { Device } from '@capacitor/device'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import type { AiRequest } from '../../supabase/functions/_shared/prompts.ts'
import { localeTag, t, type MessageKey } from '../i18n'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

export const serverMode = !!(url && key)

let client: SupabaseClient | null = null
function supabase() {
  if (!client)
    client = createClient(url!, key!, {
      // PKCE: 앱에서는 외부 브라우저로 로그인한 뒤 돌려받은 code를 이 기기에서 세션으로 바꾼다
      auth: { persistSession: true, autoRefreshToken: true, flowType: 'pkce', detectSessionInUrl: !native },
    })
  return client
}

const native = Capacitor.isNativePlatform()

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

/** 서버가 한도 오류와 함께 보내는 정보 */
export type LimitInfo = { error: string; kind?: string; limit?: number; resetAt?: string }

/** 초기화 시각 문구 ("12월 6일 오전 12시에"). 서버는 한국 시간 자정에 초기화하고, 화면에는 기기 시간대로 보여 준다 */
export function resetText(resetAt?: string) {
  if (!resetAt) return t('reset.tomorrow')
  const time = new Date(resetAt).toLocaleString(localeTag(), {
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  return t('reset.at', { time })
}

export class AiError extends Error {
  code: string
  info: LimitInfo
  constructor(info: LimitInfo) {
    const code = info.error
    const known = ['free_limit', 'sketch_limit', 'daily_limit', 'unauthorized', 'upstream']
    super(
      known.includes(code)
        ? t(`err.${code}` as MessageKey, { count: info.limit ?? '', reset: resetText(info.resetAt) })
        : t('err.unknown', { code }),
    )
    this.code = code
    this.info = info
  }
}

/** 무료 한도에 닿으면 앱 전체에 알린다 (App이 안내 창을 띄운다) */
export const LIMIT_EVENT = 'say-it-in:free-limit'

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

// ── 기기 식별값 (게스트 무료 한도용) ──
// 게스트(익명 계정)는 앱을 지우고 다시 깔면 새 계정이 생기므로, 하루 무료 횟수를 계정 대신 기기 기준으로 센다.
// Android: ANDROID_ID(앱 서명 키·사용자·기기 조합마다 고정, 재설치해도 유지, 공장 초기화 때만 바뀜)를 쓴다.
// 원래 값은 보내지 않고 SHA-256 해시만 보낸다. 자세한 내용과 iOS 할 일은 docs/device-id.md
// TODO(iOS): Device.getId()는 iOS에서 identifierForVendor라 재설치하면 바뀐다. iOS 출시 전에
//   키체인에 UUID를 저장해 재설치 후에도 유지되는 값으로 바꿀 것 (docs/device-id.md 참고)
export type DeviceInfo = { platform: string; hash: string | null }

let deviceInfo: Promise<DeviceInfo> | null = null
function getDevice(): Promise<DeviceInfo> {
  if (!deviceInfo) {
    deviceInfo = (async () => {
      const platform = Capacitor.getPlatform() // 'android' | 'ios' | 'web'
      // 웹은 믿을 만한 기기 값이 없어서 보내지 않는다 (서버가 웹 게스트에 더 낮은 한도를 적용)
      if (platform === 'web') return { platform, hash: null }
      const { identifier } = await Device.getId()
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`say-it-in:${identifier}`))
      const hash = [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
      return { platform, hash }
    })().catch(() => ({ platform: Capacitor.getPlatform(), hash: null }))
  }
  return deviceInfo
}

/** Edge Function에 AI 요청을 보내고 모델 응답 텍스트(JSON 문자열)를 받는다 */
export async function callAi(request: AiRequest, model: string): Promise<string> {
  const [, device] = await Promise.all([ensureSession(), getDevice()])
  const { data, error } = await supabase().functions.invoke<{ text: string }>('ai', {
    body: { request, model, sessionId: currentSessionId, device },
  })
  if (error) {
    // FunctionsHttpError면 서버가 보낸 { error, ... }를 꺼낸다
    const ctx = (error as { context?: Response }).context
    const info: LimitInfo = ctx
      ? await ctx.json().then(
          (b: LimitInfo) => ({ ...b, error: b.error ?? 'unknown' }),
          () => ({ error: 'unknown' }),
        )
      : { error: 'network' }
    if (info.error === 'free_limit') window.dispatchEvent(new CustomEvent(LIMIT_EVENT, { detail: info }))
    throw new AiError(info)
  }
  return data?.text ?? ''
}

export type Limits = {
  plan: 'free' | 'pro'
  freeDailyMessages: number
  sketchPerChat: number
  sketchPerChatPro: number
  /** 무료: 차례마다 할 말 후보 다시 뽑기 횟수 */
  freeSuggestRerolls?: number
  messagesUsed: number
  resetAt: string
}

/** 구독자 고품질 음성: 서버가 OpenAI TTS로 만든 mp3 */
export async function serverSpeech(opts: { text: string; voice: string; instructions: string; speed: number }) {
  const [, device] = await Promise.all([ensureSession(), getDevice()])
  const { data, error } = await supabase().functions.invoke<Blob>('ai', {
    body: { action: 'tts', ...opts, sessionId: currentSessionId, device },
  })
  if (error || !data) throw error ?? new Error('no audio')
  return new Blob([data], { type: 'audio/mpeg' })
}

// ── 오늘의 대화 제안 ──
// 서버가 매일 연습 언어 × 수준마다 상황 3개를 만들어 둔다. 앞부분 대화와 내 언어 설명은 처음 여는 사람이 열 때 만들어져 저장된다.
export type Suggestion = { id: string; title: string; tone: string; vocabLevel: string }
export type OpenedSuggestion = {
  session: {
    situation: string
    tone: string
    vocabLevel: string
    scene: { description: string; myRole: string; partnerRole: string; goal: string }
  }
  messages: { role: 'user' | 'assistant'; content: string; translation?: string }[]
  /** 문장 → 해설(번역 포함) */
  explanations: Record<string, unknown>
}

/** 내 연습 언어·수준의 오늘 제안 (서버 모드가 아니면 빈 목록) */
export async function fetchSuggestions(targetLanguage: string, level: string, nativeLanguage: string) {
  if (!serverMode) return []
  await ensureSession()
  const { data, error } = await supabase().functions.invoke<{ suggestions: Suggestion[] }>('ai', {
    body: { action: 'suggestions', targetLanguage, level, nativeLanguage },
  })
  if (error) throw error
  return data?.suggestions ?? []
}

/** 제안 열기: 장면, 앞부분 대화(번역), 문장별 해설 */
export async function openSuggestion(id: string, nativeLanguage: string) {
  await ensureSession()
  const { data, error } = await supabase().functions.invoke<OpenedSuggestion>('ai', {
    body: { action: 'suggestion', id, nativeLanguage },
  })
  if (error || !data) throw error ?? new Error('no suggestion')
  return data
}

/** 오늘 무료 한도와 사용량 (서버 모드가 아니면 null) */
export async function fetchLimits(): Promise<Limits | null> {
  if (!serverMode) return null
  const [, device] = await Promise.all([ensureSession(), getDevice()])
  const { data, error } = await supabase().functions.invoke<Limits>('ai', { body: { action: 'limits', device } })
  if (error) throw error
  return data
}

// ── 계정 (구글 로그인) ──
// 처음엔 기기마다 익명 계정으로 쓰다가, 구글로 로그인하면 지금 익명 계정에 구글을 연결한다(linkIdentity).
// 그래서 사용량·기록이 그대로 이어진다. 그 구글 계정이 이미 다른 사용자에 연결돼 있으면(다른 기기에서 가입)
// 그 계정으로 로그인한다(signInWithOAuth). 이때 이 기기의 익명 계정 서버 기록은 넘어가지 않는다.

/** 로그인 후 돌아올 주소: 웹은 지금 주소, 앱은 딥링크 */
const APP_CALLBACK = 'com.sayitin.app://auth-callback'
const redirectTo = () => (native ? APP_CALLBACK : window.location.origin + window.location.pathname)

export type Account = {
  email: string | null
  name: string | null
  /** 구글 프로필 사진 */
  avatarUrl: string | null
  anonymous: boolean
  subscribed: boolean
} | null

function toAccount(user: User | null | undefined): Account {
  if (!user) return null
  const meta = user.user_metadata ?? {}
  return {
    email: user.email ?? null,
    name: (meta.full_name as string) ?? (meta.name as string) ?? null,
    avatarUrl: (meta.avatar_url as string) ?? (meta.picture as string) ?? null,
    anonymous: !!user.is_anonymous,
    subscribed: false,
  }
}

/** 개발자 버전인지 (폰 테스트용 APK를 VITE_DEV_TOOLS=1로 빌드한다. 출시 빌드에는 없다) */
export const devTools = import.meta.env.VITE_DEV_TOOLS === '1'

/** 구독 중인지 (subscriptions 행이 active이고 기간이 남았는지). 게스트는 구독이 없다.
 *  개발자 명단에 테스트 요금제가 있으면 그것을 따른다 (서버도 같은 순서로 본다) */
async function isSubscribed(user: User | null | undefined) {
  if (!user) return false
  if (devTools) {
    const { data: dev } = await supabase().from('dev_testers').select('plan_override').maybeSingle()
    if (dev?.plan_override) return dev.plan_override === 'pro'
  }
  if (user.is_anonymous) return false
  const { data } = await supabase().from('subscriptions').select('status, current_period_end').maybeSingle()
  return (
    !!data && data.status === 'active' && (!data.current_period_end || new Date(data.current_period_end) > new Date())
  )
}

async function loadAccount(user: User | null | undefined): Promise<Account> {
  const account = toAccount(user)
  return account && { ...account, subscribed: await isSubscribed(user).catch(() => false) }
}

/** 지금 계정 상태를 구독한다 (서버 모드가 아니면 항상 null) */
export function useAccount(): Account {
  const [account, setAccount] = useState<Account>(null)
  useEffect(() => {
    if (!serverMode) return
    ensureSession()
      .then(() => supabase().auth.getUser())
      .then(({ data }) => loadAccount(data.user))
      .then(setAccount)
      .catch(() => {})
    const { data } = supabase().auth.onAuthStateChange((_event, session) => {
      // 콜백 안에서 supabase를 바로 부르면 잠금이 걸릴 수 있어 다음 틱으로 미룬다
      setTimeout(() => loadAccount(session?.user).then(setAccount), 0)
    })
    // 개발자 버전에서 요금제를 바꾸면 다시 읽는다
    const reload = () =>
      supabase()
        .auth.getUser()
        .then(({ data }) => loadAccount(data.user))
        .then(setAccount)
        .catch(() => {})
    window.addEventListener(ACCOUNT_RELOAD, reload)
    return () => {
      data.subscription.unsubscribe()
      window.removeEventListener(ACCOUNT_RELOAD, reload)
    }
  }, [])
  return account
}

async function openOAuth(url: string | undefined) {
  if (!url) throw new Error(t('err.noLoginUrl'))
  // 구글은 앱 안 WebView 로그인을 막으므로 앱에서는 시스템 브라우저로 연다
  if (native) await Browser.open({ url })
  else window.location.assign(url)
}

/** 다른 사용자에 이미 연결된 구글 계정이면 그 계정으로 로그인 */
async function signInWithGoogle() {
  const { data, error } = await supabase().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: redirectTo(), skipBrowserRedirect: true },
  })
  if (error) throw error
  await openOAuth(data.url)
}

/** 구글로 로그인: 익명 계정이면 구글을 연결하고, 아니면 바로 구글 로그인 */
export async function loginWithGoogle() {
  await ensureSession()
  const { data: userData } = await supabase().auth.getUser()
  if (!userData.user?.is_anonymous) return signInWithGoogle()
  const { data, error } = await supabase().auth.linkIdentity({
    provider: 'google',
    options: { redirectTo: redirectTo(), skipBrowserRedirect: true },
  })
  if (error) throw error
  await openOAuth(data.url)
}

/** 로그아웃. 다음 AI 호출 때 새 익명 계정이 만들어진다 */
export async function logout() {
  await supabase().auth.signOut()
  signingIn = null
}

/**
 * 로그인에서 돌아온 주소 처리. 성공(code)이면 세션으로 바꾸고,
 * "이미 다른 계정에 연결된 구글"이면 그 계정으로 로그인을 이어 간다.
 */
async function handleCallback(href: string) {
  const u = new URL(href)
  const params = new URLSearchParams([...u.searchParams, ...new URLSearchParams(u.hash.slice(1))])
  const code = params.get('code')
  const errorCode = params.get('error_code')
  if (code && native) {
    const { error } = await supabase().auth.exchangeCodeForSession(code)
    if (error) console.warn('login failed', error.message)
  }
  if (errorCode === 'identity_already_exists') {
    await signInWithGoogle()
    return
  }
  if (errorCode) console.warn('login error', errorCode, params.get('error_description'))
  // 웹: 주소창의 로그인 흔적(code·error)을 지운다
  if (!native && (code || errorCode)) window.history.replaceState(null, '', u.pathname)
}

/** 앱 시작 때 한 번 호출: 로그인 콜백을 처리한다 */
export function initAuth() {
  if (!serverMode) return
  if (native) {
    CapApp.addListener('appUrlOpen', ({ url: href }) => {
      if (!href.startsWith(APP_CALLBACK)) return
      Browser.close().catch(() => {})
      handleCallback(href).catch((e) => console.warn(e))
    })
  } else {
    // code 교환은 supabase-js가 자동으로 한다(detectSessionInUrl). 여기선 오류 처리와 주소 정리만
    supabase()
      .auth.getSession()
      .then(() => handleCallback(window.location.href))
      .catch((e) => console.warn(e))
  }
}

// ── 개발자 버전: 요금제 바꾸기 ──
const ACCOUNT_RELOAD = 'say-it-in:account-reload'

/** 지금 계정 id와 개발자 명단에 있는지, 테스트 요금제 */
export async function devStatus() {
  await ensureSession()
  const { data: userData } = await supabase().auth.getUser()
  const { data } = await supabase().from('dev_testers').select('plan_override').maybeSingle()
  return {
    userId: userData.user?.id ?? '',
    registered: !!data,
    plan: (data?.plan_override ?? 'real') as 'free' | 'pro' | 'real',
  }
}

/** 테스트 요금제로 바꾼다 (서버가 명단을 확인한다). 'real'은 실제 구독 상태 */
export async function setDevPlan(plan: 'free' | 'pro' | 'real') {
  await ensureSession()
  const { error } = await supabase().functions.invoke('ai', { body: { action: 'devPlan', plan } })
  if (error) throw error
  window.dispatchEvent(new Event(ACCOUNT_RELOAD))
}
