import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initAuth } from './lib/backend'
import { localeOf, setLocale } from './i18n'
import { loadSettings } from './lib/settings'

// 화면 언어: 설정의 "내 언어"(처음엔 기기 언어)
setLocale(localeOf(loadSettings().nativeLanguage))

// 구글 로그인에서 돌아온 경우 처리
initAuth()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// 시작 화면 닫기: 앱을 그린 뒤, 말풍선이 열리며 이름이 나오는 애니메이션이 끝날 만큼(시작 후 1.15초)만 기다렸다가 흐리게 사라진다.
// 로딩이 더 길면 그만큼 더 보이고, 동작 줄이기 설정이면 바로 닫는다
const splash = document.getElementById('splash')
if (splash) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const wait = reduce ? 0 : Math.max(0, 1150 - performance.now())
  requestAnimationFrame(() =>
    setTimeout(() => {
      splash.classList.add('hide')
      setTimeout(() => splash.remove(), reduce ? 0 : 300)
    }, wait),
  )
}
