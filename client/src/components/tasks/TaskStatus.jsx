const statusIcons = {
  'To do': 'todo',
  'In progress': 'active',
  'For review': 'review',
  Done: 'done',
}

const taskIconPaths = {
  todo: 'M13 7H7v6h6z M13 17H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8l-4 4z',
  active: 'M10 3a7 7 0 1 0 7 7 M10 6v4l2.5 1.5 M14 3h3v3 M17 3l-3 3',
  review: 'M2.5 10s2.5-5 7.5-5 7.5 5 7.5 5-2.5 5-7.5 5-7.5-5-7.5-5Z M12 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  done: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z M7 10l2 2 4-4',
  person: 'M12.5 6.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z M5 16v-1a3.5 3.5 0 0 1 3.5-3.5h3A3.5 3.5 0 0 1 15 15v1',
  file: 'M11 3H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V7l-4-4Z M11 3v4h4',
  plus: 'M5 10h10 M10 5v10',
}

export function TaskIcon({ name }) {
  return (
    <svg className="task-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={taskIconPaths[name]} />
    </svg>
  )
}

export function TaskStatus({ status }) {
  const icon = statusIcons[status]
  return (
    <span className={'task-status status-' + icon}>
      <span className="task-status-icon"><TaskIcon name={icon} /></span>
      {status}
    </span>
  )
}
