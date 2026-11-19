export function draftNotificationId(draft, project) {
  const current = project.files.find(file => file.path === draft.path)
  const parts = ['draft', draft.id, draft.submissionId || '', draft.base, current?.versions[0]?.number ?? null]
  if (draft.review?.status) parts.push(draft.review.status, draft.review.date)
  if (draft.submissionId && draft.reviewerId) parts.push(draft.reviewerId)
  return JSON.stringify(parts)
}

export function taskNotificationId(task) {
  return JSON.stringify(['task', task.id, task.status, task.title, task.assigneeId || task.assignee])
}

export function activityNotificationId(entry) {
  return JSON.stringify(['activity', entry.path, entry.date, entry.action, entry.author])
}

export const notificationAuditActions = new Set([
  'invites.accept',
  'tasks.comment',
  'tasks.create',
  'tasks.update',
  'tasks.delete',
  'tasks.linkFiles',
  'reviews.comment',
  'reviews.resolve',
  'reviews.reopen',
  'files.delete',
  'folders.delete',
  'members.access',
  'members.remove',
])

export function notificationCandidates(project) {
  return [
    ...(project.drafts || []).map(draft => ({ id: draftNotificationId(draft, project) })),
    ...(project.tasks || []).map(task => ({ id: taskNotificationId(task) })),
    ...(project.activity || []).map(entry => ({ id: activityNotificationId(entry), date: entry.date })),
    ...(project.auditEvents || [])
      .filter(event => notificationAuditActions.has(event.action) && event.details?.notificationId)
      .map(event => ({
        id: JSON.stringify(['event', event.details.notificationId]),
        notification: {
          action: event.action,
          target: event.target,
          actorId: event.actorId,
          actorName: event.details.actorName || '',
          photoURL: event.details.photoURL || null,
          commentId: event.details.commentId || null,
          taskTitle: event.details.taskTitle || '',
          targetName: event.details.targetName || '',
          count: event.details.files || 0,
          recipientIds: event.details.recipientIds || null,
        },
      })),
  ]
}
