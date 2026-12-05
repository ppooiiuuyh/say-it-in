import { useState, type MouseEvent } from 'react'
import type { Session } from '../lib/session'
import type { Settings } from '../lib/settings'
import { speak, speechStyle, stopSpeaking } from '../lib/speech'
import { useT } from '../i18n'

type Props = {
  settings: Settings
  session?: Session
  text: string
  className?: string
}

export function SpeakButton({ settings, session, text, className = '' }: Props) {
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle')
  const t = useT()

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
  const title = t(`speak.${state}`)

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
