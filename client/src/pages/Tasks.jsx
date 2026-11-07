import { useState } from 'react'
import { Avatar, Badge, Button, Heading, Icon } from '../components/ui.jsx'
import { statuses } from '../data/demo.js'

export function Tasks({ project, user, go, openTask }) {
  const [mine, setMine] = useState(false)
  const visibleTasks = mine
    ? project.tasks.filter(task =>
        user.id ? task.assigneeId === user.id : task.assignee === user.name
      )
    : project.tasks
  const done = project.tasks.filter(task => task.status === 'Done').length

  return (
    <div className="tasks-page">
      <Heading
        label={
          <>
            <span className="desktop-copy">Team progress</span>
            <span className="mobile-copy">{project.name}</span>
          </>
        }
        title="Tasks"
        description={
          <>
            <span className="desktop-copy">
              See what the team is working on and which files moved each task forward.
            </span>
            <span className="mobile-copy">Check which tasks are ready for review.</span>
          </>
        }
      >
        {project.canManageTasks && (
          <Button kind="primary" icon="plus" onClick={() => go('new-task')}>
            New task
          </Button>
        )}
      </Heading>
      <div className="task-filters">
        <div className="actions" role="group" aria-label="Filter tasks">
          <button aria-pressed={!mine} onClick={() => setMine(false)}>
            All tasks
          </button>
          <button aria-pressed={mine} onClick={() => setMine(true)}>
            Assigned to me
          </button>
        </div>
        <span>
          {done} of {project.tasks.length} tasks done
        </span>
      </div>
      <div className="task-board">
        {statuses.map((status, column) => {
          const tasks = visibleTasks.filter(task => task.status === status)
          return (
            <section className="task-column" key={status} aria-label={status}>
              <div className="panel-heading">
                <Badge>{status}</Badge>
                <span>{tasks.length}</span>
              </div>
              {tasks.map(task => {
                const file = project.files.find(entry => entry.versions[0].taskId === task.id)
                return (
                  <button
                    className="task-card panel"
                    key={task.id}
                    data-column={column}
                    onClick={() => openTask(task.id)}
                  >
                    <span className="eyebrow desktop-copy">{task.id}</span>
                    <span className="mobile-copy">
                      <Badge>{status}</Badge>
                    </span>
                    <strong>{task.title}</strong>
                    <span className="task-assignee desktop-copy">
                      {task.assignee && <Avatar name={task.assignee} />}
                      {task.assignee || 'Unassigned'}
                    </span>
                    {file && (
                      <span className="task-file desktop-copy">
                        <Icon name="link" />
                        {file.name} · v{file.versions[0].number}
                      </span>
                    )}
                    <small className="mobile-copy">
                      {task.assignee || 'Unassigned'}
                      {file && ` · ${file.name} v${file.versions[0].number}`}
                    </small>
                  </button>
                )
              })}
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function TaskForm({ task, project, user, go, saveTask, removeTask, openFile, demo }) {
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(false)
  const linkedFiles = task ? project.files.filter(file => file.versions[0].taskId === task.id) : []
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
    })
  }

  return (
    <>
      <Heading
        label="Task board"
        title={task ? task.title : 'New task'}
        description={task ? task.id : 'Give the team a clear next step.'}
      >
        <Button icon="back" onClick={() => go('tasks')}>
          Back to tasks
        </Button>
      </Heading>
      <form className="panel padded form-panel stack-form" onSubmit={submit}>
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
            <input
              name="description"
              defaultValue={task?.description}
              placeholder="Show a useful error when the email is missing."
              maxLength={300}
            />
          </label>
          <label>
            Assign to
            <select
              name="assignee"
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
        </fieldset>
        <label>
          Status
          <select name="status" disabled={!canUpdateStatus} defaultValue={task?.status ?? 'To do'}>
            {statuses.map(status => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </label>
        {linkedFiles.length > 0 && (
          <div>
            <h3>Linked files</h3>
            <div className="actions linked-files">
              {linkedFiles.map(file => (
                <Button
                  key={file.path}
                  icon="link"
                  kind="compact"
                  onClick={() => openFile(file.path, 'files')}
                >
                  {file.name} · v{file.versions[0].number}
                </Button>
              ))}
            </div>
          </div>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {removing && project.canDeleteTasks && (
          <div className="notice">
            <p>Delete {task.title}?</p>
            <Button kind="compact" onClick={() => setRemoving(false)}>
              Cancel
            </Button>
            <Button kind="compact" onClick={() => removeTask(task.id)}>
              Confirm deletion
            </Button>
          </div>
        )}
        <div className="actions form-actions">
          {project.canDeleteTasks && task && (
            <Button onClick={() => setRemoving(!removing)}>Delete task</Button>
          )}
          <Button onClick={() => go('tasks')}>{canUpdateStatus ? 'Cancel' : 'Close'}</Button>
          {canUpdateStatus && (
            <Button type="submit" kind="primary" icon={task ? 'check' : 'plus'}>
              {task ? 'Save task' : 'Create task'}
            </Button>
          )}
        </div>
      </form>
    </>
  )
}
