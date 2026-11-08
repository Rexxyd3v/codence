import { useState } from 'react'
import { Avatar, Button, Heading, Icon } from '../components/ui.jsx'
import { statuses } from '../data/demo.js'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import TaskLinkedFiles from '../components/tasks/TaskLinkedFiles.jsx'
import { linkedTaskFiles } from '../data/taskFiles.js'
import ReviewDiscussion from '../components/ReviewDiscussion.jsx'

const statusStyles = {
  'To do': 'todo',
  'In progress': 'active',
  'For review': 'review',
  Done: 'done',
}

function TaskStatus({ status }) {
  return (
    <span className={'task-status status-' + statusStyles[status]}>
      <span className="task-status-dot" aria-hidden="true" />
      {status}
    </span>
  )
}

function TaskCard({ task, project, openTask }) {
  const member = project.members.find(person =>
    task.assigneeId ? person.id === task.assigneeId : person.name === task.assignee
  )
  const assignee = member?.name || task.assignee || 'Unassigned'
  const files = linkedTaskFiles(project, task.id)

  return (
    <button className="task-card" onClick={() => openTask(task.id)}>
      <span className="task-card-meta">
        <span className="task-id">{task.id}</span>
        <TaskStatus status={task.status} />
      </span>
      <span className="task-card-copy">
        <strong>{task.title}</strong>
        {task.description && <span className="task-description">{task.description}</span>}
      </span>
      <span className="task-assignee">
        {assignee === 'Unassigned' ? (
          <span className="task-unassigned">
            <Icon name="people" />
          </span>
        ) : (
          <Avatar name={assignee} photoURL={member?.photoURL} />
        )}
        <span>{assignee}</span>
      </span>
      <span className={'task-file' + (files.length ? ' has-files' : '')}>
        <Icon name="link" />
        <span>
          {files.length === 1
            ? files[0].name
            : files.length
              ? files.length + ' linked files'
              : 'No linked files'}
        </span>
      </span>
    </button>
  )
}

