import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { askProvider, providerOptions } from '../services/assistant.js'
import { checkProjectSize, draftFields, filePath, memberRole, publicProject, saveDraft } from '../services/projects.js'
import { fail, field } from '../services/validation.js'

export function assistantRoutes(store, authenticate, ask = askProvider) {
  const router = Router()
  const limit = rateLimit({
    windowMs: 60_000, limit: 6, keyGenerator: request => request.identity.id,
    message: { error: 'Too many AI requests. Try again in a minute.' },
  })

  router.get('/ai/settings', authenticate, async (request, response) => {
    const user = await store.syncUser(request.identity)
    response.json({ provider: user.provider, providers: providerOptions() })
  })
  router.put('/ai/settings', authenticate, async (request, response) => {
    const provider = request.body?.provider
    if (!providerOptions().some(entry => entry.id === provider)) fail(400, 'Choose a supported AI provider.')
    await store.syncUser(request.identity)
    await store.setProvider(request.identity.id, provider)
    response.json({ provider, providers: providerOptions() })
  })

  router.post('/ai/projects/:id/ask', authenticate, limit, async (request, response) => {
    const identity = request.identity
    const project = await store.get(request.params.id)
    const role = memberRole(project, identity)
    const path = filePath(request.body?.path)
    const prompt = field(request.body?.prompt, 'Prompt', 1000)
    const current = project.files.find(file => file.path === path)?.versions[0]
    if (!current) fail(404, 'File not found.')
    if (Buffer.byteLength(current.content) > 60_000) fail(400, 'Choose a file smaller than 60 KB for AI review.')
    const user = await store.syncUser(identity)
    const result = await ask(user.provider, { prompt, path, content: current.content })
    if (result.content == null || result.content === current.content || role === 'Viewer') {
      memberRole(await store.get(project.id), identity)
      return response.json({ answer: result.answer })
    }
    const saved = await store.change(project.id, fresh => {
      memberRole(fresh, identity, 'Editor')
      if (!fresh.files.some(file => file.path === path)) fail(404, 'The file was removed during the request.')
      const draft = draftFields(fresh, {
        path, base: current.number, content: result.content,
        taskId: fresh.tasks.some(task => task.id === current.taskId) ? current.taskId : '',
        note: 'AI-assisted edit',
      }, identity)
      saveDraft(fresh, draft)
      checkProjectSize(fresh)
      return draft.id
    })
    response.json({ answer: result.answer, project: publicProject(saved.project, identity), draftId: saved.result })
  })
  return router
}
