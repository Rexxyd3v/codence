import { useEffect, useId, useRef, useState } from 'react'
import { Button, Icon } from './ui.jsx'

export default function ConfirmDialog({ title, children, confirmLabel, confirmKind = 'danger', confirm, dismiss }) {
  const dialog = useRef(null)
  const [busy, setBusy] = useState(false)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    element.querySelector('[data-cancel]').focus()
    return () => element.close()
  }, [])

  function close() {
    // A successful action can navigate away and unmount the dialog first.
    if (!dialog.current) return
    dialog.current.close()
    dismiss()
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      await confirm()
    } finally {
      close()
    }
  }

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={event => {
        event.preventDefault()
        if (!busy) close()
      }}
    >
      <form onSubmit={submit}>
        <div className="confirm-dialog-content">
          {confirmKind === 'danger' && (
            <span className="confirm-dialog-symbol"><Icon name="warning" /></span>
          )}
          <div className="confirm-dialog-copy">
            <h2 id={titleId}>{title}</h2>
            <div id={descriptionId} className="muted">{children}</div>
          </div>
        </div>
        <div className="actions form-actions confirm-dialog-actions">
          <Button data-cancel="" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button kind={confirmKind} type="submit" busy={busy}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  )
}
