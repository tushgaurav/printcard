import { useRef, useState } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import {
  BookOpen,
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
import { defaultCard, type Card } from '../card/templates'
import {
  decodeProject,
  download,
  encodeProject,
  fileBase,
  projectKey,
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
    fileBase(card) + '.cardform.json',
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
        <h1 className="branding" aria-label="Cardform business card maker">
          <img width={32} height={32} src="/cardform.svg" alt="" />
          <span>Cardform</span>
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
                <Menu.Item
                  onSelect={() => load({ ...card, title: (card.title + ' copy').slice(0, 80) })}
                >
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
            <button className="save-warning" onClick={() => saveProject(card)}>
              Unsaved · Save file
            </button>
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
                if (file.size > 1_000_000) throw new Error('Choose a Cardform project under 1 MB.')
                const card = decodeProject(await file.text())
                load(card)
                notify('Opened ' + card.title)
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
          initial="Untitled card"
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
  const [projects, setProjects] = useState(() => {
    try {
      return savedProjects()
    } catch {
      return []
    }
  })
  const [deleting, setDeleting] = useState<string>()
  return (
    <Modal
      title="My cards"
      description="Cards are saved in this browser. Save a project file to keep a copy elsewhere."
      className="my-cards"
      onClose={onClose}
    >
      <div className="modal-body">
        {projects.map((project) => (
          <div className="project-item" key={project.id}>
            <button
              className="open-project"
              onClick={() => {
                if (project.id !== editor.id) editor.load(project.card, project.id)
                onClose()
              }}
            >
              <Thumbnail card={project.card} width={190} />
              <span>
                <strong className="truncate">{project.card.title}</strong>
                <small>{project.card.name || 'No name'}</small>
              </span>
            </button>
            {editor.id === project.id ? (
              <Check size={18} />
            ) : deleting === project.id ? (
              <div className="inline-actions">
                <button className="link" onClick={() => setDeleting(undefined)}>
                  Cancel
                </button>
                <button
                  className="link danger"
                  onClick={() => {
                    localStorage.removeItem(projectKey + project.id)
                    setProjects(savedProjects())
                    setDeleting(undefined)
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
        {!projects.length && <p>No cards saved in this browser.</p>}
      </div>
    </Modal>
  )
}
