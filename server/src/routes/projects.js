import { Router, json } from 'express'
import { randomBytes, randomUUID } from 'node:crypto'
import {
  addReviewComment,
  canViewDraft,
  checkProjectSize,
  createProject,
  draftFields,
  filePath,
  hashInvite,
  linkTaskFiles,
  memberRole,
  projectFields,
  publicProject,
  publishVersion,
  resolveReviewThread,
  saveDraft,
  statuses,
  writeTask,
} from '../services/projects.js'
import { emailAddress, fail, field } from '../services/validation.js'
import {
  can,
  editorPermissions,
  projectMember,
  recordAudit,
  requirePermission,
} from '../services/permissions.js'
import { uploadLimits } from '../config/uploadLimits.js'
import { isPrivateSource } from '../../../shared/sensitiveFiles.mjs'
import { rateLimit } from 'express-rate-limit'

function requireSecretAccess(project, identity, path, content = '') {
  const existing = project.files.find(file => file.path === path)?.versions?.[0]?.content || ''
  if (isPrivateSource(path, content) || (existing && isPrivateSource(path, existing))) {
    requirePermission(project, identity, 'files.viewSecrets')
  }
}
import { deliverInvitation, invitationEmailConfiguration } from '../services/invitationEmail.js'
import { firebaseAdmin, googlePhotoURL } from '../config/firebase.js'
import { inviteSearch } from '../../../shared/inviteSearch.mjs'

