// Android 뒤로가기(시스템 버튼·제스처). 앱을 바로 끄지 않고 앱 안에서 한 단계씩 뒤로 간다.
// 열려 있는 것 중 가장 위(창·패널 > 화면)가 받는다. 아무도 안 받으면(홈) onRoot가 불린다.
import { useEffect, useRef } from 'react'
import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'

/** 화면 이동(1)보다 그 위에 뜬 패널·창(2)이 먼저 닫힌다 */
export const BACK_SCREEN = 1
export const BACK_OVERLAY = 2

type Entry = { priority: number; order: number; handler: { current: () => void } }
const entries: Entry[] = []
let counter = 0

/** 켜져 있는 동안 뒤로가기를 이 handler가 받는다 */
export function useBack(handler: (() => void) | null, priority = BACK_OVERLAY) {
  const ref = useRef(handler ?? (() => {}))
  useEffect(() => {
    if (handler) ref.current = handler
  })
  const active = !!handler
  useEffect(() => {
    if (!active) return
    const entry: Entry = { priority, order: ++counter, handler: ref }
    entries.push(entry)
    return () => {
      entries.splice(entries.indexOf(entry), 1)
    }
  }, [active, priority])
}

/** 앱 시작 때 한 번. 웹에서는 아무것도 하지 않는다(브라우저 뒤로가기는 그대로) */
let rootHandler = () => {}
let listening = false
export function initBackButton(onRoot: () => void) {
  rootHandler = onRoot
  if (!Capacitor.isNativePlatform() || listening) return
  listening = true
  CapApp.addListener('backButton', handleBack)
}

function handleBack() {
  const top = [...entries].sort((a, b) => a.priority - b.priority || a.order - b.order).at(-1)
  if (top) top.handler.current()
  else rootHandler()
}

// 개발 중 웹에서 뒤로가기 흐름을 확인하려고 (window.__back())
if (import.meta.env.DEV) (window as unknown as { __back: () => void }).__back = handleBack

export const exitApp = () => CapApp.exitApp()
