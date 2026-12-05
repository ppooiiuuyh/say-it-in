// 대화 세션 기록. 지금은 이 기기의 localStorage에만 저장한다.
// 나중에 서버나 기기 간 동기화를 붙일 때 이 파일의 함수만 바꾸면 되게 한다.
import type { ChatMessage, Feedback } from './openai'
import type { Session } from './session'

export type SavedSession = {
  id: string
  createdAt: number
  updatedAt: number
  nativeLanguage: string
  targetLanguage: string
  session: Session
  messages: ChatMessage[]
  /** 메시지 index → 피드백 */
  feedbacks: Record<number, Feedback>
  /** 차례(그때의 메시지 수) → 뽑아 둔 할 말 후보. 다시 열어도 새로 뽑지 않는다 */
  candidates?: Record<number, Candidate[]>
  /** 차례 → 후보를 다시 뽑은 횟수 */
  rerolls?: Record<number, number>
}

export type Candidate = { text: string; sub: string }

const STORAGE_KEY = 'say-it-in:sessions'
const LIMIT = 100

export function listSessions(): SavedSession[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as SavedSession[]
    // id가 빠진 항목은 시각 기반 id를 붙여 살린다
    return list
      .filter((s) => s && Array.isArray(s.messages))
      .map((s, i) => (s.id ? s : { ...s, id: `legacy-${s.createdAt ?? s.updatedAt ?? i}` }))
      .sort((a, b) => b.updatedAt - a.updatedAt)
  } catch {
    return []
  }
}

function writeAll(list: SavedSession[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, LIMIT)))
  } catch {
    // 저장 공간이 부족하면 가장 오래된 절반을 지우고 다시 시도
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, Math.floor(LIMIT / 2))))
  }
}

export function saveSession(saved: SavedSession) {
  const list = listSessions().filter((s) => s.id !== saved.id)
  writeAll([saved, ...list])
}

export function deleteSession(id: string) {
  writeAll(listSessions().filter((s) => s.id !== id))
}

export function newSessionId(): string {
  return crypto.randomUUID()
}

/** 피드백 평균 점수 (없으면 null) */
export function averageScore(saved: SavedSession) {
  // 0점(연습 언어가 아닌 말로 보낸 턴)은 평균에서 뺀다
  const scores = Object.values(saved.feedbacks)
    .map((f) => f.score)
    .filter((s) => s > 0)
  return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null
}

export function getSession(id: string): SavedSession | undefined {
  return listSessions().find((s) => s.id === id)
}
