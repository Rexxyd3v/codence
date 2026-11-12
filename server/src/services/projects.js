import { createHash, randomUUID } from 'node:crypto'
import { fail, field } from './validation.js'
import { can, effectivePermissions, projectMember, recordAudit } from './permissions.js'
import { uploadLimits } from '../config/uploadLimits.js'
import { notificationScope } from './notifications.js'

const roles = ['Owner', 'Editor', 'Viewer']
export const statuses = ['To do', 'In progress', 'For review', 'Done']

export function memberRole(project, identity, required = 'Viewer') {
  const member = projectMember(project, identity)
  if (roles.indexOf(member.role) > roles.indexOf(required))
    fail(403, 'Your project role cannot perform this action.')
  return member.role
}

export function canViewDraft(draft, member, identity) {
  return (can(member, 'files.draft') && draft.authorId === identity.id) ||
    (can(member, 'files.publish') && Boolean(draft.submissionId))
}

export function publicProject(project, identity) {
  const member = projectMember(project, identity)
  const { invites, nextVersionByPath, auditEvents, _reviewCommentColumns, _notificationAudit, ...data } = project
  const drafts = data.drafts.filter(draft => canViewDraft(draft, member, identity))
  return {
    ...data,
    notifications: notificationScope({ ...project, drafts }, identity),
    access: effectivePermissions(member),
    members: data.members.map(({ permissions, ...entry }) =>
      member.role === 'Owner' ? { ...entry, permissions } : entry
    ),
    drafts,
    invites:
      member.role === 'Owner'
        ? invites.map(({ id, email, role, expiresAt, accepted, permissions, inviter }) => ({
            id,
            email,
            role,
            expiresAt,
            accepted,
            permissions,
            ...(inviter ? { inviter } : {}),
          }))
        : [],
  }
}

export function projectFields(body) {
  return {
    name: field(body?.name, 'Project name', 80),
    description: field(body?.description, 'Description', 300, false),
  }
}

export function createProject(body, identity) {
  return {
    id: null,
    ...projectFields(body),
    members: [{ ...identity, role: 'Owner' }],
    files: [],
    drafts: [],
    invites: [],
    tasks: [],
    taskFileLinks: [],
    activity: [],
    nextTaskNumber: 1,
    nextVersionByPath: {},
    revision: 0,
  }
}

export function filePath(value) {
  const path = field(value, 'File path', 240)
  const invalid = path.split('/').some(
    part =>
      !part ||
      part === '.' ||
      part === '..' ||
      // eslint-disable-next-line no-control-regex -- Control characters are invalid in file paths.
      /[\\:*?"<>|\u0000-\u001f]/.test(part) ||
      /[ .]$/.test(part) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part) ||
      part.toLowerCase() === '__proto__'
  )
  if (invalid) fail(400, 'Use a safe relative file path.')
  return path
}

export function codeContent(value) {
  if (
    typeof value !== 'string' ||
    value.includes('\0') ||
    Buffer.byteLength(value) > uploadLimits.fileBytes
  ) {
    fail(400, 'Use a text file up to 1 MB.')
  }
  return value
}

export function taskLink(project, value) {
  if (value && !project.tasks.some(task => task.id === value))
    fail(400, 'Choose a task in this project.')
  return value || ''
}

export function linkTaskFiles(project, taskId, paths) {
  if (!project.tasks.some(task => task.id === taskId)) fail(404, 'Task not found.')
  if (!Array.isArray(paths) || !paths.length || paths.length > uploadLimits.projectFiles)
    fail(400, 'Choose between 1 and 500 published project files.')
  const selected = [...new Set(paths.map(filePath))]
  if (
    selected.some(path => !project.files.some(file => file.path === path && file.versions.length))
  )
    fail(400, 'Choose published files from this project.')
  project.taskFileLinks ||= []
  for (const path of selected) {
    if (!project.taskFileLinks.some(link => link.taskId === taskId && link.path === path))
      project.taskFileLinks.push({ taskId, path })
  }
}

export function writeTask(project, body, id) {
  const assigneeId = field(body?.assigneeId, 'Assignee', 128, false)
  const member = project.members.find(entry => entry.id === assigneeId)
  if (assigneeId && !member) fail(400, 'Choose a member of this project.')
  if (!statuses.includes(body?.status)) fail(400, 'Choose a valid task status.')
  const task = {
    title: field(body.title, 'Task name', 100),
    description: field(body.description, 'Description', 300, false),
    status: body.status,
    assigneeId,
    assignee: member?.name || '',
  }
  if (id) {
    const index = project.tasks.findIndex(entry => entry.id === id)
    if (index < 0) fail(404, 'Task not found.')
    project.tasks[index] = { ...task, id, comments: project.tasks[index].comments || [] }
  } else {
    if (project.tasks.length >= 200) fail(409, 'This project has reached its task limit.')
    project.tasks.push({ ...task, id: 'SP-' + String(project.nextTaskNumber++).padStart(2, '0') })
  }
}

