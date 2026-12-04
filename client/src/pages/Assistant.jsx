import { useEffect, useId, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { Prism, useTokenize } from 'prism-react-renderer'
import { Badge, Button, Heading, Icon, Spinner } from '../components/ui.jsx'
import { CodeBlock } from '../components/Code.jsx'
import ProviderLogo from '../components/ProviderLogo.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import { FileActionMenu } from '../components/FileActions.jsx'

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

const assistantLanguages = {
  c: 'c',
  cpp: 'cpp',
  'c++': 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  h: 'c',
  hpp: 'cpp',
  ino: 'cpp',
  arduino: 'cpp',
  pde: 'cpp',
  javascript: 'javascript',
  js: 'javascript',
  jsx: 'jsx',
  typescript: 'typescript',
  ts: 'typescript',
  tsx: 'tsx',
  json: 'json',
  html: 'markup',
  xml: 'markup',
  css: 'css',
  python: 'python',
  py: 'python',
  rust: 'rust',
  rs: 'rust',
  go: 'go',
  sql: 'sql',
  bash: 'bash',
  sh: 'bash',
  yaml: 'yaml',
  yml: 'yaml',
  markdown: 'markdown',
  md: 'markdown',
}

function AssistantCodeBlock({ code, language }) {
  const prismLanguage = assistantLanguages[language?.toLowerCase()] || language?.toLowerCase() || 'plain'
  const languageLabel = ({ cpp: 'C++', c: 'C', ino: 'Arduino', arduino: 'Arduino', js: 'JavaScript', ts: 'TypeScript', py: 'Python', rs: 'Rust', md: 'Markdown', yml: 'YAML', sh: 'Shell' })[language?.toLowerCase()] || language
  const lines = useTokenize({
    prism: Prism,
    code,
    grammar: Prism.languages[prismLanguage],
    language: prismLanguage,
  })

  return (
    <div className="assistant-code-block">
      {language && <div className="assistant-code-language">{languageLabel}</div>}
      <pre aria-label={language ? `${language} code` : 'Code'}>
        <code>{lines.map((line, lineIndex) => (
          <span className="assistant-code-line" key={lineIndex}>
            {lineIndex > 0 && '\n'}
            {line.map((token, tokenIndex) => token.empty ? null : token.types.length === 1 && token.types[0] === 'plain'
              ? token.content
              : <span key={tokenIndex} className={`token ${token.types.join(' ')}`}>{token.content}</span>)}
          </span>
        ))}</code>
      </pre>
    </div>
  )
}

function AssistantMarkdown({ children }) {
  return (
    <Markdown
      skipHtml
      disallowedElements={['img']}
      components={{
        pre({ children: codeNode }) {
          const codeElement = Array.isArray(codeNode) ? codeNode[0] : codeNode
          const className = codeElement?.props?.className || ''
          const language = className.match(/language-([^\s]+)/)?.[1] || ''
          const code = String(codeElement?.props?.children ?? '').replace(/\n$/, '')
          return <AssistantCodeBlock code={code} language={language} />
        },
      }}
    >
      {children}
    </Markdown>
  )
}

function FileContext({ files, file, selectFile, busy, selection, selectedCode, clearSelection }) {
  const [previewOpen, setPreviewOpen] = useState(false)
  const version = file?.versions[0]
  const source = selection ? selectedCode : version?.content
  const preview =
    previewOpen && source
      ? source.slice(0, 12_000).split(/\r\n|\r|\n/).slice(0, 120).join('\n')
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
            <Badge>v{selection?.version ?? version.number}</Badge>
            {selection && <Badge>{selection.startLine === selection.endLine
              ? `Line ${selection.startLine}` : `Lines ${selection.startLine}–${selection.endLine}`}</Badge>}
          </div>
          <div className="actions">
            {source && <Button
              kind="compact"
              icon="file-button"
              aria-expanded={previewOpen}
              aria-controls="assistant-file-preview"
              onClick={() => setPreviewOpen(open => !open)}
            >
              {previewOpen ? 'Hide preview' : selection ? 'Preview selected lines' : 'Preview code'}
            </Button>}
            {selection && <Button kind="compact" disabled={busy} onClick={clearSelection}>Use whole file</Button>}
            <a
              className="context-open-link"
              href={'#files?' + new URLSearchParams({ file: file.path })}
            >
              Open in Files
            </a>
          </div>
          <div id="assistant-file-preview" className="context-preview" hidden={!previewOpen}>
            {previewOpen && source && (
              <>
                <CodeBlock content={preview} path={file.path} firstLine={selection?.startLine} label={file.name + ' preview'} />
                {source.length > 12_000 || source.split(/\r\n|\r|\n/).length > 120 ? (
                  <small className="muted">Showing the first part of the {selection ? 'selection' : 'file'}.</small>
                ) : null}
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
  busy,
  drafts = [],
  chatKey,
  history,
  hasHistory,
  selectChat,
  newChat,
  removeChats,
  selection,
  selectedCode,
  selectionError,
  clearSelection,
}) {
  const context = chatKey
  const [input, setInput] = useState({ context: '', text: '' })
  const [historyOpen, setHistoryOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const historyId = useId()
  const activeChat = history.find(entry => entry.key === chatKey)
  const conversation = useRef(null)
  const composer = useRef(null)
  useEffect(() => {
    const panel = conversation.current
    if (panel) panel.scrollTop = panel.scrollHeight
  }, [context, messages.length, busy])

  const prompt = input.context === context ? input.text : ''
  const canSend = canAskAI && !selectionError && (files.length > 0 || canUpload)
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
  } else if (selection) {
    emptyTitle = 'Ask about the selected lines'
    emptyCopy = canUpload
      ? 'Explain the code, request a review, or draft a refactor.'
      : 'Ask for an explanation or review of the code.'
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
        {canAskAI && (
          <aside className="assistant-sidebar" aria-label="Chat history">
            <div className="assistant-sidebar-heading">
              <h2>Chat history</h2>
              <button type="button" className="assistant-history-toggle" aria-expanded={historyOpen}
                aria-controls={historyId} onClick={() => setHistoryOpen(open => !open)}>
                <Icon name="history" /> Chat history <Icon name="down" />
              </button>
              <Button kind="compact" icon="plus" disabled={busy || !messages.length} onClick={() => {
                newChat()
                setHistoryOpen(false)
                composer.current?.focus()
              }}>
                New chat
              </Button>
            </div>
            <div id={historyId} className={historyOpen ? 'assistant-chat-list is-open' : 'assistant-chat-list'}>
              {history.length ? (
                <ul>
                  {history.map(entry => (
                    <li key={entry.key}>
                      <button type="button" className="assistant-chat-entry" disabled={busy}
                        aria-current={entry.key === chatKey ? 'true' : undefined}
                        title={entry.title} onClick={() => {
                          selectChat(entry)
                          setHistoryOpen(false)
                        }}>
                        <span className="assistant-chat-title">{entry.title}</span>
                        <span className="assistant-chat-scope">
                          {entry.path || (entry.scope === 'project' ? 'Whole project' : 'Single file')}
                          {entry.selection && ` · L${entry.selection.startLine}–${entry.selection.endLine}`}
                        </span>
                      </button>
                      <FileActionMenu
                        label={`Chat actions for ${entry.title}`}
                        items={[{ label: 'Delete chat', danger: true, action: () => setDeleteTarget({ entry }) }]}
                      />
                    </li>
                  ))}
                </ul>
              ) : <p className="muted">Your chats will appear here.</p>}
              {hasHistory && (
                <button type="button" className="assistant-clear-history text-button"
                  onClick={() => setDeleteTarget({})}>
                  Clear chat history
                </button>
              )}
            </div>
          </aside>
        )}
        <section className="panel chat-panel">
          <header className="panel-heading">
            <div className="assistant-chat-heading">
              <span className="icon-tile">
                <ProviderLogo provider={provider} />
              </span>
              <div className="min-w-0">
                <h2 title={activeChat?.title}>{activeChat?.title || 'New conversation'}</h2>
                <small className="muted">{provider}</small>
              </div>
            </div>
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
            {!wholeProject && files.length > 0 && (
              <FileContext key={context} files={files} file={file} selectFile={selectFile} busy={busy}
                selection={selection} selectedCode={selectedCode} clearSelection={clearSelection} />
            )}
            {selectionError && <p className="ai-review-error" role="alert">{selectionError}</p>}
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
                {selection && canSend && (
                  <div className="assistant-prompts">
                    {[
                      ['Explain', 'Explain what the selected lines do.'],
                      ['Review', 'Review the selected lines for bugs and edge cases.'],
                      ...(canUpload ? [['Refactor', 'Refactor the selected lines for readability while preserving behavior.']] : []),
                    ].map(([label, text]) => (
                      <Button key={label} kind="compact" disabled={busy} onClick={() => {
                        setInput({ context, text })
                        composer.current?.focus()
                      }}>{label}</Button>
                    ))}
                  </div>
                )}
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
                      <AssistantMarkdown>{message.text}</AssistantMarkdown>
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
                ref={composer}
                aria-label="Ask a question or describe an edit"
                placeholder={
                  wholeProject || !file
                    ? 'Ask about the project or request a new file…'
                    : selection ? 'Ask about the selected lines…' : 'Ask about this file or request an edit…'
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
              {selection
                ? `Sends the selected lines to ${provider}.`
                : wholeProject
                  ? `Sends the project inventory and source excerpts or full files to ${provider} for analysis.`
                  : !file
                    ? 'No file selected. Questions use project context; new files are saved as drafts for review.'
                    : `Sends this file to ${provider}. Proposed edits are saved as drafts.`}
              {messages.some(message => message.from === 'assistant' && !message.error) &&
                ' Follow-ups include up to five recent exchanges from this chat.'}
            </small>
          </footer>
        </section>
      </div>
      {deleteTarget && (
        <ConfirmDialog
          title={deleteTarget.entry ? 'Delete chat?' : 'Clear chat history?'}
          confirmLabel={deleteTarget.entry ? 'Delete chat' : 'Clear history'}
          confirm={() => {
            if (removeChats(deleteTarget.entry) && (!deleteTarget.entry || deleteTarget.entry.key === chatKey)) {
              setHistoryOpen(false)
            }
          }}
          dismiss={() => setDeleteTarget(null)}
        >
          {deleteTarget.entry ? (
            <p>Delete <strong>{deleteTarget.entry.title}</strong> from this browser?</p>
          ) : (
            <p>Delete all conversations for this project from this browser?</p>
          )}
          <p>This action cannot be undone. Saved code drafts remain in the project.</p>
        </ConfirmDialog>
      )}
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
  autocomplete,
  setAutocomplete,
  go,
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
      <AiSettingsFeedback loading={loading || !settings} error={error} retry={retry} />
      {settings && !loading && (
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
                      {index === 0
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
            <h2>Editor autocomplete</h2>
            <button
              className="provider-row"
              type="button"
              aria-pressed={autocomplete}
              onClick={() => setAutocomplete(!autocomplete)}
            >
              <span className="icon-tile">
                <Icon name="spark-button" />
              </span>
              <span className="grow">
                <strong>AI inline autocomplete</strong>
                <small>
                  Show multi-line ghost text suggestions while editing code (Tab to accept, Esc to dismiss).
                </small>
              </span>
              <div className="actions">
                <Badge>{autocomplete ? 'On' : 'Off'}</Badge>
              </div>
            </button>
          </section>
          <section className="panel padded context-panel">
            <div className="actions">
              <Icon name="spark-button" />
              <h2>How it works</h2>
            </div>
            <p className="muted">
              Your selected provider handles project and code requests. Personal keys belong to your account and use your provider account’s credits.{' '}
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
  const ready = Boolean(settings)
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
          className="panel padded stack-form"
          onSubmit={async event => {
            event.preventDefault()
            const fields = new FormData(event.currentTarget)
            if (
              await chooseProvider(
                provider,
                personal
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
            <div className="form-grid">
              <label>
                {saved?.hasKey ? 'Replace API key' : 'API key'}
                <input
                  type="password"
                  name="apiKey"
                  value={apiKey}
                  onChange={event => setApiKey(event.target.value)}
                  autoComplete="new-password"
                  spellCheck={false}
                  required={!saved?.hasKey}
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
                  maxLength={120}
                  spellCheck={false}
                />
                <small>Choose a model available to your API account.</small>
                {id === 'openai' && <small>OpenAI responses also require available API credits. Saving a key checks model access, not your credit balance.</small>}
              </label>
            </div>
          )}
          <p className="muted">
            {personal
              ? 'Your key is checked before saving, encrypted on the server, and used only for your requests. Usage is billed to your provider account.'
              : 'No personal key is needed. You can return to Gemini at any time.'}
          </p>
          <div className="panel-heading">
            {personal && saved?.hasKey && (
              <Button kind="danger" onClick={() => setRemoving(true)}>
                Remove saved key
              </Button>
            )}
            <div className="actions form-actions ml-auto">
              <Button onClick={() => go('ai-settings')}>Cancel</Button>
              <Button kind="primary" icon="check" type="submit">
                {personal
                  ? saved?.hasKey
                    ? 'Save and use provider'
                    : 'Connect and use provider'
                  : 'Use default Gemini'}
              </Button>
            </div>
          </div>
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