function ViewIcon({ view }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      aria-hidden="true"
    >
      {view === 'board' ? (
        <>
          <rect x="2" y="3" width="6" height="14" rx="1" />
          <rect x="12" y="3" width="6" height="9" rx="1" />
        </>
      ) : (
        <>
          <path d="M7 5h11M7 10h11M7 15h11" />
          <path d="M2 5h1M2 10h1M2 15h1" strokeWidth="2" strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}

export function Tasks({ project, user, go, openTask }) {
  const [mine, setMine] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [view, setView] = useState('board')
  const query = search.trim().toLowerCase()
  const visibleTasks = project.tasks.filter(task => {
    const assignedToMe = user.id ? task.assigneeId === user.id : task.assignee === user.name
    return (
      (!mine || assignedToMe) &&
      (statusFilter === 'all' || task.status === statusFilter) &&
      [task.id, task.title, task.description, task.assignee].some(value =>
        value?.toLowerCase().includes(query)
      )
    )
  })
  const done = project.tasks.filter(task => task.status === 'Done').length
  const progress = project.tasks.length ? Math.round((done / project.tasks.length) * 100) : 0
  const filtered = mine || query || statusFilter !== 'all'

  function clearFilters() {
    setMine(false)
    setSearch('')
    setStatusFilter('all')
  }

  return (
    <div className="tasks-page">
      <Heading
        label={project.name}
        title="Tasks"
        description="A clear view of what’s next, in progress, and ready for review."
      >
        {project.canManageTasks && project.tasks.length > 0 && (
          <Button kind="primary" icon="plus" onClick={() => go('new-task')}>
            New task
          </Button>
        )}
      </Heading>
      <section className="task-progress panel" aria-labelledby="task-progress-heading">
        <div>
          <h2 id="task-progress-heading">Project progress</h2>
          <p>
            {done} of {project.tasks.length} tasks completed
          </p>
        </div>
        <div className="task-progress-meter">
          <span>
            {progress}%<small>complete</small>
          </span>
          <progress max="100" value={progress} aria-label="Project task completion" />
        </div>
      </section>
      <div className="task-toolbar">
        <div className="task-toolbar-top">
          <div className="task-switch" role="group" aria-label="Task assignment filter">
            <button aria-pressed={!mine} onClick={() => setMine(false)}>
              All tasks <span>{project.tasks.length}</span>
            </button>
            <button aria-pressed={mine} onClick={() => setMine(true)}>
              Assigned to me
            </button>
          </div>
          <div className="task-switch task-view-switch" role="group" aria-label="Task view">
            {['board', 'list'].map(option => (
              <button
                key={option}
                aria-pressed={view === option}
                title={option === 'board' ? 'Board view' : 'List view'}
                onClick={() => setView(option)}
              >
                <ViewIcon view={option} />
                <span className="task-view-label">{option === 'board' ? 'Board' : 'List'}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="task-toolbar-bottom">
          <label className="task-search">
            <svg
              width="17"
              height="17"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d="m13 13 4 4" />
            </svg>
            <span className="sr-only">Search tasks</span>
            <input
              type="search"
              placeholder="Search tasks, people, or IDs…"
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
          </label>
          <label className="task-status-filter">
            <span className="sr-only">Filter by status</span>
            <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
              <option value="all">All statuses</option>
              {statuses.map(status => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </label>
          <span className="task-results" role="status">
            {filtered ? `${visibleTasks.length} of ${project.tasks.length}` : project.tasks.length}{' '}
            {project.tasks.length === 1 ? 'task' : 'tasks'}
          </span>
          {filtered && (
            <button className="text-button" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      </div>
      {!visibleTasks.length ? (
        <section className="task-empty panel">
          <span className="task-empty-icon">
            <Icon name="task" />
          </span>
          <h2>
            {project.tasks.length ? 'No tasks match your filters' : 'A fresh start for your team'}
          </h2>
          <p>
            {project.tasks.length
              ? 'Try another search or clear the filters to see all tasks.'
              : project.canManageTasks
                ? 'Create a task, assign a teammate, and keep the next step clear.'
                : 'Tasks will appear here when your team adds them.'}
          </p>
          {project.tasks.length ? (
            <Button onClick={clearFilters}>Clear filters</Button>
          ) : (
            project.canManageTasks && (
              <Button kind="primary" icon="plus" onClick={() => go('new-task')}>
                Create first task
              </Button>
            )
          )}
        </section>
      ) : view === 'list' ? (
        <div className="task-list panel" aria-label="Task list">
          {visibleTasks.map(task => (
            <TaskCard key={task.id} task={task} project={project} openTask={openTask} />
          ))}
        </div>
      ) : (
        <div className="task-board">
          {statuses
            .filter(status => statusFilter === 'all' || status === statusFilter)
            .map(status => {
              const tasks = visibleTasks.filter(task => task.status === status)
              return (
                <section className={'task-column task-column-' + statusStyles[status]} key={status} aria-label={status}>
                  <div className="task-column-heading">
                    <h2>
                      <TaskStatus status={status} />
                    </h2>
                    <span className="task-column-count">{tasks.length}</span>
                  </div>
                  <div className="task-column-cards">
                    {tasks.length ? (
                      tasks.map(task => (
                        <TaskCard key={task.id} task={task} project={project} openTask={openTask} />
                      ))
                    ) : (
                      <div className="task-column-empty">
                        <span className={'task-empty-marker status-' + statusStyles[status]} aria-hidden="true">
                          <span className="task-status-dot" />
                        </span>
                        <strong>{status === 'Done' ? 'No completed tasks' : status === 'In progress' ? 'Nothing in progress' : status === 'For review' ? 'Nothing to review' : 'No tasks to do'}</strong>
                        <span>{status === 'Done' ? 'Finished work will appear here.' : status === 'To do' ? 'Your team’s next steps will appear here.' : `Move a task to ${status.toLowerCase()} to see it here.`}</span>
                      </div>
                    )}
                  </div>
                </section>
              )
            })}
        </div>
      )}
    </div>
  )
}

export function TaskForm({
  task,
  project,
  user,
  go,
  saveTask,
  removeTask,
  openFile,
  demo,
  reviewUpload,
  linkFiles,
  postComment,
}) {
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(false)
  const [attachments, setAttachments] = useState({ paths: [], upload: null })
  const [readingAttachment, setReadingAttachment] = useState(false)
  const canManage = project.canManageTasks
  const canUpdateStatus = canManage || (project.canUpdateAssigned && task?.assigneeId === user.id)

  function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    if (!canUpdateStatus) return
    if (!canManage) return saveTask({ id: task.id, status: fields.get('status') })
    const title = fields.get('title').trim()
    if (!title) {
      setError('Enter a task name.')
      return
    }
    const assignee = fields.get('assignee')
    saveTask({
      ...task,
      title,
      description: fields.get('description').trim(),
      status: fields.get('status'),
      ...(demo ? { assignee } : { assigneeId: assignee }),
      ...(!task ? { linkedPaths: attachments.paths, upload: attachments.upload } : {}),
    })
  }

  return (
    <div className="task-details-page">
      <Heading
        label="Task board"
        title={task ? task.title : 'New task'}
        description={task ? task.id : 'Give the team a clear next step.'}
      >
        <Button icon="back" onClick={() => go('tasks')}>
          Back to tasks
        </Button>
      </Heading>
      <div className="task-detail-layout">
        <form className="panel padded stack-form task-detail-form" onSubmit={submit}>
          <div className="task-detail-heading">
            <h2>Task details</h2>
            <TaskStatus status={task?.status || 'To do'} />
          </div>
          {!canManage && (
            <p className="muted task-access-note">
              {canUpdateStatus
                ? 'You can update the status of your assigned task.'
                : 'You have view-only access to this task.'}
            </p>
          )}
          <fieldset disabled={!canManage} className="stack-form">
            <label>
              Task name
              <input
                name="title"
                defaultValue={task?.title}
                placeholder="Fix login validation"
                required
                maxLength={100}
              />
            </label>
            <label>
              Description
              <textarea
                name="description"
                defaultValue={task?.description}
                placeholder="What needs to be done? Add a little context for your team."
                maxLength={300}
                rows={4}
              />
            </label>
          </fieldset>
          <div className="task-form-row">
            <label>
              Assign to
              <select
                name="assignee"
                disabled={!canManage}
                defaultValue={demo ? (task?.assignee ?? user.name) : (task?.assigneeId ?? user.id)}
              >
                <option value="">Unassigned</option>
                {project.members.map(member => (
                  <option key={member.id || member.email} value={demo ? member.name : member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select
                name="status"
                disabled={!canUpdateStatus}
                defaultValue={task?.status ?? 'To do'}
              >
                {statuses.map(status => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </label>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="task-detail-actions">
            {project.canDeleteTasks && task && (
              <button
                className="text-button task-delete"
                type="button"
                onClick={() => setRemoving(true)}
              >
                Delete task
              </button>
            )}
            <div className="actions form-actions">
              <Button onClick={() => go('tasks')}>{canUpdateStatus ? 'Cancel' : 'Close'}</Button>
              {canUpdateStatus && (
                <Button
                  type="submit"
                  kind="primary"
                  icon={task ? 'check' : 'plus'}
                  disabled={readingAttachment}
                >
                  {task ? 'Save task' : 'Create task'}
                </Button>
              )}
            </div>
          </div>
        </form>
        <div className="task-detail-aside">
        {task && <ReviewDiscussion
          members={project.members}
          title="Task discussion" comments={task.comments}
          unavailable={project.taskCommentsReady === false}
          authorId={demo ? project.members.find(member => member.name === task.assignee)?.email : task.assigneeId}
          authorLabel="Assignee" otherLabel="Member" commentLabel="Add a task comment"
          placeholder="Share what you changed, ask a question, or leave feedback…"
          emptyText="Explain your changes or ask for feedback here. You can comment even without a linked file."
          savedText="Comments are saved with this task."
          accessText="The assigned member and members with task management or review access can comment."
          canComment={canManage || project.canPublish || (project.canUpdateAssigned && (demo ? task.assignee === user.name : task.assigneeId === user.id))}
          onPost={content => postComment(task.id, content)}
        />}
        <TaskLinkedFiles
          task={task}
          project={project}
          openFile={openFile}
          reviewUpload={reviewUpload}
          demo={demo}
          canLink={canManage || (project.canUpdateAssigned && task?.assigneeId === user.id)}
          linkFiles={linkFiles}
          attachments={!task ? attachments : undefined}
          onAttachmentsChange={!task ? setAttachments : undefined}
          onReadingChange={setReadingAttachment}
        />
        </div>
      </div>
      {removing && project.canDeleteTasks && task && (
        <ConfirmDialog
          title="Delete task?"
          confirmLabel="Delete task"
          confirm={() => removeTask(task.id)}
          dismiss={() => setRemoving(false)}
        >
          <p>
            Delete <strong>{task.title}</strong>? Linked files will stay in the project.
          </p>
        </ConfirmDialog>
      )}
    </div>
  )
}
