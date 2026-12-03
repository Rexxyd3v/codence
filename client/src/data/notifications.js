import { activityNotificationId, draftNotificationId, taskNotificationId } from '../../../shared/notificationIds.mjs'

function resolveMember(project, user, id, fallbackName, fallbackPhotoURL) {
  const member = project.members?.find(entry =>
    id ? entry.id === id : fallbackName && entry.name === fallbackName
  )
  const isSelf = Boolean(user?.id && (id ? id === user.id : member?.id === user.id))
  return {
    name: (isSelf ? user.name : undefined) || member?.name || fallbackName || 'A teammate',
    photoURL: (isSelf ? user.photoURL : undefined) || member?.photoURL || fallbackPhotoURL,
  }
}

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
    const actor = resolveMember(project, user, entry.authorId, entry.author, entry.photoURL)
    items.push({
      id: activityNotificationId(entry),
      category: 'updates',
      passive: true,
      label: 'Project update',
      title: entry.path.split('/').at(-1),
      description: actor.name + ' ' + entry.action,
      detail: entry.note || entry.path,
      date: entry.date,
      author: actor.name,
      photoURL: actor.photoURL,
      path: entry.path,
    })
  }

  for (const event of project.notifications?.items || []) {
    const resolved = resolveMember(project, user, event.actorId, event.actorName, event.photoURL)
    const actor = resolved.name
    const base = {
      id: event.id,
      category: 'updates',
      label: 'Project update',
      title: '',
      description: '',
      detail: '',
      date: event.date,
      author: actor,
      photoURL: resolved.photoURL,
      icon: 'history',
    }

    if (event.action === 'invites.accept') {
      items.push({
        ...base,
        label: 'Invitation accepted',
        title: actor + ' joined the project',
        description: 'Accepted an invitation to ' + project.name,
        detail: 'View project members',
        page: 'members',
        icon: 'people',
      })
    } else if (event.action === 'tasks.comment') {
      const task = project.tasks.find(entry => entry.id === event.target)
      const comment = task?.comments?.find(entry => entry.id === event.commentId)
      items.push({
        ...base,
        label: 'Task comment',
        title: task?.title || 'Task conversation',
        description: actor + ' commented on this task',
        detail: comment?.content || 'Open the task to view the conversation.',
        taskId: task?.id,
        page: task ? undefined : 'tasks',
        icon: 'task-button',
      })
    } else if (event.action === 'tasks.create' || event.action === 'tasks.update') {
      const task = project.tasks.find(entry => entry.id === event.target)
      items.push({
        ...base,
        label: event.action === 'tasks.create' ? 'Task created' : 'Task updated',
        title: event.taskTitle || task?.title || 'Project task',
        description: actor + (event.action === 'tasks.create' ? ' created this task' : ' updated this task'),
        detail: task?.description || 'View the task board',
        taskId: task?.id,
        page: 'tasks',
        icon: 'task-button',
      })
    } else if (event.action === 'tasks.delete') {
      items.push({
        ...base,
        label: 'Task deleted',
        title: event.taskTitle || 'Project task',
        description: actor + ' deleted this task',
        detail: 'Task ' + event.target,
        page: 'tasks',
        icon: 'task-button',
      })
    } else if (event.action === 'tasks.linkFiles') {
      const task = project.tasks.find(entry => entry.id === event.target)
      items.push({
        ...base,
        label: 'Task files updated',
        title: task?.title || 'Project task',
        description: actor + ' linked files to this task',
        detail: 'View the task board',
        taskId: task?.id,
        page: 'tasks',
        icon: 'task-button',
      })
    } else if (event.action === 'reviews.comment' || event.action === 'reviews.resolve' || event.action === 'reviews.reopen') {
      const comment = event.commentId
        ? project.drafts.flatMap(draft => draft.comments || [])
          .concat(project.files.flatMap(file => file.versions.flatMap(version => version.comments || [])))
          .find(entry => entry.id === event.commentId)
        : null
      const action = event.action === 'reviews.comment'
        ? 'commented on a code review'
        : event.action === 'reviews.resolve'
          ? 'resolved a review comment'
          : 'reopened a review comment'
      items.push({
        ...base,
        category: 'reviews',
        label: event.action === 'reviews.comment' ? 'Review comment' : 'Review updated',
        title: event.target.split('/').at(-1),
        description: actor + ' ' + action,
        detail: comment?.content || event.target,
        path: event.target,
        page: 'reviews',
        icon: 'history',
      })
    } else if (event.action === 'files.delete' || event.action === 'folders.delete') {
      const folder = event.action === 'folders.delete'
      items.push({
        ...base,
        label: folder ? 'Folder deleted' : 'File deleted',
        title: event.target.split('/').at(-1),
        description: actor + (folder ? ' deleted a folder' : ' deleted a file'),
        detail: folder ? event.target + ' · ' + event.count + ' files' : event.target,
        page: 'files',
        icon: folder ? 'folder-button' : 'file-button',
      })
    } else if (event.action === 'members.access' || event.action === 'members.remove') {
      const removed = event.action === 'members.remove'
      items.push({
        ...base,
        label: removed ? 'Member removed' : 'Access updated',
        title: event.targetName || 'Project member',
        description: actor + (removed ? ' removed this member from the project' : ' updated this member’s access'),
        detail: 'View project members',
        page: 'members',
        icon: 'people',
      })
    }
  }

  const allowed = project.notifications?.allowedIds
  return Array.isArray(allowed) ? items.filter(item => allowed.includes(item.id)) : items
}
