// 용어집(단어·어구)과 표현집(문장·표현). 지금은 이 기기의 localStorage에만 저장한다.
import { useSyncExternalStore } from 'react'

export type NoteKind = 'word' | 'phrase'

export type NoteEntry = {
  id: string
  kind: NoteKind
  /** 연습 언어로 된 단어·표현 */
  text: string
  /** 사용자 언어 뜻 */
  meaning: string
  /** 뉘앙스·용법 메모 */
  note?: string
  /** 이 단어·표현이 나온 문장 */
  example?: string
  /** 연습 언어 */
  language: string
  createdAt: number
}

export const NOTE_KINDS: { id: NoteKind; label: string; icon: string }[] = [
  { id: 'word', label: '용어집', icon: '📗' },
  { id: 'phrase', label: '표현집', icon: '📘' },
]

const STORAGE_KEY = 'say-it-in:notebook'
const EVENT = 'say-it-in:notebook-change'

let snapshot: NoteEntry[] | null = null

function read(): NoteEntry[] {
  if (snapshot) return snapshot
  try {
    snapshot = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as NoteEntry[]
  } catch {
    snapshot = []
  }
  return snapshot
}

function write(list: NoteEntry[]) {
  snapshot = list
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  window.dispatchEvent(new Event(EVENT))
}

const sameEntry = (a: Pick<NoteEntry, 'kind' | 'text' | 'language'>, b: Pick<NoteEntry, 'kind' | 'text' | 'language'>) =>
  a.kind === b.kind && a.language === b.language && a.text.trim().toLowerCase() === b.text.trim().toLowerCase()

export function addNote(entry: Omit<NoteEntry, 'id' | 'createdAt'>) {
  const list = read()
  if (list.some((e) => sameEntry(e, entry))) return
  write([{ ...entry, id: crypto.randomUUID(), createdAt: Date.now() }, ...list])
}

export function removeNote(id: string) {
  write(read().filter((e) => e.id !== id))
}

/** 같은 단어·표현을 다시 누르면 등록 취소 */
export function toggleNote(entry: Omit<NoteEntry, 'id' | 'createdAt'>) {
  const found = read().find((e) => sameEntry(e, entry))
  if (found) removeNote(found.id)
  else addNote(entry)
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      snapshot = null
      onChange()
    }
  }
  window.addEventListener(EVENT, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(EVENT, onChange)
    window.removeEventListener('storage', onStorage)
  }
}

/** 노트 목록을 구독한다 (다른 화면에서 등록해도 바로 반영) */
export function useNotebook() {
  return useSyncExternalStore(subscribe, read)
}

export function isSaved(list: NoteEntry[], entry: Pick<NoteEntry, 'kind' | 'text' | 'language'>) {
  return list.some((e) => sameEntry(e, entry))
}
