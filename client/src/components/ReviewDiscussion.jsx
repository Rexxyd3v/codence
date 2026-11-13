import { useId, useState } from 'react'
import { Avatar, Button } from './ui.jsx'
import ReviewLineThread, { inlineThreads } from './ReviewLineThread.jsx'

function commentPhoto(comment, members) {
  const member = comment.authorId
    ? members.find(person => person.id === comment.authorId || person.email === comment.authorId) : null
  const legacy = !comment.authorId || !members.some(person => person.id)
    ? members.find(person => person.name === comment.author) : null
  return member?.photoURL || legacy?.photoURL || comment.photoURL
}

export default function ReviewDiscussion({ comments = [], note, canComment, onPost, title = 'Review discussion', authorId, unavailable = false,
  authorLabel = 'Author', otherLabel = 'Reviewer', commentLabel = 'Add a review comment',
  emptyText = 'No comments yet. Use this space to explain a decision, ask a question, or suggest a change.',
  placeholder = 'Ask about this change or share feedback…',
  savedText = 'Comments are saved with this change.',
  accessText = 'The change author and members with review/publish access can comment.',
  members = [],
  lineThreads = inlineThreads(comments),
  onReply,
  onResolve,
}) {
  const id = useId()
  const [content, setContent] = useState('')
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState('')
  const generalComments = comments.filter(comment => !comment.anchor && !comment.threadId)
  async function submit(event) {
    event.preventDefault()
    if (posting || !content.trim()) return
    setPosting(true)
    setError('')
    try {
      if (await onPost(content.trim())) setContent('')
      else setError('Your comment was not posted. Please try again.')
    } catch {
      setError('Your comment was not posted. Please try again.')
    } finally { setPosting(false) }
  }
  return (
    <section className="panel review-discussion" aria-labelledby={id}>
      <header className="panel-heading"><h2 id={id}>{title}</h2><span className="muted">{comments.length} {comments.length === 1 ? 'comment' : 'comments'}</span></header>
      {note && <div className="review-change-note"><strong>What changed and why</strong><p>{note}</p></div>}
      {generalComments.length ? <ol className="review-comments">
        {generalComments.map(comment => (
          <li key={comment.id}>
            <Avatar name={comment.author} photoURL={commentPhoto(comment, members)} />
            <div className="review-comment-copy">
              <div className="review-comment-meta"><strong>{comment.author}</strong><span>{comment.authorId === authorId ? authorLabel : otherLabel}</span><time dateTime={comment.date}>{new Date(comment.date).toLocaleString()}</time></div>
              <p>{comment.content}</p>
            </div>
          </li>
        ))}
      </ol> : !comments.length && <p className="review-discussion-empty">{emptyText}</p>}
      {lineThreads.length > 0 && (
        <details className="review-previous-threads">
          <summary>Line discussions · {lineThreads.length}</summary>
          <ReviewLineThread threads={lineThreads} members={members} onPost={onReply} onResolve={onResolve} />
        </details>
      )}
      {unavailable ? <p className="review-discussion-access">Review comments will be available after the workspace update.</p> : canComment ? <form className="review-comment-form" onSubmit={submit}>
        <label htmlFor={id + '-comment'}>{commentLabel}</label>
        <textarea id={id + '-comment'} value={content} onChange={event => setContent(event.target.value)} maxLength={2000} rows={3} disabled={posting} placeholder={placeholder} />
        <div className="panel-heading"><small>{savedText}</small><Button type="submit" disabled={!content.trim() || posting} busy={posting}>Post comment</Button></div>
        {error && <p className="form-error" role="alert">{error}</p>}
      </form> : <p className="review-discussion-access">{accessText}</p>}
    </section>
  )
}
