import React, { useRef, useState } from 'react'
import { diffLines } from 'diff'
import { Avatar, Badge, Button, Heading, Icon } from '../components/ui.jsx'
import { CodeBlock, CodeEditor } from '../components/Code.jsx'

export function TaskSelect({ tasks, value, onChange }) {
  return <label>Link a task<select value={value || ''} onChange={event => onChange(event.target.value)}>
    <option value="">No linked task</option>
    {tasks.map(task => <option value={task.id} key={task.id}>{task.id} · {task.title}</option>)}
  </select></label>
}

function FilePicker({ file, batch, onPick, onPickFolder }) {
  const input = useRef(null)
  const directory = useRef(null)
  return <div className={onPickFolder ? 'drop-zone drop-zone-folder' : 'drop-zone'} onDragOver={event => event.preventDefault()} onDrop={event => {
    event.preventDefault()
    const files = event.dataTransfer.files
    if (onPickFolder && files.length > 1) onPickFolder(files)
    else onPick(files[0])
  }}>
    <Icon name="upload-large" />
    <strong>{batch ? `${batch.length} files selected` : file ? file.name : onPickFolder ? 'Drop files here or browse' : 'Drop a file here or browse'}</strong>
    <p>{onPickFolder ? 'Choose the source files you want to share.' : 'Choose the file you edited on your computer.'}</p>
    <input ref={input} type="file" hidden onChange={event => onPick(event.target.files[0])} />
    {onPickFolder && <input ref={directory} type="file" webkitdirectory="" multiple hidden onChange={event => onPickFolder(event.target.files)} />}
    <div className="actions justify-center">
      <Button icon={onPickFolder ? 'file-button' : 'folder-button'} kind={onPickFolder ? 'primary' : 'compact'} onClick={() => input.current.click()}>{file ? 'Choose another file' : 'Choose file'}</Button>
      {onPickFolder && <Button icon="folder-button" onClick={() => directory.current.click()}>Choose folder</Button>}
    </div>
  </div>
}

async function readFile(selected) {
  const content = await selected.text()
  if (content.includes('\0') || content.includes('\uFFFD')) throw new Error(`${selected.name} is not a UTF-8 text file.`)
  return { name: selected.name, size: selected.size, content }
}

