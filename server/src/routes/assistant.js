import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { askProvider, providerOptions, validateProviderKey } from '../services/assistant.js'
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

export function assistantRoutes(
  store,
  authenticate,
  ask = askProvider,
  validateKey = validateProviderKey
) {
  const router = Router()
  const limit = rateLimit({
    windowMs: 60_000,
    limit: 6,
    keyGenerator: request => request.identity.id,
    message: { error: 'Too many AI requests. Try again in a minute.' },
  })
  const settingsLimit = rateLimit({
    windowMs: 60_000,
    limit: 15,
    keyGenerator: request => request.identity.id,
    message: { error: 'Too many settings requests. Try again in a minute.' },
  })

  async function personalCredentials(user) {
    if (user.provider === 'gemini') return {}
    const saved = await store.aiCredential(user.id, user.provider)
    if (!saved)
      fail(
        400,
        'Add your own API key for this provider in AI settings, or use the default Gemini assistant.'
      )
    return saved
  }

  router.get('/ai/settings', authenticate, async (request, response) => {
    const user = await store.syncUser(request.identity)
    response.json({
      provider: user.provider,
      providers: providerOptions(await store.aiCredentials(request.identity.id)),
    })
  })
  router.put('/ai/settings', authenticate, settingsLimit, async (request, response) => {
    const provider = request.body?.provider
    if (!providerOptions().some(entry => entry.id === provider))
      fail(400, 'Choose a supported AI provider.')
    await store.syncUser(request.identity)
    if (provider === 'gemini') await store.setProvider(request.identity.id, provider)
    else {
      if (request.body?.apiKey != null && typeof request.body.apiKey !== 'string')
        fail(400, 'Enter a valid API key.')
      const suppliedKey = request.body?.apiKey?.trim()
      // A replacement must work even if the old encrypted value is unreadable.
      const saved = suppliedKey ? null : await store.aiCredential(request.identity.id, provider)
      const apiKey = suppliedKey ? suppliedKey : saved?.apiKey
      const model =
        field(request.body?.model, 'Model ID', 120, false) ||
        saved?.model ||
        providerOptions(await store.aiCredentials(request.identity.id)).find(
          option => option.id === provider
        ).model
      await validateKey(provider, apiKey, model)
      await store.saveAiCredential(request.identity.id, provider, apiKey, model)
    }
    response.json({
      provider,
      providers: providerOptions(await store.aiCredentials(request.identity.id)),
    })
  })

  router.delete(
    '/ai/settings/credentials/:provider',
    authenticate,
    settingsLimit,
    async (request, response) => {
      const provider = request.params.provider
      if (!['claude', 'openai'].includes(provider))
        fail(400, 'Only personal Claude and OpenAI keys can be removed.')
      await store.removeAiCredential(request.identity.id, provider)
      const user = await store.syncUser(request.identity)
      response.json({
        provider: user.provider,
        providers: providerOptions(await store.aiCredentials(request.identity.id)),
      })
    }
  )

  router.post('/ai/projects/:id/ask', authenticate, limit, async (request, response) => {
    const identity = request.identity
    const project = await store.get(request.params.id)
    const member = requirePermission(project, identity, 'ai.ask')
    const prompt = field(request.body?.prompt, 'Prompt', 1000)
    const scope = request.body?.scope ?? 'file'
    if (!['project', 'file'].includes(scope)) fail(400, 'Choose Whole project or Single file.')
    async function respondWithNewFile(result, coverage) {
      const saved = await store.change(project.id, fresh => {
        requirePermission(fresh, identity, 'ai.ask')
        requirePermission(fresh, identity, 'files.draft')
        const path = filePath(result.newFile.path)
        const key = path.toLowerCase()
        if (fresh.files.some(file => {
          const other = file.path.toLowerCase()
          return other === key || other.startsWith(key + '/') || key.startsWith(other + '/')
        })) fail(409, 'A file or folder already uses the proposed path. Ask AI to use a new path.')
        const draft = draftFields(fresh, {
          path, base: null, content: result.newFile.content, note: 'AI-created file',
        }, identity)
        saveDraft(fresh, draft)
        checkProjectSize(fresh)
        return draft.id
      }, identity)
      return response.json({
        answer: result.answer, coverage, draftId: saved.result, draftKind: 'new-file',
        project: publicProject(saved.project, identity),
      })
    }
    if (scope === 'project') {
      if (!project.files.length && !can(member, 'files.draft'))
        fail(400, 'Publish a file before analyzing the project.')
      const context = buildProjectContext(project, prompt)
      if (project.files.length && !context.sources.length)
        fail(400, 'This project has no published source that can be sent to AI.')
      const user = await store.syncUser(identity)
      const result = await ask(
        user.provider,
        { prompt, project: context, allowCreate: can(member, 'files.draft') },
        await personalCredentials(user)
      )
      if (result.newFile) return respondWithNewFile(result, context.coverage)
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
    const result = await ask(
      user.provider,
      { prompt, path, content: current.content, allowCreate: can(member, 'files.draft') },
      await personalCredentials(user)
    )
    if (result.newFile) return respondWithNewFile(result)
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
    }, identity)
    response.json({
      answer: result.answer,
      project: publicProject(saved.project, identity),
      draftId: saved.result,
    })
  })
  return router
}
