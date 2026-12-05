// 요금제. 구독 결제를 붙이기 전까지 서버 모드 사용자는 모두 무료다.
// 로그인은 선택: 게스트(익명)도 무료 혜택을 모두 쓴다. 구글 로그인은 결제(구독)할 때만 필수로 요구한다.
// BYOK(자기 OpenAI 키) 모드는 비용을 본인이 내므로 제한하지 않는다.
import { serverMode, useAccount, type Account } from './backend'

export type Plan = 'free' | 'pro' | 'byok'

export function planOf(account: Account): Plan {
  if (!serverMode) return 'byok'
  return account?.subscribed ? 'pro' : 'free'
}

/** 지금 요금제 (구독 상태는 subscriptions 테이블. 결제가 붙으면 서버가 채운다) */
export function usePlan(): Plan {
  return planOf(useAccount())
}

export const PRO_PRICE_LABEL = '월 4,900원 (예정)'

/** 대화 기록 목록에서 볼 수 있는 개수. 기기에는 더 저장해 두고 화면에만 제한한다(구독하면 바로 다시 보임) */
export const FREE_HISTORY_LIMIT = 5

export function historyLimit(plan: Plan) {
  return plan === 'free' ? FREE_HISTORY_LIMIT : Infinity
}
