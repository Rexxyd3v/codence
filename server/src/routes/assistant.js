import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { askProvider, providerOptions, validateProviderKey } from '../services/assistant.js'
import {
  canViewDraft,
  checkProjectSize,
  codeContent,
  draftFields,
  filePath,
  publicProject,
  saveDraft,
} from '../services/projects.js'
import { can, requirePermission } from '../services/permissions.js'
import { fail, field } from '../services/validation.js'
import { buildProjectContext, isPrivateSource } from '../services/projectContext.js'
import { selectedLines } from '../../../shared/selectedLines.mjs'
import { assistantAnswerLimit, assistantHistoryTurns, assistantQuestionLimit } from '../../../shared/assistantHistory.mjs'

function readHistory(history) {
  if (history === undefined) return []
  if (!Array.isArray(history) || history.length > assistantHistoryTurns)
    fail(400, 'Send up to five previous chat exchanges.')
  return history.map(turn => ({
    question: field(turn?.question, 'Previous question', assistantQuestionLimit),
    answer: field(turn?.answer, 'Previous answer', assistantAnswerLimit),
  }))
}

function reviewSources(project, identity, body) {
  const member = requirePermission(project, identity, 'ai.ask')
  const path = filePath(body?.path)
  const versions = project.files.find(file => file.path === path)?.versions || []
  const before = versions.find(version => version.number === body.beforeVersion)
  if (Object.hasOwn(body, 'draftContent')) {
    const after = codeContent(body.draftContent)
    if (body.draftId) {
      const draft = project.drafts.find(entry => entry.id === body.draftId && entry.path === path)
      if (!draft || !canViewDraft(draft, member, identity)) fail(404, 'Draft not found.')
      if (draft.content !== after) fail(409, 'The draft changed. Refresh and review it again.')
    } else {
      requirePermission(project, identity, 'files.draft')
    }
    if ((versions[0]?.number ?? null) !== body.beforeVersion)
      fail(409, 'The published file changed. Refresh and review it again.')
    return { path, before: before?.content ?? '', after }
  }
  const after = versions.find(version => version.number === body.afterVersion)
  if (!before || !after || before.number >= after.number)
    fail(404, 'The selected versions could not be compared.')
  return { path, before: before.content, after: after.content }
}

