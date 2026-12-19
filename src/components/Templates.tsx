import { useDeferredValue, useLayoutEffect, useRef, useState, memo } from 'react'
import { ChevronLeft, ChevronRight, LayoutGrid, Check, Search } from 'lucide-react'
import {
  applyTemplate,
  templates,
  defaultCard,
  type Card,
  type Collection,
  type Template,
} from '../card/templates'
import { compose } from '../card/compose'
import { renderFlat } from '../viewer/render'
import { IconButton, Modal } from './Controls'

export const Thumbnail = memo(function Thumbnail({
  card,
  width = 460,
}: {
  card: Card
  width?: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const height = Math.round((width * card.height) / card.width)
  useLayoutEffect(() => {
    const el = ref.current!
    const ctx = el.getContext('2d')!
    ctx.clearRect(0, 0, width, height)
    const { model } = compose(card)
    renderFlat(ctx, model, {
      cx: width / 2,
      cy: height / 2,
      width,
      height,
      scale: width / card.width,
    })
  }, [card, width, height])
  return <canvas width={width} height={height} ref={ref} aria-hidden />
})

type ItemProps = {
  template: Template
  selected: boolean
  onChoose: (template: Template) => void
  card: Card
}
function TemplateItem({ template, selected, onChoose, card }: ItemProps) {
  return (
    <button
      type="button"
      className="template-item"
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
const TemplateArt = memo(
  function TemplateArt({ card, template }: Pick<ItemProps, 'card' | 'template'>) {
    const sample = applyTemplate(
      {
        ...defaultCard,
        name: card.name,
        role: card.role,
        company: card.company,
        contacts: card.contacts,
      },
      template,
    )
    return <Thumbnail card={sample} />
  },
  (p, n) =>
    p.template === n.template &&
    p.card.name === n.card.name &&
    p.card.role === n.card.role &&
    p.card.company === n.card.company &&
    p.card.contacts === n.card.contacts,
)

export type GalleryProps = { card: Card; onChoose: (template: Template) => void }

export function TemplateRail({
  card,
  onChoose,
  onBrowse,
}: GalleryProps & { onBrowse: () => void }) {
  const rail = useRef<HTMLDivElement>(null)
  const [scroll, setScroll] = useState({ back: false, next: true })
  const sample = useDeferredValue(card)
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
      const start = active.offsetLeft - el.offsetLeft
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
      <div className="rail-scroll" ref={rail} onScroll={sync}>
        {templates.map((template) => (
          <TemplateItem
            key={template.id}
            card={sample}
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
  onClose,
}: { onClose: () => void } & GalleryProps) {
  const [category, setCategory] = useState<Collection | 'All'>('All')
  const [query, setQuery] = useState('')
  const shown = templates.filter(
    (t) =>
      (category === 'All' || t.category === category) &&
      (t.name + ' ' + t.category).toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <Modal
      title="Templates"
      description="Try a new layout and palette with your current details."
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
