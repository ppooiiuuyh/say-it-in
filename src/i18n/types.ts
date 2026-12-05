import type { MessageKey } from './ko'

/** 언어별 문구. 모든 키가 있어야 하고, 개수가 1일 때 다른 형태가 필요하면 키_one을 더한다 */
export type Messages = Record<MessageKey, string> & Partial<Record<`${MessageKey}_one`, string>>
