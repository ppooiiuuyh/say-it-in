// 요금제. 구독 결제를 붙이기 전까지 서버 모드 사용자는 모두 무료다.
// 로그인은 선택: 게스트(익명)도 무료 혜택을 모두 쓴다. 구글 로그인은 결제(구독)할 때만 필수로 요구한다.
// BYOK(자기 OpenAI 키) 모드는 비용을 본인이 내므로 제한하지 않는다.
import { serverMode } from './backend'

export type Plan = 'free' | 'pro' | 'byok'

export function currentPlan(): Plan {
  // TODO: 구독을 붙이면 여기서 구독 상태를 확인해 'pro'를 돌려준다
  return serverMode ? 'free' : 'byok'
}

/** 대화 기록 목록에서 볼 수 있는 개수. 기기에는 더 저장해 두고 화면에만 제한한다(구독하면 바로 다시 보임) */
export const FREE_HISTORY_LIMIT = 5

export function historyLimit(plan: Plan = currentPlan()) {
  return plan === 'free' ? FREE_HISTORY_LIMIT : Infinity
}