export function Upload({ project, file, preferredMode, initialUpload, go, reviewUpload, addFiles }) {
  const [mode, setMode] = useState(file ? preferredMode : 'new')
  const [picked, setPicked] = useState(initialUpload)
  const [batch, setBatch] = useState(null)
  const [path, setPath] = useState(initialUpload?.path || file?.path || '')
  const [base, setBase] = useState(initialUpload?.base || file?.versions[0].number || 1)
  const [folder, setFolder] = useState('')
  const [taskId, setTaskId] = useState(initialUpload?.taskId || '')
  const [error, setError] = useState('')
  const target = project.files.find(entry => entry.path === path)
  const folders = [...new Set(project.files.map(entry => entry.path.split('/').slice(0, -1).join('/')))].filter(Boolean)

  async function pick(selected) {
    if (!selected) return
    if (selected.size > 200000) {
      setError('Choose a text file up to 200 KB.')
      return
    }
    try {
      setPicked(await readFile(selected))
      setBatch(null)
      setError('')
    } catch (error) {
      setError(error.message || 'This file could not be opened.')
    }
  }

  async function pickFolder(selection) {
    const files = Array.from(selection)
    if (!files.length) return
    if (files.length > 50 || files.some(file => file.size > 200000) || files.reduce((total, file) => total + file.size, 0) > 500000) {
      setError('Choose up to 50 text files totaling 500 KB, with each file under 200 KB.')
      return
    }
    try {
      const entries = await Promise.all(files.map(async file => ({
        ...await readFile(file),
        relativePath: file.webkitRelativePath || file.name,
      })))
      setBatch(entries)
      setPicked(null)
      setError('')
    } catch (error) {
      setError(error.message || 'The selected files could not be opened.')
    }
  }

  function submit(event) {
    event.preventDefault()
    if (batch && mode === 'new') {
      const entries = batch.map(file => ({ ...file, path: [folder, file.relativePath].filter(Boolean).join('/'), taskId }))
      const paths = new Set(project.files.map(file => file.path))
      for (const entry of entries) {
        const collides = [...paths].some(path => path === entry.path || path.startsWith(entry.path + '/') || entry.path.startsWith(path + '/'))
        if (collides || entry.path.split('/').some(part => !part || part === '.' || part === '..' || part.includes('\\'))) {
          setError(`The destination ${entry.path} is unavailable. Choose a different folder or upload that file separately.`)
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
    if (mode === 'new' && project.files.some(entry => entry.path.startsWith(destination + '/'))) {
      setError('A folder already uses this name. Choose a different destination or file.')
      return
    }
    reviewUpload({ ...picked, path: destination, base: mode === 'version' ? base : null, taskId })
  }

  return <>
    <Heading label="Add project files" title="Upload files" description={mode === 'new' ? 'Upload a file or folder from your computer.' : 'Add a new file or update an existing version.'}><Button icon="back" onClick={() => go('files')}>Back to files</Button></Heading>
    <div className={mode === 'version' ? 'form-with-aside' : ''}>
      <form className="panel padded stack-form" onSubmit={submit}>
        {mode === 'version' && <div className="panel-heading">
          <h2>Upload a new version</h2>
          <button type="button" className="text-button" onClick={() => setMode('new')}>Add a new file</button>
        </div>}
        {mode === 'new' && <label>Destination folder<select value={folder} onChange={event => setFolder(event.target.value)}>
          <option value="">Project root</option>{folders.map(name => <option key={name}>{name}</option>)}
        </select><small>Folder paths are kept when you upload a folder.</small></label>}
        <FilePicker file={picked} batch={mode === 'new' && batch} onPick={pick} onPickFolder={mode === 'new' ? pickFolder : null} />
        {mode === 'version' && <>
          <label>Project file<select value={path} onChange={event => {
            setPath(event.target.value)
            setBase(project.files.find(entry => entry.path === event.target.value).versions[0].number)
          }}>{project.files.map(entry => <option key={entry.path}>{entry.path}</option>)}</select><small>Updates are saved to the existing file.</small></label>
          <label>Version you edited<select value={base} onChange={event => setBase(Number(event.target.value))}>
            {target?.versions.map(version => <option key={version.number} value={version.number}>v{version.number} · Published by {version.author}</option>)}
          </select><small>Choose the version you downloaded before making changes.</small></label>
        </>}
        {mode === 'new' && file && <div><p className="upload-mode-label">Updating an existing file?</p><Button icon="upload" onClick={() => setMode('version')}>Upload a new version</Button></div>}
        {batch && mode === 'new' && <ul className="folder-selection">{batch.map(entry => <li key={entry.relativePath}>{entry.relativePath}</li>)}</ul>}
        {(mode === 'version' || picked || batch) && <TaskSelect tasks={project.tasks} value={taskId} onChange={setTaskId} />}
        {error && <p className="form-error" role="alert">{error}</p>}
        {(mode === 'version' || picked || batch) && <div className="actions form-actions"><Button onClick={() => go('files')}>Cancel</Button><Button icon="arrow" kind="primary" type="submit">{mode === 'new' && batch ? 'Add selected files' : 'Review upload'}</Button></div>}
      </form>
      {mode === 'version' && <section className="panel padded upload-aside">
        <h2>Selected file</h2>
        <div className="actions upload-file"><Icon name="code-card" /><strong>{picked?.name || 'No file selected'}</strong>{picked && <Badge>{(picked.size / 1024).toFixed(1)} KB</Badge>}</div>
        <p className="muted">Codence compares your upload with the version you started from and the latest team version.</p>
      </section>}
    </div>
  </>
}

export function Duplicate({ draft, go, onUpdate }) {
  const name = draft.path.split('/').at(-1)
  return <>
    <Heading label="Add project files" title="Upload files" description="Upload a new file from your computer."><Button icon="back" onClick={() => go('files')}>Back to files</Button></Heading>
    <section className="panel padded stack-form">
      <h2>Selected file</h2>
      <label>Destination folder<input readOnly value={draft.path.split('/').slice(0, -1).join('/') || 'Project root'} /></label>
      <div className="actions upload-file"><Icon name="code-card" /><strong>{name}</strong><Badge>Already exists</Badge></div>
      <div className="notice"><Icon name="warning" /><div><strong>A file with this name is already in this folder</strong><small>Rename this upload to create a separate file, or upload it as a new version of {name}.</small></div></div>
      <div className="actions form-actions"><Button onClick={() => go('upload')}>Cancel</Button><Button icon="file-button" onClick={() => go('rename')}>Rename upload</Button><Button kind="primary" icon="upload" onClick={onUpdate}>Upload new version</Button></div>
    </section>
  </>
}

export function RenameUpload({ draft, project, go, reviewUpload }) {
  const parts = draft.path.split('/')
  const originalName = parts.pop()
  const [name, setName] = useState(originalName.replace(/(\.[^.]+)?$/, '-updated$1'))
  const [error, setError] = useState('')
  const path = [...parts, name.trim()].join('/')

  function submit(event) {
    event.preventDefault()
    if (!name.trim() || /[\\/]/.test(name) || ['.', '..'].includes(name.trim()) || project.files.some(file => file.path === path || file.path.startsWith(path + '/'))) {
      setError('Choose a new filename without slashes.')
      return
    }
    reviewUpload({ ...draft, path })
  }

  return <>
    <Heading label="Add project files" title="Rename upload" description={`Give this copy a new name in ${parts.join('/') || 'the project root'}.`}><Button icon="back" onClick={() => go('duplicate')}>Back</Button></Heading>
    <form className="panel padded form-panel stack-form" onSubmit={submit}>
      <label>Filename<input value={name} onChange={event => setName(event.target.value)} required maxLength={120} /><small>A new file will be created at {path}.</small></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="actions form-actions"><Button onClick={() => go('duplicate')}>Cancel</Button><Button icon="check" kind="primary" type="submit">Review new file</Button></div>
    </form>
  </>
}

export function ReviewUpload({ draft, draftSaved, file, project, go, publish, saveDraft, updateDraft, demo, discardDraft }) {
  const latest = file?.versions[0]
  const conflict = (latest?.number ?? null) !== draft.base
  const starting = file?.versions.find(version => version.number === draft.base)
  const changes = diffLines(latest?.content || '', draft.content)
  const [resolved, setResolved] = useState(draft.content)
  const [message, setMessage] = useState('')
  const next = (latest?.number || 0) + 1

  return <>
    <Heading label={conflict ? 'Saved draft' : 'Add project files'} title={conflict ? 'Review a newer version' : 'Review upload'} description={conflict ? 'Resolve overlapping changes before publishing your update.' : 'Check the uploaded content and link it to your work.'}>
      <Button icon="back" onClick={() => go('files')}>Back to files</Button>
    </Heading>
    {conflict && <div className="notice conflict-notice"><Icon name="warning" /><div><strong>{draftSaved ? 'Your draft is safe' : 'The team version changed'}</strong><small>{draft.base ? `You started from v${draft.base}.` : 'A file now exists at this path.'} {latest ? `Review the team’s v${latest.number} before publishing.` : 'The team file was removed. Publishing will create it again.'}</small></div></div>}
    {conflict && starting && <details className="panel padded">
      <summary>Starting version · v{starting.number}</summary>
      <CodeBlock content={starting.content} path={draft.path} label="Starting version" />
    </details>}
    <div className={latest ? 'diff-layout' : ''}>
      {latest && <section className="panel diff-panel"><header><strong>{conflict ? 'Team version' : 'Before'} · v{latest.number}</strong><small>Published by {latest.author}</small></header><CodeBlock content={latest.content} path={draft.path} changes={changes} side="before" label="Team version" /></section>}
      <section className="panel diff-panel"><header><strong>{conflict ? 'Your draft' : draft.path.split('/').at(-1)}</strong><small>Uploaded file</small></header><CodeBlock content={draft.content} path={draft.path} changes={changes} side="after" label="Uploaded content" /></section>
    </div>
    {conflict && <section className="panel padded resolution">
      <h2>Your resolved version</h2><p className="muted">Review and combine the changes before publishing v{next}.</p>
      <CodeEditor label="Resolved file contents" path={draft.path} value={resolved} onChange={setResolved} rows={7} />
    </section>}
    <div className="review-actions">
      <TaskSelect tasks={project.tasks} value={draft.taskId} onChange={taskId => updateDraft({ ...draft, taskId })} />
      <div className="actions">
        {discardDraft && draftSaved && <Button onClick={discardDraft}>Discard draft</Button>}
        <Button icon="file-button" onClick={async () => {
          if (await saveDraft({ ...draft, content: resolved })) setMessage(demo ? 'Draft saved on this browser.' : 'Draft saved.')
        }}>Save draft</Button>
        <Button icon="check" kind="primary" onClick={() => publish({ ...draft, base: conflict ? (latest?.number ?? null) : draft.base, content: resolved })}>Publish {conflict ? 'resolved version' : `v${next}`}</Button>
      </div>
    </div>
    {message && <p className="muted" role="status">{message}</p>}
  </>
}

export function Published({ file, project, go }) {
  const version = file.versions[0]
  const task = project.tasks.find(entry => entry.id === version.taskId)
  return <>
    <Heading label="Published to your team" title="Update published" description="Your group can now open the latest version and see what changed." />
    <div className="notice conflict-notice"><Icon name="check-large" /><div><strong>{file.name} was saved as v{version.number}</strong><small>{version.author} published this update{task ? ` and linked it to ${task.title}` : ''}.</small></div></div>
    <section className="panel padded published-panel">
      <div className="panel-heading"><h2>{file.name} · v{version.number}</h2><Badge>Latest version</Badge></div>
      <div className="actions"><Avatar name={version.author} /><div><strong>{version.author}</strong><small>{version.date}</small></div>{task && <Badge>{task.title}</Badge>}</div>
      <div className="actions"><Button icon="folder-button" onClick={() => go('files')}>Open files</Button><Button icon="task-button" kind="primary" onClick={() => go('tasks')}>Open task board</Button></div>
    </section>
  </>
}
