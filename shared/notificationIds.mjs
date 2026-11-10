export function draftNotificationId(draft, project) {
  const current = project.files.find(file => file.path === draft.path)
  return JSON.stringify(['draft', draft.id, draft.submissionId || '', draft.base,
    current?.versions[0]?.number ?? null])
}

export function taskNotificationId(task) {
  return JSON.stringify(['task', task.id, task.status, task.title, task.assigneeId || task.assignee])
}

export function activityNotificationId(entry) {
  return JSON.stringify(['activity', entry.path, entry.date, entry.action, entry.author])
}

export function notificationCandidates(project) {
  return [
    ...(project.drafts || []).map(draft => ({ id: draftNotificationId(draft, project) })),
    ...(project.tasks || []).map(task => ({ id: taskNotificationId(task) })),
    ...(project.activity || []).map(entry => ({ id: activityNotificationId(entry), date: entry.date })),
  ]
}
