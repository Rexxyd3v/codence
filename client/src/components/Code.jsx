import React, { useId, useRef, useState } from 'react'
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

export function CodeEditor({ label, path, value, onChange, rows }) {
  const id = useId()

  return (
    <div className="code-field">
      <label htmlFor={id}>{label}</label>
      <div className="code-editor-scroll">
        <Editor
          className="code-editor"
          textareaId={id}
          textareaClassName="code-input"
          preClassName="code-highlight"
          value={value}
          onValueChange={onChange}
          highlight={content => (
            <>
              <HighlightedText content={content} path={path} />
              <br />
            </>
          )}
          padding={12}
          style={{ '--editor-rows': rows }}
          ignoreTabKey
        />
      </div>
    </div>
  )
}