function reviewText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function reviewResult(result, sources) {
  const summary = reviewText(result?.summary, 2000)
  if (!summary || !Array.isArray(result.findings) || !Array.isArray(result.tests))
    fail(502, 'The AI response did not include a usable review. Try again.')
  const findings = result.findings.flatMap(finding => {
    if (!finding || !['before', 'after'].includes(finding.side)) return []
    const { side, line } = finding
    const title = reviewText(finding.title, 160)
    const detail = reviewText(finding.detail, 1000)
    if (!title || !detail || !Number.isSafeInteger(line) || line < 1 ||
        line > sources[side].length || !sources[side][line - 1].trim()) return []
    return [{ side, line, title, detail }]
  }).slice(0, 5)
  const tests = result.tests.map(test => reviewText(test, 500)).filter(Boolean).slice(0, 5)
  return { summary, findings, tests }
}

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
  const completeLimit = rateLimit({
    windowMs: 60_000,
    limit: 30,
    keyGenerator: request => request.identity.id,
    message: { error: 'Too many autocomplete requests. Pause briefly and try again.' },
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

  router.post('/ai/projects/:id/complete', authenticate, completeLimit, async (request, response) => {
    const identity = request.identity
    const project = await store.get(request.params.id)
    requirePermission(project, identity, 'ai.ask')
    requirePermission(project, identity, 'files.draft')
    const path = filePath(request.body?.path)
    const prefix = typeof request.body?.prefix === 'string' ? request.body.prefix.slice(-12_000) : ''
    const suffix = typeof request.body?.suffix === 'string' ? request.body.suffix.slice(0, 4_000) : ''
    if (!prefix.trim()) return response.json({ completion: '' })
    if (isPrivateSource(path, prefix + '\n' + suffix)) return response.json({ completion: '' })
    const user = await store.syncUser(identity)
    const result = await ask(
      user.provider,
      { complete: { path, prefix, suffix } },
      await personalCredentials(user)
    )
    const completion = typeof result?.completion === 'string' ? result.completion.slice(0, 2000) : ''
    response.json({ completion })
  })

  router.post('/ai/projects/:id/changelog', authenticate, limit, async (request, response) => {
    const identity = request.identity
    const project = await store.get(request.params.id)
    requirePermission(project, identity, 'ai.ask')
    requirePermission(project, identity, 'files.draft')
    const path = filePath(request.body?.path)
    const before = typeof request.body?.before === 'string' ? request.body.before : ''
    const after = codeContent(request.body?.after)
    if (before === after) fail(400, 'There are no code changes to summarize.')
    if (isPrivateSource(path, before) || isPrivateSource(path, after))
      fail(400, 'Choose a source file without private credentials.')
    if (Buffer.byteLength(before) + Buffer.byteLength(after) > 60_000)
      fail(400, 'Choose versions with a combined size under 60 KB for AI summary.')
    const user = await store.syncUser(identity)
    const result = await ask(
      user.provider,
      { changelog: { path, before, after } },
      await personalCredentials(user)
    )
    response.json({ note: result.note.trim().slice(0, 300) })
  })

  router.post('/ai/projects/:id/review', authenticate, limit, async (request, response) => {
    const { identity, body } = request
    const project = await store.get(request.params.id)
    const sources = reviewSources(project, identity, body)
    if (isPrivateSource(sources.path, sources.before) || isPrivateSource(sources.path, sources.after))
      fail(400, 'Choose a source file without private credentials.')
    if (Buffer.byteLength(sources.before) + Buffer.byteLength(sources.after) > 60_000)
      fail(400, 'Choose versions with a combined size under 60 KB for AI review.')
    const review = {
      path: sources.path,
      before: sources.before ? sources.before.split(/\r\n|\r|\n/) : [],
      after: sources.after ? sources.after.split(/\r\n|\r|\n/) : [],
    }
    if (review.before.join('\n') === review.after.join('\n'))
      fail(400, 'There are no code changes to review.')
    const user = await store.syncUser(identity)
    const result = await ask(user.provider, { review }, await personalCredentials(user))
    const fresh = reviewSources(await store.get(project.id), identity, body)
    if (fresh.before !== sources.before || fresh.after !== sources.after)
      fail(409, 'The comparison changed. Refresh and review it again.')
    response.json(reviewResult(result, review))
  })

  router.post('/ai/projects/:id/ask', authenticate, limit, async (request, response) => {
    const identity = request.identity
    const project = await store.get(request.params.id)
    const member = requirePermission(project, identity, 'ai.ask')
    const prompt = field(request.body?.prompt, 'Prompt', 1000)
    const history = readHistory(request.body?.history)
    const followUp = history.length ? { history } : {}
    const scope = request.body?.scope ?? 'file'
    const selection = request.body?.selection
    if (!['project', 'file'].includes(scope)) fail(400, 'Choose Whole project or Single file.')
    if (selection != null && (scope !== 'file' || typeof selection !== 'object' || Array.isArray(selection)))
      fail(400, 'Choose a valid range in one published file.')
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
        { prompt, project: context, allowCreate: can(member, 'files.draft'), ...followUp },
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
    if (selection && !Number.isSafeInteger(selection.version))
      fail(400, 'Choose a valid published version.')
    if (selection && selection.version !== current.number)
      fail(409, 'The file has a newer version. Select the lines again in Files.')
    const excerpt = selection ? selectedLines(current.content, selection) : null
    if (selection && !excerpt?.content.trim())
      fail(400, 'Choose a valid range that contains code.')
    const content = excerpt?.content ?? current.content
    if (Buffer.byteLength(content) > 60_000)
      fail(400, selection ? 'Select less than 60 KB of code.' : 'Choose a file smaller than 60 KB for AI review.')
    const canDraft = can(member, 'files.draft')
    const user = await store.syncUser(identity)
    const result = await ask(
      user.provider,
      {
        prompt, path, content, allowCreate: !selection && canDraft, ...followUp,
        ...(selection && { selection: { startLine: selection.startLine, endLine: selection.endLine, canDraft } }),
      },
      await personalCredentials(user)
    )
    if (result.newFile) {
      if (selection) fail(502, 'The AI proposed a new file. Ask for an edit to the selected lines.')
      return respondWithNewFile(result)
    }
    const proposedContent = result.content != null && excerpt
      ? excerpt.before + result.content.replace(/\r\n|\r|\n/g, excerpt.newline) + excerpt.after
      : result.content
    if (proposedContent == null || proposedContent === current.content || !canDraft) {
      requirePermission(await store.get(project.id), identity, 'ai.ask')
      return response.json({ answer: result.answer })
    }
    const saved = await store.change(project.id, fresh => {
      requirePermission(fresh, identity, 'ai.ask')
      requirePermission(fresh, identity, 'files.draft')
      const latest = fresh.files.find(file => file.path === path)?.versions[0]
      if (!latest) fail(404, 'The file was removed during the request.')
      if (selection && (latest.number !== current.number || latest.content !== current.content))
        fail(409, 'The file changed during the request. Select the lines again in Files.')
      const draft = draftFields(
        fresh,
        {
          path,
          base: current.number,
          content: proposedContent,
          taskId: fresh.tasks.some(task => task.id === current.taskId) ? current.taskId : '',
          note: selection ? `AI-assisted edit of lines ${selection.startLine}–${selection.endLine}` : 'AI-assisted edit',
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
