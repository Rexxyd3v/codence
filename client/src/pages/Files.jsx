import { Fragment, useEffect, useRef, useState } from 'react'
import ReviewDiscussion from '../components/ReviewDiscussion.jsx'
import { inlineThreads, threadMatches } from '../components/ReviewLineThread.jsx'
import AIReview from '../components/AIReview.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import { compareCode } from '../data/codeDiff.js'
import { activityDate, resolveMember } from '../data/storage.js'
import { strToU8, zipSync } from 'fflate'
import { Avatar, Badge, Button, Heading, Icon } from '../components/ui.jsx'
import { FileIcon } from '../components/FileIcon.jsx'
import { CodeBlock, CodeEditor } from '../components/Code.jsx'
import { FileActionMenu, RemoveEntryDialog } from '../components/FileActions.jsx'

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function downloadZip(project) {
  const entries = Object.fromEntries(
    project.files.map(file => [file.path, strToU8(file.versions[0].content)])
  )
  triggerDownload(new Blob([zipSync(entries)], { type: 'application/zip' }), project.name + '.zip')
}

function downloadFile(file, version = file.versions[0]) {
  triggerDownload(new Blob([version.content], { type: 'text/plain;charset=utf-8' }), file.name)
}

function FileTree({ files, selected, openFile, onRemoveFolder }) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const visibleFiles = files.filter(file => file.path.toLowerCase().includes(query))
  const paths = Object.create(null)
  for (const file of visibleFiles) {
    let folder = paths
    for (const segment of file.path.split('/').slice(0, -1)) {
      folder[segment] ??= Object.create(null)
      folder = folder[segment]
    }
    folder[file.name] = file.path
  }

  function entries(folder, parent = '') {
    return Object.entries(folder).map(([name, entry]) => {
      if (typeof entry === 'string') {
        return (
          <button
            key={entry}
            className="tree-entry"
            title={entry}
            aria-pressed={selected === entry}
            onClick={() => openFile(entry)}
          >
            <FileIcon filename={name} size="sm" />
            <span className="tree-entry-name">{name}</span>
          </button>
        )
      }
      const path = parent ? parent + '/' + name : name
      return (
        <div
          className={onRemoveFolder ? 'tree-branch has-folder-action' : 'tree-branch'}
          key={path + Boolean(query)}
        >
          <details className="tree-folder" open>
            <summary title={path}>
              <Icon name="tree-folder" />
              <span>{name}</span>
            </summary>
            <div>{entries(entry, path)}</div>
          </details>
          {onRemoveFolder && (
            <FileActionMenu
              label={'Folder actions for ' + path}
              items={[{ label: 'Delete folder', danger: true, action: () => onRemoveFolder(path) }]}
            />
          )}
        </div>
      )
    })
  }

  return (
    <section className="panel file-tree" aria-labelledby="project-files-heading">
      <header className="file-tree-heading">
        <h2 id="project-files-heading">Files</h2>
        <span>
          {query ? `${visibleFiles.length} of ${files.length}` : `${files.length} ${files.length === 1 ? 'file' : 'files'}`}
        </span>
      </header>
      <div className="file-tree-search">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 4 4" />
        </svg>
        <input
          type="search"
          aria-label="Search project files"
          placeholder="Find a file…"
          value={search}
          onChange={event => setSearch(event.target.value)}
        />
      </div>
      <div
        className="file-tree-entries"
        role="region"
        aria-labelledby="project-files-heading"
        tabIndex={0}
      >
        {entries(paths)}
        {!visibleFiles.length && (
          <p className="file-tree-empty" role="status">
            No files match “{search}”.
          </p>
        )}
      </div>
    </section>
  )
}

