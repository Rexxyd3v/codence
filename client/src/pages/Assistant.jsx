import React, { useState } from 'react'
import { Badge, Button, Heading, Icon } from '../components/ui.jsx'
import { HighlightedText } from '../components/Code.jsx'
import { TaskSelect } from './Upload.jsx'

const examples = [
  { prompt: 'What changed in version 4?', description: 'Get an explanation of the latest update.', icon: 'history-chat' },
  { prompt: 'Make the email error message clearer', description: 'Draft an edit for you to review.', icon: 'code-chat' },
]

export function AskAI({ file, go, messages, send, provider, demo, busy, drafts = [] }) {
  const [prompt, setPrompt] = useState('')
  const version = file?.versions[0]

  function submit(event) {
    event.preventDefault()
    if (!prompt.trim()) return
    send(prompt.trim())
    setPrompt('')
  }

  return <>
    <Heading label="Project assistant" title="Ask AI" description="Ask about your code or request a change to the selected file.">
      <Button icon="back" onClick={() => go('files')}>Back to files</Button>
    </Heading>
    <div className="chat-layout">
      <section className="panel chat-panel">
        <header className="panel-heading"><div className="actions"><span className="icon-tile"><Icon name="spark-chat" /></span><h2>AI assistant</h2></div><Badge>{provider}</Badge></header>
        <div className={messages.length ? 'conversation has-messages' : 'conversation'} aria-live="polite">
          {messages.length === 0 ? <div className="chat-starters">
            <h2>What would you like to do?</h2>
            <p className="muted">{file ? 'Try one of these prompts or write your own below.' : 'Upload a project file to start a conversation.'}</p>
            {file && demo && examples.map(example => <button className="starter" key={example.prompt} onClick={() => send(example.prompt)}>
              <span className="icon-tile"><Icon name={example.icon} /></span>
              <span><strong>{example.prompt}</strong><small>{example.description}</small></span>
              <Icon name="chevron-chat" />
            </button>)}
          </div> : messages.map((message, index) => <div className={`chat-message ${message.from === 'you' ? 'from-you' : ''}`} key={index}>
            <p className="eyebrow">{message.from === 'you' ? 'You' : demo ? 'Demo assistant' : 'Assistant'}</p>
            <p>{message.text}</p>
            {message.action === 'review' && <Button icon="history-button" kind="compact" onClick={() => go('review')}>View version comparison</Button>}
            {message.action === 'ai-edit' && <Button icon="spark-button" kind="compact" onClick={() => go('ai-edit')}>Review proposed edit</Button>}
            {message.draftId && drafts.some(draft => draft.id === message.draftId) && <Button icon="spark-button" kind="compact" onClick={() => go('review-upload', { draft: message.draftId })}>Review proposed edit</Button>}
          </div>)}
        </div>
        <footer className="chat-footer">
          <form className="composer" onSubmit={submit}>
            <input aria-label="Ask a question or describe an edit" placeholder="Ask a question or describe an edit..." value={prompt} onChange={event => setPrompt(event.target.value)} maxLength={1000} disabled={!file} />
            <Button kind="soft" icon="arrow-send" type="submit" disabled={busy || !file || !prompt.trim()}>{busy ? 'Working…' : 'Send'}</Button>
          </form>
          <small>{demo ? 'Demo responses.' : `Sending a request shares this file with ${provider}. Proposed edits are saved as drafts.`}</small>
        </footer>
      </section>
      <section className="panel padded context-panel">
        <h2>File in context</h2>
        {file && <div className="actions context-file"><span className="icon-tile"><Icon name="code-context" /></span><div className="grow"><strong>{file.name}</strong><p className="file-path">{file.path}</p></div><Badge>v{version.number}</Badge></div>}
        <p className="muted">{file ? 'Codence uses this file to answer your question or suggest an edit.' : 'Choose a file from your project to add context.'}</p>
        <div className="actions"><Button kind="compact" icon="file-button" onClick={() => go('files')}>{file ? 'Open file' : 'Open files'}</Button><Button kind="compact" icon="spark-button" onClick={() => go('ai-settings')}>AI settings</Button></div>
      </section>
    </div>
  </>
}

