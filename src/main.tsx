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
