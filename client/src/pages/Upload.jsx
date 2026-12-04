import { useRef, useState } from 'react'
import { compareCode } from '../data/codeDiff.js'
import { activityDate, resolveMember } from '../data/storage.js'
import { Avatar, Badge, Button, Heading, Icon, Spinner } from '../components/ui.jsx'
import { FileIcon, getFileMeta } from '../components/FileIcon.jsx'
import { CodeBlock, CodeEditor } from '../components/Code.jsx'
import { uploadLimits } from '../data/uploadLimits.js'
import { readTextFile } from '../data/readTextFile.js'
import { skipFolderFile } from '../data/uploadSelection.js'
import { scanSecrets } from '../../../shared/sensitiveFiles.mjs'
import ReviewDiscussion from '../components/ReviewDiscussion.jsx'
import { inlineThreads, threadMatches } from '../components/ReviewLineThread.jsx'
import AIReview from '../components/AIReview.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import { reviewStatus } from './ReviewInbox.jsx'

export function TaskSelect({ tasks, value, onChange }) {
  return (
    <label>
      Link a task
      <select value={value || ''} onChange={event => onChange(event.target.value)}>
        <option value="">No linked task</option>
        {tasks.map(task => (
          <option value={task.id} key={task.id}>
            {task.id} · {task.title}
          </option>
        ))}
      </select>
    </label>
  )
}

function FilePicker({ file, batch, onPick, onPickFolder, onRemoveFile, reading }) {
  const input = useRef(null)
  const directory = useRef(null)
  const fileMeta = file ? getFileMeta(file.name) : null
  const totalBatchBytes = batch ? batch.reduce((sum, entry) => sum + (entry.size || 0), 0) : 0
  return (
    <div
      className={onPickFolder ? 'drop-zone drop-zone-folder' : 'drop-zone'}
      onDragOver={event => event.preventDefault()}
      onDrop={event => {
        event.preventDefault()
        if (reading) return
        const files = event.dataTransfer.files
        if (!files?.length) return
        if (onPickFolder) onPickFolder(files, { isFolder: false })
        else onPick(files[0])
      }}
    >
      {!reading && file ? (
        <FileIcon filename={file.name} size="lg" />
      ) : !reading && batch ? (
        batch.some(entry => entry.relativePath.includes('/')) ? (
          <Icon name="folder-active" className="drop-zone-folder-icon" />
        ) : (
          <div className="drop-zone-file-stack" aria-hidden="true">
            {batch.slice(0, 3).map(entry => (
              <FileIcon key={entry.relativePath} filename={entry.relativePath} size="md" />
            ))}
          </div>
        )
      ) : (
        <Icon name="upload-large" />
      )}
      {reading ? (
        <strong className="actions justify-center" role="status">
          <Spinner />
          Reading files…
        </strong>
      ) : (
        <strong>
          {batch
            ? `${batch.length} files selected`
            : file
              ? file.name
              : onPickFolder
                ? 'Drop files here or browse'
                : 'Drop a file here or browse'}
        </strong>
      )}
      {!reading && file ? (
        <p className="drop-zone-file-meta">
          <Badge>{fileMeta.label}</Badge>
          <span>{fileMeta.category}</span>
          {typeof file.size === 'number' && (
            <span>· {(file.size / 1024).toFixed(1)} KB</span>
          )}
          {onRemoveFile && (
            <button
              type="button"
              className="drop-zone-remove"
              aria-label={`Remove ${file.name}`}
              onClick={onRemoveFile}
            >
              Remove
            </button>
          )}
        </p>
      ) : !reading && batch ? (
        <p className="drop-zone-file-meta">
          <span>{batch.length} source files ready</span>
          {totalBatchBytes > 0 && (
            <span>· {(totalBatchBytes / 1024).toFixed(1)} KB total</span>
          )}
        </p>
      ) : (
        <p>
          {onPickFolder
            ? 'Choose the source files you want to share.'
            : 'Choose the file you edited on your computer.'}
        </p>
      )}
      <input
        ref={input}
        type="file"
        multiple={Boolean(onPickFolder)}
        hidden
        onChange={event => {
          const files = event.target.files
          if (!files?.length) return
          if (onPickFolder) onPickFolder(files, { isFolder: false })
          else onPick(files[0])
          event.target.value = ''
        }}
      />
      {onPickFolder && (
        <input
          ref={directory}
          type="file"
          webkitdirectory=""
          multiple
          hidden
          onChange={event => {
            onPickFolder(event.target.files, { isFolder: true })
            event.target.value = ''
          }}
        />
      )}
      <div className="actions justify-center">
        <Button
          disabled={reading}
          icon={onPickFolder ? 'file-button' : 'folder-button'}
          kind={onPickFolder ? 'primary' : 'compact'}
          onClick={() => input.current.click()}
        >
          {file || batch
            ? onPickFolder
              ? 'Add more files'
              : 'Choose another file'
            : onPickFolder
              ? 'Choose files'
              : 'Choose file'}
        </Button>
        {onPickFolder && (
          <Button disabled={reading} icon="folder-button" onClick={() => directory.current.click()}>
            Choose folder
          </Button>
        )}
      </div>
    </div>
  )
}