export function AIEdit({ file, suggestion, project, go, publish, provider, discard, send }) {
  const [taskId, setTaskId] = useState(file.versions[0].taskId || '')
  const [followUp, setFollowUp] = useState('')
  const latest = file.versions[0]
  const line = latest.content.split('\n').findIndex(text => text.includes(suggestion.before)) + 1

  return <>
    <Heading label="AI assistant" title="Review an AI edit" description="Check the suggestion before saving it to the shared file."><Button icon="back" onClick={() => go('files')}>Back to files</Button></Heading>
    <div className="ai-edit-layout">
      <section className="panel padded stack-form">
        <div className="panel-heading"><h2>AI assistant</h2><Badge>{provider}</Badge></div>
        <p className="eyebrow">Selected file</p><p className="file-path">{file.path}</p>
        <div className="chat-message from-you"><p className="eyebrow">You</p><p>{suggestion.prompt}</p></div>
        <div className="chat-message"><p className="eyebrow">Demo assistant</p><p>I shortened the message so the student can immediately see that an email address is required.</p></div>
        <div><Button kind="compact" icon="spark-button" onClick={() => go('ai-settings')}>AI settings</Button></div>
        <form className="composer" onSubmit={event => {
          event.preventDefault()
          if (followUp.trim()) {
            send(followUp.trim())
            go('ask-ai')
          }
        }}><input aria-label="Ask a follow-up" placeholder="Ask a follow-up..." value={followUp} onChange={event => setFollowUp(event.target.value)} maxLength={1000} /><Button kind="soft" icon="arrow-send" type="submit" disabled={!followUp.trim()}>Send</Button></form>
      </section>
      <section className="panel padded stack-form">
        <div className="panel-heading"><h2>Proposed changes</h2><Badge>Draft</Badge></div>
        <p className="muted">{file.name} · Based on v{latest.number}</p>
        <div className="edit-preview">
          <div className="actions"><Badge tone="added">+1 line</Badge><Badge tone="removed">−1 line</Badge></div>
          <div className="code-block" role="region" aria-label="Proposed code changes" tabIndex={0}>
            <div className="code-line removed"><span className="line-number">{line}</span><span>−</span><code><HighlightedText path={file.path} content={`setError('${suggestion.before}');`} /></code></div>
            <div className="code-line added"><span className="line-number">{line}</span><span>+</span><code><HighlightedText path={file.path} content={`setError('${suggestion.after}');`} /></code></div>
          </div>
        </div>
        <TaskSelect tasks={project.tasks} value={taskId} onChange={setTaskId} />
        <div className="actions form-actions">
          <Button onClick={discard}>Discard</Button><Button kind="primary" icon="check" onClick={() => publish({
            path: file.path, base: latest.number, taskId, content: latest.content.replace(suggestion.before, suggestion.after),
          })}>Apply and publish</Button>
        </div>
      </section>
    </div>
  </>
}

export const providers = ['Google Gemini', 'Anthropic Claude', 'OpenAI']

export function AISettings({ provider, chooseProvider, go, demo }) {
  return <>
    <Heading label="Your account" title="AI settings" description="Choose which assistant Codence uses for your code requests." />
    <div className="form-with-aside">
      <section className="panel padded stack-form">
        <h2>AI provider</h2>
        {providers.map(name => <button className="provider-row" type="button" key={name} aria-pressed={provider === name} onClick={() => name === providers[0] ? chooseProvider(name) : go('provider', { name })}>
          <span className="icon-tile"><Icon name="spark-chat" /></span>
          <span className="grow"><strong>{name}</strong><small>{demo ? 'Preview this provider in demo mode.' : 'Uses the key and model set on the server.'}</small></span>
          <Badge>{provider === name ? 'Selected' : 'Choose provider'}</Badge>
        </button>)}
      </section>
      <section className="panel padded context-panel">
        <div className="actions"><Icon name="spark-button" /><h2>How it works</h2></div>
        <p className="muted">{demo ? 'The demo uses sample responses for the selected file.' : 'Codence sends the selected file and your prompt to the provider you choose.'} Suggested edits become a file version only after you review and publish them.</p>
      </section>
    </div>
  </>
}

export function ProviderForm({ provider, go, chooseProvider, demo }) {
  return <>
    <Heading label="Your account" title="Choose an AI provider" description="Select an assistant for this workspace."><Button icon="back" onClick={() => go('ai-settings')}>Back to AI settings</Button></Heading>
    <form className="panel padded form-panel stack-form" onSubmit={async event => {
      event.preventDefault()
      if (await chooseProvider(new FormData(event.currentTarget).get('provider'))) go('ai-settings')
    }}>
      <label>Provider<select name="provider" defaultValue={provider}>{providers.map(name => <option key={name}>{name}</option>)}</select></label>
      <p className="muted">{demo ? 'Demo mode uses local responses.' : 'Set the provider API key and model in server/.env.'}</p>
      <div className="actions form-actions"><Button onClick={() => go('ai-settings')}>Cancel</Button><Button kind="primary" icon="check" type="submit">Save provider</Button></div>
    </form>
  </>
}
