import { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { Badge, Button, Heading, Icon, Spinner } from '../components/ui.jsx'
import { CodeBlock, HighlightedText } from '../components/Code.jsx'
import { TaskSelect } from './Upload.jsx'
import ProviderLogo from '../components/ProviderLogo.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'

const examples = [
  {
    prompt: 'What changed in version 4?',
    description: 'Get an explanation of the latest update.',
    icon: 'history-chat',
  },
  {
    prompt: 'Make the email error message clearer',
    description: 'Draft an edit for you to review.',
    icon: 'code-chat',
  },
]

const projectPrompts = [
  'What does this project do?',
  'Explain how the main components work together.',
  'Which files should I read first?',
]

function AssistantProcessing() {
  return (
    <div className="assistant-processing" role="status">
      <span className="sr-only">AI is thinking…</span>
      <span className="assistant-typing-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
    </div>
  )
}

function FileContext({ files, file, selectFile, busy }) {
  const [previewOpen, setPreviewOpen] = useState(false)
  const version = file?.versions[0]
  const preview =
    previewOpen && version
      ? version.content.slice(0, 12_000).split('\n').slice(0, 120).join('\n')
      : ''

  return (
    <div className="assistant-file-context">
      <label className="context-picker">
        Project file
        <select
          value={file?.path || ''}
          disabled={busy}
          onChange={event => {
            setPreviewOpen(false)
            selectFile(event.target.value)
          }}
        >
          <option value="" disabled>
            Choose a file
          </option>
          {files.map(entry => (
            <option key={entry.path} value={entry.path}>
              {entry.path}
            </option>
          ))}
        </select>
      </label>
      {file && (
        <div className="context-selection">
          <div className="actions context-file">
            <span className="icon-tile">
              <Icon name="code-context" />
            </span>
            <div className="grow min-w-0">
              <strong>{file.name}</strong>
              <p className="file-path">{file.path}</p>
            </div>
            <Badge>v{version.number}</Badge>
          </div>
          <div className="actions">
            <Button
              kind="compact"
              icon="file-button"
              aria-expanded={previewOpen}
              aria-controls="assistant-file-preview"
              onClick={() => setPreviewOpen(open => !open)}
            >
              {previewOpen ? 'Hide preview' : 'Preview code'}
            </Button>
            <a
              className="context-open-link"
              href={'#files?' + new URLSearchParams({ file: file.path })}
            >
              Open in Files
            </a>
          </div>
          <div id="assistant-file-preview" className="context-preview" hidden={!previewOpen}>
            {previewOpen && (
              <>
                <CodeBlock content={preview} path={file.path} label={file.name + ' preview'} />
                {preview.length < version.content.length && (
                  <small className="muted">Showing the beginning of the file.</small>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function AskAI({
  files,
  file,
  wholeProject,
  selectScope,
  selectFile,
  canUpload,
  canAskAI,
  go,
  messages,
  send,
  provider,
  demo,
  busy,
  drafts = [],
}) {
  const context = wholeProject ? 'project' : 'file:' + (file?.path || '')
  const [input, setInput] = useState({ context: '', text: '' })
  const conversation = useRef(null)
  useEffect(() => {
    const panel = conversation.current
    if (panel) panel.scrollTop = panel.scrollHeight
  }, [context, messages.length, busy])

  const prompt = input.context === context ? input.text : ''
  const canSend = canAskAI && (files.length > 0 || canUpload)
  let emptyTitle = 'Ask about the whole project'
  let emptyCopy = 'Explore what the project does, how the code fits together, or where to start.'
  if (!files.length) {
    emptyTitle = canUpload ? 'Start with a new file' : 'No published files yet'
    emptyCopy = canUpload
      ? 'Ask AI to create your first file, or upload code from your computer. You’ll review the draft before publishing.'
      : 'Publish a file to start analyzing this project.'
  } else if (!canAskAI) {
    emptyTitle = 'AI access is restricted'
    emptyCopy = 'Ask the project Owner to grant AI access.'
  } else if (!wholeProject) {
    emptyTitle = file ? 'Ask about ' + file.name : 'What would you like to build?'
    emptyCopy = file
      ? 'Ask a question about this file or request an edit for review.'
      : canUpload
        ? 'Ask a question or request a new file. Choose an existing file above when you want to edit it.'
        : 'Ask a question about the project, or choose an existing file above for a closer look.'
  }

  function submit(event) {
    event.preventDefault()
    if (!canSend || !prompt.trim() || busy) return
    if (send(prompt.trim())) setInput({ context, text: '' })
  }

  return (
    <>
      <Heading
        label="Project assistant"
        title="Ask AI"
        description="Explore your project, request a new file, or review an edit."
      />
      <div className="assistant-layout">
        <section className="panel chat-panel">
          <header className="panel-heading">
            <div className="actions">
              <span className="icon-tile">
                <ProviderLogo provider={provider} />
              </span>
              <h2>AI assistant</h2>
            </div>
            <Badge>{provider}</Badge>
          </header>
          <div className="assistant-toolbar">
            <div className="panel-heading">
              <div className="assistant-scope" role="group" aria-label="Analysis scope">
                <button
                  type="button"
                  aria-pressed={wholeProject}
                  disabled={busy}
                  onClick={() => selectScope('project')}
                >
                  Whole project
                </button>
                <button
                  type="button"
                  aria-pressed={!wholeProject}
                  disabled={busy}
                  onClick={() => selectScope('file')}
                >
                  Single file
                </button>
              </div>
              <Badge>
                {files.length} published {files.length === 1 ? 'file' : 'files'}
              </Badge>
            </div>
            {wholeProject ? (
              <p className="muted">
                Ask about the project{canUpload ? ' or request a new file to review' : ''}.
              </p>
            ) : (
              files.length > 0 && (
                <FileContext files={files} file={file} selectFile={selectFile} busy={busy} />
              )
            )}
          </div>
          <div
            ref={conversation}
            className={messages.length || busy ? 'conversation has-messages' : 'conversation'}
            aria-live="polite"
          >
            {messages.length === 0 ? (
              <div className="chat-starters">
                <h2>{emptyTitle}</h2>
                <p className="muted">{emptyCopy}</p>
                {!files.length && canUpload && (
                  <Button kind="compact" icon="upload" onClick={() => go('upload')}>
                    Upload a file
                  </Button>
                )}
                {wholeProject && canSend && (
                  <div className="assistant-prompts">
                    {projectPrompts.map(question => (
                      <Button key={question} kind="compact" onClick={() => send(question)}>
                        {question}
                      </Button>
                    ))}
                  </div>
                )}
                {!wholeProject &&
                  file &&
                  canSend &&
                  demo &&
                  examples.map(example => (
                    <button
                      className="starter"
                      key={example.prompt}
                      onClick={() => send(example.prompt)}
                    >
                      <span className="icon-tile">
                        <Icon name={example.icon} />
                      </span>
                      <span>
                        <strong>{example.prompt}</strong>
                        <small>{example.description}</small>
                      </span>
                      <Icon name="chevron-chat" />
                    </button>
                  ))}
              </div>
            ) : (
              messages.map((message, index) => (
                <div
                  className={`chat-message ${message.from === 'you' ? 'from-you' : ''} ${message.error ? 'assistant-error' : ''}`}
                  key={message.id || index}
                >
                  <p className="eyebrow">
                    {message.error
                      ? 'Request failed'
                      : message.from === 'you'
                        ? 'You'
                        : demo
                          ? 'Demo assistant'
                          : 'Assistant'}
                  </p>
                  {message.error ? (
                    <>
                      <p className="assistant-message-text" role="alert">
                        {message.text}
                      </p>
                      <Button
                        kind="compact"
                        disabled={busy}
                        onClick={() => send(message.prompt, message.questionId)}
                      >
                        Retry
                      </Button>
                    </>
                  ) : message.from === 'you' ? (
                    <p className="assistant-message-text">{message.text}</p>
                  ) : (
                    <div className="assistant-markdown">
                      <Markdown skipHtml disallowedElements={['img']}>
                        {message.text}
                      </Markdown>
                    </div>
                  )}
                  {message.coverage && (
                    <small className="assistant-coverage">
                      {message.coverage.totalFiles} project files · {message.coverage.fullFiles}{' '}
                      full · {message.coverage.excerptFiles} excerpted
                      {message.coverage.excludedFiles > 0
                        ? ' · ' + message.coverage.excludedFiles + ' excluded'
                        : ''}
                    </small>
                  )}
                  {message.action === 'review' && (
                    <Button
                      icon="history-button"
                      kind="compact"
                      onClick={() => go('review', { file: file.path })}
                    >
                      View version comparison
                    </Button>
                  )}
                  {message.action === 'ai-edit' && (
                    <Button
                      icon="spark-button"
                      kind="compact"
                      onClick={() => go('ai-edit', { file: file.path })}
                    >
                      Review proposed edit
                    </Button>
                  )}
                  {message.draftId && drafts.some(draft => draft.id === message.draftId) && (
                    <Button
                      icon="spark-button"
                      kind="compact"
                      onClick={() => go('review-upload', { draft: message.draftId })}
                    >
                      {message.draftKind === 'new-file' ? 'Review new file' : 'Review proposed edit'}
                    </Button>
                  )}
                </div>
              ))
            )}
            {busy && <AssistantProcessing />}
          </div>
          <footer className="chat-footer">
            <form className="composer" onSubmit={submit}>
              <input
                aria-label="Ask a question or describe an edit"
                placeholder={
                  wholeProject || !file
                    ? 'Ask about the project or request a new file…'
                    : 'Ask about this file or request an edit…'
                }
                value={prompt}
                onChange={event => setInput({ context, text: event.target.value })}
                maxLength={1000}
                disabled={!canSend || busy}
              />
              <Button
                kind="soft"
                icon="arrow-send"
                type="submit"
                busy={busy}
                disabled={!canSend || !prompt.trim()}
              >
                {busy ? 'Working…' : 'Send'}
              </Button>
            </form>
            <small>
              {demo
                ? 'Demo responses.'
                : wholeProject
                  ? `Sends the project inventory and source excerpts or full files to ${provider} for analysis.`
                  : !file
                    ? 'No file selected. Questions use project context; new files are saved as drafts for review.'
                    : `Sends this file to ${provider}. Proposed edits are saved as drafts.`}
            </small>
          </footer>
        </section>
      </div>
    </>
  )
}

export function AIEdit({ file, suggestion, project, go, publish, provider, discard, send }) {
  const [taskId, setTaskId] = useState(file.versions[0].taskId || '')
  const [followUp, setFollowUp] = useState('')
  const latest = file.versions[0]
  const line = latest.content.split('\n').findIndex(text => text.includes(suggestion.before)) + 1

  return (
    <>
      <Heading
        label="AI assistant"
        title="Review an AI edit"
        description="Check the suggestion before saving it to the shared file."
      >
        <Button icon="back" onClick={() => go('files')}>
          Back to files
        </Button>
      </Heading>
      <div className="ai-edit-layout">
        <section className="panel padded stack-form">
          <div className="panel-heading">
            <div className="actions">
              <span className="icon-tile">
                <ProviderLogo provider={provider} />
              </span>
              <h2>AI assistant</h2>
            </div>
            <Badge>{provider}</Badge>
          </div>
          <p className="eyebrow">Selected file</p>
          <p className="file-path">{file.path}</p>
          <div className="chat-message from-you">
            <p className="eyebrow">You</p>
            <p>{suggestion.prompt}</p>
          </div>
          <div className="chat-message">
            <p className="eyebrow">Demo assistant</p>
            <p>
              I shortened the message so the student can immediately see that an email address is
              required.
            </p>
          </div>
          <form
            className="composer"
            onSubmit={event => {
              event.preventDefault()
              if (followUp.trim()) {
                send(followUp.trim())
                go('ask-ai', { file: file.path })
              }
            }}
          >
            <input
              aria-label="Ask a follow-up"
              placeholder="Ask a follow-up..."
              value={followUp}
              onChange={event => setFollowUp(event.target.value)}
              maxLength={1000}
            />
            <Button kind="soft" icon="arrow-send" type="submit" disabled={!followUp.trim()}>
              Send
            </Button>
          </form>
        </section>
        <section className="panel padded stack-form">
          <div className="panel-heading">
            <h2>Proposed changes</h2>
            <Badge>Draft</Badge>
          </div>
          <p className="muted">
            {file.name} · Based on v{latest.number}
          </p>
          <div className="edit-preview">
            <div className="actions">
              <Badge tone="added">+1 line</Badge>
              <Badge tone="removed">−1 line</Badge>
            </div>
            <div
              className="code-block"
              role="region"
              aria-label="Proposed code changes"
              tabIndex={0}
            >
              <div className="code-line removed">
                <span className="line-number">{line}</span>
                <span>−</span>
                <code>
                  <HighlightedText path={file.path} content={`setError('${suggestion.before}');`} />
                </code>
              </div>
              <div className="code-line added">
                <span className="line-number">{line}</span>
                <span>+</span>
                <code>
                  <HighlightedText path={file.path} content={`setError('${suggestion.after}');`} />
                </code>
              </div>
            </div>
          </div>
          <TaskSelect tasks={project.tasks} value={taskId} onChange={setTaskId} />
          <div className="actions form-actions">
            <Button
              onClick={() => {
                if (window.confirm('Discard this AI edit?')) return discard()
              }}
            >
              Discard
            </Button>
            <Button
              kind="primary"
              icon="check"
              onClick={() =>
                publish({
                  path: file.path,
                  base: latest.number,
                  taskId,
                  content: latest.content.replace(suggestion.before, suggestion.after),
                })
              }
            >
              Apply and publish
            </Button>
          </div>
        </section>
      </div>
    </>
  )
}

export const providers = ['Google Gemini', 'Anthropic Claude', 'OpenAI']

function AiSettingsFeedback({ loading, error, retry }) {
  return error ? (
    <div className="notice">
      <span role="alert">{error}</span>
      <Button onClick={retry}>Retry</Button>
    </div>
  ) : loading ? (
    <div className="notice" role="status">
      <Spinner />
      Loading AI settings…
    </div>
  ) : null
}

export function AISettings({
  provider,
  chooseProvider,
  go,
  demo,
  settings,
  loading,
  error,
  retry,
}) {
  return (
    <>
      <Heading
        label="Your account"
        title="AI settings"
        description="Gemini is included by default. Connect your own Claude or OpenAI account if you prefer."
      >
        <Button icon="back" onClick={() => go('settings')}>
          Back to settings
        </Button>
      </Heading>
      <AiSettingsFeedback loading={loading || (!demo && !settings)} error={error} retry={retry} />
      {(demo || settings) && !loading && (
        <div className="form-with-aside">
          <section className="panel padded stack-form">
            <h2>AI provider</h2>
            {providers.map((name, index) => {
              const saved = settings?.providers.find(
                option => option.id === ['gemini', 'claude', 'openai'][index]
              )
              return (
                <button
                  className="provider-row"
                  type="button"
                  key={name}
                  aria-pressed={provider === name}
                  onClick={() =>
                    name === providers[0] ? chooseProvider(name) : go('provider', { name })
                  }
                >
                  <span className="icon-tile">
                    <ProviderLogo provider={name} />
                  </span>
                  <span className="grow">
                    <strong>{name}</strong>
                    <small>
                      {demo
                        ? 'Preview this provider in demo mode.'
                        : index === 0
                          ? 'Uses Codence’s default Gemini key. No personal key needed.'
                          : saved?.hasKey
                            ? 'Your API key is connected to this account.'
                            : 'Connect with your own API key.'}
                    </small>
                  </span>
                  <div className="actions">
                    {index === 0 && <Badge>Default</Badge>}
                    <Badge>
                      {provider === name
                        ? 'Selected'
                        : index === 0
                          ? 'Use Gemini'
                          : saved?.hasKey
                            ? 'Manage key'
                            : 'Connect'}
                    </Badge>
                  </div>
                </button>
              )
            })}
          </section>
          <section className="panel padded context-panel">
            <div className="actions">
              <Icon name="spark-button" />
              <h2>How it works</h2>
            </div>
            <p className="muted">
              {demo
                ? 'The demo uses sample responses for the selected file.'
                : 'Your selected provider handles project and code requests. Personal keys belong to your account and use your provider account’s credits.'}{' '}
              Suggested edits become a file version only after you review and publish them.
            </p>
          </section>
        </div>
      )}
    </>
  )
}

export function ProviderForm({
  provider,
  go,
  chooseProvider,
  demo,
  settings,
  loading,
  error,
  retry,
  removeKey,
}) {
  const [apiKey, setApiKey] = useState('')
  const [removing, setRemoving] = useState(false)
  const id = ['gemini', 'claude', 'openai'][providers.indexOf(provider)]
  const personal = id !== 'gemini'
  const saved = settings?.providers.find(option => option.id === id)
  const ready = demo || Boolean(settings)
  return (
    <>
      <Heading
        label="Your account"
        title={personal ? 'Connect ' + provider : 'Default Gemini assistant'}
        description={
          personal
            ? 'Use your own API account for code questions and suggested edits.'
            : 'Gemini uses Codence’s default server key.'
        }
      >
        <Button icon="back" onClick={() => go('ai-settings')}>
          Back to AI settings
        </Button>
      </Heading>
      <AiSettingsFeedback loading={loading || !ready} error={error} retry={retry} />
      {ready && !loading && (
        <form
          className="panel padded form-panel stack-form"
          onSubmit={async event => {
            event.preventDefault()
            const fields = new FormData(event.currentTarget)
            if (
              await chooseProvider(
                provider,
                personal && !demo
                  ? { apiKey: apiKey.trim(), model: fields.get('model').trim() }
                  : {}
              )
            ) {
              setApiKey('')
              go('ai-settings')
            }
          }}
        >
          <div className="actions">
            <span className="icon-tile">
              <ProviderLogo provider={provider} />
            </span>
            <div>
              <strong>{provider}</strong>
              <small>
                {saved?.hasKey
                  ? 'Personal API key saved'
                  : personal
                    ? 'Your own API key is required'
                    : 'Included with Codence'}
              </small>
            </div>
          </div>
          {personal && (
            <>
              <label>
                {saved?.hasKey ? 'Replace API key' : 'API key'}
                <input
                  type="password"
                  name="apiKey"
                  value={apiKey}
                  onChange={event => setApiKey(event.target.value)}
                  autoComplete="new-password"
                  spellCheck={false}
                  required={!demo && !saved?.hasKey}
                  disabled={demo}
                  maxLength={2048}
                  placeholder={
                    saved?.hasKey
                      ? 'Leave blank to keep your saved key'
                      : 'Paste your provider API key'
                  }
                />
                <small>
                  {saved?.hasKey
                    ? 'The saved key is never displayed. Enter a new key only to replace it.'
                    : 'Only your account can use this key.'}
                </small>
              </label>
              <label>
                Model ID
                <input
                  name="model"
                  defaultValue={
                    saved?.model || (id === 'claude' ? 'claude-sonnet-5-5' : 'gpt-4.1-mini')
                  }
                  required
                  disabled={demo}
                  maxLength={120}
                  spellCheck={false}
                />
                <small>Choose a model available to your API account.</small>
                {id === 'openai' && <small>OpenAI responses also require available API credits. Saving a key checks model access, not your credit balance.</small>}
              </label>
            </>
          )}
          <p className="muted">
            {demo
              ? 'Demo mode uses local responses and does not accept or store API keys.'
              : personal
                ? 'Your key is checked before saving, encrypted on the server, and used only for your requests. Usage is billed to your provider account.'
                : 'No personal key is needed. You can return to Gemini at any time.'}
          </p>
          <div className="actions form-actions">
            <Button onClick={() => go('ai-settings')}>Cancel</Button>
            <Button kind="primary" icon="check" type="submit">
              {demo
                ? 'Preview provider'
                : personal
                  ? saved?.hasKey
                    ? 'Save and use provider'
                    : 'Connect and use provider'
                  : 'Use default Gemini'}
            </Button>
          </div>
          {personal && saved?.hasKey && (
            <Button kind="danger" onClick={() => setRemoving(true)}>
              Remove saved key
            </Button>
          )}
        </form>
      )}
      {removing && (
        <ConfirmDialog
          title="Remove saved API key?"
          confirmLabel="Remove key"
          dismiss={() => setRemoving(false)}
          confirm={async () => {
            if (await removeKey(provider)) go('ai-settings')
          }}
        >
          <p>
            Remove your {provider} key? If this provider is selected, Codence will switch back to
            Gemini.
          </p>
        </ConfirmDialog>
      )}
    </>
  )
}
