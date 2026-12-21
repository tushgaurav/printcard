import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { defaultCard, type Card } from '../card/templates'
import { reducer, startHistory, type Edit } from './history'
import { copyTitle, currentProject, storeProject, temporary, type Revision } from './projects'

const newId = () =>
  globalThis.crypto?.randomUUID?.() ??
  Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
function initial() {
  const current = currentProject()
  return current ? startHistory(current.id, current.card) : startHistory(newId())
}
export function useEditor(notify: (message: string) => void) {
  const revision = useRef<Revision | undefined>(undefined)
  const dragging = useRef(false)
  const [history, dispatch] = useReducer(reducer, undefined, initial)
  const [saved, setSaved] = useState(true)
  const { present: card, id } = history
  const edit = useCallback<Edit>(
    (patch, key) =>
      dispatch({ type: 'edit', key, patch, at: Date.now(), dragging: dragging.current }),
    [],
  )
  const undo = useCallback(() => dispatch({ type: 'undo' }), [])
  const redo = useCallback(() => dispatch({ type: 'redo' }), [])
  const load = useCallback(
    (card: Card = defaultCard, id?: string) => dispatch({ type: 'load', card, id: id || newId() }),
    [],
  )

  useEffect(() => {
    const result = storeProject(id, card, revision.current)
    if (result === 'conflict') {
      const title = copyTitle(card)
      dispatch({ type: 'fork', id: newId(), title })
      notify('Another tab changed this card. Your edits are now in “' + title + '”.')
      return
    }
    revision.current = result
    setSaved(!temporary(id))
  }, [id, card, notify])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        document.querySelector('.modal') ||
        (e.target instanceof HTMLInputElement && e.target.closest('.color-value,.number-input')) ||
        !(e.metaKey || e.ctrlKey) ||
        e.altKey
      )
        return
      if (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y') {
        e.preventDefault()
        if (e.shiftKey || e.key.toLowerCase() === 'y') redo()
        else undo()
      }
    }
    const endEdit = () => dispatch({ type: 'endEdit' })
    const startPointer = () => {
      if (!dragging.current) endEdit()
      dragging.current = true
    }
    const endPointer = () => {
      dragging.current = false
      endEdit()
    }
    window.addEventListener('keydown', keys)
    window.addEventListener('pointerdown', startPointer, true)
    window.addEventListener('pointerup', endPointer)
    window.addEventListener('pointercancel', endPointer)
    window.addEventListener('blur', endPointer)
    window.addEventListener('focusout', endEdit)
    return () => {
      window.removeEventListener('keydown', keys)
      window.removeEventListener('pointerdown', startPointer, true)
      window.removeEventListener('pointerup', endPointer)
      window.removeEventListener('pointercancel', endPointer)
      window.removeEventListener('blur', endPointer)
      window.removeEventListener('focusout', endEdit)
    }
  }, [undo, redo])
  return {
    card,
    id,
    session: history.session,
    edit,
    undo,
    redo,
    saved,
    load,
    canUndo: !!history.previous.length,
    canRedo: !!history.next.length,
  }
}
export type Editor = ReturnType<typeof useEditor>
