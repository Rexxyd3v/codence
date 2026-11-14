import { useEffect, useId, useRef, useState } from 'react'
import { Button } from './ui.jsx'

export default function ConfirmDialog({ title, children, confirmLabel, confirmKind = 'danger', confirm, dismiss, fields }) {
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
    let keepOpen = false
    try {
      const result = await confirm(fields ? new FormData(event.currentTarget) : undefined)
      keepOpen = Boolean(fields && result === false)
    } finally {
      if (keepOpen) setBusy(false)
      else close()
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
          <div className="confirm-dialog-copy">
            <h2 id={titleId}>{title}</h2>
            <div id={descriptionId} className="muted">{children}</div>
          </div>
          {fields && <fieldset className="stack-form confirm-dialog-fields" disabled={busy}>{fields}</fieldset>}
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
