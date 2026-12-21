import { useEffect, useLayoutEffect, useRef, useState, memo, type KeyboardEvent } from 'react'
import { ChevronLeft, ChevronRight, LayoutGrid, Check, Lock, LockOpen, Search } from 'lucide-react'
import {
  applyTemplate,
  templates,
  type Card,
  type Collection,
  type Template,
} from '../card/templates'
import { compose } from '../card/compose'
import type { PrintModel } from '../print/model'
import { makeCanvas, renderCard, renderFlat } from '../viewer/render'
import { straight } from '../viewer/projection'
import { IconButton, Modal, Tip } from './Controls'

export const Thumbnail = memo(function Thumbnail({
  card,
  width = 460,
}: {
  card: Card | PrintModel
  width?: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [visible, setVisible] = useState(false)
  const height = Math.round((width * card.height) / card.width)
  useLayoutEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: '260px',
    })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (!visible) return
    const el = ref.current!
    const ctx = el.getContext('2d')!
    ctx.clearRect(0, 0, width, height)
    const model = 'art' in card ? card : compose(card).model
    const surface = {
      cx: width / 2,
      cy: height / 2,
      width,
      height,
      scale: width / card.width,
    }
    if (model.mode === 'single') renderCard(ctx, model, surface, straight, makeCanvas(1, 1), false)
    else renderFlat(ctx, model, surface)
  }, [card, width, height, visible])
  return <canvas width={width} height={height} ref={ref} aria-hidden />
})

type ItemProps = {
  template: Template
  selected: boolean
  tabIndex?: number
  onChoose: (template: Template) => void
  card: Card
}
function TemplateItem({ template, selected, onChoose, card, tabIndex }: ItemProps) {
  return (
    <button
      type="button"
      className="template-item"
      tabIndex={tabIndex}
      aria-pressed={selected}
      onClick={() => onChoose(template)}
    >
      <span className="template-art">
        <TemplateArt card={card} template={template} />
        {selected && (
          <span className="active-template">
            <Check size={12} strokeWidth={3} />
          </span>
        )}
      </span>
      <span>{template.name}</span>
    </button>
  )
}
// Include everything that carries across a template change, including
// the physical shape of the card, QR destination and an uploaded logo.
const TemplateArt = memo(function TemplateArt({
  card,
  template,
}: Pick<ItemProps, 'card' | 'template'>) {
  return <Thumbnail card={applyTemplate(card, template)} />
})

export type GalleryProps = {
  card: Card
  onChoose: (template: Template) => void
  onKeepColors: () => void
}

function KeepColors({ card, onKeepColors }: Pick<GalleryProps, 'card' | 'onKeepColors'>) {
  const Icon = card.keepColors ? Lock : LockOpen
  return (
    <Tip
      label={
        card.keepColors
          ? 'Use each template’s own colors'
          : 'Keep your filament colors when changing templates'
      }
    >
      <button
        className="text-button keep-colors"
        aria-pressed={card.keepColors}
        onClick={onKeepColors}
      >
        <Icon size={14} /> Keep colors
      </button>
    </Tip>
  )
}

