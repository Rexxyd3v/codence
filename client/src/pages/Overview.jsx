import React from 'react'
import { Avatar, Badge, Button, Heading, Icon } from '../components/ui.jsx'

export default function Overview({ project, go, openFile, resumeDraft }) {
  const done = project.tasks.filter(task => task.status === 'Done').length
  const reviews = project.tasks.filter(task => task.status === 'For review')
  const nextTask = reviews[0]
  const nextFile = nextTask && project.files.find(file => file.versions[0].taskId === nextTask.id)
  const drafts = project.drafts || []

  function reviewNext() {
    if (nextFile && nextFile.versions.length > 1) openFile(nextFile.path, 'review')
    else go('tasks')
  }

  const mobileActivity = project.activity.find(entry => entry.path !== nextFile?.path) || project.activity[0]

  return <div className="overview-page">
    <Heading label="Project overview" title={project.name} description={<>
      <span className="desktop-copy">A shared workspace for your group’s code and tasks.</span>
      <span className="mobile-copy">See what changed and what needs review.</span>
    </>}>
      {project.canManage && <Button icon="invite" onClick={() => go('invite')}>Invite teammate</Button>}
      {project.canEdit && <Button icon="upload" kind="primary" onClick={() => go('upload')}>Upload files</Button>}
    </Heading>
    <section className="panel signal-panel" aria-label="Project progress">
      <div>
        <p className="eyebrow">01 / Project signal</p>
        <h2>{done} of {project.tasks.length} tasks done</h2>
        <p className="signal-caption">{reviews.length} {reviews.length === 1 ? 'update' : 'updates'} ready to review</p>
        <div className="segments" aria-hidden="true">
          {Array.from({ length: Math.min(project.tasks.length || 8, 8) }, (_, index) => (
            <span key={index} className={index < Math.round((done / (project.tasks.length || 1)) * Math.min(project.tasks.length || 8, 8)) ? 'filled' : ''} />
          ))}
        </div>
      </div>
      <div className="signal-art">
        <img className="signal-dark" src="/assets/signal.svg" alt="" />
        <img className="signal-light" src="/assets/signal-light.svg" alt="" />
      </div>
    </section>
    <div className="overview-columns">
      <section className="panel activity-panel desktop-copy">
        <div className="panel-heading"><h2>Recent changes</h2><Button icon="arrow-muted" kind="compact" onClick={() => go('files')}>View files</Button></div>
        {project.activity.length === 0 && <p className="muted">New file versions will appear here.</p>}
        {project.activity.slice(0, 5).map((entry, index) => <button className="activity-row" key={index} onClick={() => openFile(entry.path, 'files')}>
          <Avatar name={entry.author} />
          <span><strong>{entry.author} {entry.action}</strong><small>{entry.path.split('/').at(-1)}{entry.note ? ` · ${entry.note}` : ''}</small></span>
          <span className="activity-date">{entry.date}</span><Icon name="chevron-row" />
        </button>)}
      </section>
      <section className="panel mobile-copy mobile-activity">
        <h2>Recent changes</h2>
        {mobileActivity ? <button className="activity-row" onClick={() => openFile(mobileActivity.path)}>
          <Avatar name={mobileActivity.author} />
          <span><strong>{mobileActivity.author.split(' ')[0]} {mobileActivity.action.split(' ')[0]} {mobileActivity.path.split('/').at(-1)}</strong>
            <small>{mobileActivity.date}{mobileActivity.note ? ` · ${mobileActivity.note}` : ''}</small></span>
        </button> : <p className="muted">New file versions will appear here.</p>}
      </section>
      <section className="panel next-panel">
        <h2>Next up</h2>
        {nextTask ? <div className="next-review">
          <Badge>For review</Badge>
          <h3>{nextTask.title}</h3>
          <p className="muted">{nextFile ? `${nextTask.assignee.split(' ')[0]}’s update to ${nextFile.name} is ready.` : 'This task is ready for a teammate to review.'}</p>
          <Button kind="primary" icon="arrow" onClick={reviewNext}>Review update</Button>
        </div> : <p className="muted">No updates are waiting for review.</p>}
        {drafts.map(draft => <button className="draft-link desktop-copy" key={draft.id} onClick={() => resumeDraft(draft)}>
          <Icon name="warning" /><span><strong>{drafts.length === 1 ? '1 draft needs attention' : 'Draft needs attention'}</strong><small>Continue working on {draft.path.split('/').at(-1)}.</small></span>
        </button>)}
        <Button icon="task-button" kind="compact" onClick={() => go('tasks')}>Open task board</Button>
      </section>
    </div>
    {drafts.length > 0 && <details className="mobile-copy mobile-drafts">
      <summary>Saved drafts</summary>
      {drafts.map(draft => <button className="draft-link" key={draft.id} onClick={() => resumeDraft(draft)}>
        <Icon name="warning" />{draft.path.split('/').at(-1)}
      </button>)}
    </details>}
  </div>
}
