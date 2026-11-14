import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../ui.jsx'
import { prepareTaskImage } from '../../data/taskImage.js'
import { taskImageLimits } from '../../../../shared/taskImages.mjs'

export default function TaskImages({
  task, canEdit, available, loadImages, changes, setChanges, onReadingChange, children,
}) {
  const chooser = useRef(null)
  const preview = useRef(null)
  const processing = useRef(false)
  const titleId = useId()
  const [opened, setOpened] = useState(null)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [retry, setRetry] = useState(0)
  const id = task?.id
  const snapshot = task?.imageIds?.join(',') || ''
  const saved = result?.snapshot === snapshot ? result.images : []
  const loadError = result?.snapshot === snapshot ? result.error : ''
  const loading = Boolean(snapshot && result?.snapshot !== snapshot)
  const existing = saved.filter(image => !changes.remove.includes(image.id))
  const count = (snapshot ? snapshot.split(',').length : 0) - changes.remove.filter(key =>
    snapshot.split(',').includes(key)
  ).length + changes.add.length

  useEffect(() => {
    if (!id || !snapshot) return
    const controller = new AbortController()
    loadImages(id, controller.signal).then(({ images }) => {
      if (!controller.signal.aborted) setResult({ snapshot, images })
    }).catch(() => {
      if (!controller.signal.aborted) {
        setResult({ snapshot, images: [], error: 'Could not load screenshots.' })
      }
    })
    return () => controller.abort()
  }, [id, snapshot, retry, loadImages])

  async function addImages(files) {
    if (!canEdit || !available || processing.current || !files.length) return
    if (count + files.length > taskImageLimits.count) {
      setError('A task can have up to ' + taskImageLimits.count + ' screenshots.')
      return
    }
    processing.current = true
    setReading(true)
    onReadingChange(true)
    setError('')
    try {
      const images = []
      for (const file of files) images.push(await prepareTaskImage(file))
      setChanges(current => ({ ...current, add: [...current.add, ...images] }))
    } catch (error) {
      setError(error.message)
    } finally {
      processing.current = false
      setReading(false)
      onReadingChange(false)
    }
  }

  function paste(event) {
    if (!canEdit || !available) return
    const files = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'))
    if (!files.length) return
    event.preventDefault()
    addImages(files)
  }

  function removeImage(id, isNew) {
    setError('')
    setChanges(current => isNew
      ? { ...current, add: current.add.filter(image => image.id !== id) }
      : { ...current, remove: [...current.remove, id] }
    )
  }

  return (
    <div className="task-context" onPaste={paste}>
      {children}
      {(count > 0 || canEdit) && (
        <section className="task-images" aria-labelledby={titleId}>
          <div className="panel-heading">
            <h3 id={titleId}>Screenshots</h3>
            {canEdit && available && (
              <Button kind="compact" icon="upload" disabled={reading || count >= taskImageLimits.count}
                onClick={() => chooser.current.click()}>
                Upload images
              </Button>
            )}
          </div>
          {canEdit && available && (
            <>
              <p className="muted">Choose images or paste a screenshot in the description. Up to {taskImageLimits.count} per task.</p>
              <input type="file" ref={chooser} hidden multiple accept="image/png,image/jpeg,image/webp"
                aria-label="Choose task screenshots" onChange={event => {
                  const files = Array.from(event.target.files)
                  event.target.value = ''
                  addImages(files)
                }} />
            </>
          )}
          {canEdit && !available && <p className="muted">Screenshots require the workspace database update for task comments.</p>}
          {loading && <p className="muted" role="status">Loading screenshots…</p>}
          {reading && <p className="muted" role="status">Preparing screenshots…</p>}
          {loadError && (
            <div className="actions">
              <span className="form-error" role="alert">{loadError}</span>
              <Button kind="compact" onClick={() => { setResult(null); setRetry(value => value + 1) }}>Retry</Button>
            </div>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          {(existing.length > 0 || changes.add.length > 0) && (
            <ul className="task-image-grid">
              {[...existing, ...changes.add].map(image => (
                <li key={image.id}>
                  <button type="button" className="task-image-thumbnail" aria-label={'Preview ' + image.name}
                    onClick={() => { setOpened(image); preview.current.showModal() }}>
                    <img src={image.src} alt={image.name} />
                  </button>
                  <div className="task-image-caption">
                    <span title={image.name}>{image.name}</span>
                    {canEdit && available && <button type="button" className="text-button" disabled={reading}
                      aria-label={'Remove ' + image.name} onClick={() => removeImage(image.id, changes.add.includes(image))}>
                      Remove
                    </button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <dialog ref={preview} className="task-image-preview" aria-label={opened?.name || 'Screenshot preview'}
        onClose={() => setOpened(null)}>
        {opened && <img src={opened.src} alt={opened.name} />}
        <div className="panel-heading">
          <span>{opened?.name}</span>
          <Button kind="compact" onClick={() => preview.current.close()}>Close</Button>
        </div>
      </dialog>
    </div>
  )
}