export function TemplateRail({
  card,
  onChoose,
  onKeepColors,
  onBrowse,
}: GalleryProps & { onBrowse: () => void }) {
  const rail = useRef<HTMLDivElement>(null)
  const [scroll, setScroll] = useState({ back: false, next: true })
  const [sample, setSample] = useState(card)
  const [focused, setFocused] = useState<number>()
  useEffect(() => {
    const timer = setTimeout(() => setSample(card), 140)
    return () => clearTimeout(timer)
  }, [card])
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...event.currentTarget.querySelectorAll('button')]
    const current = items.indexOf(event.target as HTMLButtonElement)
    const target = {
      ArrowLeft: current - 1,
      ArrowRight: current + 1,
      Home: 0,
      End: items.length - 1,
    }[event.key]
    if (target === undefined) return
    event.preventDefault()
    if (items[target]) {
      setFocused(target)
      items[target].focus()
    }
  }
  const sync = () => {
    const el = rail.current!
    setScroll({
      back: el.scrollLeft > 3,
      next: el.scrollLeft + el.clientWidth < el.scrollWidth - 3,
    })
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(sync)
    observer.observe(rail.current!)
    sync()
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const el = rail.current!
    const active = el.querySelector<HTMLButtonElement>('[aria-pressed=true]')
    if (active) {
      const start = active.offsetLeft
      if (start < el.scrollLeft || start + active.offsetWidth > el.scrollLeft + el.clientWidth) {
        el.scrollLeft = start - (el.clientWidth - active.offsetWidth) / 2
      }
    }
  }, [card.template])
  function shift(direction: number, keyboard: boolean) {
    const el = rail.current!
    const step =
      (el.children[1] as HTMLElement).offsetLeft - (el.children[0] as HTMLElement).offsetLeft
    const count = Math.round(el.clientWidth / step)
    el.scrollBy({
      left: direction * step * Math.max(1, count - 1),
      behavior:
        keyboard || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  return (
    <section aria-label="Card templates" className="template-rail">
      <div className="row rail-top">
        <h2>Templates</h2>
        <div className="rail-actions">
          <KeepColors card={card} onKeepColors={onKeepColors} />
          <button className="text-button browse" onClick={onBrowse}>
            <LayoutGrid size={15} />
            View all
          </button>
          <i className="divider" />
          <IconButton
            label="Previous templates"
            disabled={!scroll.back}
            onClick={(e) => shift(-1, e.detail === 0)}
          >
            <ChevronLeft size={18} />
          </IconButton>
          <IconButton
            label="Next templates"
            disabled={!scroll.next}
            onClick={(e) => shift(1, e.detail === 0)}
          >
            <ChevronRight size={18} />
          </IconButton>
        </div>
      </div>
      <div
        className="rail-scroll"
        ref={rail}
        onScroll={sync}
        role="group"
        aria-label="Templates, use left and right arrow keys to browse"
        onKeyDown={navigate}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(undefined)
        }}
      >
        {templates.map((template, index) => (
          <TemplateItem
            key={template.id}
            card={sample}
            tabIndex={
              (focused === undefined ? card.template === template.id : focused === index) ? 0 : -1
            }
            selected={card.template === template.id}
            template={template}
            onChoose={onChoose}
          />
        ))}
      </div>
    </section>
  )
}

export function TemplateGallery({
  card,
  onChoose,
  onKeepColors,
  onClose,
}: { onClose: () => void } & GalleryProps) {
  const [category, setCategory] = useState<Collection | 'All'>('All')
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const shown = templates.filter(
    (t) =>
      (category === 'All' || t.category === category) &&
      (t.name + ' ' + t.category).toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <Modal
      title="Templates"
      description="Try a new layout with your current details."
      headerAction={<KeepColors card={card} onKeepColors={onKeepColors} />}
      initialFocus={matchMedia('(pointer: fine)').matches ? search : undefined}
      className="gallery"
      onClose={onClose}
    >
      <div className="gallery-filters">
        <div className="filters" role="group" aria-label="Filter by style">
          {(['All', 'Minimal', 'Geometric', 'Organic', 'Bold'] as const).map((id) => (
            <button aria-pressed={category === id} key={id} onClick={() => setCategory(id)}>
              {id}
              {id === 'All' ? ' (' + templates.length + ')' : ''}
            </button>
          ))}
        </div>
        <div className="field-box gallery-search">
          <Search size={15} />
          <input
            ref={search}
            aria-label="Search templates"
            type="search"
            value={query}
            placeholder="Search templates"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      <div className="modal-body gallery-grid">
        {shown.map((template) => (
          <TemplateItem
            key={template.id}
            card={card}
            selected={card.template === template.id}
            template={template}
            onChoose={(template) => {
              onChoose(template)
              onClose()
            }}
          />
        ))}
        {!shown.length && (
          <div className="gallery-empty">
            <p>No matching templates</p>
            <button
              className="link"
              onClick={() => {
                setQuery('')
                setCategory('All')
              }}
            >
              Show all templates
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
