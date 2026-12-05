import { useState, type MouseEvent } from 'react'
import type { Session } from '../lib/session'
import type { Settings } from '../lib/settings'
import { speak, speechStyle, stopSpeaking } from '../lib/speech'

type Props = {
  settings: Settings
  session?: Session
  text: string
  className?: string
}

export function SpeakButton({ settings, session, text, className = '' }: Props) {
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle')

  const onClick = async (e: MouseEvent) => {
    e.stopPropagation()
    if (state === 'playing') {
      stopSpeaking()
      return
    }
    setState('loading')
    try {
      await speak(settings, text, speechStyle(settings, session), { onStart: () => setState('playing') })
      setState('idle')
    } catch {
      setState('error')
    }
  }

  const icon = { idle: '🔊', loading: '⏳', playing: '⏹', error: '⚠️' }[state]
  const title = { idle: '듣기', loading: '음성 만드는 중', playing: '멈추기', error: '음성을 만들지 못했어요. 다시 누르면 재시도' }[state]

  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm transition hover:bg-black/5 ${className}`}
    >
      {icon}
    </button>
  )
}
