import { createHash, randomUUID } from 'node:crypto'
import { fail, field } from './validation.js'

const roles = ['Owner', 'Editor', 'Viewer']
export const statuses = ['To do', 'In progress', 'For review', 'Done']

export function memberRole(project, identity, required = 'Viewer') {
  const member = project?.members.find(entry => entry.id === identity.id)
  if (!member) fail(404, 'Project not found.')
  if (roles.indexOf(member.role) > roles.indexOf(required)) fail(403, 'Your project role cannot perform this action.')
  return member.role
}

export function publicProject(project, identity) {
  const role = memberRole(project, identity)
  const { invites, nextVersionByPath, ...data } = project
  return {
    ...data,
    drafts: data.drafts.filter(draft => draft.authorId === identity.id),
    invites: role === 'Owner'
      ? invites.map(({ id, email, role, expiresAt, accepted }) => ({ id, email, role, expiresAt, accepted }))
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
    id: randomUUID(), ...projectFields(body), members: [{ ...identity, role: 'Owner' }],
    files: [], drafts: [], invites: [], tasks: [], activity: [], nextTaskNumber: 1, nextVersionByPath: {}, revision: 0,
  }
}

export function filePath(value) {
  const path = field(value, 'File path', 240)
  const invalid = path.split('/').some(part => !part || part === '.' || part === '..' ||
    /[\\:*?"<>|\u0000-\u001f]/.test(part) || /[ .]$/.test(part) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part) || part.toLowerCase() === '__proto__')
  if (invalid) fail(400, 'Use a safe relative file path.')
  return path
}

export function codeContent(value) {
  if (typeof value !== 'string' || value.includes('\0') || Buffer.byteLength(value) > 200_000) {
    fail(400, 'Use a text file up to 200 KB.')
  }
  return value
}

export function taskLink(project, value) {
  if (value && !project.tasks.some(task => task.id === value)) fail(400, 'Choose a task in this project.')
  return value || ''
}

export function writeTask(project, body, id) {
  const assigneeId = field(body?.assigneeId, 'Assignee', 128, false)
  const member = project.members.find(entry => entry.id === assigneeId)
  if (assigneeId && !member) fail(400, 'Choose a member of this project.')
  if (!statuses.includes(body?.status)) fail(400, 'Choose a valid task status.')
  const task = {
    title: field(body.title, 'Task name', 100),
    description: field(body.description, 'Description', 300, false),
    status: body.status, assigneeId, assignee: member?.name || '',
  }
  if (id) {
    const index = project.tasks.findIndex(entry => entry.id === id)
    if (index < 0) fail(404, 'Task not found.')
    project.tasks[index] = { ...task, id }
  } else {
    if (project.tasks.length >= 200) fail(409, 'This project has reached its task limit.')
    project.tasks.push({ ...task, id: 'SP-' + String(project.nextTaskNumber++).padStart(2, '0') })
  }
}

export function draftFields(project, body, identity) {
  const base = body?.base
  if (base !== null && (!Number.isSafeInteger(base) || base < 1)) fail(400, 'Choose a valid base version.')
  return {
    id: body.id ? field(body.id, 'Draft ID', 64) : randomUUID(),
    path: filePath(body.path), base, content: codeContent(body.content),
    taskId: taskLink(project, body.taskId), note: field(body.note, 'Version note', 300, false),
    authorId: identity.id,
  }
}

export function saveDraft(project, draft) {
  const index = project.drafts.findIndex(entry => entry.id === draft.id)
  if (index < 0) {
    if (project.drafts.length >= 30) fail(409, 'This project has reached its draft limit.')
    project.drafts.push(draft)
  } else {
    if (project.drafts[index].authorId !== draft.authorId) fail(404, 'Draft not found.')
    project.drafts[index] = draft
  }
}

export function publishVersion(project, draft, identity) {
  const pathKey = draft.path.toLowerCase()
  const file = project.files.find(entry => entry.path.toLowerCase() === pathKey)
  const receipt = file?.versions.find(version => version.requestId === draft.id && version.authorId === identity.id)
  if (receipt) return { published: file.path }
  if (file && file.path !== draft.path) fail(409, 'A file already uses this path with different capitalization.')
  if ((file?.versions[0].number ?? null) !== draft.base) {
    saveDraft(project, draft)
    return { conflict: true, draftId: draft.id }
  }
  if (!file && project.files.some(entry => {
    const other = entry.path.toLowerCase()
    return other.startsWith(pathKey + '/') || pathKey.startsWith(other + '/')
  })) fail(409, 'A file or folder already uses this path.')
  if (!file && project.files.length >= 150) fail(409, 'This project has reached its file limit.')
  if (file?.versions.length >= 50) fail(409, 'This file has reached its version limit.')
  if (project.drafts.some(entry => entry.id === draft.id && entry.authorId !== identity.id)) fail(404, 'Draft not found.')
  const previousNumber = Object.hasOwn(project.nextVersionByPath || {}, pathKey) ? project.nextVersionByPath[pathKey] : 1
  const number = file ? file.versions[0].number + 1 : previousNumber
  const date = new Date().toISOString()
  const note = draft.note || project.tasks.find(task => task.id === draft.taskId)?.title || 'File update'
  const version = {
    number, content: draft.content, author: identity.name, authorId: identity.id,
    date, taskId: draft.taskId, note, requestId: draft.id,
  }
  if (file) file.versions.unshift(version)
  else project.files.push({ path: draft.path, name: draft.path.split('/').at(-1), versions: [version] })
  project.activity.unshift({ path: draft.path, author: identity.name, date, note, action: 'published v' + number })
  project.activity = project.activity.slice(0, 60)
  project.drafts = project.drafts.filter(entry => entry.id !== draft.id)
  return { published: draft.path }
}

export function checkProjectSize(project) {
  if (Buffer.byteLength(JSON.stringify(project)) > 4_000_000) fail(409, 'This project reached its storage limit. Remove files or drafts to free space.')
}

export function hashInvite(token) {
  return createHash('sha256').update(token).digest('hex')
}
