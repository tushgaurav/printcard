import { useRef, useState } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import {
  BookOpen,
  CloudOff,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileDown,
  FileUp,
  FolderOpen,
  Pencil,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react'
import type { Editor } from '../editor/useEditor'
import { cardAsset } from '../card/assets'
import { defaultCard, type Card } from '../card/templates'
import {
  decodeProject,
  download,
  encodeProject,
  fileBase,
  availableTitle,
  copyTitle,
  matchProject,
  removeProject,
  temporary,
  savedProjects,
} from '../editor/projects'
import { Modal, IconButton, Tip } from './Controls'
import { Thumbnail } from './Templates'

type HeaderProps = {
  editor: Editor
  exportCard: () => void
  guide: () => void
  notify: (s: string) => void
}
function saveProject(card: Card) {
  download(
    new Blob([encodeProject(card)], { type: 'application/json' }),
    fileBase(card) + '.printcard.json',
  )
}
export function Header({ editor, exportCard, guide, notify }: HeaderProps) {
  const { card, undo, redo, canUndo, canRedo, saved, load } = editor
  const [dialog, setDialog] = useState<'rename' | 'open' | 'new'>()
  const input = useRef<HTMLInputElement>(null)
  const close = () => setDialog(undefined)
  return (
    <>
      <header className="app-header">
        <h1 className="branding" aria-label="PrintCard business card maker">
          <img width={32} height={32} src={cardAsset('/printcard.svg')} alt="" />
          <span>PrintCard</span>
        </h1>
        <i className="divider" />
        <div className="project">
          <Menu.Root>
            <Menu.Trigger className="project-trigger" aria-label={'Project menu, ' + card.title}>
              <span className="truncate">{card.title}</span>
              <ChevronDown size={15} />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content
                align="start"
                sideOffset={9}
                collisionPadding={12}
                className="menu project-menu"
                onCloseAutoFocus={(e) => {
                  if (document.querySelector('.modal')) e.preventDefault()
                }}
              >
                <Menu.Label>{saved ? 'Saved in this browser' : 'Save unavailable'}</Menu.Label>
                <Menu.Item onSelect={() => setDialog('rename')}>
                  <Pencil size={15} />
                  Rename
                </Menu.Item>
                <Menu.Item onSelect={() => load({ ...card, title: copyTitle(card) })}>
                  <Copy size={15} />
                  Duplicate card
                </Menu.Item>
                <Menu.Separator />
                <Menu.Item onSelect={() => setDialog('new')}>
                  <Plus size={16} />
                  New card
                </Menu.Item>
                <Menu.Item onSelect={() => setDialog('open')}>
                  <FolderOpen size={16} />
                  My cards
                </Menu.Item>
                <Menu.Separator />
                <Menu.Item onSelect={() => saveProject(card)}>
                  <FileDown size={16} />
                  Save project file
                </Menu.Item>
                <Menu.Item onSelect={() => input.current?.click()}>
                  <FileUp size={16} />
                  Open project file
                </Menu.Item>
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
          {!saved && (
            <Tip
              label="Browser storage unavailable. Save a project file to keep your changes."
              side="bottom"
            >
              <button
                className="save-warning"
                aria-label="Unsaved changes. Save project file"
                onClick={() => saveProject(card)}
              >
                <CloudOff size={16} />
                <span>Unsaved · Save file</span>
              </button>
            </Tip>
          )}
          <input
            type="file"
            hidden
            ref={input}
            accept=".json,application/json"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              try {
                if (file.size > 1_000_000) throw new Error('Choose a PrintCard project under 1 MB.')
                const imported = decodeProject(await file.text())
                const existing = matchProject(imported)
                if (existing) {
                  if (existing.id !== editor.id) load(existing.card, existing.id)
                  notify('Opened existing card “' + existing.card.title + '”.')
                } else {
                  const title = availableTitle(imported.title)
                  load({ ...imported, title })
                  notify('Opened “' + title + '”.')
                }
              } catch (error) {
                notify(error instanceof Error ? error.message : 'Could not open this project.')
              }
            }}
          />
        </div>
        <div className="right-tools">
          <div className="history-actions">
            <IconButton label="Undo" side="bottom" onClick={undo} disabled={!canUndo}>
              <Undo2 size={18} />
            </IconButton>
            <IconButton label="Redo" side="bottom" onClick={redo} disabled={!canRedo}>
              <Redo2 size={18} />
            </IconButton>
          </div>
          <i className="divider" />
          <Tip label="How to print your card" side="bottom">
            <button
              className="text-button print-guide-link"
              onClick={guide}
              aria-label="Print guide"
            >
              <BookOpen size={17} />
              <span>Print guide</span>
            </button>
          </Tip>
          <button className="button primary export-trigger" onClick={exportCard}>
            <Download size={17} />
            Export
          </button>
        </div>
      </header>
      {dialog === 'rename' && (
        <NameDialog
          initial={card.title}
          onClose={close}
          onSave={(title) => {
            editor.edit({ title })
            close()
          }}
        />
      )}
      {dialog === 'new' && (
        <NameDialog
          initial={availableTitle(defaultCard.title)}
          creating
          onClose={close}
          onSave={(title) => {
            load({ ...defaultCard, title })
            close()
          }}
        />
      )}
      {dialog === 'open' && <CardsDialog editor={editor} onClose={close} />}
    </>
  )
}