function SelectableCode({ file, version, askAboutLines }) {
  const code = useRef(null)
  const [selection, setSelection] = useState(null)
  const [rangeError, setRangeError] = useState('')
  const lineCount = version.content.split(/\r\n|\r|\n/).length

  useEffect(() => {
    function readSelection() {
      const highlighted = document.getSelection()
      if (!highlighted?.rangeCount || highlighted.isCollapsed || !highlighted.toString().trim()) return
      const range = highlighted.getRangeAt(0)
      const block = code.current
      if (!block?.contains(range.startContainer) || !block.contains(range.endContainer)) return
      const row = node => (node.nodeType === 1 ? node : node.parentElement)?.closest('[data-line]')
      const first = row(range.startContainer)
      const last = row(range.endContainer)
      if (!first || !last) return
      const startLine = Number(first.dataset.line)
      let endLine = Number(last.dataset.line)
      if (endLine > startLine) {
        const lastLine = range.cloneRange()
        lastLine.setStart(last.querySelector('code'), 0)
        if (!lastLine.toString()) endLine--
      }
      setSelection(current => current?.startLine === startLine && current.endLine === endLine
        ? current : { startLine, endLine })
    }
    document.addEventListener('selectionchange', readSelection)
    return () => document.removeEventListener('selectionchange', readSelection)
  }, [])

  function openChat(range) {
    askAboutLines(file.path, { version: version.number, ...range })
  }

  function submitRange(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const startLine = Number(fields.get('startLine'))
    const endLine = Number(fields.get('endLine'))
    if (endLine < startLine) {
      setRangeError('The last line must be at or after the first line.')
      return
    }
    openChat({ startLine, endLine })
  }

  return (
    <>
      <div className="code-selection-toolbar">
        <div className="actions">
          {selection ? (
            <>
              <Button kind="compact" icon="spark-button" onClick={() => openChat(selection)}>
                Ask AI about {selection.startLine === selection.endLine
                  ? `line ${selection.startLine}` : `lines ${selection.startLine}–${selection.endLine}`}
              </Button>
              <Button kind="compact" onClick={() => {
                document.getSelection()?.removeAllRanges()
                setSelection(null)
              }}>Clear selection</Button>
            </>
          ) : (
            <p className="code-selection-hint muted">
              <Icon name="spark-button" /> Select lines to ask AI
            </p>
          )}
        </div>
        <details>
          <summary>Enter line numbers</summary>
          <form className="code-selection-range" onSubmit={submitRange} onChange={() => setRangeError('')}>
            <label>First line <input name="startLine" type="number" min="1" max={lineCount} required /></label>
            <label>Last line <input name="endLine" type="number" min="1" max={lineCount} required /></label>
            <Button kind="compact" type="submit">Ask AI</Button>
            {rangeError && <small role="alert">{rangeError}</small>}
          </form>
        </details>
      </div>
      <div className="selectable-code" ref={code}>
        <CodeBlock content={version.content} path={file.path} label={file.name + ' code'} selection={selection} />
      </div>
    </>
  )
}

