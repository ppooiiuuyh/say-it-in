import { createContext, useContext } from 'react'

/** 해설 패널을 여는 함수와 지금 열려 있는 문장. ChatScreen이 제공한다 */
export type ExplainState = {
  current: string | null
  open: (text: string) => void
}

export const ExplainContext = createContext<ExplainState>({ current: null, open: () => {} })

export const useExplain = () => useContext(ExplainContext)
