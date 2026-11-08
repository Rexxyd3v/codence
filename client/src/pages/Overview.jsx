import { Avatar, Button, Heading, Icon } from '../components/ui.jsx'

function activityDate(value) {
  // Demo records already have display labels; live records use ISO timestamps.
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value || '')) return { label: value || 'Date unavailable' }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return { label: 'Date unavailable' }
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
  let label
  if (date.toDateString() === today.toDateString()) label = `Today, ${time}`
  else if (date.toDateString() === yesterday.toDateString()) label = `Yesterday, ${time}`
  else label = new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', ...(date.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
  }).format(date)
  return { label, iso: date.toISOString(), full: date.toLocaleString() }
}

export default function Overview({ project, go, openFile }) {
  const total = project.tasks.length
  const done = project.tasks.filter(task => task.status === 'Done').length
  const reviews = project.tasks.filter(task => task.status === 'For review').length
  const active = project.tasks.filter(task => task.status === 'In progress').length
  const progress = total ? Math.round(done / total * 100) : 0
  const nextTasks = project.tasks.filter(task => task.status !== 'Done')
    .sort((a, b) => ['For review', 'In progress', 'To do'].indexOf(a.status) - ['For review', 'In progress', 'To do'].indexOf(b.status))
    .slice(0, 3)

  return (
    <div className="overview-page">
      <Heading
        label="Project overview"
        title={project.name}
        description={project.description || 'Your team’s code, progress, and latest updates in one place.'}
      >
        {project.canManage && (
          <Button icon="invite" onClick={() => go('invite')}>Invite teammate</Button>
        )}
        {project.canDraft && (
          <Button icon="upload" kind="primary" onClick={() => go('upload')}>Upload files</Button>
        )}
      </Heading>

      <section className="panel overview-summary" aria-labelledby="overview-progress-heading">
        <div className="overview-progress">
          <div className="overview-progress-heading">
            <h2 id="overview-progress-heading">Project progress</h2>
            <span className="overview-percentage">{progress}<span>%</span></span>
          </div>
          <progress max="100" value={progress} aria-label={`${done} of ${total} tasks complete`} />
          <p>{total ? <><strong>{done} of {total}</strong> tasks complete</> : 'Create your first task to start tracking progress.'}</p>
        </div>
        <div className="overview-stats">
          <button onClick={() => go('tasks')} className="overview-stat">
            <span className="overview-stat-label"><span className="overview-dot active" />In progress</span>
            <strong>{active}</strong>
          </button>
          <button onClick={() => go('tasks')} className="overview-stat">
            <span className="overview-stat-label"><span className="overview-dot review" />For review</span>
            <strong>{reviews}</strong>
          </button>
          <button onClick={() => go('files')} className="overview-stat">
            <span className="overview-stat-label"><Icon name="folder" />Files</span>
            <strong>{project.files.length}</strong>
          </button>
        </div>
      </section>

      <div className="overview-workspace">
        <section className="panel overview-activity" aria-labelledby="overview-activity-heading">
          <div className="overview-section-heading">
            <div><h2 id="overview-activity-heading">Recent changes</h2><p>The latest published work from your team.</p></div>
            <Button kind="compact" onClick={() => go('files')}>View files<Icon name="chevron-row" /></Button>
          </div>
          {project.activity.length === 0 ? (
            <div className="overview-empty">
              <span className="overview-empty-icon"><Icon name="history" /></span>
              <h3>No changes yet</h3>
              <p>Published file updates will appear here, along with who changed them.</p>
              {project.canDraft && <Button icon="upload" onClick={() => go('upload')}>Upload your first file</Button>}
            </div>
          ) : (
            <ul className="overview-feed">
              {project.activity.slice(0, 5).map((entry, index) => {
                const date = activityDate(entry.date)
                return (
                  <li key={entry.id || `${entry.path}-${entry.date}-${index}`}>
                    <button className="overview-change" onClick={() => openFile(entry.path, 'files')}>
                      <Avatar name={entry.author} photoURL={entry.photoURL} />
                      <span className="overview-change-copy">
                        <span className="overview-change-author"><strong>{entry.author}</strong><span>{entry.action}</span></span>
                        <span className="overview-change-file" title={entry.path}>{entry.path}</span>
                        {entry.note && <span className="overview-change-note">{entry.note}</span>}
                      </span>
                      <time dateTime={date.iso} title={date.full}>{date.label}</time>
                      <Icon name="chevron-row" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <aside className="panel overview-next" aria-labelledby="overview-next-heading">
          <div className="overview-section-heading">
            <div><h2 id="overview-next-heading">Up next</h2><p>Review work, then keep things moving.</p></div>
          </div>
          {nextTasks.length ? (
            <ul className="overview-task-list">
              {nextTasks.map(task => (
                <li key={task.id}>
                  <button className="overview-task" onClick={() => go('task-details', { task: task.id })}>
                    <span className="overview-task-meta"><span>{task.id}</span><span className={`overview-task-status ${task.status === 'For review' ? 'review' : task.status === 'In progress' ? 'active' : ''}`}>{task.status}</span></span>
                    <strong>{task.title}</strong>
                    <span className="overview-task-assignee">{task.assignee || 'Unassigned'}<Icon name="chevron-row" /></span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="overview-empty overview-tasks-empty">
              <span className="overview-empty-icon"><Icon name={total ? 'check' : 'task'} /></span>
              <h3>{total ? 'All tasks complete' : 'Plan your next step'}</h3>
              <p>{total ? 'Your team is all caught up. Add a task when you’re ready for what’s next.' : 'Break your project into tasks so everyone knows what to work on.'}</p>
            </div>
          )}
          <div className="overview-next-footer">
            {project.canManageTasks && <Button icon="plus" onClick={() => go('new-task')}>New task</Button>}
            <Button kind="compact" onClick={() => go('tasks')}>View all tasks</Button>
          </div>
        </aside>
      </div>
    </div>
  )
}
