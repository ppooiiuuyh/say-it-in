import { useState } from 'react'
import { ChatScreen } from './components/ChatScreen'
import { SettingsPanel } from './components/SettingsPanel'
import { loadSettings, saveSettings, type Settings } from './lib/settings'

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const [editing, setEditing] = useState(!settings.apiKey)

  if (editing) {
    return (
      <SettingsPanel
        settings={settings}
        onCancel={settings.apiKey ? () => setEditing(false) : undefined}
        onSave={(next) => {
          saveSettings(next)
          setSettings(next)
          setEditing(false)
        }}
      />
    )
  }

  return <ChatScreen settings={settings} onOpenSettings={() => setEditing(true)} />
}
