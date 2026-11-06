import React, { useState } from 'react'
import { diffLines } from 'diff'
import { strToU8, zipSync } from 'fflate'
import { Avatar, Badge, Button, Heading, Icon } from '../components/ui.jsx'
import { CodeBlock, CodeEditor } from '../components/Code.jsx'

function downloadZip(project) {
  const entries = Object.fromEntries(project.files.map(file => [file.path, strToU8(file.versions[0].content)]))
  const url = URL.createObjectURL(new Blob([zipSync(entries)], { type: 'application/zip' }))
  const link = document.createElement('a')
  link.href = url
  link.download = project.name + '.zip'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function FileTree({ files, selected, openFile }) {
  const paths = Object.create(null)
  for (const file of files) {
    let folder = paths
    for (const segment of file.path.split('/').slice(0, -1)) {
      folder[segment] ??= Object.create(null)
      folder = folder[segment]
    }
    folder[file.name] = file.path
  }

  function entries(folder) {
    return Object.entries(folder).map(([name, entry]) => typeof entry === 'string'
      ? <button key={entry} className="tree-entry" aria-pressed={selected === entry} onClick={() => openFile(entry)}>
        <Icon name={name.endsWith('.md') ? 'file' : selected === entry ? 'code' : 'code-muted'} />{name}
      </button>
      : <details className="tree-folder" key={name} open>
        <summary><Icon name="tree-folder" />{name}</summary>
        <div>{entries(entry)}</div>
      </details>)
  }

  return <section className="panel file-tree"><h2>Project files</h2>{entries(paths)}</section>
}

export function Files({ project, file, fileOpened, go, openFile, removeFile }) {
  const [removing, setRemoving] = useState(false)
  const version = file?.versions[0]
  const previous = file?.versions[1]
  const changes = previous && diffLines(previous.content, version.content)

  return <div className={fileOpened ? 'files-page file-opened' : 'files-page'}>
    <Heading label={<><span className="desktop-copy">Project files</span><span className="mobile-copy">{project.name}</span></>} title="Files" description={<>
      <span className="desktop-copy">Find the latest code, upload an update, or open version history.</span>
      <span className="mobile-copy">Find the latest version of a project file.</span>
    </>}>
      <Button icon="download" disabled={!file} onClick={() => downloadZip(project)}>Download ZIP</Button>
      {project.canEdit && <Button icon="upload" kind="primary" onClick={() => go('upload')}>Upload files</Button>}
    </Heading>
    {file && <div className="mobile-copy mobile-file-list">
      <section className="panel" aria-label="Project files">
        {project.files.map(entry => <button className="mobile-file-row" key={entry.path} onClick={() => openFile(entry.path)}>
          <Icon name="file-button" /><span><strong>{entry.name}</strong>
            <small>{entry.path.split('/').slice(0, -1).join('/') || 'Project root'} · {entry.versions[0].author}</small></span>
          <Badge>v{entry.versions[0].number}</Badge>
        </button>)}
      </section>
      <div className="actions"><Button icon="download" onClick={() => downloadZip(project)}>Download ZIP</Button>{project.canEdit && <Button kind="primary" icon="upload" onClick={() => go('upload')}>Upload files</Button>}</div>
    </div>}
    {!file ? <section className="panel padded"><h2>No files yet</h2><p className="muted">Upload your first project file to start tracking versions.</p></section> :
      <div className="files-layout">
        <FileTree files={project.files} selected={file.path} openFile={openFile} />
        <section className="panel file-view">
          <div className="file-header"><div><h2>{file.name}</h2><p className="file-path">{file.path}</p></div>
            <div className="actions"><Badge>Latest · v{version.number}</Badge><Button icon="spark-button" onClick={() => go('ask-ai')}>Ask AI</Button>{project.canEdit && <Button kind="primary" icon="upload" onClick={() => go('upload', { mode: 'version' })}>Upload new version</Button>}</div>
          </div>
          <div className="file-tabs"><strong>Code</strong><button onClick={() => go('history')}><Icon name="history" />Version history</button><button className="mobile-copy" onClick={() => go('files')}>All files</button></div>
          <CodeBlock content={version.content} path={file.path} changes={changes} side="after" label={file.name + ' code'} />
          <div className="file-footer">
            <Avatar name={version.author} /><div className="grow"><strong>{version.author} published v{version.number}</strong><small>{version.date}{version.note ? ` · ${version.note}` : ''}</small></div>
            {previous && <Button icon="history-button" onClick={() => go('review')}>Compare with v{previous.number}</Button>}
          </div>
          {project.canEdit && <div className="file-tools actions">
            <Button kind="compact" onClick={() => go('edit-file')}>Edit file</Button>
            <Button kind="compact" onClick={() => setRemoving(!removing)}>Remove file</Button>
            {removing && <div className="notice">
              <p>Remove {file.name} and its version history?</p>
              <button className="text-button" onClick={async () => {
                if (await removeFile(file.path)) setRemoving(false)
              }}>Confirm removal</button>
            </div>}
          </div>}
        </section>
      </div>}
  </div>
}

export function EditFile({ file, go, reviewUpload }) {
  const version = file.versions[0]
  const [content, setContent] = useState(version.content)
  return <>
    <Heading label="Project files" title="Edit file" description={file.path}>
      <Button icon="back" onClick={() => go('files')}>Back to files</Button>
    </Heading>
    <form className="panel padded stack-form resolution" onSubmit={event => {
      event.preventDefault()
      reviewUpload({ name: file.name, path: file.path, base: version.number, content, taskId: version.taskId })
    }}>
      <CodeEditor label="File contents" path={file.path} value={content} onChange={setContent} rows={16} />
      <div className="actions form-actions"><Button onClick={() => go('files')}>Cancel</Button><Button kind="primary" icon="arrow" type="submit" disabled={content === version.content}>Review edit</Button></div>
    </form>
  </>
}

export function History({ file, go, compare }) {
  const previous = file.versions[1]
  return <>
    <Heading label="File history" title="Version history" description={`See who changed ${file.name} and compare it with earlier versions.`}>
      <Button icon="back" onClick={() => go('files')}>Back to files</Button>
    </Heading>
    <section className="panel padded">
      <div className="panel-heading"><div><h2>{file.name}</h2><p className="file-path">{file.path}</p></div><Badge>Latest · v{file.versions[0].number}</Badge></div>
      {file.versions.map((version, index) => <div key={version.number} className="history-row">
        <Avatar name={version.author} />
        <div className="grow"><strong>v{version.number} · {version.author}</strong><small>{version.date} · {version.note}</small></div>
        {index === 0 && previous && <Button icon="history-button" onClick={() => compare(previous.number)}>Compare with v{previous.number}</Button>}
        {index > 0 && <button className="text-button" onClick={() => compare(version.number)}>Review v{version.number}</button>}
      </div>)}
    </section>
  </>
}

export function Review({ file, before, go, task, openTask, restore, canEdit }) {
  const [confirm, setConfirm] = useState(false)
  const version = file.versions[0]
  const changes = diffLines(before.content, version.content)
  const sample = file.path === 'src/pages/Login.jsx' && before.number === 3 && version.number === 4

  return <>
    <Heading label="Version review" title="Review changes" description={`Compare versions of ${file.name} and see why the file was updated.`}>
      <Button icon="back" onClick={() => go('files')}>Back to files</Button>
    </Heading>
    <section className="panel review-summary">
      <div className="panel-heading"><div className="actions"><Icon name="code-card" /><h2>{file.name}</h2><Badge>v{before.number} → v{version.number}</Badge><Badge>Published</Badge></div><Button icon="spark-button" kind="compact" onClick={() => go('ask-ai')}>Explain with AI</Button></div>
      <div className="actions muted"><Avatar name={version.author} />{version.author} · {version.date}{task && <Badge>Task · {task.title}</Badge>}</div>
    </section>
    <div className="diff-layout published-review">
      <section className="panel diff-panel"><header><strong>Before · v{before.number}</strong><small>Previous version</small></header><CodeBlock content={before.content} path={file.path} changes={changes} side="before" start={sample ? 5 : 1} label="Previous code" /></section>
      <section className="panel diff-panel"><header><strong>After · v{version.number}</strong><small>Latest published version</small></header><CodeBlock content={version.content} path={file.path} changes={changes} side="after" start={sample ? 5 : 1} label="Latest code" /></section>
    </div>
    <div className="review-actions">
      <div className="actions"><Badge tone="added">+ Added lines</Badge><Badge tone="removed">− Removed lines</Badge></div>
      <div className="actions">
        {canEdit && <Button icon="history-button" onClick={() => setConfirm(!confirm)}>Restore v{before.number}</Button>}
        {task && <Button icon="arrow" kind="primary" onClick={() => openTask(task.id)}>Open linked task</Button>}
      </div>
    </div>
    {confirm && <div className="panel padded confirmation">
      <p>Publish the contents of v{before.number} as a new version?</p>
      <Button kind="primary" onClick={() => restore(before)}>Restore and publish</Button>
    </div>}
  </>
}

