import { defaultCard, type Card } from '../card/templates'

export type Edit = (patch: Partial<Card>, key?: string) => void
export type History = {
  id: string
  session: string
  present: Card
  previous: Card[]
  next: Card[]
  editKey?: string
  edited: number
}
export type HistoryAction =
  | { type: 'edit'; patch: Partial<Card>; key?: string; at: number; dragging?: boolean }
  | { type: 'undo' | 'redo' | 'endEdit' }
  | { type: 'load'; id: string; card: Card }
  | { type: 'fork'; id: string; title: string }

export function startHistory(id: string, card: Card = defaultCard): History {
  return { id, session: id, present: card, previous: [], next: [], edited: 0 }
}

/** Each continuous typing or pointer gesture contributes one history entry. */
export function reducer(state: History, action: HistoryAction): History {
  const { previous, next, present } = state
  switch (action.type) {
    case 'fork':
      return { ...state, id: action.id, present: { ...present, title: action.title } }
    case 'load':
      return startHistory(action.id, action.card)
    case 'endEdit':
      return state.editKey ? { ...state, editKey: undefined } : state
    case 'undo': {
      if (!previous.length) return state
      return {
        ...state,
        present: previous[previous.length - 1],
        previous: previous.slice(0, -1),
        next: [present, ...next],
        editKey: undefined,
      }
    }
    case 'redo': {
      if (!next.length) return state
      return {
        ...state,
        present: next[0],
        previous: [...previous, present],
        next: next.slice(1),
        editKey: undefined,
      }
    }
    case 'edit': {
      if (
        !(Object.keys(action.patch) as (keyof Card)[]).some((k) => present[k] !== action.patch[k])
      )
        return state
      const merge =
        action.key &&
        state.editKey === action.key &&
        (action.dragging || action.at - state.edited < 1200)
      return {
        ...state,
        present: { ...present, ...action.patch },
        previous: merge ? previous : [...previous.slice(-79), present],
        next: [],
        edited: action.at,
        editKey: action.key,
      }
    }
  }
}
