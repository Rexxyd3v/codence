import { useRef, useState } from 'react'
import { Button, Icon } from '../ui.jsx'
import { FileIcon } from '../FileIcon.jsx'
import { readTextFile } from '../../data/readTextFile.js'
import { uploadLimits } from '../../data/uploadLimits.js'
import { linkedTaskFiles } from '../../data/taskFiles.js'

export default function TaskLinkedFiles({
  task,
  project,
  openFile,
  reviewUpload,
  canLink,
  linkFiles,
  attachments,
  onAttachmentsChange,
  onReadingChange,
}) {
  const input = useRef(null)
  const [picked, setPicked] = useState(null)
  const [path, setPath] = useState('')
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [choosing, setChoosing] = useState(false)
  const [search, setSearch] = useState('')
  const [selectedPaths, setSelectedPaths] = useState([])
  const [message, setMessage] = useState('')
  const linkedFiles = task
    ? linkedTaskFiles(project, task.id)
    : project.files.filter(file => attachments?.paths.includes(file.path))
  const linkedPaths = new Set(linkedFiles.map(file => file.path))
  const available = project.files.filter(file =>
    file.path.toLowerCase().includes(search.trim().toLowerCase())
  )
  const matchingFiles = picked ? project.files.filter(file => file.name === picked.name) : []
  const destinations = picked
    ? [...new Set([picked.name, ...matchingFiles.map(file => file.path)])]
    : []
  const existing = project.files.find(file => file.path === path)
  const canUpload = Boolean(project.canDraft && (task || onAttachmentsChange))

  function stageUpload(file, destination) {
    if (!onAttachmentsChange) return
    const target = project.files.find(entry => entry.path === destination)
    onAttachmentsChange(current => ({
      ...current,
      upload: file
        ? { path: destination, content: file.content, base: target?.versions[0]?.number ?? null }
        : null,
    }))
  }

  async function linkSelected() {
    if (!task) {
      onAttachmentsChange(current => ({ ...current, paths: selectedPaths }))
      setChoosing(false)
      return
    }
    const paths = selectedPaths.filter(path => !linkedPaths.has(path))
    if (!paths.length) return
    const saved = await linkFiles(task.id, paths)
    if (saved) {
      setMessage(
        paths.length === 1
          ? 'File linked. No new version was created.'
          : paths.length + ' files linked. No new versions were created.'
      )
      setChoosing(false)
      setSelectedPaths([])
    }
  }

  async function chooseFile(selected) {
    if (!selected || !canUpload || reading) return
    setError('')
    setPicked(null)
    stageUpload(null, '')
    if (selected.size > uploadLimits.fileBytes) {
      setError('Choose a text file up to 1 MB.')
      return
    }
    setReading(true)
    onReadingChange?.(true)
    try {
      const file = await readTextFile(selected)
      const matches = project.files.filter(entry => entry.name === file.name)
      setPicked(file)
      const destination = matches.length === 1 ? matches[0].path : file.name
      setPath(destination)
      stageUpload(file, destination)
    } catch (error) {
      setError(error.message)
    } finally {
      setReading(false)
      onReadingChange?.(false)
    }
  }

  function review() {
    if (!picked || !canUpload) return
    reviewUpload({ ...picked, path, base: existing?.versions[0]?.number ?? null, taskId: task.id })
  }

  return (
    <aside className="panel padded task-linked-panel">
      <div className="panel-heading">
        <h2>Linked files</h2>
        <span className="task-column-count">
          {linkedFiles.length + (attachments?.upload ? 1 : 0)}
        </span>
      </div>
      <p>
        {task
          ? 'Use files already in the project, or upload new work.'
          : 'Choose files now. They’ll be saved with the task.'}
      </p>
      {linkedFiles.length ? (
        <div className="task-linked-files">
          {linkedFiles.map(file => (
            <button
              key={file.path}
              type="button"
              disabled={!task}
              onClick={() => openFile(file.path, 'files')}
            >
              <FileIcon filename={file.name} size="sm" />
              <span>
                <strong>{file.name}</strong>
                <small>{file.path}</small>
              </span>
              <span className="badge">{task ? 'v' + file.versions[0].number : 'Selected'}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="task-linked-empty">
          <Icon name="link" />
          <p>No files linked yet</p>
          <small>
            {!task
              ? 'Select existing files or choose an upload before creating the task.'
              : canLink || canUpload
                ? 'Select existing project files or upload a new file below.'
                : 'Files will appear here when your team links them.'}
          </small>
        </div>
      )}
      {canLink && (
        <div className="task-link-existing">
          <Button
            icon="link"
            disabled={!project.files.length}
            onClick={() => {
              setChoosing(!choosing)
              setSelectedPaths(!task ? attachments?.paths || [] : [])
              setMessage('')
            }}
          >
            {task ? 'Link existing files' : 'Choose existing files'}
          </Button>
          {!project.files.length && (
            <small>No published files yet. Upload your first file below.</small>
          )}
          {choosing && (
            <div className="task-existing-picker stack-form">
              <label>
                Search project files
                <input
                  type="search"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  placeholder="Find a file by name or path…"
                />
              </label>
              <div className="task-existing-options">
                {available.length ? (
                  available.map(file => (
                    <label key={file.path}>
                      <input
                        type="checkbox"
                        disabled={Boolean(task) && linkedPaths.has(file.path)}
                        checked={
                          (Boolean(task) && linkedPaths.has(file.path)) ||
                          selectedPaths.includes(file.path)
                        }
                        onChange={event =>
                          setSelectedPaths(current =>
                            event.target.checked
                              ? [...current, file.path]
                              : current.filter(path => path !== file.path)
                          )
                        }
                      />
                      <span>
                        <strong>{file.name}</strong>
                        <small>{file.path}</small>
                      </span>
                      <small>
                        {task && linkedPaths.has(file.path)
                          ? 'Linked'
                          : 'v' + file.versions[0].number}
                      </small>
                    </label>
                  ))
                ) : (
                  <p className="muted">No files match your search.</p>
                )}
              </div>
              <small>Links the file without uploading it again or changing its version.</small>
              <div className="actions">
                <Button
                  kind="compact"
                  onClick={() => {
                    setChoosing(false)
                    setSelectedPaths([])
                    setSearch('')
                  }}
                >
                  Cancel
                </Button>
                <Button
                  kind="primary"
                  disabled={Boolean(task) && !selectedPaths.some(path => !linkedPaths.has(path))}
                  onClick={linkSelected}
                >
                  {task ? 'Link selected files' : 'Use selected files'}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      {canUpload && (
        <div className="task-attach-file">
          <input
            ref={input}
            type="file"
            hidden
            aria-label="Choose a task file"
            onChange={event => {
              chooseFile(event.target.files[0])
              event.target.value = ''
            }}
          />
          <Button icon="upload" busy={reading} onClick={() => input.current.click()}>
            {reading
              ? 'Reading file…'
              : picked
                ? 'Choose another file'
                : task
                  ? 'Upload linked file'
                  : 'Choose upload'}
          </Button>
          {picked && (
            <div className="task-attachment stack-form">
              <div className="task-picked-file">
                <FileIcon filename={picked.name} size="sm" />
                <span>
                  <strong>{picked.name}</strong>
                  <small>
                    {Math.max(1, Math.ceil(picked.size / 1000))} KB ·{' '}
                    {task ? 'Linked to ' + task.id : 'Included with this task'}
                  </small>
                </span>
              </div>
              <label>
                Project path
                <select
                  value={path}
                  onChange={event => {
                    setPath(event.target.value)
                    stageUpload(picked, event.target.value)
                  }}
                >
                  {destinations.map(destination => (
                    <option key={destination}>{destination}</option>
                  ))}
                </select>
                <small>
                  {existing
                    ? `Updates the existing file from v${existing.versions[0].number}.`
                    : 'Adds a new file to the project root.'}
                </small>
              </label>
              <div className="actions">
                <Button
                  kind="compact"
                  onClick={() => {
                    setPicked(null)
                    stageUpload(null, '')
                    setError('')
                  }}
                >
                  Cancel
                </Button>
                {task && (
                  <Button kind="primary" onClick={review}>
                    Review upload
                  </Button>
                )}
              </div>
            </div>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <small>
            {!task
              ? project.canPublish
                ? 'This file will be published when you create the task.'
                : 'This file will be submitted for review when you create the task.'
              : project.canPublish
                ? 'Choose a text file, review it, then publish.'
                : 'Choose a text file, then submit it for review.'}
          </small>
        </div>
      )}
      {message && (
        <p className="task-link-message" role="status">
          {message}
        </p>
      )}
      {task && project.drafts?.some(draft => draft.taskId === task.id && draft.submissionId) && (
        <p className="task-upload-access">
          An uploaded file is awaiting review. It will appear here after publishing.
        </p>
      )}
      {task && !project.canDraft && (
        <p className="task-upload-access">
          Ask the project owner for file-upload access to upload new code.
        </p>
      )}
    </aside>
  )
}