function NameDialog({
  initial,
  creating = false,
  onClose,
  onSave,
}: {
  initial: string
  creating?: boolean
  onClose: () => void
  onSave: (v: string) => void
}) {
  const [title, setTitle] = useState(initial)
  const input = useRef<HTMLInputElement>(null)
  return (
    <Modal
      title={creating ? 'New card' : 'Rename card'}
      className="name-modal"
      initialFocus={input}
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (title.trim()) onSave(title.trim())
        }}
      >
        <div className="modal-body">
          <label className="field">
            <span>Project name</span>
            <input
              value={title}
              ref={input}
              maxLength={80}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
        </div>
        <div className="modal-footer">
          <button type="button" className="button quiet" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary" disabled={!title.trim()}>
            {creating ? 'Create card' : 'Rename'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function CardsDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [projects, setProjects] = useState(savedProjects)
  const [error, setError] = useState('')
  const dates = new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  const [deleting, setDeleting] = useState<string>()
  return (
    <Modal
      title="My cards"
      description={
        projects.some((p) => temporary(p.id))
          ? 'Cards marked “This tab only” are temporary. Save a project file before leaving.'
          : 'Cards are saved in this browser. Save a project file to keep a copy elsewhere.'
      }
      className="my-cards"
      onClose={onClose}
    >
      <div className="modal-body">
        {projects.map((project) => (
          <div className="project-item" key={project.id}>
            <button
              className="open-project"
              aria-current={editor.id === project.id ? 'true' : undefined}
              onClick={() => {
                if (project.id !== editor.id) editor.load(project.card, project.id)
                onClose()
              }}
            >
              <Thumbnail card={project.card} width={190} />
              <span>
                <strong className="truncate">{project.card.title}</strong>
                <small>{project.card.name || 'No name'}</small>
                <small>
                  {temporary(project.id)
                    ? 'This tab only'
                    : project.modified
                      ? dates.format(project.modified)
                      : 'Saved locally'}
                </small>
              </span>
            </button>
            {editor.id === project.id && !deleting && <Check size={17} aria-label="Current card" />}
            {deleting === project.id ? (
              <div className="inline-actions">
                <button className="link" onClick={() => setDeleting(undefined)}>
                  Cancel
                </button>
                <button
                  className="link danger"
                  onClick={() => {
                    try {
                      removeProject(project.id)
                      const remaining = savedProjects()
                      if (project.id === editor.id) {
                        const next = remaining[0]
                        editor.load(next?.card, next?.id)
                        onClose()
                      }
                      setProjects(remaining)
                      setDeleting(undefined)
                      setError('')
                    } catch {
                      setError('Could not delete the card. Check browser storage access.')
                    }
                  }}
                >
                  Delete
                </button>
              </div>
            ) : (
              <IconButton
                label={'Delete ' + project.card.title}
                onClick={() => setDeleting(project.id)}
              >
                <Trash2 size={16} />
              </IconButton>
            )}
          </div>
        ))}
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
        {!projects.length && <p>No cards saved in this browser.</p>}
      </div>
    </Modal>
  )
}
