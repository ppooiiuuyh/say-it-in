import { useEffect, useState } from 'react'
import { BriefingScreen } from './components/BriefingScreen'
import { ChatScreen } from './components/ChatScreen'
import { HomeScreen } from './components/HomeScreen'
import { LimitModal } from './components/LimitModal'
import { NewSessionScreen } from './components/NewSessionScreen'
import { NotebookScreen } from './components/NotebookScreen'
import { PlansScreen } from './components/PlansScreen'
import { SettingsPanel } from './components/SettingsPanel'
import { useKeyStatus } from './lib/apiKey'
import { LIMIT_EVENT, serverMode, setCurrentSession, track, type LimitInfo } from './lib/backend'
import { newSessionId, type SavedSession } from './lib/history'
import type { Session } from './lib/session'
import { loadSettings, saveSettings, type Settings } from './lib/settings'
import { localeOf, setLocale, useT } from './i18n'
import { usePlan } from './lib/plan'
import { setHdVoice } from './lib/speech'

type Screen = 'home' | 'notebook' | 'settings' | 'plans' | 'new' | 'briefing' | 'chat'

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const [session, setSession] = useState<Session | null>(null)
  const [screen, setScreen] = useState<Screen>('home')
  // 노트·설정을 닫으면 돌아갈 곳 (홈 또는 채팅)
  const [returnTo, setReturnTo] = useState<'home' | 'chat'>('home')
  // 지금 채팅의 기록 id와, 기록에서 열었을 때의 저장본
  const [sessionId, setSessionId] = useState(newSessionId)
  const [saved, setSaved] = useState<SavedSession | undefined>()
  // 서버 모드에서는 사용자 키가 필요 없다
  const byokStatus = useKeyStatus(serverMode ? '' : settings.apiKey)
  const keyStatus = serverMode ? 'valid' : byokStatus

  // 브리핑·채팅 중에는 AI 호출과 이벤트를 이 대화 id로 묶는다
  const inSession = screen === 'briefing' || screen === 'chat'
  useEffect(() => setCurrentSession(inSession ? sessionId : null), [inSession, sessionId])
  useEffect(() => track('screen_view', { screen }), [screen])

  // 무료 한도에 닿으면 안내 창 → 구독 화면
  const [limitInfo, setLimitInfo] = useState<LimitInfo | null>(null)
  useEffect(() => {
    const onLimit = (e: Event) => {
      setLimitInfo((e as CustomEvent<LimitInfo>).detail)
      track('free_limit_hit', { kind: (e as CustomEvent<LimitInfo>).detail.kind })
    }
    window.addEventListener(LIMIT_EVENT, onLimit)
    return () => window.removeEventListener(LIMIT_EVENT, onLimit)
  }, [])

  const t = useT()
  // 구독자는 음성 듣기를 고품질로
  const plan = usePlan()
  useEffect(() => setHdVoice(plan === 'pro'), [plan])
  const updateSettings = (next: Settings) => {
    saveSettings(next)
    setLocale(localeOf(next.nativeLanguage))
    setSettings(next)
  }
  const goHome = () => setScreen('home')
  const open = (target: 'notebook' | 'settings' | 'plans', from: 'home' | 'chat') => {
    setReturnTo(from)
    setScreen(target)
  }
  const toChat = returnTo === 'chat' && !!session
  const back = () => setScreen(toChat ? 'chat' : 'home')
  const backLabel = toChat ? t('common.chat') : t('common.home')
  const resume = (s: SavedSession) => {
    setSession(s.session)
    setSessionId(s.id)
    setSaved(s)
    setScreen('chat')
    track('session_resume', { turns: s.messages.length })
  }

  const goPlans = (from: 'home' | 'chat') => open('plans', from)

  const content = (() => {
    if (screen === 'new') {
      return (
        <NewSessionScreen
          settings={settings}
          initial={session?.situation}
          onBack={() => goHome()}
          onNext={(situation) => {
            // 톤·어휘는 브리핑에서 AI가 장면과 함께 고른다
            setSession({ situation, tone: 'friendly', vocabLevel: 'everyday' })
            // 브리핑부터 새 대화로 기록되도록 id를 여기서 만든다
            setSessionId(newSessionId())
            setSaved(undefined)
            setScreen('briefing')
          }}
        />
      )
    }

    if (screen === 'briefing' && session) {
      return (
        <BriefingScreen
          settings={settings}
          session={session}
          onBack={() => setScreen('new')}
          onStart={(next) => {
            setSession(next)
            setScreen('chat')
            track('session_start', { situation: next.situation, tone: next.tone, vocabLevel: next.vocabLevel })
          }}
        />
      )
    }

    if (screen === 'chat' && session) {
      return (
        <ChatScreen
          // 다른 기록을 열거나 새 대화를 시작하면 채팅 상태를 새로
          key={sessionId}
          settings={settings}
          session={session}
          sessionId={sessionId}
          saved={saved}
          onHome={() => goHome()}
          onOpenSettings={() => open('settings', 'chat')}
          onOpenNotebook={() => open('notebook', 'chat')}
          onOpenPlans={() => goPlans('chat')}
          onSettingsChange={updateSettings}
        />
      )
    }

    if (screen === 'plans') return <PlansScreen onBack={back} backLabel={backLabel} />
    if (screen === 'notebook') return <NotebookScreen settings={settings} onBack={back} backLabel={backLabel} />
    if (screen === 'settings') {
      return (
        <SettingsPanel
          settings={settings}
          onCancel={back}
          backTo={toChat ? 'chat' : 'home'}
          onSave={(next) => {
            updateSettings(next)
            back()
          }}
        />
      )
    }

    return (
      <HomeScreen
        settings={settings}
        keyStatus={keyStatus}
        onNewSession={() => {
          setSession(null)
          setScreen('new')
        }}
        onResume={resume}
        onOpenNotebook={() => open('notebook', 'home')}
        onOpenPlans={() => goPlans('home')}
        onOpenSettings={() => open('settings', 'home')}
      />
    )
  })()

  return (
    <>
      {content}
      {limitInfo && (
        <LimitModal
          info={limitInfo}
          onClose={() => setLimitInfo(null)}
          onUpgrade={() => {
            setLimitInfo(null)
            goPlans(screen === 'chat' ? 'chat' : 'home')
          }}
        />
      )}
    </>
  )
}
