import { useEffect, useMemo, useRef, useState } from 'react'
import { Type, SlidersHorizontal, Printer, LayoutGrid, X, Info } from 'lucide-react'
import * as Tooltip from '@radix-ui/react-tooltip'
import { Header } from './components/Header'
import { ContentPanel } from './components/ContentPanel'
import { DesignPanel, fontStyles } from './components/DesignPanel'
import { PrintPanel } from './components/PrintPanel'
import { ExportDialog, PrintGuide } from './components/ExportDialog'
import { TemplateGallery, TemplateRail } from './components/Templates'
import { compose } from './card/compose'
import { applyTemplate, type Template } from './card/templates'
import { Stage } from './viewer/Stage'
import { useEditor } from './editor/useEditor'

const tabs = [
  { id: 'content', label: 'Content', icon: Type },
  { id: 'design', label: 'Design', icon: SlidersHorizontal },
  { id: 'print', label: 'Print', icon: Printer },
] as const
type Tab = (typeof tabs)[number]['id']
type Dialog = 'guide' | 'export' | 'gallery' | 'test'

export default function App() {
  const [message, setMessage] = useState('')
  const editor = useEditor(setMessage)
  const { card, edit } = editor
  const composition = useMemo(() => compose(card), [card])
  const [panel, setPanel] = useState<Tab>('content')
  const [dialog, setDialog] = useState<Dialog>()
  const [expanded, setExpanded] = useState(false)
  const [flat, setFlat] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const close = () => setDialog(undefined)
  const choose = (template: Template) => edit(applyTemplate(card, template))
  const keepColors = () => edit({ keepColors: !card.keepColors })
  const show = (tab: Tab) => {
    setPanel(tab)
    setExpanded(false)
    if (scroll.current) scroll.current.scrollTop = 0
  }
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 3800)
    return () => clearTimeout(timer)
  }, [message])
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector('[role="dialog"], [role="menu"]')) return
      if (event.key === 'Escape') setExpanded(false)
    }
    document.addEventListener('keydown', keydown)
    return () => document.removeEventListener('keydown', keydown)
  }, [])
  return (
    <Tooltip.Provider delayDuration={450} skipDelayDuration={300}>
      <style>{fontStyles}</style>
      <main className={'app' + (expanded ? ' focus-mode' : '')}>
        <Header
          editor={editor}
          guide={() => setDialog('guide')}
          exportCard={() => setDialog('export')}
          notify={setMessage}
        />
        <Stage
          key={editor.session}
          card={card}
          composition={composition}
          edit={edit}
          expanded={expanded}
          onExpand={() => setExpanded(!expanded)}
          flat={flat}
          onFlat={setFlat}
        />
        <aside className="inspector" aria-label="Customize card">
          <div className="tabs" role="group" aria-label="Editor sections">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button key={id} aria-pressed={panel === id} onClick={() => show(id)}>
                <Icon size={17} />
                {label}
                {id === 'print' && !!composition.issues.length && (
                  <span className="issue-dot" aria-label="Review print settings" />
                )}
              </button>
            ))}
            <button className="mobile-templates" onClick={() => setDialog('gallery')}>
              <LayoutGrid size={16} />
              Templates
            </button>
          </div>
          <div className="inspector-scroll" ref={scroll} key={editor.session}>
            {panel === 'content' && (
              <ContentPanel
                card={card}
                edit={edit}
                qrModule={composition.module}
                usesSystemType={composition.usesSystemType}
              />
            )}
            {panel === 'design' && (
              <DesignPanel card={card} edit={edit} usesSystemType={composition.usesSystemType} />
            )}
            {panel === 'print' && (
              <PrintPanel
                composition={composition}
                card={card}
                edit={edit}
                onGuide={() => setDialog('guide')}
                onTest={() => setDialog('test')}
              />
            )}
            {panel !== 'print' && composition.issues.length > 0 && (
              <button className="issue-link" onClick={() => show('print')}>
                <Info size={15} />
                {composition.issues[0].message}
              </button>
            )}
          </div>
        </aside>
        <TemplateRail
          card={card}
          onChoose={choose}
          onKeepColors={keepColors}
          onBrowse={() => setDialog('gallery')}
        />
      </main>
      {dialog === 'guide' && (
        <PrintGuide
          card={card}
          model={composition.model}
          onClose={close}
          onSettings={() => {
            close()
            show('print')
          }}
        />
      )}
      {(dialog === 'export' || dialog === 'test') && (
        <ExportDialog
          initialTest={dialog === 'test'}
          composition={composition}
          card={card}
          edit={edit}
          notify={setMessage}
          onClose={close}
        />
      )}
      {dialog === 'gallery' && (
        <TemplateGallery card={card} onClose={close} onChoose={choose} onKeepColors={keepColors} />
      )}
      {message && (
        <div className="toast" role="status">
          <span>{message}</span>
          <button aria-label="Dismiss" onClick={() => setMessage('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </Tooltip.Provider>
  )
}
