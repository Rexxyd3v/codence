import { useState } from 'react'
import { Badge, Button, Heading } from '../components/ui.jsx'
import { FileIcon } from '../components/FileIcon.jsx'
import { CodeBlock } from '../components/Code.jsx'

export default function PublicProject({ project, backToProfile, go }) {
  const files = project?.files || []
  const [selectedPath, setSelectedPath] = useState('')
  const activeFile = files.find(entry => entry.path === selectedPath) || files[0] || null
  const latestVersion = activeFile?.versions?.[0] || null

  if (!project) {
    return (
      <div className="panel padded stack-form">
        <h2>Public project not loaded</h2>
        <p className="muted">Choose a public project from a user’s profile to view its files.</p>
        <div className="actions">
          <Button icon="back" onClick={() => go('account')}>
            Back to profile
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="stack-form">
      <Heading
        label="Public project · Read-only"
        title={project.name}
        description={project.description || 'Public student workspace on Codence.'}
      >
        <Button icon="back" onClick={backToProfile}>
          Back to profile
        </Button>
      </Heading>

      <div className="actions">
        <Badge tone="neutral">Public</Badge>
        <Badge tone="neutral">Read-only preview</Badge>
        <Badge tone="neutral">
          {files.length} {files.length === 1 ? 'file' : 'files'}
        </Badge>
      </div>

      {!files.length ? (
        <section className="panel padded">
          <p className="muted">This public project has no published files yet.</p>
        </section>
      ) : (
        <div className="files-layout">
          <section className="panel file-tree" aria-label="Public project files">
            <header className="file-tree-heading">
              <h2>Files</h2>
              <span>
                {files.length} {files.length === 1 ? 'file' : 'files'}
              </span>
            </header>
            <div className="file-tree-entries">
              {files.map(entry => (
                <button
                  key={entry.path}
                  type="button"
                  className="tree-entry"
                  title={entry.path}
                  aria-pressed={activeFile?.path === entry.path}
                  onClick={() => setSelectedPath(entry.path)}
                >
                  <FileIcon filename={entry.name} size="sm" />
                  <span className="tree-entry-name">{entry.path}</span>
                </button>
              ))}
            </div>
          </section>

          {activeFile && latestVersion && (
            <section className="panel file-view">
              <header className="file-header">
                <div className="file-identity">
                  <span className="file-identity-icon">
                    <FileIcon filename={activeFile.name} size="md" />
                  </span>
                  <div className="file-identity-copy">
                    <h2>{activeFile.name}</h2>
                    <p className="file-path" title={activeFile.path}>
                      {activeFile.path}
                    </p>
                  </div>
                </div>
                <div className="actions file-header-actions">
                  <Badge>v{latestVersion.number}</Badge>
                </div>
              </header>
              <CodeBlock
                content={latestVersion.content}
                path={activeFile.path}
                label={activeFile.name}
              />
            </section>
          )}
        </div>
      )}
    </div>
  )
}