export function Files({ project, file, fileOpened, go, openFile, removeFile, removeFolder, askAboutLines }) {
  const [removal, setRemoval] = useState(null)
  const [folderToDelete, setFolderToDelete] = useState('')
  const version = file?.versions[0]
  const previous = file?.versions[1]
  const publishedAt = version?.date ? new Date(version.date) : null
  const publishedLabel = publishedAt && !Number.isNaN(publishedAt.getTime())
    ? publishedAt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : version?.date
  const folders = new Set()
  if (project.canDeleteFiles) {
    for (const entry of project.files) {
      const parts = entry.path.split('/').slice(0, -1)
      for (let depth = 1; depth <= parts.length; depth++)
        folders.add(parts.slice(0, depth).join('/'))
    }
  }

  function confirmFolderRemoval(path) {
    const count = project.files.filter(entry => entry.path.startsWith(path + '/')).length
    if (!count) return
    setRemoval({ type: 'folder', path, count })
  }

  async function removeEntry(target) {
    if (target.type === 'file') return removeFile(target.path)
    if (await removeFolder(target.path)) setFolderToDelete('')
  }

  return (
    <div className={fileOpened ? 'files-page file-opened' : 'files-page'}>
      <Heading
        label={
          <>
            <span className="desktop-copy">Project files</span>
            <span className="mobile-copy">{project.name}</span>
          </>
        }
        title="Files"
        description={
          <>
            <span className="desktop-copy">
              Find the latest code, upload an update, or open version history.
            </span>
            <span className="mobile-copy">Find the latest version of a project file.</span>
          </>
        }
      >
        <Button icon="download" disabled={!file} onClick={() => downloadZip(project)}>
          Download ZIP
        </Button>
        {project.canDraft && file && (
          <Button icon="upload" kind="primary" onClick={() => go('upload')}>
            Upload files
          </Button>
        )}
      </Heading>
      {file && (
        <div className="mobile-copy mobile-file-list">
          {folders.size > 0 && (
            <details className="panel folder-management">
              <summary>Manage folders</summary>
              <div className="folder-management-actions">
                <label>
                  Folder to delete
                  <select
                    aria-label="Folder to delete"
                    value={folders.has(folderToDelete) ? folderToDelete : ''}
                    onChange={event => setFolderToDelete(event.target.value)}
                  >
                    <option value="">Choose a folder</option>
                    {[...folders].sort().map(path => (
                      <option key={path}>{path}</option>
                    ))}
                  </select>
                </label>
                <FileActionMenu
                  label="Selected folder actions"
                  disabled={!folders.has(folderToDelete)}
                  items={[
                    {
                      label: 'Delete folder',
                      danger: true,
                      action: () => confirmFolderRemoval(folderToDelete),
                    },
                  ]}
                />
              </div>
            </details>
          )}
          <section className="panel" aria-label="Project files">
            {project.files.map(entry => {
              const latest = entry.versions[0]
              const author = resolveMember(project, null, latest.authorId, latest.author, latest.photoURL)
              return (
              <button
                className="mobile-file-row"
                key={entry.path}
                onClick={() => openFile(entry.path)}
              >
                <Icon name="file-button" />
                <span>
                  <strong>{entry.name}</strong>
                  <small>
                    {entry.path.split('/').slice(0, -1).join('/') || 'Project root'} ·{' '}
                    {author.name}
                  </small>
                </span>
                <Badge>v{latest.number}</Badge>
              </button>
              )
            })}
          </section>
          <div className="actions">
            <Button icon="download" onClick={() => downloadZip(project)}>
              Download ZIP
            </Button>
            {project.canDraft && (
              <Button kind="primary" icon="upload" onClick={() => go('upload')}>
                Upload files
              </Button>
            )}
          </div>
        </div>
      )}
      {!file ? (
        <section className="panel padded stack-form" role="status">
          <h2>No files yet</h2>
          <p className="muted">
            {project.canDraft
              ? 'Upload your first file to start tracking versions.'
              : 'Published files will appear here. You can still open Tasks and Members.'}
          </p>
          {project.canDraft && (
            <div>
              <Button kind="primary" icon="upload" onClick={() => go('upload')}>
                Upload files
              </Button>
            </div>
          )}
        </section>
      ) : (
        <div className="files-layout">
          <FileTree
            files={project.files}
            selected={file.path}
            openFile={openFile}
            onRemoveFolder={project.canDeleteFiles ? confirmFolderRemoval : undefined}
          />
          <section className="panel file-view">
            <header className="file-header">
              <div className="file-identity">
                <span className="file-identity-icon"><FileIcon filename={file.name} size="md" /></span>
                <div className="file-identity-copy">
                  <h2>{file.name}</h2>
                  <p className="file-path" title={file.path}>{file.path}</p>
                </div>
              </div>
              <div className="actions file-header-actions">
                {project.canAskAI && (
                  <Button kind="compact" icon="spark-button" onClick={() => go('ask-ai', { file: file.path })}>
                    Ask AI
                  </Button>
                )}
                {project.canDraft && (
                  <Button
                    kind="primary"
                    icon="upload"
                    onClick={() => go('upload', { mode: 'version' })}
                  >
                    Upload version
                  </Button>
                )}
              </div>
            </header>
            <div className="file-tabs">
              <div className="file-tab-links">
                <span className="file-tab-current" aria-current="page">
                  <Icon name="code" /> Code
                </span>
                <button onClick={() => go('history')}>
                  <Icon name="history" />
                  Version history
                </button>
                <button className="mobile-copy" onClick={() => go('files')}>
                  All files
                </button>
              </div>
              <div className="file-tab-meta">
                <span className="file-version-label">
                  <span className="file-version-dot" aria-hidden="true" /> Latest · v{version.number}
                </span>
                <FileActionMenu
                  label="File actions"
                  items={[
                    { label: 'Download file', action: () => downloadFile(file, version) },
                    project.canDraft && { label: 'Edit file', action: () => go('edit-file') },
                    project.canDeleteFiles && {
                      label: 'Remove file',
                      danger: true,
                      action: () => setRemoval({ type: 'file', path: file.path }),
                    },
                  ].filter(Boolean)}
                />
              </div>
            </div>
            {project.canAskAI ? (
              <SelectableCode key={JSON.stringify([file.path, version.number])} file={file} version={version} askAboutLines={askAboutLines} />
            ) : <CodeBlock content={version.content} path={file.path} label={file.name + ' code'} />}
            <footer className="file-footer">
              {(() => {
                const author = resolveMember(project, null, version.authorId, version.author, version.photoURL)
                return (
                  <>
                    <Avatar name={author.name} photoURL={author.photoURL} />
                    <div className="grow">
                      <strong>
                        {author.name} published v{version.number}
                      </strong>
                      <small>
                        {publishedLabel}
                        {publishedLabel && version.note ? ' · ' : ''}
                        {version.note}
                      </small>
                    </div>
                  </>
                )
              })()}
              {previous && (
                <Button kind="compact" icon="history-button" onClick={() => go('review')}>
                  Compare with v{previous.number}
                </Button>
              )}
            </footer>
          </section>
        </div>
      )}
      {removal && project.canDeleteFiles && (
        <RemoveEntryDialog target={removal} remove={removeEntry} dismiss={() => setRemoval(null)} />
      )}
    </div>
  )
}

