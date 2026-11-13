import { activityNotificationId, draftNotificationId, taskNotificationId } from '../../../shared/notificationIds.mjs'

export function projectNotifications(project, user) {
  const member = project.members?.find(entry => user.id
    ? entry.id === user.id
    : entry.email === user.email || entry.name === user.name)
  if (!member) return []
  const items = []

  for (const draft of project.drafts || []) {
    const own = !draft.authorId || draft.authorId === user.id
    const canReview = Boolean(!own && draft.submissionId && project.canPublish &&
      (!draft.reviewerId || draft.reviewerId === user.id))
    if (!own && !canReview) continue

    const author = project.members.find(member => member.id === draft.authorId)
    const current = project.files.find(file => file.path === draft.path)
    const conflict = (current?.versions[0].number ?? null) !== draft.base
    let description = draft.submissionId ? 'Submitted for review' : 'Continue your saved draft'
    if (canReview) description = (author?.name || 'A teammate') + ' submitted a draft'
    if (canReview && draft.reviewerId) description = (author?.name || 'A teammate') + ' assigned you a review'
    if (conflict)
      description = 'The published file changed. Review this draft against the latest version.'
    if (own && draft.review?.status === 'approved') description = 'Your draft was approved.'
    if (own && draft.review?.status === 'changes-requested') description = draft.review.note

    items.push({
      id: draftNotificationId(draft, project),
      category: canReview ? 'reviews' : 'drafts',
      label: own && draft.review?.status === 'changes-requested' ? 'Changes requested'
        : own && draft.review?.status === 'approved' ? 'Approved'
          : conflict ? 'Resolve conflict' : canReview ? 'To review' : 'My draft',
      title: draft.path.split('/').at(-1),
      description,
      detail: draft.path,
      icon: canReview ? 'history' : 'file-button',
      draft,
    })
  }

  for (const task of project.tasks) {
    const own = user.id ? task.assigneeId === user.id : task.assignee === user.name
    const review = task.status === 'For review'
    if (!review && (!own || task.status === 'Done')) continue

    items.push({
      id: taskNotificationId(task),
      category: review ? 'reviews' : 'updates',
      label: review ? 'Task for review' : 'Assigned to you',
      title: task.title,
      description: review ? 'Open this task to review its progress.' : task.status,
      detail: task.id,
      icon: 'task-button',
      taskId: task.id,
    })
  }

  for (const entry of project.activity) {
    items.push({
      id: activityNotificationId(entry),
      category: 'updates',
      label: 'Project update',
      title: entry.path.split('/').at(-1),
      description: entry.author + ' ' + entry.action,
      detail: entry.note || entry.path,
      date: entry.date,
      author: entry.author,
      photoURL: entry.photoURL,
      path: entry.path,
    })
  }

  const allowed = project.notifications?.allowedIds
  return Array.isArray(allowed) ? items.filter(item => allowed.includes(item.id)) : items
}
