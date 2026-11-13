import { Avatar, Badge, Button, Heading, Icon } from '../components/ui.jsx'

export function reviewStatus(draft, conflict) {
  if (draft.review?.status === 'changes-requested') return 'Changes requested'
  if (conflict) return 'Version changed'
  if (draft.review?.status === 'approved') return 'Approved'
  return draft.submissionId ? 'For review' : 'Draft'
}

export default function ReviewInbox({ project, user, view, go, resumeDraft }) {
  const userId = user.id || user.email
  const drafts = project.drafts || []
  const queue = project.canPublish ? drafts.filter(draft => draft.submissionId && draft.authorId !== userId) : []
  const mine = drafts.filter(draft => draft.authorId === userId)
  const assigned = queue.filter(draft => draft.reviewerId === userId)
  const showMine = view === 'mine' || !project.canPublish
  const showAssigned = !showMine && view === 'assigned'
  const activeView = showMine ? 'mine' : showAssigned ? 'assigned' : 'team'
  const entries = showMine ? mine : showAssigned ? assigned : queue
  const viewLabel = showMine ? 'My drafts' : showAssigned ? 'Assigned to me' : 'Team submissions'

  return (
    <>
      <Heading label="Workspace" title="Reviews" description="Review submitted code and track feedback on your drafts." />
      <div className="task-switch review-inbox-switch" role="group" aria-label="Review inbox views">
        {project.canPublish && (
          <>
            <button type="button" aria-pressed={!showMine && !showAssigned} onClick={() => go('reviews')}>
              Team submissions <span>{queue.length}</span>
            </button>
            <button type="button" aria-pressed={showAssigned} onClick={() => go('reviews', { view: 'assigned' })}>
              Assigned to me <span>{assigned.length}</span>
            </button>
          </>
        )}
        <button type="button" aria-pressed={showMine} onClick={() => go('reviews', { view: 'mine' })}>
          My drafts <span>{mine.length}</span>
        </button>
      </div>
      <section className="panel review-inbox" aria-label={viewLabel}>
        {entries.length ? (
          <ul className="review-inbox-list">
            {entries.map(draft => {
              const author = project.members.find(member => member.id === draft.authorId)
              const reviewer = project.members.find(member => member.id === draft.reviewerId)
              const task = project.tasks.find(entry => entry.id === draft.taskId)
              const latest = project.files.find(file => file.path === draft.path)?.versions[0]
              const status = reviewStatus(draft, (latest?.number ?? null) !== draft.base)
              return (
                <li key={draft.id} className="review-inbox-row">
                  <Avatar name={author?.name || 'Teammate'} photoURL={author?.photoURL} />
                  <div className="review-inbox-file">
                    <button className="review-inbox-file-link" type="button" onClick={() => resumeDraft(draft, activeView)}>
                      {draft.path.split('/').at(-1)}
                    </button>
                    <p className="file-path">{draft.path}</p>
                    <small>{author?.name || 'Teammate'} · {task ? task.title : draft.base ? `Based on v${draft.base}` : 'New file'}</small>
                    {draft.submissionId && reviewer && (
                      <small>{draft.review?.status ? 'Assigned to' : 'Waiting for'} {reviewer.id === userId ? 'you' : reviewer.name}</small>
                    )}
                    {draft.review?.note && <p className="review-inbox-note">{draft.review.note}</p>}
                  </div>
                  <div className="actions review-inbox-actions">
                    <Badge tone={status === 'Approved' ? 'review-approved' : status === 'Changes requested' ? 'review-requested' : 'neutral'}>
                      {status}
                    </Badge>
                    <Button kind="compact" icon="arrow" onClick={() => resumeDraft(draft, activeView)}>
                      {showMine ? 'Open draft' : status === 'Changes requested' ? 'View feedback' : 'Open review'}
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="review-inbox-empty">
            <Icon name="history-button" />
            <h2>{showMine ? 'No saved drafts' : showAssigned ? 'No reviews assigned to you' : 'No team submissions'}</h2>
            <p className="muted">{showMine ? 'Drafts you save or submit for review appear here.'
              : showAssigned ? 'Drafts appear here when a teammate chooses you as their reviewer.'
                : 'Submitted drafts appear here when a teammate requests a review.'}</p>
            {showMine && project.canDraft && <Button kind="compact" icon="folder-button" onClick={() => go('files')}>Browse files</Button>}
          </div>
        )}
      </section>
    </>
  )
}
