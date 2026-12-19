import { useCallback, useEffect, useReducer, useState } from 'react'
import { defaultCard, type Card } from '../card/templates'
import { reducer, startHistory, type Edit } from './history'
import { projectKey, activeKey, savedProjects } from './projects'

const newId = () =>
  globalThis.crypto?.randomUUID?.() ??
  Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
function initial() {
  try {
    const projects = savedProjects()
    const current =
      projects.find((project) => project.id === localStorage.getItem(activeKey)) ?? projects[0]
    if (current) return startHistory(current.id, current.card)
  } catch {
    /* Use in-memory editing when private storage is unavailable. */
  }
  return startHistory(newId())
}
export function useEditor() {
  const [history, dispatch] = useReducer(reducer, undefined, initial)
  const [saved, setSaved] = useState(true)
  const { present: card, id } = history
  const edit = useCallback<Edit>(
    (patch, key) => dispatch({ type: 'edit', key, patch, at: Date.now() }),
    [],
  )
  const undo = useCallback(() => dispatch({ type: 'undo' }), [])
  const redo = useCallback(() => dispatch({ type: 'redo' }), [])
  const load = useCallback(
    (card: Card = defaultCard, id?: string) => dispatch({ type: 'load', card, id: id || newId() }),
    [],
  )

  useEffect(() => {
    try {
      localStorage.setItem(projectKey + id, JSON.stringify({ modified: Date.now(), card }))
      localStorage.setItem(activeKey, id)
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }, [id, card])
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
    window.addEventListener('keydown', keys)
    window.addEventListener('pointerup', endEdit)
    window.addEventListener('focusout', endEdit)
    return () => {
      window.removeEventListener('keydown', keys)
      window.removeEventListener('pointerup', endEdit)
      window.removeEventListener('focusout', endEdit)
    }
  }, [undo, redo])
  return {
    card,
    id,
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