export function projectRoutes(store, authenticate, { firebaseAuth = firebaseAdmin } = {}) {
  const router = Router()
  router.use('/projects', authenticate)
  const parseMetadata = json({ limit: '2mb' })
  // JSON can use six bytes to encode one text byte, plus request metadata.
  const parseFile = json({ limit: '8mb' })
  const parseFolder = json({ limit: '64mb' })

  function findInvitation(project, identity, hash) {
    const invite = project?.invites.find(entry => entry.hash === hash && !entry.accepted &&
      entry.email === identity.email && entry.expiresAt > Date.now() &&
      (entry.recipientId ? entry.recipientId === identity.id : identity.emailVerified))
    if (!invite) fail(404, 'This invitation is invalid, expired, or for a different email.')
    return invite
  }

  async function acceptInvitation(request, hash) {
    const identity = request.identity
    const profile = await store.syncUser(identity)
    const { project } = await store.change(request.params.id, project => {
      const invite = findInvitation(project, identity, hash)
      if (!project.members.some(member => member.id === identity.id)) {
        if (project.members.length >= 50) fail(409, 'This project has reached its member limit.')
        project.members.push({ ...identity, photoURL: profile.photoURL, role: invite.role, permissions: invite.permissions ?? null })
        recordAudit(project, identity, 'invites.accept', invite.id, {
          role: invite.role, permissions: invite.permissions,
          membershipId: randomUUID(), notificationPolicy: 1,
        })
      }
      invite.accepted = true
      checkProjectSize(project)
    }, identity)
    return publicProject(project, identity)
  }

  router.use('/projects', (request, response, next) => {
    if (request.method === 'POST') {
      if (/^\/[^/]+\/(files|drafts)\/batch\/?$/i.test(request.path))
        return parseFolder(request, response, next)
      if (/^\/[^/]+\/(tasks|publish|drafts(?:\/submit)?)\/?$/i.test(request.path))
        return parseFile(request, response, next)
    }
    return parseMetadata(request, response, next)
  })

  router.get('/projects', async (request, response) => {
    const projects = await store.list(request.identity.id)
    response.json(
      projects.map(project => ({
        ...publicProject(project, request.identity),
        files: [],
        drafts: [],
        activity: [],
      }))
    )
  })

  router.post('/projects', async (request, response) => {
    const profile = await store.syncUser(request.identity)
    const project = createProject(request.body, { ...request.identity, photoURL: profile.photoURL })
    await store.create(project)
    response.status(201).json(publicProject(project, request.identity))
  })

  router.get('/projects/:id', async (request, response) => {
    const project = await store.get(request.params.id)
    response.json(publicProject(project, request.identity))
  })

  router.get('/projects/:id/revision', async (request, response) => {
    const revision = await store.revision(request.params.id, request.identity.id)
    if (revision === undefined) fail(404, 'Project not found.')
    response.json({ revision })
  })

  router.get('/projects/:id/tasks/:task/images', async (request, response) => {
    const project = await store.get(request.params.id)
    projectMember(project, request.identity)
    const task = project.tasks.find(entry => entry.id === request.params.task)
    if (!task) fail(404, 'Task not found.')
    response.json({ images: task.images || [] })
  })

  function mutate(access, operation) {
    return async (request, response) => {
      const { project, result } = await store.change(request.params.id, project => {
        if (access === 'Owner') memberRole(project, request.identity, 'Owner')
        else if (access) requirePermission(project, request.identity, access)
        const result = operation(project, request)
        checkProjectSize(project)
        return result
      }, request.identity)
      if (result?.deleteProject) return response.sendStatus(204)
      response.status(result?.conflict ? 409 : 200).json({
        project: publicProject(project, request.identity),
        ...result,
      })
    }
  }

  router.patch(
    '/projects/:id',
    mutate('Owner', (project, request) => {
      Object.assign(project, projectFields(request.body))
    })
  )
  router.delete(
    '/projects/:id',
    mutate('Owner', (project, request) => {
      recordAudit(project, request.identity, 'projects.delete', project.id)
      return { deleteProject: true }
    })
  )

  router.post(
    '/projects/:id/tasks',
    mutate('tasks.manage', (project, request) => {
      writeTask(project, request.body)
      const task = project.tasks.at(-1)
      recordAudit(project, request.identity, 'tasks.create', task.id, { taskTitle: task.title })
      const paths = request.body?.linkedPaths ?? []
      if (!Array.isArray(paths)) fail(400, 'Choose valid project files.')
      if (paths.length) {
        for (const path of paths) requireSecretAccess(project, request.identity, filePath(path))
        linkTaskFiles(project, task.id, paths)
      }
      let submittedUpload = false
      if (request.body?.upload) {
        const member = requirePermission(project, request.identity, 'files.draft')
        const upload = request.body.upload
        const draft = draftFields(
          project,
          { path: upload.path, base: upload.base, content: upload.content, taskId: task.id },
          request.identity
        )
        requireSecretAccess(project, request.identity, draft.path, draft.content)
        const latest = project.files.find(file => file.path === draft.path)?.versions[0]
        if ((latest?.number ?? null) !== draft.base)
          fail(409, 'The file changed. Choose the latest version before creating this task.')
        if (can(member, 'files.publish')) publishVersion(project, draft, request.identity)
        else {
          draft.submissionId = randomUUID()
          saveDraft(project, draft)
          recordAudit(project, request.identity, 'drafts.submit', draft.path, { draftId: draft.id })
          submittedUpload = true
        }
      }
      return { taskId: task.id, submittedUpload }
    })
  )
  router.patch(
    '/projects/:id/tasks/:task',
    mutate(null, (project, request) => {
      const member = projectMember(project, request.identity)
      if (can(member, 'tasks.manage')) {
        const previous = project.tasks.find(entry => entry.id === request.params.task)
        if (!previous) return writeTask(project, request.body, request.params.task)
        const before = JSON.stringify({
          title: previous.title,
          description: previous.description,
          status: previous.status,
          assigneeId: previous.assigneeId,
          images: previous.images,
        })
        writeTask(project, request.body, request.params.task)
        const task = project.tasks.find(entry => entry.id === request.params.task)
        const after = JSON.stringify({
          title: task.title,
          description: task.description,
          status: task.status,
          assigneeId: task.assigneeId,
          images: task.images,
        })
        if (before !== after)
          recordAudit(project, request.identity, 'tasks.update', task.id, { taskTitle: task.title })
        return
      }
      requirePermission(project, request.identity, 'tasks.updateAssigned')
      const task = project.tasks.find(entry => entry.id === request.params.task)
      if (!task || task.assigneeId !== request.identity.id)
        fail(403, 'You can only update your assigned tasks.')
      if (Object.keys(request.body || {}).some(key => key !== 'status'))
        fail(403, 'You can only change the task status.')
      if (!statuses.includes(request.body?.status)) fail(400, 'Choose a valid task status.')
      if (task.status !== request.body.status)
        recordAudit(project, request.identity, 'tasks.update', task.id, { taskTitle: task.title })
      task.status = request.body.status
    })
  )
  router.post('/projects/:id/tasks/:task/comments', mutate(null, (project, request) => {
    const member = projectMember(project, request.identity)
    const task = project.tasks.find(entry => entry.id === request.params.task)
    if (!task) fail(404, 'Task not found.')
    if (!can(member, 'tasks.manage') && !can(member, 'files.publish') &&
      !(can(member, 'tasks.updateAssigned') && task.assigneeId === request.identity.id))
      fail(403, 'Only the assigned member and members with task management or review access can comment.')
    if (project.taskCommentsReady === false)
      fail(503, 'Task comments need a workspace database update.')
    const content = field(request.body?.content, 'Comment', 2000)
    task.comments ||= []
    if (task.comments.length >= 200) fail(409, 'This task has reached its 200-comment limit.')
    const comment = { id: randomUUID(), authorId: request.identity.id,
      author: request.identity.name, content, date: new Date().toISOString() }
    task.comments.push(comment)
    recordAudit(project, request.identity, 'tasks.comment', task.id, { commentId: comment.id })
    return { commentId: comment.id }
  }))
  router.delete(
    '/projects/:id/tasks/:task',
    mutate('tasks.delete', (project, request) => {
      const id = request.params.task
      const task = project.tasks.find(entry => entry.id === id)
      if (!task) fail(404, 'Task not found.')
      project.tasks = project.tasks.filter(task => task.id !== id)
      project.taskFileLinks = (project.taskFileLinks || []).filter(link => link.taskId !== id)
      for (const file of project.files)
        for (const version of file.versions) if (version.taskId === id) version.taskId = ''
      for (const draft of project.drafts)
        if (draft.taskId === id) Object.assign(draft, { taskId: '', submissionId: null })
      recordAudit(project, request.identity, 'tasks.delete', id, { taskTitle: task.title })
    })
  )

  router.post(
    '/projects/:id/tasks/:task/files',
    mutate(null, (project, request) => {
      const member = projectMember(project, request.identity)
      const task = project.tasks.find(task => task.id === request.params.task)
      if (!task) fail(404, 'Task not found.')
      if (
        !can(member, 'tasks.manage') &&
        !(can(member, 'tasks.updateAssigned') && task.assigneeId === request.identity.id)
      )
        fail(403, 'You can only link files to tasks you can update.')
      if (Array.isArray(request.body?.paths)) {
        for (const path of request.body.paths) requireSecretAccess(project, request.identity, filePath(path))
      }
      linkTaskFiles(project, task.id, request.body?.paths)
      recordAudit(project, request.identity, 'tasks.linkFiles', task.id, {
        paths: request.body.paths,
      })
    })
  )

  router.post(
    '/projects/:id/drafts',
    mutate('files.draft', (project, request) => {
      const draft = draftFields(project, request.body, request.identity)
      requireSecretAccess(project, request.identity, draft.path, draft.content)
      saveDraft(project, draft)
      return { draftId: draft.id }
    })
  )
  function reviewDraft(project, request) {
    const member = projectMember(project, request.identity)
    const draft = project.drafts.find(entry => entry.id === request.params.draft && canViewDraft(entry, member, request.identity))
    if (!draft) fail(404, 'Reviewable draft not found.')
    return draft
  }

  function reviewVersion(project, request) {
    projectMember(project, request.identity)
    const path = filePath(request.body?.path)
    const version = project.files.find(file => file.path === path)?.versions
      .find(entry => entry.number === request.body?.version)
    if (!version) fail(404, 'File version not found.')
    requireSecretAccess(project, request.identity, path, version.content)
    return version
  }

  router.post('/projects/:id/drafts/:draft/comments', mutate(null, (project, request) => {
    const draft = reviewDraft(project, request)
    return addReviewComment(project, request.identity, draft, request.body, {
      submitted: Boolean(draft.submissionId), isDraft: true,
    })
  }))
  router.post('/projects/:id/files/comments', mutate(null, (project, request) =>
    addReviewComment(project, request.identity, reviewVersion(project, request), request.body, { submitted: true })
  ))
  router.patch('/projects/:id/drafts/:draft/comments', mutate(null, (project, request) => {
    const draft = reviewDraft(project, request)
    resolveReviewThread(project, request.identity, draft, request.body || {}, Boolean(draft.submissionId), true)
  }))
  router.patch('/projects/:id/files/comments', mutate(null, (project, request) =>
    resolveReviewThread(project, request.identity, reviewVersion(project, request), request.body, true)
  ))
  router.post('/projects/:id/drafts/:draft/decision', mutate('files.publish', (project, request) => {
    const draft = reviewDraft(project, request)
    if (!draft.submissionId || draft.submissionId !== request.body?.submissionId)
      fail(409, 'The submission changed. Open the latest draft.')
    if (draft.authorId === request.identity.id) fail(403, 'A teammate with review access must decide on this draft.')
    if (project.reviewCommentsReady === false)
      fail(503, 'Review decisions need the workspace review-comments database update.')
    const { status } = request.body
    if (!['approved', 'changes-requested'].includes(status))
      fail(400, 'Choose Approve or Request changes.')
    if (draft.review?.status === 'changes-requested')
      fail(409, 'Wait for the author to submit an updated draft.')
    const latest = project.files.find(file => file.path === draft.path)?.versions[0]
    if ((latest?.number ?? null) !== draft.base && status === 'approved')
      fail(409, 'The file changed. Request changes so the author can update the draft.')
    const note = field(request.body.note, 'Review note', 2000, status === 'changes-requested')
    draft.review = { status, note, reviewerId: request.identity.id, reviewer: request.identity.name, date: new Date().toISOString() }
    recordAudit(project, request.identity, 'drafts.' + status, draft.path, { draftId: draft.id })
  }))
  router.delete(
    '/projects/:id/drafts/:draft',
    mutate('files.draft', (project, request) => {
      if (
        !project.drafts.some(
          draft => draft.id === request.params.draft && draft.authorId === request.identity.id
        )
      ) {
        fail(404, 'Draft not found.')
      }
      project.drafts = project.drafts.filter(
        draft => !(draft.id === request.params.draft && draft.authorId === request.identity.id)
      )
    })
  )
  router.post(
    '/projects/:id/drafts/submit',
    mutate('files.draft', (project, request) => {
      const draft = draftFields(project, request.body, request.identity)
      requireSecretAccess(project, request.identity, draft.path, draft.content)
      const saved = project.drafts.find(entry => entry.id === draft.id && entry.authorId === draft.authorId)
      const reviewerId = request.body.reviewerId === undefined
        ? saved?.reviewerId
        : field(request.body.reviewerId, 'Reviewer ID', 128, false)
      if (reviewerId) {
        const reviewer = project.members.find(entry => entry.id === reviewerId)
        if (!reviewer || reviewer.id === draft.authorId || !can(reviewer, 'files.publish'))
          fail(400, 'Choose a teammate with review and publish access.')
        if (project._reviewCommentColumns?.change_drafts === false)
          fail(503, 'Reviewer assignments need the workspace review-comments database update.')
      }
      if (reviewerId !== undefined) draft.reviewerId = reviewerId
      const latest = project.files.find(file => file.path === draft.path)?.versions[0]
      if ((latest?.number ?? null) !== draft.base) {
        saveDraft(project, draft)
        return { conflict: true, draftId: draft.id }
      }
      draft.submissionId = randomUUID()
      saveDraft(project, draft)
      recordAudit(project, request.identity, 'drafts.submit', draft.path, {
        draftId: draft.id,
        ...(reviewerId ? { reviewerId } : {}),
      })
      return { draftId: draft.id }
    })
  )
  router.post(
    '/projects/:id/drafts/:draft/publish',
    mutate('files.publish', (project, request) => {
      const draft = project.drafts.find(
        entry => entry.id === request.params.draft && entry.submissionId
      )
      if (!draft) fail(404, 'Submitted draft not found.')
      requireSecretAccess(project, request.identity, draft.path, draft.content)
      if (draft.submissionId !== request.body?.submissionId)
        fail(409, 'The submission changed. Review the latest draft before publishing.')
      if (draft.review?.status === 'changes-requested')
        fail(409, 'The author must submit an updated draft before publishing.')
      const author = project.members.find(member => member.id === draft.authorId)
      if (!author || !can(author, 'files.draft'))
        fail(409, 'The draft author no longer has draft access.')
      const result = publishVersion(project, draft, author, request.identity)
      return result.conflict ? { ...result, returnedToAuthor: true } : result
    })
  )
  router.post(
    '/projects/:id/publish',
    mutate('files.publish', (project, request) => {
      requirePermission(project, request.identity, 'files.draft')
      const saved = project.drafts.find(draft => draft.id === request.body?.id && draft.authorId === request.identity.id)
      if (saved?.review?.status === 'changes-requested')
        fail(409, 'Submit the updated draft for review before publishing.')
      const draft = draftFields(project, request.body, request.identity)
      requireSecretAccess(project, request.identity, draft.path, draft.content)
      return publishVersion(
        project,
        draft,
        request.identity
      )
    })
  )
  router.post(
    '/projects/:id/restore',
    mutate('files.restore', (project, request) => {
      requirePermission(project, request.identity, 'files.publish')
      const path = filePath(request.body?.path)
      const old = project.files
        .find(file => file.path === path)
        ?.versions.find(version => version.number === request.body.version)
      if (!old) fail(404, 'Version not found.')
      requireSecretAccess(project, request.identity, path, old.content)
      const draft = draftFields(
        project,
        {
          ...request.body,
          content: old.content,
          taskId: old.taskId,
          note: 'Restored v' + old.number,
        },
        request.identity
      )
      return publishVersion(project, draft, request.identity, request.identity, 'files.restore')
    })
  )
  function readBatch(project, request) {
    const entries = request.body?.entries
    if (!Array.isArray(entries) || !entries.length || entries.length > uploadLimits.batchFiles) {
      fail(400, 'Upload between 1 and 250 files.')
    }
    const drafts = entries.map(entry =>
      draftFields(
        project,
        {
          path: entry?.path,
          content: entry?.content,
          taskId: entry?.taskId,
          base: null,
          note: 'Folder upload',
        },
        request.identity
      )
    )
    if (
      drafts.reduce((size, draft) => size + Buffer.byteLength(draft.content), 0) >
      uploadLimits.batchBytes
    ) {
      fail(400, 'Limit folder uploads to 10 MB.')
    }
    for (const draft of drafts) requireSecretAccess(project, request.identity, draft.path, draft.content)
    return drafts
  }
  router.post(
    '/projects/:id/drafts/batch',
    mutate('files.draft', (project, request) => {
      const drafts = readBatch(project, request)
      for (const draft of drafts) saveDraft(project, draft)
      return { draftId: drafts[0].id }
    })
  )
  router.post(
    '/projects/:id/files/batch',
    mutate('files.publish', (project, request) => {
      requirePermission(project, request.identity, 'files.draft')
      const drafts = readBatch(project, request)
      for (const draft of drafts) {
        if (project.files.some(file => file.path.toLowerCase() === draft.path.toLowerCase()))
          fail(409, 'Duplicate file: ' + draft.path)
        publishVersion(project, draft, request.identity)
      }
      return { published: drafts[0].path }
    })
  )
  router.delete(
    '/projects/:id/files',
    mutate('files.delete', (project, request) => {
      const path = filePath(request.query.path)
      const file = project.files.find(entry => entry.path === path)
      if (!file) return { alreadyRemoved: true }
      requireSecretAccess(project, request.identity, path, file.versions?.[0]?.content || '')
      if (file.versions[0].number !== Number(request.query.base))
        fail(409, 'The file changed. Refresh before removing it.')
      project.nextVersionByPath ||= {}
      project.nextVersionByPath[path.toLowerCase()] = file.versions[0].number + 1
      project.files = project.files.filter(entry => entry.path !== path)
      project.taskFileLinks = (project.taskFileLinks || []).filter(link => link.path !== path)
      project.activity = project.activity.filter(entry => entry.path !== path)
      project.drafts = project.drafts.filter(entry => entry.path !== path)
      recordAudit(project, request.identity, 'files.delete', path)
    })
  )
  router.delete(
    '/projects/:id/folders',
    mutate('files.delete', (project, request) => {
      const path = filePath(request.query.path)
      const prefix = path + '/'
      const files = project.files.filter(file => file.path.startsWith(prefix))
      if (!files.length) return { removedFiles: 0, alreadyRemoved: true }
      for (const file of files) {
        requireSecretAccess(project, request.identity, file.path, file.versions?.[0]?.content || '')
      }

      const revision = request.query.revision
      if (typeof revision !== 'string' || !/^\d+$/.test(revision))
        fail(400, 'A project revision is required.')
      if (Number(revision) !== project.revision)
        fail(409, 'The project changed. Review the folder and try again.')

      project.nextVersionByPath ||= {}
      for (const file of files) {
        project.nextVersionByPath[file.path.toLowerCase()] = file.versions[0].number + 1
      }
      project.files = project.files.filter(file => !file.path.startsWith(prefix))
      project.taskFileLinks = (project.taskFileLinks || []).filter(
        link => !link.path.startsWith(prefix)
      )
      project.activity = project.activity.filter(entry => !entry.path.startsWith(prefix))
      project.drafts = project.drafts.filter(draft => !draft.path.startsWith(prefix))
      recordAudit(project, request.identity, 'folders.delete', path, { files: files.length })
      return { removedFiles: files.length }
    })
  )

  function createInvitation(project, request, recipient) {
    const email = emailAddress(recipient.email)
    const role = request.body?.role
    if (!['Editor', 'Viewer'].includes(role)) fail(400, 'Choose Editor or Viewer.')
    if (project.members.some(member => (recipient.id && member.id === recipient.id) || member.email === email))
      fail(409, 'This person is already a project member.')
    project.invites = project.invites.filter(
      invite => !invite.accepted && invite.expiresAt > Date.now() && invite.email !== email
    )
    if (project.invites.length >= 50) fail(409, 'Revoke an existing invitation first.')
    const token = randomBytes(32).toString('hex')
    const permissions = role === 'Editor' ? editorPermissions(request.body?.permissions) : null
    const member = projectMember(project, request.identity)
    const invite = {
      id: randomUUID(), hash: hashInvite(token), email, recipientId: recipient.id || null, role, permissions,
      recipient: {
        id: recipient.id || null,
        name: recipient.name || email.split('@')[0],
        photoURL: recipient.photoURL || null,
      },
      expiresAt: Date.now() + 7 * 86_400_000,
      inviter: { id: member.id, name: member.name, photoURL: member.photoURL || null },
    }
    project.invites.push(invite)
    recordAudit(project, request.identity, 'invites.create', invite.id, {
      role, permissions, inviterName: invite.inviter.name,
      ...(recipient.id ? { recipientId: recipient.id } : {}),
      recipientName: recipient.name || email.split('@')[0],
      ...(recipient.photoURL?.startsWith('https://') ? { recipientPhotoURL: recipient.photoURL } : {}),
    })
    return { token, invite }
  }
  const inviteLimit = rateLimit({ windowMs: 60_000, limit: 12,
    keyGenerator: request => request.identity.id,
    message: { error: 'Too many invitations. Wait a minute before sending another.' },
  })
  async function firebaseRecipient(lookup) {
    const auth = firebaseAuth()
    let user
    try {
      user = await lookup(auth)
    } catch (error) {
      if (['auth/user-not-found', 'auth/invalid-email'].includes(error.code)) return
      fail(502, 'Could not check Firebase accounts. Try again.')
    }
    if (!user.email || user.disabled) return
    const email = user.email.toLowerCase()
    const google = user.providerData?.find(provider => provider.providerId === 'google.com')
    return {
      id: user.uid,
      email,
      name: (user.displayName?.trim() || google?.displayName?.trim() || email.split('@')[0]).slice(0, 100),
      username: null,
      photoURL: googlePhotoURL(user.photoURL) || googlePhotoURL(google?.photoURL),
    }
  }

  async function recipientByEmail(email) {
    return await store.byEmail(email) || firebaseRecipient(auth => auth.getUserByEmail(email))
  }

  async function inviteRecipient(request, { allowPendingEmail = false } = {}) {
    memberRole(await store.get(request.params.id), request.identity, 'Owner')
    if (request.body?.recipientId !== undefined) {
      const id = field(request.body.recipientId, 'Recipient', 128)
      const recipient = await store.user(id) || await firebaseRecipient(auth => auth.getUser(id))
      if (!recipient) fail(404, 'Account not found. Ask your teammate to create a Codence account first.')
      return recipient
    }
    const email = emailAddress(request.body?.email)
    const recipient = await recipientByEmail(email)
    if (recipient) return recipient
    if (!allowPendingEmail) fail(404, 'Account not found. Ask your teammate to create a Codence account first.')
    return { id: null, email, name: email.split('@')[0], photoURL: null }
  }
  const lookupLimit = rateLimit({ windowMs: 60_000, limit: 40,
    keyGenerator: request => request.identity.id,
    message: { error: 'Too many account checks. Wait a minute and try again.' },
  })
  router.post('/projects/:id/invites/recipient', lookupLimit, async (request, response) => {
    await inviteRecipient(request)
    response.json({ found: true })
  })
  router.post('/projects/:id/invites/recipients', lookupLimit, async (request, response) => {
    const project = await store.get(request.params.id)
    memberRole(project, request.identity, 'Owner')
    const search = inviteSearch(field(request.body?.query, 'Search', 254).toLowerCase())
    let accounts = []
    if (search?.type === 'email') {
      const account = await recipientByEmail(search.value)
      if (account) {
        if (project.members.some(member => member.id === account.id || member.email === account.email))
          fail(409, 'This person is already a project member.')
        accounts = [account]
      }
    } else if (search) {
      accounts = await store.searchInviteUsers(project.id, search.value, search.type === 'username')
    }
    response.json({ accounts: accounts.map(({ id, name, username, email, photoURL }) => ({ id, name, username, email, photoURL })) })
  })
  router.post('/projects/:id/invites', inviteLimit, async (request, response) => {
    const recipient = await inviteRecipient(request, { allowPendingEmail: true })
    const config = invitationEmailConfiguration()
    const { project, result: { token, invite } } = await store.change(request.params.id, project => {
      memberRole(project, request.identity, 'Owner')
      const result = createInvitation(project, request, recipient)
      checkProjectSize(project)
      return result
    }, request.identity)
    try {
      await deliverInvitation(config, project, invite, token)
    } catch (error) {
      await store.change(project.id, current => {
        current.invites = current.invites.filter(entry => entry.id !== invite.id || entry.accepted)
      }, request.identity).catch(() => console.error('Could not remove an undelivered invitation.'))
      throw error
    }
    response.json({ project: publicProject(project, request.identity), sent: true, email: invite.email })
  })
  router.post('/projects/:id/invites/preview', async (request, response) => {
    const hash = hashInvite(field(request.body?.token, 'Invitation', 64))
    const project = await store.get(request.params.id)
    const invite = findInvitation(project, request.identity, hash)
    response.json({ project: { id: project.id, name: project.name },
      inviter: invite.inviter ? { name: invite.inviter.name, photoURL: invite.inviter.photoURL || null } : null,
      role: invite.role, expiresAt: Number(invite.expiresAt),
    })
  })
  router.delete(
    '/projects/:id/invites/:invite',
    mutate('Owner', (project, request) => {
      project.invites = project.invites.filter(entry => entry.id !== request.params.invite)
      recordAudit(project, request.identity, 'invites.revoke', request.params.invite.slice(0, 240))
    })
  )
  router.post('/projects/:id/join', async (request, response) => {
    const hash = hashInvite(field(request.body?.token, 'Invitation', 64))
    response.json(await acceptInvitation(request, hash))
  })
  router.patch(
    '/projects/:id/members/:member',
    mutate('Owner', (project, request) => {
      const member = project.members.find(entry => entry.id === request.params.member)
      const role = request.body?.role
      if (!member) fail(404, 'Member not found.')
      if (!['Editor', 'Viewer', 'Owner'].includes(role)) fail(400, 'Choose a valid role.')
      if (
        member.role === 'Owner' &&
        role !== 'Owner' &&
        project.members.filter(entry => entry.role === 'Owner').length === 1
      ) {
        fail(409, 'Assign another owner first.')
      }
      if (member.id === request.identity.id) fail(400, 'Ask another owner to update your role.')
      const previous = { role: member.role, permissions: member.permissions ?? null }
      member.permissions =
        role === 'Editor'
          ? request.body.permissions === undefined && member.role === 'Editor'
            ? member.permissions
            : editorPermissions(request.body.permissions)
          : null
      member.role = role
      if (!can(member, 'files.publish')) {
        for (const draft of project.drafts)
          if (draft.reviewerId === member.id) delete draft.reviewerId
      }
      if (!can(member, 'files.draft')) {
        for (const draft of project.drafts)
          if (draft.authorId === member.id) draft.submissionId = null
      }
      const targetName = member.name
      recordAudit(project, request.identity, 'members.access', member.id, {
        targetName,
        previous,
        next: { role, permissions: member.permissions ?? null },
      })
    })
  )
  router.delete(
    '/projects/:id/members/:member',
    mutate('Owner', (project, request) => {
      const member = project.members.find(entry => entry.id === request.params.member)
      if (!member) fail(404, 'Member not found.')
      if (member.id === request.identity.id) fail(400, 'Ask another owner to remove your access.')
      const targetName = member.name
      project.members = project.members.filter(entry => entry.id !== member.id)
      project.drafts = project.drafts.filter(entry => entry.authorId !== member.id)
      for (const draft of project.drafts)
        if (draft.reviewerId === member.id) delete draft.reviewerId
      for (const task of project.tasks)
        if (task.assigneeId === member.id) Object.assign(task, { assigneeId: '', assignee: '' })
      recordAudit(project, request.identity, 'members.remove', member.id, {
        targetName,
        role: member.role,
        permissions: member.permissions ?? null,
      })
    })
  )
  return router
}
