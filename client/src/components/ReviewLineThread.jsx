import { useEffect, useId, useRef, useState } from 'react'
import { Avatar, Button } from './ui.jsx'
import { resolveMember } from '../data/storage.js'

export function inlineThreads(comments = []) {
  const threads = comments.filter(comment => comment.anchor).map(comment => ({ ...comment, replies: [] }))
  const byId = new Map(threads.map(thread => [thread.id, thread]))
  for (const comment of comments) byId.get(comment.threadId)?.replies.push(comment)
  return threads
}

export function threadMatches(thread, { path, side, beforeVersion, revision }) {
  const anchor = thread.anchor
  return anchor.path === path && anchor.side === side &&
    (side === 'before' ? anchor.beforeVersion === beforeVersion : !anchor.revision || anchor.revision === revision)
}

export default function ReviewLineThread({ threads, anchor, members, onPost, onResolve, close }) {
  const fieldId = useId()
  const composer = useRef(null)
  const [replyId, setReplyId] = useState(null)
  const [text, setText] = useState('')
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState('')
  const composing = onPost && (replyId || (anchor && !threads.length))

  useEffect(() => {
    if (composing) composer.current?.focus()
  }, [composing])

  async function submit(event) {
    event.preventDefault()
    if (posting || !text.trim()) return
    setPosting(true)
    setError('')
    try {
      if (await onPost(text.trim(), replyId ? { threadId: replyId } : { anchor })) {
        setText('')
        setReplyId(null)
      } else setError('Your comment was not posted.')
    } finally {
      setPosting(false)
    }
  }

  return (
    <section className="line-thread" aria-label="Line discussion">
      {anchor && <header className="panel-heading line-thread-heading">
        <strong>{anchor.side === 'before' ? 'Before' : 'After'} · Line {anchor.line}</strong>
        <button type="button" className="text-button" onClick={close}>Close</button>
      </header>}
      {threads.map(thread => (
        <div className="line-thread-entry" key={thread.id}>
          {!anchor && <div className="line-thread-source">
            <strong>{thread.anchor.path} · {thread.anchor.side === 'before' ? `v${thread.anchor.beforeVersion}` : 'After'} · Line {thread.anchor.line}</strong>
            {thread.anchor.excerpt && <code>{thread.anchor.excerpt}</code>}
          </div>}
          {[thread, ...thread.replies].map(comment => {
            const author = resolveMember({ members }, null, comment.authorId, comment.author, comment.photoURL)
            return (
            <div className="line-thread-comment" key={comment.id}>
              <Avatar name={author.name} photoURL={author.photoURL} />
              <div className="review-comment-copy">
                <div className="review-comment-meta">
                  <strong>{author.name}</strong>
                  <time dateTime={comment.date}>{new Date(comment.date).toLocaleString()}</time>
                </div>
                <p>{comment.content}</p>
              </div>
            </div>
            )
          })}
          <div className="actions line-thread-actions">
            {thread.resolved && <span className="line-thread-resolved">Resolved</span>}
            {onPost && <button type="button" className="text-button" onClick={() => {
              setReplyId(thread.id)
              setText('')
              setError('')
            }}>Reply</button>}
            {onResolve && <Button kind="compact" onClick={() => onResolve(thread.id, !thread.resolved)}>
              {thread.resolved ? 'Reopen' : 'Resolve'}
            </Button>}
          </div>
        </div>
      ))}
      {composing && (
        <form className="line-thread-form" onSubmit={submit}>
          <label htmlFor={fieldId}>{replyId ? 'Reply to thread' : 'Comment on this line'}</label>
          <textarea ref={composer} id={fieldId} value={text} maxLength={2000} rows={2}
            onChange={event => setText(event.target.value)} disabled={posting} />
          <div className="actions">
            {replyId && <Button kind="compact" onClick={() => { setReplyId(null); setText(''); setError('') }}>Cancel reply</Button>}
            <Button kind="compact" type="submit" disabled={!text.trim()} busy={posting}>
              {replyId ? 'Post reply' : 'Post comment'}
            </Button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
        </form>
      )}
    </section>
  )
}
