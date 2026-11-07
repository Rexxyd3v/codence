import { useId, useRef } from 'react'
import { Button } from './ui.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'

export function FileActionMenu({ label, items, disabled }) {
  const id = useId()
  const trigger = useRef(null)
  const menu = useRef(null)

  function positionMenu(event) {
    const anchor = event.currentTarget.getBoundingClientRect()
    const width = Math.min(176, window.innerWidth - 16)
    const height = items.length * 38 + 12
    const top =
      anchor.bottom + height + 8 <= window.innerHeight
        ? anchor.bottom + 4
        : Math.max(8, anchor.top - height - 4)
    menu.current.style.left =
      Math.max(8, Math.min(anchor.right, window.innerWidth - 8) - width) + 'px'
    menu.current.style.top = top + 'px'
  }

  function choose(action) {
    menu.current.hidePopover()
    trigger.current?.focus()
    action()
  }

  return (
    <div className="file-action-menu">
      <Button
        ref={trigger}
        className="file-action-trigger"
        aria-label={label}
        title={label}
        popoverTarget={id}
        disabled={disabled}
        onClick={positionMenu}
      >
        <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
          <circle cx="3" cy="9" r="1.4" />
          <circle cx="9" cy="9" r="1.4" />
          <circle cx="15" cy="9" r="1.4" />
        </svg>
      </Button>
      <div
        id={id}
        ref={menu}
        popover="auto"
        className="file-actions-popover"
        role="group"
        aria-label={label}
      >
        {items.map(({ label, action, danger }) => (
          <Button
            key={label}
            className={danger ? 'file-action-item danger-action' : 'file-action-item'}
            onClick={() => choose(action)}
          >
            {label}
          </Button>
        ))}
      </div>
    </div>
  )
}

export function RemoveEntryDialog({ target, dismiss, remove }) {
  const folder = target.type === 'folder'
  return (
    <ConfirmDialog
      title={folder ? 'Delete folder?' : 'Remove file?'}
      confirmLabel={folder ? 'Delete folder' : 'Remove file'}
      confirm={() => remove(target)}
      dismiss={dismiss}
    >
      <p className="file-path">{target.path}</p>
      <p className="muted">
        {folder
          ? 'This will delete ' +
            target.count +
            (target.count === 1 ? ' file' : ' files') +
            ', including subfolders, version history, and drafts.'
          : 'This will remove the file, its version history, and its drafts.'}
      </p>
    </ConfirmDialog>
  )
}
