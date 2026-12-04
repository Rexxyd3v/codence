import React, { useEffect, useId, useRef, useState } from 'react'
import Editor from 'react-simple-code-editor'
import { Prism, useTokenize } from 'prism-react-renderer'
import { reviewLineId } from '../data/codeDiff.js'
import ReviewLineThread, { threadMatches } from './ReviewLineThread.jsx'

const languages = {
  c: 'c',
  h: 'c',
  cc: 'cpp',
  cpp: 'cpp',
  cxx: 'cpp',
  hh: 'cpp',
  hpp: 'cpp',
  hxx: 'cpp',
  ino: 'cpp',
  pde: 'cpp',
  m: 'objectivec',
  mm: 'objectivec',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  coffee: 'coffeescript',
  jsx: 'jsx',
  ts: 'typescript',
  tsx: 'tsx',
  json: 'json',
  graphql: 'graphql',
  gql: 'graphql',
  html: 'markup',
  xml: 'markup',
  svg: 'markup',
  css: 'css',
  py: 'python',
  go: 'go',
  rs: 'rust',
  swift: 'swift',
  kt: 'kotlin',
  sql: 'sql',
  yaml: 'yaml',
  yml: 'yaml',
  md: 'markdown',
}

function useCodeLines(content, path) {
  const extension = path?.match(/\.([^./]+)$/)?.[1].toLowerCase()
  const language = Object.hasOwn(languages, extension) ? languages[extension] : 'plain'
  return useTokenize({ prism: Prism, code: content, grammar: Prism.languages[language], language })
}

function CodeTokens({ line }) {
  return line.map((token, index) => {
    if (token.empty) return null
    if (token.types.length === 1 && token.types[0] === 'plain') return token.content
    return (
      <span key={index} className={`token ${token.types.join(' ')}`}>
        {token.content}
      </span>
    )
  })
}

function HighlightedText({ content, path }) {
  const lines = useCodeLines(content, path)
  return lines.map((line, index) => (
    <React.Fragment key={index}>
      {index > 0 && '\n'}
      <CodeTokens line={line} />
    </React.Fragment>
  ))
}

function getDiffTones(changes, side) {
  if (!changes) return []
  const visible = changes.filter(change => (side === 'before' ? !change.added : !change.removed))
  return visible.flatMap(change => {
    const tone = change.added ? 'added' : change.removed ? 'removed' : ''
    return Array(change.count).fill(tone)
  })
}

export function CodeBlock({ content, path, changes, side, firstLine = 1, label, reviewLines = false, selection, discussion }) {
  const lines = useCodeLines(content, path)
  const tones = getDiffTones(changes, side)
  const [openLine, setOpenLine] = useState(null)
  const trigger = useRef(null)
  const threadsByLine = new Map()
  for (const thread of discussion?.threads || []) {
    if (!threadMatches(thread, { ...discussion, path, side })) continue
    const line = thread.anchor.line
    threadsByLine.set(line, [...(threadsByLine.get(line) || []), thread])
  }
  return (
    <div className="code-block" role="region" aria-label={label} tabIndex={0}>
      {lines.map((line, index) => {
        const lineNumber = index + firstLine
        const tone = tones[index]
        const selected = selection && lineNumber >= selection.startLine && lineNumber <= selection.endLine
        const threads = threadsByLine.get(lineNumber) || []
        const canOpen = threads.length > 0 || Boolean(discussion?.onPost && content)
        return (
          <React.Fragment key={lineNumber}>
            <div
              className={`code-line ${tone || ''}${selected ? ' selected-code-line' : ''}${threads.length || openLine === lineNumber ? ' has-line-discussion' : ''}`}
              data-line={lineNumber}
              id={reviewLines ? reviewLineId(side, lineNumber) : undefined}
              tabIndex={reviewLines ? -1 : undefined}
            >
              {canOpen ? (
                <button type="button" className="line-number line-comment-trigger" aria-expanded={openLine === lineNumber}
                  aria-label={threads.length ? `Open discussion for ${side} line ${lineNumber}` : `Comment on ${side} line ${lineNumber}`}
                  onClick={event => {
                    trigger.current = event.currentTarget
                    setOpenLine(openLine === lineNumber ? null : lineNumber)
                  }}>
                  {lineNumber}{threads.length > 0 && <span className="line-thread-dot" aria-hidden="true" />}
                </button>
              ) : <span className="line-number">{lineNumber}</span>}
              <span className="diff-mark">
                {tone === 'added' ? '+' : tone === 'removed' ? '−' : ''}
              </span>
              <code>
                <CodeTokens line={line} />
              </code>
            </div>
            {openLine === lineNumber && canOpen && (
              <ReviewLineThread threads={threads} members={discussion.members} onPost={discussion.onPost}
                onResolve={discussion.onResolve}
                anchor={{ side, line: lineNumber, beforeVersion: discussion.beforeVersion, revision: discussion.revision }}
                close={() => { setOpenLine(null); trigger.current?.focus() }} />
            )}
          </React.Fragment>
        )
      })}
    </div>
  )
}