export function EditFile({ file, go, reviewUpload, completeCode }) {
  // Keep the starting version so incoming updates are reviewed as conflicts.
  const [version] = useState(file.versions[0])
  const [content, setContent] = useState(version.content)
  return (
    <>
      <Heading label="Project files" title="Edit file" description={file.path}>
        <Button icon="back" onClick={() => go('files')}>
          Back to files
        </Button>
      </Heading>
      <form
        className="panel padded stack-form resolution"
        onSubmit={event => {
          event.preventDefault()
          reviewUpload({
            name: file.name,
            path: file.path,
            base: version.number,
            content,
            taskId: version.taskId,
          })
        }}
      >
        <CodeEditor
          label="File contents"
          path={file.path}
          value={content}
          onChange={setContent}
          rows={16}
          onComplete={completeCode}
        />
        <div className="actions form-actions">
          <Button onClick={() => go('files')}>Cancel</Button>
          <Button kind="primary" icon="arrow" type="submit" disabled={content === version.content}>
            Review edit
          </Button>
        </div>
      </form>
    </>
  )
}

export function History({ file, project, user, postComment, resolveThread, go, compare }) {
  const previous = file.versions[1]
  return (
    <>
      <Heading
        label="File history"
        title="Version history"
        description={`See who changed ${file.name} and compare it with earlier versions.`}
      >
        <Button icon="back" onClick={() => go('files')}>
          Back to files
        </Button>
      </Heading>
      <section className="panel padded">
        <div className="panel-heading">
          <div>
            <h2>{file.name}</h2>
            <p className="file-path">{file.path}</p>
          </div>
          <Badge>Latest · v{file.versions[0].number}</Badge>
        </div>
        {file.versions.map((version, index) => {
          const target = { path: file.path, version: version.number }
          const canComment = project.reviewCommentsReady !== false && (project.canPublish || (project.canDraft && version.authorId === (user.id || user.email)))
          const author = resolveMember(project, user, version.authorId, version.author, version.photoURL)
          const versionDate = activityDate(version.date)
          return (
          <Fragment key={version.number}><div className="history-row">
            <Avatar name={author.name} photoURL={author.photoURL} />
            <div className="grow">
              <strong>
                v{version.number} · {author.name}
              </strong>
              <small>
                <time dateTime={versionDate.iso} title={versionDate.full}>{versionDate.label}</time> · {version.note}
              </small>
            </div>
            {index === 0 && previous && (
              <Button icon="history-button" onClick={() => compare(previous.number)}>
                Compare with v{previous.number}
              </Button>
            )}
            {index > 0 && (
              <button className="text-button" onClick={() => compare(version.number)}>
                Review v{version.number}
              </button>
            )}
          </div>
          <details className="history-discussion">
            <summary>Discussion for v{version.number} · {(version.comments || []).length} {(version.comments || []).length === 1 ? 'comment' : 'comments'}</summary>
            <ReviewDiscussion title={`Discussion · v${version.number}`} comments={version.comments}
              members={project.members}
              unavailable={project.reviewCommentsReady === false}
              note={version.note} authorId={version.authorId}
              canComment={canComment}
              onReply={canComment ? (content, thread) => postComment(target, content, thread) : undefined}
              onResolve={canComment ? (id, resolved) => resolveThread(target, id, resolved) : undefined}
              onPost={content => postComment(target, content)} />
          </details></Fragment>
        )})}
      </section>
    </>
  )
}

