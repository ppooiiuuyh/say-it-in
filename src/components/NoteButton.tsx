import type { MouseEvent } from 'react'
import { isSaved, NOTE_KINDS, toggleNote, useNotebook, type NoteEntry } from '../lib/notebook'
import { useT } from '../i18n'

type Props = Omit<NoteEntry, 'id' | 'createdAt'> & { compact?: boolean }

/** 용어집·표현집 담기 버튼. 다시 누르면 빼기 */
export function NoteButton({ compact = false, ...entry }: Props) {
  const list = useNotebook()
  const t = useT()
  const saved = isSaved(list, entry)
  const kind = NOTE_KINDS.find((k) => k.id === entry.kind)!

  const onClick = (e: MouseEvent) => {
    e.stopPropagation()
    toggleNote(entry)
  }

  const label = t(`noteKind.${kind.id}`)
  const title = saved ? t('note.remove', { kind: label }) : t('note.add', { kind: label })
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={saved}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full text-xs font-medium transition ${
        compact ? 'h-6 px-1.5' : 'px-2.5 py-1'
      } ${
        saved
          ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
      }`}
    >
      {saved ? '✓' : '+'} {compact ? kind.icon : `${kind.icon} ${label}`}
    </button>
  )
}