export function CodeEditor({ label, path, value, onChange, rows, onComplete }) {
  const id = useId()
  const scrollRef = useRef(null)
  const timerRef = useRef(0)
  const abortRef = useRef(null)
  const [thinking, setThinking] = useState(false)
  const [suggestion, setSuggestion] = useState(null)

  const active = Boolean(onComplete)

  function cancelPending() {
    window.clearTimeout(timerRef.current)
    abortRef.current?.abort()
    abortRef.current = null
    setThinking(false)
  }

  useEffect(() => () => {
    window.clearTimeout(timerRef.current)
    abortRef.current?.abort()
  }, [])

  function scheduleCompletion(nextValue, cursor, delayMs = 650) {
    cancelPending()
    setSuggestion(null)
    if (!active || cursor == null || !path) return
    const prefix = nextValue.slice(0, cursor)
    const suffix = nextValue.slice(cursor)
    // Only suggest at end-of-line or before closing/whitespace to avoid fighting mid-word typing.
    if (prefix.trim().length < 4 || (suffix.length > 0 && !/^[\s)\]}'"`,;]/.test(suffix))) return

    timerRef.current = window.setTimeout(async () => {
      const controller = new AbortController()
      abortRef.current = controller
      setThinking(true)
      try {
        const raw = await onComplete(
          { path, prefix: prefix.slice(-6000), suffix: suffix.slice(0, 2000) },
          controller.signal
        )
        if (controller.signal.aborted || !raw) return
        // Avoid duplicating leading whitespace already typed on the current line.
        const currentLinePrefix = prefix.split(/\r?\n/).pop() || ''
        let text = raw
        if (/^[ \t]+$/.test(currentLinePrefix) && text.startsWith(currentLinePrefix)) {
          text = text.slice(currentLinePrefix.length)
        }
        if (text.trim()) setSuggestion({ text, offset: cursor })
      } catch {
        // Ignore aborted or transient autocomplete failures so typing stays uninterrupted.
      } finally {
        if (!controller.signal.aborted) setThinking(false)
      }
    }, delayMs)
  }

  function handleChange(nextValue) {
    const textarea = document.getElementById(id)
    const cursor = textarea ? textarea.selectionStart : nextValue.length
    onChange(nextValue)
    scheduleCompletion(nextValue, cursor)
  }

  function handleKeyDown(event) {
    if (active && event.ctrlKey && event.code === 'Space') {
      event.preventDefault()
      const textarea = event.currentTarget
      scheduleCompletion(value, textarea.selectionStart, 0)
      return
    }
    if (!suggestion) {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
        cancelPending()
      }
      return
    }
    if (event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault()
      const { text, offset } = suggestion
      const nextValue = value.slice(0, offset) + text + value.slice(offset)
      cancelPending()
      setSuggestion(null)
      onChange(nextValue)
      const nextCursor = offset + text.length
      window.requestAnimationFrame(() => {
        const textarea = document.getElementById(id)
        if (textarea) {
          textarea.focus()
          textarea.setSelectionRange(nextCursor, nextCursor)
        }
      })
    } else if (event.key === 'Escape') {
      event.preventDefault()
      cancelPending()
      setSuggestion(null)
    }
  }

  const extraLines = suggestion ? Math.max(0, suggestion.text.split(/\r?\n/).length - 1) : 0

  return (
    <div className="code-field">
      <div className="code-field-header">
        <label htmlFor={id}>{label}</label>
        {onComplete && (suggestion || thinking) && (
          <div className="code-autocomplete-bar">
            <span className="code-autocomplete-hint" aria-live="polite">
              {suggestion ? 'Tab to accept · Esc to dismiss' : 'AI thinking…'}
            </span>
          </div>
        )}
      </div>
      <div className="code-editor-scroll" ref={scrollRef}>
        <Editor
          className="code-editor"
          textareaId={id}
          textareaClassName="code-input"
          preClassName="code-highlight"
          value={value}
          onValueChange={handleChange}
          onKeyDown={handleKeyDown}
          onClick={() => { if (suggestion) setSuggestion(null) }}
          highlight={content => (
            <>
              {suggestion && suggestion.offset <= content.length ? (
                <>
                  <HighlightedText content={content.slice(0, suggestion.offset)} path={path} />
                  <span className="code-ghost-text" aria-hidden="true">{suggestion.text}</span>
                  <HighlightedText content={content.slice(suggestion.offset)} path={path} />
                </>
              ) : (
                <HighlightedText content={content} path={path} />
              )}
              <br />
            </>
          )}
          padding={12}
          style={{
            '--editor-rows': rows,
            ...(extraLines ? { paddingBottom: `calc(12px + ${extraLines * 1.6}em)` } : {}),
          }}
          ignoreTabKey
        />
      </div>
    </div>
  )
}
