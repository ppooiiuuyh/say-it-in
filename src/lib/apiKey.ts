// OpenAI API 키 확인. 모델 목록 조회(과금 없음)로 키가 통하는지만 본다.
import { useEffect, useState } from 'react'

/**
 * missing: 키 없음 · checking: 확인 중 · valid: 사용 가능 · invalid: OpenAI가 거절(401)
 * unknown: 네트워크 문제 등으로 확인 못 함 (막지는 않는다)
 */
export type KeyStatus = 'missing' | 'checking' | 'valid' | 'invalid' | 'unknown'

// 같은 키는 앱을 켜 둔 동안 한 번만 확인한다
const cache = new Map<string, Promise<KeyStatus>>()

export function checkApiKey(key: string): Promise<KeyStatus> {
  const k = key.trim()
  if (!k) return Promise.resolve('missing')
  let pending = cache.get(k)
  if (!pending) {
    pending = fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${k}` } })
      .then((res): KeyStatus => (res.ok ? 'valid' : res.status === 401 ? 'invalid' : 'unknown'))
      .catch((): KeyStatus => 'unknown')
    // 확인하지 못한 경우는 다음에 다시 시도할 수 있게 캐시에서 뺀다
    pending.then((s) => s === 'unknown' && cache.delete(k))
    cache.set(k, pending)
  }
  return pending
}

/** 키 상태를 구독한다. delay(ms)를 주면 입력이 멈춘 뒤에 확인한다 */
export function useKeyStatus(key: string, delay = 0): KeyStatus {
  const k = key.trim()
  // 결과는 어떤 키에 대한 것인지와 함께 둔다. 키가 바뀌면 결과가 올 때까지 checking
  const [result, setResult] = useState<{ key: string; status: KeyStatus } | null>(null)

  useEffect(() => {
    if (!k) return
    let cancelled = false
    const timer = setTimeout(() => {
      checkApiKey(k).then((status) => {
        if (!cancelled) setResult({ key: k, status })
      })
    }, delay)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [k, delay])

  if (!k) return 'missing'
  return result?.key === k ? result.status : 'checking'
}

/** 대화를 시작해도 되는 상태인지 (확인 못 한 경우는 막지 않는다) */
export const keyUsable = (s: KeyStatus) => s === 'valid' || s === 'unknown'