export function draftFields(project, body, identity) {
  const base = body?.base
  if (base !== null && (!Number.isSafeInteger(base) || base < 1))
    fail(400, 'Choose a valid base version.')
  return {
    id: body.id ? field(body.id, 'Draft ID', 64) : randomUUID(),
    path: filePath(body.path),
    base,
    content: codeContent(body.content),
    taskId: taskLink(project, body.taskId),
    note: field(body.note, 'Version note', 300, false),
    authorId: identity.id,
  }
}

export function saveDraft(project, draft) {
  const index = project.drafts.findIndex(entry => entry.id === draft.id)
  if (index < 0) {
    if (project.drafts.length >= uploadLimits.projectDrafts)
      fail(409, 'This project has reached its 250-draft limit.')
    project.drafts.push(draft)
  } else {
    if (project.drafts[index].authorId !== draft.authorId) fail(404, 'Draft not found.')
    project.drafts[index] = { ...draft, comments: project.drafts[index].comments || [] }
  }
}

export function publishVersion(
  project,
  draft,
  identity,
  actor = identity,
  action = 'files.publish'
) {
  const pathKey = draft.path.toLowerCase()
  const file = project.files.find(entry => entry.path.toLowerCase() === pathKey)
  const receipt = file?.versions.find(
    version => version.requestId === draft.id && version.authorId === identity.id
  )
  if (receipt) return { published: file.path }
  if (file && file.path !== draft.path)
    fail(409, 'A file already uses this path with different capitalization.')
  if ((file?.versions[0].number ?? null) !== draft.base) {
    saveDraft(project, { ...draft, submissionId: null })
    return { conflict: true, draftId: draft.id }
  }
  if (
    !file &&
    project.files.some(entry => {
      const other = entry.path.toLowerCase()
      return other.startsWith(pathKey + '/') || pathKey.startsWith(other + '/')
    })
  )
    fail(409, 'A file or folder already uses this path.')
  if (!file && project.files.length >= uploadLimits.projectFiles)
    fail(409, 'This project has reached its 500-file limit.')
  if (file?.versions.length >= 50) fail(409, 'This file has reached its version limit.')
  if (project.drafts.some(entry => entry.id === draft.id && entry.authorId !== identity.id))
    fail(404, 'Draft not found.')
  const previousNumber = Object.hasOwn(project.nextVersionByPath || {}, pathKey)
    ? project.nextVersionByPath[pathKey]
    : 1
  const number = file ? file.versions[0].number + 1 : previousNumber
  const date = new Date().toISOString()
  const note =
    draft.note || project.tasks.find(task => task.id === draft.taskId)?.title || 'File update'
  const version = {
    number,
    content: draft.content,
    author: identity.name,
    authorId: identity.id,
    photoURL:
      identity.photoURL ||
      project.members.find(member => member.id === identity.id)?.photoURL ||
      null,
    date,
    taskId: draft.taskId,
    note,
    requestId: draft.id,
    comments: project.drafts.find(entry => entry.id === draft.id)?.comments || [],
  }
  const previousTask = file?.versions[0]?.taskId
  if (file) file.versions.unshift(version)
  else
    project.files.push({
      path: draft.path,
      name: draft.path.split('/').at(-1),
      versions: [version],
    })
  for (const taskId of new Set([previousTask, draft.taskId].filter(Boolean))) {
    if (project.tasks.some(task => task.id === taskId)) linkTaskFiles(project, taskId, [draft.path])
  }
  project.activity.unshift({
    path: draft.path,
    author: identity.name,
    photoURL: version.photoURL,
    date,
    note,
    action: 'published v' + number,
  })
  project.activity = project.activity.slice(0, 60)
  project.drafts = project.drafts.filter(entry => entry.id !== draft.id)
  recordAudit(project, actor, action, draft.path, { version: number, authorId: identity.id })
  return { published: draft.path }
}

export function addReviewComment(project, identity, target, body, submitted = false) {
  const member = projectMember(project, identity)
  const author = target.authorId === identity.id && can(member, 'files.draft')
  if (!author && !(submitted && can(member, 'files.publish')))
    fail(403, 'Only the change author and members with review/publish access can comment.')
  if (project.reviewCommentsReady === false)
    fail(503, 'Review comments need a workspace database update. Existing projects and files are still available.')
  const content = field(body?.content, 'Comment', 2000)
  target.comments ||= []
  if (target.comments.length >= 200) fail(409, 'This change has reached its 200-comment limit.')
  const comment = {
    id: randomUUID(), authorId: identity.id, author: identity.name,
    content, date: new Date().toISOString(),
  }
  target.comments.push(comment)
  recordAudit(project, identity, 'reviews.comment', target.path || body.path || '', { commentId: comment.id })
  return { commentId: comment.id }
}

export function checkProjectSize(project) {
  const storedProject = JSON.stringify(project, (key, value) =>
    key === 'photoURL' || key === '_notificationAudit' ? undefined : value
  )
  if (Buffer.byteLength(storedProject) > uploadLimits.projectBytes) {
    fail(409, 'This project reached its 25 MB storage limit, including versions and drafts.')
  }
}

export function hashInvite(token) {
  return createHash('sha256').update(token).digest('hex')
}
