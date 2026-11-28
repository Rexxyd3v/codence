import { createHash, randomUUID } from 'node:crypto'
import { fail, field } from './validation.js'
import { can, effectivePermissions, projectMember, recordAudit } from './permissions.js'
import { uploadLimits } from '../config/uploadLimits.js'
import { notificationScope } from './notifications.js'
import { selectedLines } from '../../../shared/selectedLines.mjs'
import { isPrivateSource, isSensitivePath } from '../../../shared/sensitiveFiles.mjs'
import { updateTaskImages } from './taskImages.js'

const roles = ['Owner', 'Editor', 'Viewer']
export const statuses = ['To do', 'In progress', 'For review', 'Done']

export function memberRole(project, identity, required = 'Viewer') {
  const member = projectMember(project, identity)
  if (roles.indexOf(member.role) > roles.indexOf(required))
    fail(403, 'Your project role cannot perform this action.')
  return member.role
}

export function canViewDraft(draft, member, identity) {
  const allowed =
    (can(member, 'files.draft') && draft.authorId === identity.id) ||
    (can(member, 'files.publish') && Boolean(draft.submissionId))
  if (!allowed) return false
  return can(member, 'files.viewSecrets') || !isPrivateSource(draft.path, draft.content || '')
}

function isSensitiveProjectFile(file) {
  return isPrivateSource(file.path, file.versions?.[0]?.content || '')
}

function mapVisibleFiles(files) {
  return files.map(file => ({
    ...file,
    versions: file.versions.map(version => version.comments?.some(comment => comment.anchor?.revision)
      ? { ...version, lineRevision: lineRevision(version.content, file.path) }
      : version),
  }))
}

export function publicProject(project, identity) {
  if (!project) fail(404, 'Project not found.')
  const isMember = project.members?.some(entry => entry.id === identity.id)
  if (!isMember && project.visibility === 'public') {
    const { invites, nextVersionByPath, auditEvents, _reviewCommentColumns, _notificationAudit, ...data } = project
    const visibleFiles = data.files.filter(file => !isSensitiveProjectFile(file))
    const visiblePaths = new Set(visibleFiles.map(file => file.path))
    return {
      ...data,
      isPublicPreview: true,
      tasks: data.tasks.map(({ images, ...task }) => ({
        ...task,
        ...(images?.length && { imageIds: images.map(image => image.id) }),
      })),
      files: mapVisibleFiles(visibleFiles),
      taskFileLinks: (data.taskFileLinks || []).filter(
        link => visiblePaths.has(link.path) && !isSensitivePath(link.path)
      ),
      activity: (data.activity || []).filter(
        entry => !entry.path || (visiblePaths.has(entry.path) && !isSensitivePath(entry.path))
      ),
      notifications: [],
      access: [],
      eligibleReviewerIds: [],
      members: data.members.map(({ permissions, email, ...entry }) => entry),
      drafts: [],
      invites: [],
    }
  }
  const member = projectMember(project, identity)
  const allowSecrets = can(member, 'files.viewSecrets')
  const { invites, nextVersionByPath, auditEvents, _reviewCommentColumns, _notificationAudit, ...data } = project
  const visibleFiles = allowSecrets ? data.files : data.files.filter(file => !isSensitiveProjectFile(file))
  const visiblePaths = new Set(visibleFiles.map(file => file.path))
  const drafts = data.drafts.filter(draft => canViewDraft(draft, member, identity))
    .map(draft => typeof draft.content === 'string'
      ? { ...draft, lineRevision: lineRevision(draft.content, draft.path) }
      : draft)
  return {
    ...data,
    tasks: data.tasks.map(({ images, ...task }) => ({
      ...task,
      ...(images?.length && { imageIds: images.map(image => image.id) }),
    })),
    files: mapVisibleFiles(visibleFiles),
    taskFileLinks: allowSecrets
      ? data.taskFileLinks
      : (data.taskFileLinks || []).filter(
          link => visiblePaths.has(link.path) && !isSensitivePath(link.path)
        ),
    activity: allowSecrets
      ? data.activity
      : (data.activity || []).filter(
          entry => !entry.path || !isSensitivePath(entry.path)
        ),
    notifications: notificationScope({ ...project, drafts }, identity),
    access: effectivePermissions(member),
    eligibleReviewerIds: data.members.filter(entry => can(entry, 'files.publish')).map(entry => entry.id),
    members: data.members.map(({ permissions, ...entry }) =>
      member.role === 'Owner' ? { ...entry, permissions } : entry
    ),
    drafts,
    invites:
      member.role === 'Owner'
        ? invites.map(({ id, email, role, expiresAt, accepted, permissions, inviter, recipient }) => ({
            id,
            email,
            role,
            expiresAt,
            accepted,
            permissions,
            ...(inviter ? { inviter } : {}),
            ...(recipient ? { recipient } : {}),
          }))
        : [],
  }
}

export function projectFields(body) {
  const fields = {
    name: field(body?.name, 'Project name', 80),
    description: field(body?.description, 'Description', 300, false),
  }
  if (body?.visibility !== undefined) {
    if (!['private', 'public'].includes(body.visibility))
      fail(400, 'Choose private or public visibility.')
    fields.visibility = body.visibility
  }
  return fields
}