export function Upload({
  project,
  file,
  preferredMode,
  initialUpload,
  initialTaskId = '',
  go,
  reviewUpload,
  addFiles,
}) {
  const [mode, setMode] = useState(file ? preferredMode : 'new')
  const [picked, setPicked] = useState(initialUpload)
  const [batch, setBatch] = useState(null)
  const [path, setPath] = useState(initialUpload?.path || file?.path || '')
  const [base, setBase] = useState(initialUpload?.base || file?.versions[0].number || 1)
  const [folder, setFolder] = useState('')
  const [taskId, setTaskId] = useState(initialUpload?.taskId || initialTaskId)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const [skipped, setSkipped] = useState(0)
  const { fileBytes, batchBytes, batchFiles: maxFiles } = uploadLimits
  const fileLimit = '1 MB'
  const batchLimit = '10 MB'
  const target = project.files.find(entry => entry.path === path)
  const canViewSecrets = project.access?.includes('files.viewSecrets')
  const pickedPath = picked
    ? mode === 'version'
      ? path
      : [folder, picked.name].filter(Boolean).join('/')
    : ''
  const pickedFindings = picked ? scanSecrets(pickedPath, picked.content) : []
  const pickedSensitive = pickedFindings.some(item => item.kind === 'sensitive-file')
  const pickedSecretLabels = pickedFindings
    .filter(item => item.kind !== 'sensitive-file')
    .map(item => item.label)
  const blockedSecretUpload = pickedSensitive && !canViewSecrets
  const folders = [
    ...new Set(project.files.map(entry => entry.path.split('/').slice(0, -1).join('/'))),
  ].filter(Boolean)

  async function pick(selected) {
    if (!selected) return
    setSkipped(0)
    if (selected.size > fileBytes) {
      setError(`Choose a text file up to ${fileLimit}.`)
      return
    }
    setReading(true)
    try {
      setPicked(await readTextFile(selected))
      setBatch(null)
      setError('')
    } catch (error) {
      setError(error.message || 'This file could not be opened.')
    } finally {
      setReading(false)
    }
  }

  async function pickFolder(selection, { isFolder = true } = {}) {
    const selected = Array.from(selection || [])
    if (!selected.length) return
    const files = isFolder ? selected.filter(entry => !skipFolderFile(entry)) : selected
    setSkipped(isFolder ? selected.length - files.length : 0)
    if (!files.length) {
      setBatch(null)
      setPicked(null)
      setError('No source files found. Choose a folder with text files.')
      return
    }
    if (files.some(entry => entry.size > fileBytes)) {
      setError(`Choose text files up to ${fileLimit} each.`)
      return
    }
    const existing = isFolder
      ? []
      : batch
        ? batch
        : picked
          ? [{ ...picked, relativePath: picked.name }]
          : []
    setReading(true)
    try {
      const incoming = await Promise.all(
        files.map(async entry => ({
          ...(await readTextFile(entry)),
          relativePath: entry.webkitRelativePath || entry.name,
        }))
      )
      const byPath = new Map(existing.map(entry => [entry.relativePath, entry]))
      for (const entry of incoming) byPath.set(entry.relativePath, entry)
      const merged = [...byPath.values()]
      const totalBytes = merged.reduce((total, entry) => total + (entry.size || 0), 0)
      if (merged.length > maxFiles || totalBytes > batchBytes) {
        setError(
          `Choose up to ${maxFiles} text files totaling ${batchLimit}, with each file up to ${fileLimit}.`
        )
        return
      }
      if (merged.length === 1 && !merged[0].relativePath.includes('/')) {
        setPicked(merged[0])
        setBatch(null)
      } else {
        setBatch(merged)
        setPicked(null)
      }
      setError('')
    } catch (error) {
      setError(error.message || 'The selected files could not be opened.')
    } finally {
      setReading(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    if (reading) return
    if (batch && mode === 'new') {
      const entries = batch.map(file => ({
        ...file,
        path: [folder, file.relativePath].filter(Boolean).join('/'),
        taskId,
      }))
      const paths = new Set(project.files.map(file => file.path))
      for (const entry of entries) {
        const collides = [...paths].some(
          path =>
            path === entry.path ||
            path.startsWith(entry.path + '/') ||
            entry.path.startsWith(path + '/')
        )
        if (
          collides ||
          entry.path
            .split('/')
            .some(part => !part || part === '.' || part === '..' || part.includes('\\'))
        ) {
          setError(
            `The destination ${entry.path} is unavailable. Choose a different folder or upload that file separately.`
          )
          return
        }
        paths.add(entry.path)
      }
      addFiles(entries)
      return
    }
    if (!picked) {
      setError('Choose a file before continuing.')
      return
    }
    const destination = mode === 'version' ? path : [folder, picked.name].filter(Boolean).join('/')
    if (blockedSecretUpload) {
      setError('You need .env and credential file access to upload this file.')
      return
    }
    if (mode === 'new' && project.files.some(entry => entry.path.startsWith(destination + '/'))) {
      setError('A folder already uses this name. Choose a different destination or file.')
      return
    }
    reviewUpload({ ...picked, path: destination, base: mode === 'version' ? base : null, taskId })
  }

  return (
    <>
      <Heading
        label="Add project files"
        title="Upload files"
        description={
          mode === 'new'
            ? 'Upload a file or folder from your computer.'
            : 'Add a new file or update an existing version.'
        }
      >
        <Button icon="back" onClick={() => go('files')}>
          Back to files
        </Button>
      </Heading>
      <div className={mode === 'version' ? 'form-with-aside' : ''}>
        <form className="panel padded stack-form" onSubmit={submit}>
          {mode === 'version' && (
            <div className="panel-heading">
              <h2>Upload a new version</h2>
              <button type="button" className="text-button" onClick={() => setMode('new')}>
                Add a new file
              </button>
            </div>
          )}
          {mode === 'new' && (
            <label>
              Destination folder
              <select value={folder} onChange={event => setFolder(event.target.value)}>
                <option value="">Project root</option>
                {folders.map(name => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <small>Folder paths are kept when you upload a folder.</small>
            </label>
          )}
          <FilePicker
            file={picked}
            batch={mode === 'new' && batch}
            onPick={pick}
            onPickFolder={mode === 'new' ? pickFolder : null}
            onRemoveFile={mode === 'new' ? () => { setPicked(null); setError('') } : undefined}
            reading={reading}
          />
          <p className="muted">
            Up to {fileLimit} per text file. Multi-file and folder uploads allow {maxFiles} files totaling{' '}
            {batchLimit}.
          </p>
          {mode === 'new' && skipped > 0 && (
            <p className="muted" role="status">
              Skipped {skipped} generated files, virtual environment files, or local environment settings.
            </p>
          )}
          {mode === 'version' && (
            <>
              <label>
                Project file
                <select
                  value={path}
                  onChange={event => {
                    setPath(event.target.value)
                    setBase(
                      project.files.find(entry => entry.path === event.target.value).versions[0]
                        .number
                    )
                  }}
                >
                  {project.files.map(entry => (
                    <option key={entry.path}>{entry.path}</option>
                  ))}
                </select>
                <small>Updates are saved to the existing file.</small>
              </label>
              <label>
                Version you edited
                <select value={base} onChange={event => setBase(Number(event.target.value))}>
                  {target?.versions.map(version => (
                    <option key={version.number} value={version.number}>
                      v{version.number} · Published by {version.author}
                    </option>
                  ))}
                </select>
                <small>Choose the version you downloaded before making changes.</small>
              </label>
            </>
          )}
          {mode === 'new' && file && (
            <div>
              <p className="upload-mode-label">Updating an existing file?</p>
              <Button icon="upload" onClick={() => setMode('version')}>
                Upload a new version
              </Button>
            </div>
          )}
          {batch && mode === 'new' && (
            <ul className="folder-selection">
              {batch.map(entry => (
                <li key={entry.relativePath}>
                  <FileIcon filename={entry.relativePath} size="sm" />
                  <span className="folder-selection-path">{entry.relativePath}</span>
                  <span className="muted">{(entry.size / 1024).toFixed(1)} KB</span>
                  <button
                    type="button"
                    className="folder-selection-remove"
                    aria-label={`Remove ${entry.relativePath}`}
                    onClick={() => {
                      const next = batch.filter(item => item.relativePath !== entry.relativePath)
                      if (next.length === 1 && !next[0].relativePath.includes('/')) {
                        setPicked(next[0])
                        setBatch(null)
                      } else {
                        setBatch(next.length ? next : null)
                      }
                    }}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          {(mode === 'version' || picked || batch || taskId) && (
            <TaskSelect tasks={project.tasks} value={taskId} onChange={setTaskId} />
          )}
          {blockedSecretUpload && (
            <p className="form-error" role="alert">
              This looks like a credential or environment file. Ask a project Owner to grant you access to .env and credential files before uploading it.
            </p>
          )}
          {!blockedSecretUpload && pickedSensitive && (
            <p className="notice" role="status">
              This credential or environment file will only be visible to members with secret access and will stay hidden from public visitors.
            </p>
          )}
          {!blockedSecretUpload && pickedSecretLabels.length > 0 && (
            <p className="form-error" role="alert">
              Possible hardcoded secrets detected ({pickedSecretLabels.join(', ')}).{' '}
              {project.visibility === 'public'
                ? 'This is a public project—remove secrets before publishing.'
                : 'Consider moving secrets into a .env file instead of hardcoding them.'}
            </p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {(mode === 'version' || picked || batch) && (
            <div className="actions form-actions">
              <Button onClick={() => go('files')}>Cancel</Button>
              <Button disabled={reading} icon="arrow" kind="primary" type="submit">
                {mode === 'new' && batch
                  ? project.canPublish
                    ? 'Add selected files'
                    : 'Save files as drafts'
                  : 'Review upload'}
              </Button>
            </div>
          )}
        </form>
        {mode === 'version' && (
          <section className="panel padded upload-aside">
            <h2>Selected file</h2>
            <div className="actions upload-file">
              <FileIcon filename={picked?.name || path} size="md" />
              <strong>{picked?.name || 'No file selected'}</strong>
              {picked && <Badge>{(picked.size / 1024).toFixed(1)} KB</Badge>}
            </div>
            <p className="muted">
              Codence compares your upload with the version you started from and the latest team
              version.
            </p>
          </section>
        )}
      </div>
    </>
  )
}

export function Duplicate({ draft, go, onUpdate }) {
  const name = draft.path.split('/').at(-1)
  return (
    <>
      <Heading
        label="Add project files"
        title="Upload files"
        description="Upload a new file from your computer."
      >
        <Button icon="back" onClick={() => go('files')}>
          Back to files
        </Button>
      </Heading>
      <section className="panel padded stack-form">
        <h2>Selected file</h2>
        <label>
          Destination folder
          <input readOnly value={draft.path.split('/').slice(0, -1).join('/') || 'Project root'} />
        </label>
        <div className="actions upload-file">
          <FileIcon filename={name} size="md" />
          <strong>{name}</strong>
          <Badge>Already exists</Badge>
        </div>
        <div className="notice">
          <Icon name="warning" />
          <div>
            <strong>A file with this name is already in this folder</strong>
            <small>
              Rename this upload to create a separate file, or upload it as a new version of {name}.
            </small>
          </div>
        </div>
        <div className="actions form-actions">
          <Button onClick={() => go('upload')}>Cancel</Button>
          <Button icon="file-button" onClick={() => go('rename')}>
            Rename upload
          </Button>
          <Button kind="primary" icon="upload" onClick={onUpdate}>
            Upload new version
          </Button>
        </div>
      </section>
    </>
  )
}

export function RenameUpload({ draft, project, go, reviewUpload }) {
  const parts = draft.path.split('/')
  const originalName = parts.pop()
  const [name, setName] = useState(originalName.replace(/(\.[^.]+)?$/, '-updated$1'))
  const [error, setError] = useState('')
  const path = [...parts, name.trim()].join('/')

  function submit(event) {
    event.preventDefault()
    if (
      !name.trim() ||
      /[\\/]/.test(name) ||
      ['.', '..'].includes(name.trim()) ||
      project.files.some(file => file.path === path || file.path.startsWith(path + '/'))
    ) {
      setError('Choose a new filename without slashes.')
      return
    }
    reviewUpload({ ...draft, path })
  }

  return (
    <>
      <Heading
        label="Add project files"
        title="Rename upload"
        description={`Give this copy a new name in ${parts.join('/') || 'the project root'}.`}
      >
        <Button icon="back" onClick={() => go('duplicate')}>
          Back
        </Button>
      </Heading>
      <form className="panel padded stack-form" onSubmit={submit}>
        <label>
          Filename
          <input
            value={name}
            onChange={event => setName(event.target.value)}
            required
            maxLength={120}
          />
          <small>A new file will be created at {path}.</small>
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="actions form-actions">
          <Button onClick={() => go('duplicate')}>Cancel</Button>
          <Button icon="check" kind="primary" type="submit">
            Review new file
          </Button>
        </div>
      </form>
    </>
  )
}

function suggestReviewerFromHistory(file, reviewers) {
  if (!file?.versions?.length || !reviewers.length) return null
  const scores = new Map(reviewers.map(member => [member.id, 0]))
  const total = file.versions.length
  file.versions.forEach((version, index) => {
    if (version.authorId && scores.has(version.authorId)) {
      scores.set(version.authorId, scores.get(version.authorId) + (total - index) * 2 + 1)
    }
    for (const comment of version.comments || []) {
      if (comment.authorId && scores.has(comment.authorId)) {
        scores.set(comment.authorId, scores.get(comment.authorId) + 1)
      }
    }
  })
  let best = null
  let bestScore = 0
  for (const member of reviewers) {
    const score = scores.get(member.id) || 0
    if (score > bestScore) {
      best = member
      bestScore = score
    }
  }
  return best
}

export function ReviewUpload({
  draft,
  draftSaved,
  file,
  project,
  go,
  publish,
  saveDraft,
  updateDraft,
  discardDraft,
  submitDraft,
  publishSubmitted,
  readOnly,
  ownDraft,
  fromReviewInbox,
  reviewInboxView,
  userId,
  postComment,
  resolveThread,
  completeCode,
  suggestChangelog,
  decideReview,
  reviewCode,
}) {
  const latest = file?.versions[0]
  const conflict = (latest?.number ?? null) !== draft.base
  const starting = file?.versions.find(version => version.number === draft.base)
  const changes = compareCode(latest?.content || '', draft.content)
  const showAIReview = project.canAskAI && (draftSaved || (!readOnly && project.canDraft)) &&
    changes.some(change => change.added || change.removed)
  const [resolved, setResolved] = useState(draft.content)
  const [note, setNote] = useState(draft.note || '')
  const [generatingNote, setGeneratingNote] = useState(false)
  const [noteError, setNoteError] = useState('')
  const [message, setMessage] = useState('')
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [requestingChanges, setRequestingChanges] = useState(false)
  const [reviewNote, setReviewNote] = useState('')
  const [reviewerChoice, setReviewerChoice] = useState(null)
  const reviewers = project.members.filter(member => member.id !== (draft.authorId || userId) &&
    project.eligibleReviewerIds?.includes(member.id))
  const suggestedReviewer = suggestReviewerFromHistory(file, reviewers)
  const selectedReviewerId = reviewerChoice ?? draft.reviewerId ?? ''
  const reviewerId = reviewers.some(member => member.id === selectedReviewerId) ? selectedReviewerId : ''
  const assignedReviewer = project.members.find(member => member.id === draft.reviewerId)
  const next = (latest?.number || 0) + 1
  const changesRequested = draft.review?.status === 'changes-requested'
  const canComment = project.reviewCommentsReady !== false && (readOnly ? project.canPublish && draft.submissionId : project.canDraft)
  const canDecide = readOnly && project.canPublish && draft.submissionId && !changesRequested &&
    project.reviewCommentsReady !== false
  const target = { draft }
  const discussion = {
    threads: inlineThreads(draft.comments),
    beforeVersion: latest?.number ?? null,
    revision: draft.lineRevision,
    members: project.members,
    onPost: canComment && draftSaved ? (content, thread) => postComment(target, content, thread) : undefined,
    onResolve: canComment ? (id, value) => resolveThread(target, id, value) : undefined,
  }
  const previousThreads = discussion.threads.filter(thread => !threadMatches(thread, {
    ...discussion, path: draft.path, side: thread.anchor.side,
  }))

  return (
    <>
      <Heading
        label={draft.submissionId ? 'Submitted draft' : 'Add project files'}
        title={
          conflict
            ? 'Review a newer version'
            : draft.submissionId
              ? 'Review submitted change'
              : draft.note === 'AI-created file'
                ? 'Review new file'
              : 'Review upload'
        }
        description={
          readOnly
            ? 'Review the exact version submitted by the author.'
            : conflict
              ? 'Resolve overlapping changes before sending your update.'
              : draft.note === 'AI-created file'
                ? 'Review the AI-generated file before publishing or submitting it.'
                : 'Check the uploaded content and link it to your work.'
        }
      >
        <Button icon="back" onClick={() => fromReviewInbox
          ? go('reviews', { view: reviewInboxView || (ownDraft ? 'mine' : 'team') }) : go('files')}>
          {fromReviewInbox ? 'Back to reviews' : 'Back to files'}
        </Button>
      </Heading>
      {draft.review && (
        <div className="notice review-decision" role="status">
          <Badge tone={changesRequested ? 'review-requested' : conflict ? 'neutral' : 'review-approved'}>
            {reviewStatus(draft, conflict)}
          </Badge>
          <div>
            <strong>{draft.review.reviewer}</strong>
            {draft.review.note && <p>{draft.review.note}</p>}
            {changesRequested && <small>{ownDraft ? 'Update the draft and submit it again.' : 'Waiting for the author to submit an update.'}</small>}
          </div>
        </div>
      )}
      {conflict && (
        <div className="notice conflict-notice">
          <Icon name="warning" />
          <div>
            <strong>{draftSaved ? 'Your draft is safe' : 'The team version changed'}</strong>
            <small>
              {draft.base ? `You started from v${draft.base}.` : 'A file now exists at this path.'}{' '}
              {latest
                ? `Review the team’s v${latest.number} before publishing.`
                : 'The team file was removed. Publishing will create it again.'}
            </small>
          </div>
        </div>
      )}
      {conflict && starting && (
        <details className="panel padded">
          <summary>Starting version · v{starting.number}</summary>
          <CodeBlock content={starting.content} path={draft.path} label="Starting version" />
        </details>
      )}
      {showAIReview && (
        <AIReview
          key={JSON.stringify([project.id, draft.id, draft.path, draft.content, latest?.number])}
          target={{
            path: draft.path,
            beforeVersion: latest?.number ?? null,
            draftId: draftSaved ? draft.id : undefined,
            draftContent: draft.content,
          }}
          onReview={reviewCode}
        />
      )}
      <div className={latest ? 'diff-layout' : ''}>
        {latest && (
          <section className="panel diff-panel">
            <header>
              <strong>
                {conflict ? 'Team version' : 'Before'} · v{latest.number}
              </strong>
              <small>Published by {latest.author}</small>
            </header>
            <CodeBlock
              key={latest.number}
              content={latest.content}
              path={draft.path}
              changes={changes}
              side="before"
              reviewLines={showAIReview}
              discussion={discussion}
              label="Team version"
            />
          </section>
        )}
        <section className="panel diff-panel">
          <header>
            <strong>{conflict ? 'Your draft' : draft.path.split('/').at(-1)}</strong>
            <p className="file-path">{draft.path}</p>
            <small>{draft.note === 'AI-created file' ? 'AI-generated draft' : 'Uploaded file'}</small>
          </header>
          <CodeBlock
            key={draft.lineRevision || draft.id}
            content={draft.content}
            path={draft.path}
            changes={changes}
            side="after"
            reviewLines={showAIReview}
            discussion={discussion}
            label="Uploaded content"
          />
        </section>
      </div>
      {canComment && <p className="review-line-hint muted">
        {draftSaved ? 'Select a line number to comment.' : 'Save the draft to comment on its lines.'}
      </p>}
      {conflict && !readOnly && (
        <section className="panel padded resolution">
          <h2>Your resolved version</h2>
          <p className="muted">Review and combine the changes before publishing v{next}.</p>
          <CodeEditor
            label="Resolved file contents"
            path={draft.path}
            value={resolved}
            onChange={setResolved}
            rows={7}
            onComplete={completeCode}
          />
        </section>
      )}
      {!readOnly && <section className="panel padded stack-form review-author-note">
        <div className="panel-heading">
          <label htmlFor="review-author-note-input">What changed and why</label>
          {suggestChangelog && resolved !== (latest?.content || '') && (
            <Button
              kind="compact"
              icon="spark-button"
              busy={generatingNote}
              disabled={generatingNote}
              onClick={async () => {
                setNoteError('')
                setGeneratingNote(true)
                try {
                  const result = await suggestChangelog({
                    path: draft.path,
                    before: latest?.content || '',
                    after: resolved,
                  })
                  if (result?.note) setNote(result.note.slice(0, 300))
                } catch (err) {
                  setNoteError(err.message || 'Could not generate a summary right now.')
                } finally {
                  setGeneratingNote(false)
                }
              }}
            >
              {generatingNote ? 'Summarizing…' : 'Generate with AI'}
            </Button>
          )}
        </div>
        <textarea id="review-author-note-input" value={note} onChange={event => setNote(event.target.value)} rows={3} maxLength={300} placeholder="Describe what you changed and why it was needed…" />
        <small>This explanation is saved with the draft and published version. Up to 300 characters.</small>
        {noteError && <p className="form-error" role="alert">{noteError}</p>}
      </section>}
      <ReviewDiscussion
        members={project.members}
        unavailable={project.reviewCommentsReady === false}
        comments={draft.comments}
        note={readOnly ? draft.note : undefined}
        authorId={draft.authorId}
        canComment={canComment}
        lineThreads={previousThreads}
        onReply={discussion.onPost}
        onResolve={discussion.onResolve}
        onPost={content => postComment({ draft: { ...draft, note, content: resolved } }, content)}
      />
      {canDecide && requestingChanges && (
        <form className="panel padded review-request-form" onSubmit={async event => {
          event.preventDefault()
          if (await decideReview(draft, 'changes-requested', reviewNote)) setRequestingChanges(false)
        }}>
          <label>What should the author change?
            <textarea required value={reviewNote} rows={3} maxLength={2000} onChange={event => setReviewNote(event.target.value)} />
          </label>
          <div className="actions">
            <Button onClick={() => setRequestingChanges(false)}>Cancel</Button>
            <Button type="submit" kind="primary" disabled={!reviewNote.trim()}>Send request</Button>
          </div>
        </form>
      )}
      <div className="review-actions">
        {readOnly ? (
          <div>
            <small>{project.tasks.find(task => task.id === draft.taskId)?.title || 'No linked task'}</small>
            {assignedReviewer && <small>Assigned to {assignedReviewer.name}</small>}
          </div>
        ) : (
          <div className="review-submission-fields">
            <TaskSelect
              tasks={project.tasks}
              value={draft.taskId}
              onChange={taskId => updateDraft({ ...draft, taskId })}
            />
            {project.canDraft && project.reviewCommentsReady !== false && reviewers.length > 0 && (
              <label>
                Reviewer
                <select value={reviewerId} onChange={event => setReviewerChoice(event.target.value)}>
                  <option value="">Any reviewer</option>
                  {reviewers.map(member => (
                    <option key={member.id} value={member.id}>
                      {member.name}{suggestedReviewer?.id === member.id ? ' (Suggested)' : ''}
                    </option>
                  ))}
                </select>
                {suggestedReviewer && reviewerId !== suggestedReviewer.id && (
                  <small className="muted">
                    Suggested from file history:{' '}
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setReviewerChoice(suggestedReviewer.id)}
                    >
                      Assign {suggestedReviewer.name}
                    </button>
                  </small>
                )}
              </label>
            )}
          </div>
        )}
        <div className="actions">
          {!readOnly && project.canDraft && (
            <>
              {draftSaved && (
                <Button onClick={() => setConfirmDiscard(true)}>
                  Discard draft
                </Button>
              )}
              <Button
                icon="file-button"
                onClick={async () => {
                  if (await saveDraft({ ...draft, note, content: resolved }))
                    setMessage('Draft saved.')
                }}
              >
                {draft.submissionId ? 'Save and withdraw submission' : 'Save draft'}
              </Button>
              <Button
                kind={project.canPublish ? 'secondary' : 'primary'}
                onClick={() =>
                  submitDraft({
                    ...draft,
                    note,
                    reviewerId,
                    base: conflict ? (latest?.number ?? null) : draft.base,
                    content: resolved,
                  })
                }
              >
                Submit for review
              </Button>
            </>
          )}
          {canDecide && !requestingChanges && (
            <>
              <Button onClick={() => setRequestingChanges(true)}>Request changes</Button>
              {!conflict && draft.review?.status !== 'approved' && (
                <Button icon="check" onClick={() => decideReview(draft, 'approved')}>Approve</Button>
              )}
            </>
          )}
          {readOnly && project.canPublish && draft.submissionId && !changesRequested && !requestingChanges && (
            <Button icon="check" kind="primary" onClick={() => publishSubmitted(draft)}>
              {conflict ? 'Return to author' : 'Publish submitted change'}
            </Button>
          )}
          {!readOnly && project.canPublish && !changesRequested && (
            <Button
              icon="check"
              kind="primary"
              onClick={() =>
                publish({
                  ...draft,
                  note,
                  base: conflict ? (latest?.number ?? null) : draft.base,
                  content: resolved,
                })
              }
            >
              Publish {conflict ? 'resolved version' : `v${next}`}
            </Button>
          )}
        </div>
      </div>
      {message && (
        <p className="muted" role="status">
          {message}
        </p>
      )}
      {confirmDiscard && draftSaved && !readOnly && project.canDraft && (
        <ConfirmDialog title="Discard draft?" confirmLabel="Discard draft"
          confirm={discardDraft} dismiss={() => setConfirmDiscard(false)}>
          <p>This permanently deletes the saved draft for <strong>{draft.path}</strong>.</p>
        </ConfirmDialog>
      )}
    </>
  )
}

export function Published({ file, project, go }) {
  const version = file.versions[0]
  const task = project.tasks.find(entry => entry.id === version.taskId)
  const author = resolveMember(project, null, version.authorId, version.author, version.photoURL)
  return (
    <>
      <Heading
        label="Published to your team"
        title="Update published"
        description="Your group can now open the latest version and see what changed."
      />
      <div className="notice conflict-notice">
        <Icon name="check-large" />
        <div>
          <strong>
            {file.name} was saved as v{version.number}
          </strong>
          <small>
            {author.name} published this update{task ? ` and linked it to ${task.title}` : ''}.
          </small>
        </div>
      </div>
      <section className="panel padded published-panel">
        <div className="panel-heading">
          <h2>
            {file.name} · v{version.number}
          </h2>
          <Badge>Latest version</Badge>
        </div>
        <div className="actions">
          <Avatar name={author.name} photoURL={author.photoURL} />
          <div>
            <strong>{author.name}</strong>
            <small>{(() => {
              const published = activityDate(version.date)
              return <time dateTime={published.iso} title={published.full}>{published.label}</time>
            })()}</small>
          </div>
          {task && <Badge>{task.title}</Badge>}
        </div>
        <div className="actions">
          <Button icon="folder-button" onClick={() => go('files')}>
            Open files
          </Button>
          <Button icon="task-button" kind="primary" onClick={() => go('tasks')}>
            Open task board
          </Button>
        </div>
      </section>
    </>
  )
}