export function Review({ file, project, user, postComment, resolveThread, before, go, task, openTask, restore, canRestore, reviewCode }) {
  const [confirmRestore, setConfirmRestore] = useState(false)
  const [showFullDiff, setShowFullDiff] = useState(false)
  const version = file.versions[0]
  const changes = compareCode(before.content, version.content)
  const hasCodeChanges = changes.some(change => change.added || change.removed)
  const showAIReview = project.canAskAI && hasCodeChanges
  const target = { path: file.path, version: version.number }
  const canComment = project.reviewCommentsReady !== false &&
    (project.canPublish || (project.canDraft && version.authorId === (user.id || user.email)))
  const discussion = {
    threads: inlineThreads(version.comments),
    members: project.members,
    beforeVersion: before.number,
    revision: version.lineRevision,
    onPost: canComment ? (content, thread) => postComment(target, content, thread) : undefined,
    onResolve: canComment ? (id, resolved) => resolveThread(target, id, resolved) : undefined,
  }
  const previousThreads = discussion.threads.filter(thread => !threadMatches(thread, {
    ...discussion, path: file.path, side: thread.anchor.side,
  }))

  return (
    <>
      <Heading
        label="Version review"
        title="Review changes"
        description={`Compare versions of ${file.name} and see why the file was updated.`}
      >
        <Button icon="back" onClick={() => go('files')}>
          Back to files
        </Button>
      </Heading>
      <section className="panel review-summary">
        <div className="panel-heading">
          <div className="actions">
            <FileIcon filename={file.name} size="md" />
            <h2>{file.name}</h2>
            <Badge>
              v{before.number} → v{version.number}
            </Badge>
            <Badge>Published</Badge>
          </div>
        </div>
        <div className="actions muted">
          {(() => {
            const author = resolveMember(project, user, version.authorId, version.author, version.photoURL)
            const versionDate = activityDate(version.date)
            return (
              <>
                <Avatar name={author.name} photoURL={author.photoURL} />
                {author.name} · <time dateTime={versionDate.iso} title={versionDate.full}>{versionDate.label}</time>
              </>
            )
          })()}
          {task && <Badge>Task · {task.title}</Badge>}
        </div>
      </section>
      {!hasCodeChanges && (
        <p className="muted" role="status">
          No code changes between these versions.
        </p>
      )}
      {showAIReview && (
        <AIReview
          key={JSON.stringify([project.id, file.path, before.number, version.number])}
          target={{ path: file.path, beforeVersion: before.number, afterVersion: version.number }}
          onReview={reviewCode}
        />
      )}
      {hasCodeChanges && (
        <div className="review-context-toggle">
          <Button kind="compact" aria-pressed={showFullDiff} onClick={() => setShowFullDiff(!showFullDiff)}>
            {showFullDiff ? 'Hide unchanged lines' : 'Show unchanged lines'}
          </Button>
        </div>
      )}
      <div
        className={
          hasCodeChanges
            ? 'diff-layout published-review has-code-changes' + (showFullDiff ? ' show-full-diff' : '')
            : 'diff-layout published-review'
        }
      >
        <section className="panel diff-panel">
          <header>
            <strong>Before · v{before.number}</strong>
            <small>Previous version</small>
          </header>
          <CodeBlock
            key={version.number + ':' + before.number}
            content={before.content}
            path={file.path}
            changes={changes}
            side="before"
            reviewLines={showAIReview}
            discussion={discussion}
            label="Previous code"
          />
        </section>
        <section className="panel diff-panel">
          <header>
            <strong>After · v{version.number}</strong>
            <small>Latest published version</small>
          </header>
          <CodeBlock
            key={version.number}
            content={version.content}
            path={file.path}
            changes={changes}
            side="after"
            reviewLines={showAIReview}
            discussion={discussion}
            label="Latest code"
          />
        </section>
      </div>
      {canComment && <p className="review-line-hint muted">Select a line number to comment.</p>}
      <div className="review-actions">
        <div className="actions">
          <Badge tone="added">+ Added lines</Badge>
          <Badge tone="removed">− Removed lines</Badge>
        </div>
        <div className="actions">
          {canRestore && (
            <Button icon="history-button" onClick={() => setConfirmRestore(true)}>
              Restore v{before.number}
            </Button>
          )}
          {task && (
            <Button icon="arrow" kind="primary" onClick={() => openTask(task.id)}>
              Open linked task
            </Button>
          )}
        </div>
      </div>
      <ReviewDiscussion title={`Discussion · v${version.number}`} comments={version.comments}
        members={project.members}
        unavailable={project.reviewCommentsReady === false}
        note={version.note} authorId={version.authorId}
        canComment={canComment}
        lineThreads={previousThreads}
        onReply={discussion.onPost}
        onResolve={discussion.onResolve}
        onPost={content => postComment(target, content)} />
      {confirmRestore && canRestore && (
        <ConfirmDialog title={`Restore v${before.number}?`} confirmLabel="Restore and publish"
          confirmKind="primary" confirm={() => restore(before)} dismiss={() => setConfirmRestore(false)}>
          <p>This publishes the contents of v{before.number} as a new version of <strong>{file.name}</strong>.</p>
        </ConfirmDialog>
      )}
    </>
  )
}
