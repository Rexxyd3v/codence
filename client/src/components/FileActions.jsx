import React, { useEffect, useId, useRef, useState } from 'react'
import { Button } from './ui.jsx'

export function FileActionMenu({ label, items, disabled }) {
  const id = useId()
  const trigger = useRef(null)
  const menu = useRef(null)

  function positionMenu(event) {
    const anchor = event.currentTarget.getBoundingClientRect()
    const width = Math.min(176, window.innerWidth - 16)
    const height = items.length * 38 + 12
    const top = anchor.bottom + height + 8 <= window.innerHeight
      ? anchor.bottom + 4
      : Math.max(8, anchor.top - height - 4)
    menu.current.style.left = Math.max(8, Math.min(anchor.right, window.innerWidth - 8) - width) + 'px'
    menu.current.style.top = top + 'px'
  }

  function choose(action) {
    menu.current.hidePopover()
    trigger.current?.focus()
    action()
  }

  return <div className="file-action-menu">
    <Button ref={trigger} className="file-action-trigger" aria-label={label} title={label}
      popoverTarget={id} disabled={disabled} onClick={positionMenu}>
      <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
        <circle cx="3" cy="9" r="1.4" /><circle cx="9" cy="9" r="1.4" /><circle cx="15" cy="9" r="1.4" />
      </svg>
    </Button>
    <div id={id} ref={menu} popover="auto" className="file-actions-popover" role="group" aria-label={label}>
      {items.map(({ label, action, danger }) => <Button key={label}
        className={danger ? 'file-action-item danger-action' : 'file-action-item'} onClick={() => choose(action)}>
        {label}
      </Button>)}
    </div>
  </div>
}

export function RemoveEntryDialog({ target, dismiss, remove }) {
  const dialog = useRef(null)
  const [busy, setBusy] = useState(false)
  const titleId = useId()
  const descriptionId = useId()
  const folder = target.type === 'folder'

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    element.querySelector('[data-cancel]').focus()
    return () => element.close()
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      await remove(target)
    } finally {
      dismiss()
    }
  }

  return <dialog ref={dialog} className="remove-entry-dialog" aria-labelledby={titleId} aria-describedby={descriptionId}
    onCancel={event => {
      event.preventDefault()
      if (!busy) dismiss()
    }}>
    <form className="stack-form" onSubmit={submit}>
      <h2 id={titleId}>{folder ? 'Delete folder?' : 'Remove file?'}</h2>
      <div id={descriptionId}>
        <p className="file-path">{target.path}</p>
        <p className="muted">{folder
          ? 'This will delete ' + target.count + (target.count === 1 ? ' file' : ' files') + ', including subfolders, version history, and drafts.'
          : 'This will remove the file, its version history, and its drafts.'}</p>
      </div>
      <div className="actions form-actions">
        <Button data-cancel="" onClick={dismiss} disabled={busy}>Cancel</Button>
        <Button kind="danger" type="submit" busy={busy}>{folder ? 'Delete folder' : 'Remove file'}</Button>
      </div>
    </form>
  </dialog>
}
