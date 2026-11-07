import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { askProvider, providerOptions } from '../services/assistant.js'
import {
  checkProjectSize,
  draftFields,
  filePath,
  publicProject,
  saveDraft,
} from '../services/projects.js'
import { can, requirePermission } from '../services/permissions.js'
import { fail, field } from '../services/validation.js'
import { buildProjectContext, isPrivateSource } from '../services/projectContext.js'

export function assistantRoutes(store, authenticate, ask = askProvider) {
  const router = Router()
  const limit = rateLimit({
    windowMs: 60_000,
    limit: 6,
    keyGenerator: request => request.identity.id,
    message: { error: 'Too many AI requests. Try again in a minute.' },
  })

  router.get('/ai/settings', authenticate, async (request, response) => {
    const user = await store.syncUser(request.identity)
    response.json({ provider: user.provider, providers: providerOptions() })
  })
  router.put('/ai/settings', authenticate, async (request, response) => {
    const provider = request.body?.provider
    if (!providerOptions().some(entry => entry.id === provider))
      fail(400, 'Choose a supported AI provider.')
    await store.syncUser(request.identity)
    await store.setProvider(request.identity.id, provider)
    response.json({ provider, providers: providerOptions() })
  })

  router.post('/ai/projects/:id/ask', authenticate, limit, async (request, response) => {
    const identity = request.identity
    const project = await store.get(request.params.id)
    const member = requirePermission(project, identity, 'ai.ask')
    const prompt = field(request.body?.prompt, 'Prompt', 1000)
    const scope = request.body?.scope ?? 'file'
    if (!['project', 'file'].includes(scope)) fail(400, 'Choose Whole project or Single file.')
    if (scope === 'project') {
      if (!project.files.length) fail(400, 'Publish a file before analyzing the project.')
      const context = buildProjectContext(project, prompt)
      if (!context.sources.length)
        fail(400, 'This project has no published source that can be sent to AI.')
      const user = await store.syncUser(identity)
      const result = await ask(user.provider, { prompt, project: context })
      requirePermission(await store.get(project.id), identity, 'ai.ask')
      return response.json({ answer: result.answer, coverage: context.coverage })
    }
    const path = filePath(request.body?.path)
    const current = project.files.find(file => file.path === path)?.versions[0]
    if (!current) fail(404, 'File not found.')
    if (isPrivateSource(path, current.content))
      fail(400, 'Choose a source file without private credentials.')
    if (Buffer.byteLength(current.content) > 60_000)
      fail(400, 'Choose a file smaller than 60 KB for AI review.')
    const user = await store.syncUser(identity)
    const result = await ask(user.provider, { prompt, path, content: current.content })
    if (
      result.content == null ||
      result.content === current.content ||
      !can(member, 'files.draft')
    ) {
      requirePermission(await store.get(project.id), identity, 'ai.ask')
      return response.json({ answer: result.answer })
    }
    const saved = await store.change(project.id, fresh => {
      requirePermission(fresh, identity, 'ai.ask')
      requirePermission(fresh, identity, 'files.draft')
      if (!fresh.files.some(file => file.path === path))
        fail(404, 'The file was removed during the request.')
      const draft = draftFields(
        fresh,
        {
          path,
          base: current.number,
          content: result.content,
          taskId: fresh.tasks.some(task => task.id === current.taskId) ? current.taskId : '',
          note: 'AI-assisted edit',
        },
        identity
      )
      saveDraft(fresh, draft)
      checkProjectSize(fresh)
      return draft.id
    })
    response.json({
      answer: result.answer,
      project: publicProject(saved.project, identity),
      draftId: saved.result,
    })
  })
  return router
}