export function createProject(body, identity) {
  return {
    id: null,
    visibility: 'private',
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
    const previous = project.tasks[index]
    const images = updateTaskImages(previous.images || [], body.imageChanges, project.taskCommentsReady)
    project.tasks[index] = { ...task, id, comments: previous.comments || [], ...(images.length && { images }) }
  } else {
    if (project.tasks.length >= 200) fail(409, 'This project has reached its task limit.')
    const images = updateTaskImages([], body.imageChanges, project.taskCommentsReady)
    project.tasks.push({ ...task, id: 'SP-' + String(project.nextTaskNumber++).padStart(2, '0'), ...(images.length && { images }) })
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
    const previous = project.drafts[index]
    project.drafts[index] = {
      ...draft,
      comments: previous.comments || [],
      ...(draft.reviewerId === undefined && previous.reviewerId ? { reviewerId: previous.reviewerId } : {}),
      ...(!draft.submissionId && previous.review?.status === 'changes-requested'
        ? { review: previous.review }
        : {}),
    }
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
      project.members.find(member => member.id === identity.id)?.photoURL ||
      identity.photoURL ||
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

function lineRevision(content, path) {
  return createHash('sha256').update(path).update('\0').update(content).digest('hex')
}

function reviewAccess(project, identity, target, submitted) {
  const member = projectMember(project, identity)
  const author = target.authorId === identity.id && can(member, 'files.draft')
  if (!author && !(submitted && can(member, 'files.publish')))
    fail(403, 'Only the change author and members with review/publish access can comment.')
  if (project.reviewCommentsReady === false)
    fail(503, 'Review comments need a workspace database update. Existing projects and files are still available.')
}

function reviewAnchor(project, target, path, anchor, isDraft) {
  if (!anchor || !['before', 'after'].includes(anchor.side) ||
    !Number.isSafeInteger(anchor.line) || anchor.line < 1 ||
    (anchor.beforeVersion !== null && !Number.isSafeInteger(anchor.beforeVersion)))
    fail(400, 'Choose a valid line in the comparison.')

  const versions = project.files.find(file => file.path === path)?.versions || []
  const before = versions.find(version => version.number === anchor.beforeVersion)
  if (anchor.beforeVersion !== null && !before)
    fail(409, 'The comparison changed. Reopen it to comment on a line.')
  if (anchor.side === 'before' && (!before || (!isDraft && before.number >= target.number)))
    fail(400, 'Choose a line from an earlier version.')
  if (!isDraft && before && before.number >= target.number)
    fail(400, 'Choose an earlier version for the comparison.')

  const revision = isDraft ? lineRevision(target.content, path) : null
  if (isDraft && (anchor.revision !== revision || anchor.beforeVersion !== (versions[0]?.number ?? null)))
    fail(409, 'The draft or its comparison changed. Review the latest lines first.')
  const code = anchor.side === 'before' ? before.content : target.content
  const excerpt = selectedLines(code, { startLine: anchor.line, endLine: anchor.line })
  if (!excerpt || !code) fail(400, 'That line is outside the comparison.')
  return {
    path,
    side: anchor.side,
    line: anchor.line,
    beforeVersion: anchor.beforeVersion,
    excerpt: excerpt.content.slice(0, 240),
    ...(isDraft && anchor.side === 'after' ? { revision } : {}),
  }
}

export function addReviewComment(project, identity, target, body, { submitted = false, isDraft = false } = {}) {
  reviewAccess(project, identity, target, submitted)
  const content = field(body?.content, 'Comment', 2000)
  target.comments ||= []
  if (target.comments.length >= 200) fail(409, 'This change has reached its 200-comment limit.')
  const path = target.path || body.path || ''
  const threadId = body.threadId === undefined ? null : field(body.threadId, 'Thread ID', 64)
  if (threadId && !target.comments.some(comment => comment.id === threadId && comment.anchor))
    fail(404, 'Review thread not found.')
  if (threadId && body.anchor !== undefined) fail(400, 'Reply to one review thread at a time.')
  const comment = {
    id: randomUUID(), authorId: identity.id, author: identity.name,
    content, date: new Date().toISOString(),
    ...(threadId ? { threadId } : {}),
    ...(body.anchor === undefined ? {} : { anchor: reviewAnchor(project, target, path, body.anchor, isDraft) }),
  }
  target.comments.push(comment)
  const recipientIds = isDraft
    ? project.members
      .filter(member => member.id === target.authorId ||
        (target.submissionId && can(member, 'files.publish')))
      .map(member => member.id)
    : undefined
  recordAudit(project, identity, 'reviews.comment', path, {
    commentId: comment.id,
    ...(recipientIds ? { recipientIds } : {}),
  })
  return { commentId: comment.id }
}

export function resolveReviewThread(project, identity, target, body, submitted, isDraft = false) {
  reviewAccess(project, identity, target, submitted)
  const thread = target.comments?.find(comment => comment.id === body.threadId && comment.anchor)
  if (!thread) fail(404, 'Review thread not found.')
  if (typeof body.resolved !== 'boolean') fail(400, 'Choose whether to resolve or reopen the thread.')
  if (body.resolved) thread.resolved = true
  else delete thread.resolved
  const recipientIds = isDraft
    ? project.members
      .filter(member => member.id === target.authorId ||
        (target.submissionId && can(member, 'files.publish')))
      .map(member => member.id)
    : undefined
  recordAudit(project, identity, body.resolved ? 'reviews.resolve' : 'reviews.reopen', target.path || body.path, {
    threadId: thread.id,
    ...(recipientIds ? { recipientIds } : {}),
  })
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
