import { Router } from 'express'
import { randomBytes, randomUUID } from 'node:crypto'
import {
  checkProjectSize, createProject, draftFields, filePath, hashInvite, memberRole, projectFields,
  publicProject, publishVersion, saveDraft, writeTask,
} from '../services/projects.js'
import { emailAddress, fail, field } from '../services/validation.js'

export function projectRoutes(store, authenticate) {
  const router = Router()
  router.use('/projects', authenticate)

  router.get('/projects', async (request, response) => {
    const projects = await store.list(request.identity.id)
    response.json(projects.map(project => ({
      ...publicProject(project, request.identity),
      files: [], drafts: [], activity: [],
    })))
  })

  router.post('/projects', async (request, response) => {
    await store.syncUser(request.identity)
    const project = createProject(request.body, request.identity)
    await store.create(project)
    response.status(201).json(publicProject(project, request.identity))
  })

  router.get('/projects/:id', async (request, response) => {
    const project = await store.get(request.params.id)
    response.json(publicProject(project, request.identity))
  })

  function mutate(role, operation) {
    return async (request, response) => {
      const { project, result } = await store.change(request.params.id, project => {
        memberRole(project, request.identity, role)
        const result = operation(project, request)
        checkProjectSize(project)
        return result
      })
      if (result?.deleteProject) return response.sendStatus(204)
      response.status(result?.conflict ? 409 : 200).json({
        project: publicProject(project, request.identity), ...result,
      })
    }
  }

  router.patch('/projects/:id', mutate('Owner', (project, request) => {
    Object.assign(project, projectFields(request.body))
  }))
  router.delete('/projects/:id', mutate('Owner', () => ({ deleteProject: true })))

  router.post('/projects/:id/tasks', mutate('Editor', (project, request) => writeTask(project, request.body)))
  router.patch('/projects/:id/tasks/:task', mutate('Editor', (project, request) => writeTask(project, request.body, request.params.task)))
  router.delete('/projects/:id/tasks/:task', mutate('Editor', (project, request) => {
    const id = request.params.task
    if (!project.tasks.some(task => task.id === id)) fail(404, 'Task not found.')
    project.tasks = project.tasks.filter(task => task.id !== id)
    for (const file of project.files) for (const version of file.versions) if (version.taskId === id) version.taskId = ''
    for (const draft of project.drafts) if (draft.taskId === id) draft.taskId = ''
  }))

  router.post('/projects/:id/drafts', mutate('Editor', (project, request) => {
    const draft = draftFields(project, request.body, request.identity)
    saveDraft(project, draft)
    return { draftId: draft.id }
  }))
  router.delete('/projects/:id/drafts/:draft', mutate('Editor', (project, request) => {
    project.drafts = project.drafts.filter(draft => !(draft.id === request.params.draft && draft.authorId === request.identity.id))
  }))
  router.post('/projects/:id/publish', mutate('Editor', (project, request) =>
    publishVersion(project, draftFields(project, request.body, request.identity), request.identity)))
  router.post('/projects/:id/restore', mutate('Editor', (project, request) => {
    const path = filePath(request.body?.path)
    const old = project.files.find(file => file.path === path)?.versions.find(version => version.number === request.body.version)
    if (!old) fail(404, 'Version not found.')
    const draft = draftFields(project, { ...request.body, content: old.content, taskId: old.taskId, note: 'Restored v' + old.number }, request.identity)
    return publishVersion(project, draft, request.identity)
  }))
  router.post('/projects/:id/files/batch', mutate('Editor', (project, request) => {
    const entries = request.body?.entries
    if (!Array.isArray(entries) || !entries.length || entries.length > 50) fail(400, 'Upload between 1 and 50 files.')
    const drafts = entries.map(entry => draftFields(project, { ...entry, base: null, note: 'Folder upload' }, request.identity))
    if (drafts.reduce((size, draft) => size + Buffer.byteLength(draft.content), 0) > 500_000) fail(400, 'Limit folder uploads to 500 KB.')
    for (const draft of drafts) {
      if (project.files.some(file => file.path.toLowerCase() === draft.path.toLowerCase())) fail(409, 'Duplicate file: ' + draft.path)
      publishVersion(project, draft, request.identity)
    }
    return { published: drafts[0].path }
  }))
  router.delete('/projects/:id/files', mutate('Editor', (project, request) => {
    const path = filePath(request.query.path)
    const file = project.files.find(entry => entry.path === path)
    if (!file) fail(404, 'File not found.')
    if (file.versions[0].number !== Number(request.query.base)) fail(409, 'The file changed. Refresh before removing it.')
    project.nextVersionByPath ||= {}
    project.nextVersionByPath[path.toLowerCase()] = file.versions[0].number + 1
    project.files = project.files.filter(entry => entry.path !== path)
    project.activity = project.activity.filter(entry => entry.path !== path)
    project.drafts = project.drafts.filter(entry => entry.path !== path)
  }))

  router.post('/projects/:id/invites', mutate('Owner', (project, request) => {
    const email = emailAddress(request.body?.email)
    const role = request.body?.role
    if (!['Editor', 'Viewer'].includes(role)) fail(400, 'Choose Editor or Viewer.')
    if (project.members.some(member => member.email === email)) fail(409, 'This person is already a project member.')
    project.invites = project.invites.filter(invite => !invite.accepted && invite.expiresAt > Date.now() && invite.email !== email)
    if (project.invites.length >= 50) fail(409, 'Revoke an existing invitation first.')
    const token = randomBytes(32).toString('hex')
    project.invites.push({ id: randomUUID(), hash: hashInvite(token), email, role, expiresAt: Date.now() + 7 * 86_400_000 })
    return { token }
  }))
  router.delete('/projects/:id/invites/:invite', mutate('Owner', (project, request) => {
    project.invites = project.invites.filter(entry => entry.id !== request.params.invite)
  }))
  router.post('/projects/:id/join', async (request, response) => {
    const identity = request.identity
    if (!identity.emailVerified) fail(403, 'Verify your email before accepting an invitation.')
    const hash = hashInvite(field(request.body?.token, 'Invitation', 64))
    await store.syncUser(identity)
    const { project } = await store.change(request.params.id, project => {
      const invite = project.invites.find(entry => entry.hash === hash && !entry.accepted &&
        entry.email === identity.email && entry.expiresAt > Date.now())
      if (!invite) fail(404, 'This invitation is invalid, expired, or for a different email.')
      if (project.members.length >= 50) fail(409, 'This project has reached its member limit.')
      if (!project.members.some(member => member.id === identity.id)) project.members.push({ ...identity, role: invite.role })
      invite.accepted = true
      checkProjectSize(project)
    })
    response.json(publicProject(project, identity))
  })
  router.patch('/projects/:id/members/:member', mutate('Owner', (project, request) => {
    const member = project.members.find(entry => entry.id === request.params.member)
    const role = request.body?.role
    if (!member) fail(404, 'Member not found.')
    if (!['Editor', 'Viewer', 'Owner'].includes(role)) fail(400, 'Choose a valid role.')
    if (member.role === 'Owner' && role !== 'Owner' && project.members.filter(entry => entry.role === 'Owner').length === 1) {
      fail(409, 'Assign another owner first.')
    }
    if (member.id === request.identity.id) fail(400, 'Ask another owner to update your role.')
    member.role = role
  }))
  router.delete('/projects/:id/members/:member', mutate('Owner', (project, request) => {
    const member = project.members.find(entry => entry.id === request.params.member)
    if (!member) fail(404, 'Member not found.')
    if (member.id === request.identity.id) fail(400, 'Ask another owner to remove your access.')
    project.members = project.members.filter(entry => entry.id !== member.id)
    project.drafts = project.drafts.filter(entry => entry.authorId !== member.id)
    for (const task of project.tasks) if (task.assigneeId === member.id) Object.assign(task, { assigneeId: '', assignee: '' })
  }))
  return router
}
