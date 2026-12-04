import React, { useCallback, useEffect, useRef, useState } from 'react'
import Workspace, { pageNames } from './components/Workspace.jsx'
import Auth, { authPages } from './pages/Auth.jsx'
import Overview from './pages/Overview.jsx'
import { EditFile, Files, History, Review } from './pages/Files.jsx'
import { Tasks, TaskForm } from './pages/Tasks.jsx'
import { Invite, Members, ProjectForm, Projects } from './pages/Team.jsx'
import { Duplicate, Published, RenameUpload, ReviewUpload, Upload } from './pages/Upload.jsx'
import { AISettings, AskAI, ProviderForm, providers } from './pages/Assistant.jsx'
import { useStoredState } from './data/storage.js'
import { request } from './services/api.js'
import { deleteCurrentAccount, logout, resendVerificationEmail, verifyEmail } from './services/firebase.js'
import { useAccount } from './hooks/useAccount.js'
import { hasProjectChats, recentChats, useChatHistory } from './hooks/useChatHistory.js'
import { selectedLines } from '../../shared/selectedLines.mjs'
import { assistantHistory } from '../../shared/assistantHistory.mjs'
import { useProjectSync } from './hooks/useProjectSync.js'
import { usePresence } from './hooks/usePresence.js'
import { Account, JoinProject } from './pages/Account.jsx'
import UserProfile from './pages/UserProfile.jsx'
import PublicProject from './pages/PublicProject.jsx'
import Settings from './pages/Settings.jsx'
import WorkspaceLoading from './components/WorkspaceLoading.jsx'
import { Button, OperationBusy, Spinner } from './components/ui.jsx'
import EmailAction from './pages/EmailAction.jsx'
import { readEmailAction } from './data/emailAction.js'
import ConfirmDialog from './components/ConfirmDialog.jsx'
import ReviewInbox from './pages/ReviewInbox.jsx'

const emptyProject = {
  id: '',
  name: 'My projects',
  members: [],
  tasks: [],
  files: [],
  activity: [],
}
const providerIds = ['gemini', 'claude', 'openai']

function readRoute() {
  const [page, query] = window.location.hash.slice(1).split('?')
  return { page, params: new URLSearchParams(query) }
}

function go(page, params = {}) {
  const query = new URLSearchParams(params).toString()
  window.location.hash = page + (query ? '?' + query : '')
}

export default function App() {
  const [emailAction] = useState(() => readEmailAction(window.location.href))
  return emailAction ? <EmailAction action={emailAction} /> : <WorkspaceApp />
}

function WorkspaceApp() {
  const [route, setRoute] = useState(readRoute)
  const [savedTheme, setTheme] = useStoredState('codence-theme', 'dark')
  const [aiAutocomplete, setAiAutocomplete] = useStoredState('codence-ai-autocomplete', true)
  const session = useAccount()
  const user = session.profile
  const theme = savedTheme === 'light' ? 'light' : 'dark'
  const displayedTheme = user ? theme : 'dark'
  const [projects, setProjects] = useState([])
  const [publicProject, setPublicProject] = useState(null)
  const [projectId, setProjectId] = useState('')
  const [providerId, setProviderId] = useState('gemini')
  const [aiSettings, setAiSettings] = useState(null)
  const [loadingAiSettings, setLoadingAiSettings] = useState(false)
  const [aiSettingsError, setAiSettingsError] = useState('')
  const [aiSettingsReload, setAiSettingsReload] = useState(0)
  const [loadingProjects, setLoadingProjects] = useState(false)
  const [activeAiChat, setActiveAiChat] = useState(null)
  const aiRequest = useRef(null)
  const [invitation, setInvitation] = useState(null)
  const provider = providers[providerIds.indexOf(providerId)] || providers[0]
  const [selectedPath, setSelectedPath] = useState('')
  const [pending, setPending] = useState(null)
  const chatOwner = session.account?.uid && 'live:' + session.account.uid
  const [chats, setChats, deleteChats] = useChatHistory(chatOwner)
  const [notice, setNotice] = useState('')
  const [operations, setOperations] = useState([])
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const currentProject =
    projects.find(entry => entry.id === projectId) || projects[0] || emptyProject
  const role = currentProject.members.find(member => member.id === user?.id)?.role
  const allows = permission =>
    Boolean(currentProject.id && currentProject.access?.includes(permission))
  const project = {
    ...currentProject,
    canManage: Boolean(currentProject.id && role === 'Owner'),
    canDraft: allows('files.draft'),
    canPublish: allows('files.publish'),
    canRestore: allows('files.restore') && allows('files.publish'),
    canDeleteFiles: allows('files.delete'),
    canManageTasks: allows('tasks.manage'),
    canUpdateAssigned: allows('tasks.updateAssigned'),
    canDeleteTasks: allows('tasks.delete'),
    canAskAI: allows('ai.ask'),
  }
  const wholeProject =
    route.page === 'ask-ai' && route.params.get('scope') !== 'file' && !route.params.has('file')
  const currentPath = route.params.get('file') || (route.page === 'ask-ai' ? '' : selectedPath)
  const selectedFile = project.files.find(entry => entry.path === currentPath)
  const assistantPage = route.page === 'ask-ai'
  const file = assistantPage ? selectedFile : selectedFile || project.files[0]
  const latest = file?.versions[0]
  const selection = assistantPage && route.params.has('startLine') ? {
    version: Number(route.params.get('version')),
    startLine: Number(route.params.get('startLine')),
    endLine: Number(route.params.get('endLine')),
  } : null
  const excerpt = selection && latest?.number === selection.version
    ? selectedLines(latest.content, selection) : null
  const selectionError = selection && (
    !latest ? 'This file is no longer available. Choose another file.' :
      latest.number !== selection.version ? 'The file changed. Open it in Files and select the lines again.' :
        !excerpt?.content.trim() ? 'Select a range that contains code.' : ''
  )
  const before =
    file?.versions.slice(1).find(version => String(version.number) === route.params.get('v')) ||
    file?.versions[1]
  const task = project.tasks.find(
    entry => entry.id === (route.params.get('task') || latest?.taskId)
  )
  const thread = route.params.get('chat') || 'default'
  const chatKey = JSON.stringify([project.id, wholeProject ? 'project' : 'file', file?.path || '', thread])
  const aiBusy = activeAiChat === chatKey
  const chat = chats[chatKey]
  const drafts = project.drafts || []
  const draftId = route.params.get('draft')
  const savedUpload = drafts.find(entry => entry.id === draftId)
  const upload = !draftId || pending?.id === draftId ? pending : savedUpload
  const uploadFile = project.files.find(entry => entry.path === upload?.path)
  const rawPage = route.page
  let page = Object.hasOwn(pageNames, rawPage) ? rawPage : 'overview'

  if (!user) page = authPages.includes(rawPage) ? rawPage : 'sign-in'
  if (user && !project.canDraft && ['upload', 'edit-file', 'duplicate', 'rename'].includes(page))
    page = 'files'
  if (user && !project.canManageTasks && page === 'new-task') page = 'tasks'
  if (user && !project.canManage && page === 'invite') page = 'members'
  if (
    user &&
    ['history', 'review', 'published', 'edit-file'].includes(page) &&
    (!file || (page === 'review' && !before))
  )
    page = 'files'
  if (user && page === 'task-details' && !task) page = 'tasks'
  if (user && ['duplicate', 'rename'].includes(page) && (!pending || !uploadFile)) page = 'upload'
  if (
    user &&
    ['conflict', 'review-upload'].includes(page) &&
    (!upload || (!project.canDraft && !(project.canPublish && upload.submissionId)))
  )
    page = 'files'
  const viewingAiSettings = Boolean(user && ['ai-settings', 'provider'].includes(page))

  useEffect(() => {
    if (!viewingAiSettings || !session.account) return
    const controller = new AbortController()
    setLoadingAiSettings(true)
    setAiSettingsError('')
    request('/ai/settings', { account: session.account, signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return
        setAiSettings(result)
        setProviderId(result.provider)
      })
      .catch(error => {
        if (!controller.signal.aborted) setAiSettingsError(error.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingAiSettings(false)
      })
    return () => controller.abort()
  }, [viewingAiSettings, session.account, aiSettingsReload])

  useEffect(() => {
    document.documentElement.dataset.theme = displayedTheme
  }, [displayedTheme])

  useEffect(() => {
    function navigate() {
      setRoute(readRoute())
      setNotice('')
      window.scrollTo(0, 0)
      document.querySelectorAll('.profile-menu').forEach(menu => menu.removeAttribute('open'))
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

  useEffect(() => {
    const path = route.params.get('file')
    if (path) setSelectedPath(path)
  }, [route])

  useEffect(() => {
    setActiveAiChat(null)
    setAiSettings(null)
    setAiSettingsError('')
    return () => {
      aiRequest.current?.controller.abort()
      aiRequest.current = null
    }
  }, [session.account])

  useEffect(() => {
    if (route.page !== 'join') return
    const id = route.params.get('project')
    const token = route.params.get('token')
    if (id && token) setInvitation({ id, token })
  }, [route])

  useEffect(() => {
    if (!user?.id || !session.account) return
    let cancelled = false
    setLoadingProjects(true)
    async function load() {
      try {
        const list = await request('/projects', { account: session.account })
        const first =
          list.find(
            entry =>
              entry.id === localStorage.getItem('codence-live-project') ||
              entry.legacyId === localStorage.getItem('codence-live-project')
          ) || list[0]
        if (first) {
          const detail = await request('/projects/' + first.id, { account: session.account })
          if (!cancelled) {
            setProjects(list.map(entry => (entry.id === detail.id ? detail : entry)))
            setProjectId(detail.id)
            localStorage.setItem('codence-live-project', detail.id)
          }
        } else if (!cancelled) setProjects([])
        if (!cancelled) setProviderId(user.provider || 'gemini')
      } catch (error) {
        if (!cancelled) setNotice(error.message)
      } finally {
        if (!cancelled) setLoadingProjects(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [user?.id, user?.provider, session.account])

  useEffect(() => {
    if (user && invitation && authPages.includes(route.page))
      go('join', { project: invitation.id, token: invitation.token })
  }, [user, invitation, route.page])

  async function perform(work, label = 'Working…') {
    const operation = { label }
    setOperations(current => [...current, operation])
    setNotice('')
    try {
      return await work()
    } catch (error) {
      setNotice(error.message)
      if (project.id && [403, 404, 409].includes(error.status)) {
        try {
          rememberProject(await api('/projects/' + project.id))
        } catch (refreshError) {
          if (refreshError.status === 404)
            setProjects(current => current.filter(entry => entry.id !== project.id))
        }
      }
      return false
    } finally {
      setOperations(current => current.filter(entry => entry !== operation))
    }
  }

  function api(path, options) {
    return request(path, { ...options, account: session.account })
  }

  const loadTaskImages = useCallback((id, signal) =>
    request('/projects/' + encodeURIComponent(project.id) + '/tasks/' + encodeURIComponent(id) + '/images',
      { account: session.account, signal }), [project.id, session.account])

  function reviewCode(target, signal) {
    return api('/ai/projects/' + project.id + '/review', {
      method: 'POST', body: target, signal, timeout: 105_000,
    })
  }

  const completeCode = useCallback(async (target, signal) => {
    const data = await request('/ai/projects/' + encodeURIComponent(project.id) + '/complete', {
      method: 'POST', account: session.account, body: target, signal, timeout: 15_000,
    })
    return data?.completion || ''
  }, [project.id, session.account])

  function suggestChangelog(target) {
    return api('/ai/projects/' + encodeURIComponent(project.id) + '/changelog', {
      method: 'POST', body: target, timeout: 45_000,
    })
  }

  const rememberProject = useCallback(next => {
    if (next.legacyId) {
      setProjectId(current => (current === next.legacyId ? next.id : current))
      if (localStorage.getItem('codence-live-project') === next.legacyId)
        localStorage.setItem('codence-live-project', next.id)
    }
    setProjects(current =>
      current.some(entry => entry.id === next.id || entry.id === next.legacyId)
        ? current.map(entry =>
            (entry.id === next.id || entry.id === next.legacyId) &&
            (next.revision || 0) >= (entry.revision || 0)
              ? next
              : entry
          )
        : [...current, next]
    )
  }, [])

  const forgetProject = useCallback(id => {
    setProjects(current => current.filter(entry => entry.id !== id))
    setNotice('This project is no longer available to your account.')
  }, [])

  const syncStatus = useProjectSync({
    account: user ? session.account : null,
    projectId: project.id,
    revision: project.revision,
    onProject: rememberProject,
    onRemoved: forgetProject,
  })

  const onlineIds = usePresence({
    account: user ? session.account : null,
    projectId: project.id,
    userId: user?.id,
  })

  async function refreshNotifications() {
    rememberProject(await api('/projects/' + project.id))
  }

  async function changeProject(path, method, body) {
    try {
      const result = await api('/projects/' + project.id + path, { method, body })
      if (result?.project) rememberProject(result.project)
      return result
    } catch (error) {
      if (!error.data?.conflict) throw error
      rememberProject(error.data.project)
      return error.data
    }
  }

  function requestSignOut() {
    setConfirmSignOut(true)
  }

  async function signOut() {
    if (
      (await perform(async () => {
        await logout()
        return true
      })) === false
    )
      return
    exitWorkspace()
  }

  function exitWorkspace() {
    setProjects([])
    setProjectId('')
    setPending(null)
    go('sign-in')
  }

  async function deleteAccount(credentials) {
    await deleteCurrentAccount(session.account, credentials)
    aiRequest.current?.controller.abort()
    aiRequest.current = null
    setActiveAiChat(null)
    try {
      localStorage.removeItem('codence-ai-history:' + chatOwner)
      const prefix = 'codence-notifications:' + user.id + ':'
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(prefix)) localStorage.removeItem(key)
      }
    } catch {
      // The account is already deleted if browser storage is unavailable.
    }
    exitWorkspace()
    await logout()
  }

  async function selectProject(id) {
    const detail = await perform(() => api('/projects/' + id), 'Opening project…')
    if (!detail) return
    rememberProject(detail)
    setProjectId(detail.id)
    localStorage.setItem('codence-live-project', detail.id)
    setSelectedPath('')
    setPending(null)
    go('overview')
  }

  async function openPublicProject(id, fromUserId = '') {
    if (projects.some(entry => entry.id === String(id))) {
      await selectProject(id)
      return
    }
    const detail = await perform(() => api('/projects/' + id), 'Opening public project…')
    if (!detail) return
    setPublicProject({ detail, fromUserId })
    go('public-project')
  }

  async function createProject(name, description, visibility = 'private') {
    const next = await perform(
      () => api('/projects', { method: 'POST', body: { name, description, visibility } }),
      'Creating project…'
    )
    if (next) {
      rememberProject(next)
      setProjectId(next.id)
      localStorage.setItem('codence-live-project', next.id)
      setSelectedPath('')
      setPending(null)
      go('overview')
    }
  }

  function openFile(path, pageName = 'files') {
    setSelectedPath(path)
    go(pageName, { file: path })
  }

  function openTask(id) {
    go('task-details', { task: id })
  }

  async function saveTask(taskData) {
    const path = taskData.id ? '/tasks/' + encodeURIComponent(taskData.id) : '/tasks'
    const body = project.canManageTasks ? taskData : { status: taskData.status }
    const result = await perform(
      () => changeProject(path, taskData.id ? 'PATCH' : 'POST', body),
      'Saving task…'
    )
    if (result) {
      if (!taskData.id && (taskData.linkedPaths?.length || taskData.upload || taskData.imageChanges?.add.length))
        go('task-details', { task: result.taskId })
      else go('tasks')
    }
  }

  async function removeTask(id) {
    if (
      await perform(
        () => changeProject('/tasks/' + encodeURIComponent(id), 'DELETE'),
        'Deleting task…'
      )
    )
      go('tasks')
  }

  async function linkFilesToTask(taskId, paths) {
    return perform(
      () => changeProject('/tasks/' + encodeURIComponent(taskId) + '/files', 'POST', { paths }),
      'Linking files…'
    )
  }

  async function removeFile(path) {
    const base = project.files.find(file => file.path === path)?.versions[0].number
    const query = new URLSearchParams({ path, base })
    const result = await perform(() => changeProject('/files?' + query, 'DELETE'), 'Removing file…')
    if (!result) return false
    if (result.alreadyRemoved) {
      setNotice('File not found in the latest project. The project has been refreshed.')
      return false
    }
    setSelectedPath('')
    go('files')
    return true
  }

  async function removeFolder(path) {
    const prefix = path + '/'
    const query = new URLSearchParams({ path, revision: project.revision })
    const result = await perform(() => changeProject('/folders?' + query, 'DELETE'), 'Deleting folder…')
    if (!result) return false
    if (result.alreadyRemoved) {
      setNotice('Folder not found in the latest project. The project has been refreshed.')
      return false
    }
    setPending(current => (current?.path.startsWith(prefix) ? null : current))
    if (file?.path.startsWith(prefix)) {
      setSelectedPath('')
      go('files')
    }
    return true
  }

  const searchInviteRecipients = useCallback((query, signal) => request('/projects/' + project.id + '/invites/recipients', {
    account: session.account, method: 'POST', body: { query }, signal,
  }), [project.id, session.account])

  const loadInvitation = useCallback((invitation, signal) => request('/projects/' + invitation.id + '/invites/preview', {
    account: session.account, method: 'POST', body: { token: invitation.token }, signal,
  }), [session.account])

  const loadContributions = useCallback((year, signal) => request('/me/contributions?year=' + encodeURIComponent(year || 'last'), {
    account: session.account, signal,
  }), [session.account])

  const searchUsers = useCallback((query, signal) => request('/users/search?q=' + encodeURIComponent(query || ''), {
    account: session.account, signal,
  }), [session.account])

  const loadUserProfile = useCallback((userId, year, signal) => request(
    '/users/' + encodeURIComponent(userId) + '/profile?year=' + encodeURIComponent(year || 'last'),
    { account: session.account, signal }
  ), [session.account])

  function openUserProfile(targetId) {
    if (!targetId) return
    if (targetId === user?.id) go('account')
    else go('profile', { user: targetId })
  }

  async function invite(member) {
    return changeProject('/invites', 'POST', member)
  }

  function reviewUpload(draft) {
    const existingFile = project.files.find(entry => entry.path === draft.path)
    const nextDraft = { ...draft, id: draft.id || crypto.randomUUID() }
    setPending(nextDraft)
    if (existingFile && draft.base === null) {
      go('duplicate')
    } else if (existingFile && existingFile.versions[0].number !== draft.base) {
      go('conflict', { draft: nextDraft.id })
      saveDraft(nextDraft)
    } else {
      go('review-upload', { draft: nextDraft.id })
    }
  }

  function resumeDraft(draft, reviewInboxView) {
    const savedFile = project.files.find(entry => entry.path === draft.path)
    setPending(null)
    go((savedFile?.versions[0].number ?? null) !== draft.base ? 'conflict' : 'review-upload', {
      draft: draft.id,
      ...(reviewInboxView ? { from: 'reviews', view: reviewInboxView } : {}),
    })
  }

  async function saveDraft(draft) {
    const result = await perform(() => changeProject('/drafts', 'POST', draft), 'Saving draft…')
    if (result) setPending(current => (current?.id === draft.id ? null : current))
    return Boolean(result)
  }

  async function postReviewComment(target, content, thread = {}) {
    if (target.draft && !drafts.some(entry => entry.id === target.draft.id)) {
      if (!(await saveDraft(target.draft))) return false
    }
    const endpoint = target.draft
      ? '/drafts/' + encodeURIComponent(target.draft.id) + '/comments'
      : '/files/comments'
    const result = await perform(() => changeProject(endpoint, 'POST', {
      content, path: target.path, version: target.version, ...thread,
    }), 'Posting comment…')
    if (result && target.draft) setPending(null)
    return Boolean(result)
  }

  async function resolveReviewThread(target, threadId, resolved) {
    const endpoint = target.draft
      ? '/drafts/' + encodeURIComponent(target.draft.id) + '/comments'
      : '/files/comments'
    return Boolean(await perform(() => changeProject(endpoint, 'PATCH', {
      path: target.path, version: target.version, threadId, resolved,
    }), resolved ? 'Resolving thread…' : 'Reopening thread…'))
  }

  async function decideReview(draft, status, note) {
    return Boolean(await perform(() => changeProject(
      '/drafts/' + encodeURIComponent(draft.id) + '/decision', 'POST',
      { submissionId: draft.submissionId, status, note }
    ), status === 'approved' ? 'Approving draft…' : 'Requesting changes…'))
  }

  async function postTaskComment(id, content) {
    return Boolean(await perform(
      () => changeProject('/tasks/' + encodeURIComponent(id) + '/comments', 'POST', { content }),
      'Posting task comment…'
    ))
  }

  async function publish(draft, restoreVersion) {
    const result = await perform(
      () =>
        changeProject(restoreVersion ? '/restore' : '/publish', 'POST', {
          ...draft,
          id: draft.id || crypto.randomUUID(),
          version: restoreVersion,
        }),
      restoreVersion ? 'Restoring version…' : 'Publishing changes…'
    )
    if (!result) return
    setPending(null)
    if (result.conflict) go('conflict', { draft: result.draftId })
    else openFile(result.published, 'published')
  }

  async function submitDraft(draft) {
    const result = await perform(
      () => changeProject('/drafts/submit', 'POST', draft),
      'Submitting for review…'
    )
    if (!result) return
    setPending(null)
    if (result.conflict) go('conflict', { draft: result.draftId })
    else go('reviews', { view: 'mine' })
  }

  async function publishSubmitted(draft) {
    const result = await perform(
      () =>
        changeProject('/drafts/' + encodeURIComponent(draft.id) + '/publish', 'POST', {
          submissionId: draft.submissionId,
        }),
      'Publishing submitted draft…'
    )
    if (!result) return
    if (result.returnedToAuthor) go('overview', { returned: 'yes' })
    else openFile(result.published, 'published')
  }

  async function addFiles(entries) {
    const endpoint = project.canPublish ? '/files/batch' : '/drafts/batch'
    const result = await perform(
      () => changeProject(endpoint, 'POST', { entries }),
      'Uploading folder…'
    )
    if (result?.published) openFile(result.published)
    else if (result?.draftId) go('review-upload', { draft: result.draftId })
  }

  function send(prompt, retryId) {
    if (!chatOwner || !project.canAskAI || selectionError || (!project.files.length && !project.canDraft)) return false
    const updatedAt = Date.now()
    if (aiRequest.current) return false
    const questionId = retryId || crypto.randomUUID()
    const controller = new AbortController()
    const attempt = { chatKey, projectId: project.id, controller }
    aiRequest.current = attempt
    setActiveAiChat(chatKey)
    setChats(current => ({
      ...current,
      [chatKey]: {
        ...current[chatKey],
        selection,
        title: current[chatKey]?.title || prompt,
        updatedAt,
        messages: retryId
          ? (current[chatKey]?.messages || []).filter(message => message.questionId !== retryId)
          : [
              ...(current[chatKey]?.messages || []),
              { id: questionId, from: 'you', text: prompt },
            ],
      },
    }))
    const body = wholeProject || !file
      ? { scope: 'project', prompt }
      : { scope: 'file', path: file.path, prompt, ...(selection && { selection }) }
    const history = assistantHistory(chat?.messages, retryId)
    if (history.length) body.history = history

    async function requestReply() {
      try {
        const result = await api('/ai/projects/' + project.id + '/ask', {
          method: 'POST',
          body,
          signal: controller.signal,
          timeout: 105_000,
        })
        if (aiRequest.current !== attempt) return
        if (typeof result?.answer !== 'string' || !result.answer.trim()) {
          throw new Error('The AI returned an empty reply. Try again.')
        }
        if (result.project) rememberProject(result.project)
        setChats(current => !current[chatKey] ? current : ({
          ...current,
          [chatKey]: {
            ...current[chatKey],
            updatedAt: Date.now(),
            messages: [
              ...(current[chatKey]?.messages || []),
              {
                id: questionId + '-reply',
                questionId,
                from: 'assistant',
                text: result.answer,
                draftId: result.draftId,
                draftKind: result.draftKind,
                coverage: result.coverage,
              },
            ],
          },
        }))
      } catch (error) {
        if (aiRequest.current !== attempt) return
        const timedOut = ['ECONNABORTED', 'ETIMEDOUT'].includes(error.cause?.code)
        setChats(current => !current[chatKey] ? current : ({
          ...current,
          [chatKey]: {
            ...current[chatKey],
            messages: [
              ...(current[chatKey]?.messages || []),
              {
                id: questionId + '-reply',
                questionId,
                from: 'assistant',
                error: true,
                prompt,
                text: timedOut
                  ? 'The AI took too long to reply. Try again or ask a more specific question.'
                  : error.message,
              },
            ],
          },
        }))
      } finally {
        if (aiRequest.current === attempt) {
          aiRequest.current = null
          setActiveAiChat(null)
        }
      }
    }

    requestReply()
    return true
  }

  function openChat(scope, path, id, range) {
    const params = path ? { file: path } : scope === 'file' ? { scope: 'file' } : {}
    if (id !== 'default') params.chat = id
    if (range) Object.assign(params, range)
    go('ask-ai', params)
  }

  function removeChats(entry) {
    if (!deleteChats(project.id, entry?.key)) {
      setNotice('Could not delete chat history. Check that browser storage is available and try again.')
      return false
    }
    const pendingRequest = aiRequest.current
    if (pendingRequest?.projectId === project.id && (!entry || pendingRequest.chatKey === entry.key)) {
      aiRequest.current = null
      pendingRequest.controller.abort()
      setActiveAiChat(null)
    }
    if (!entry || entry.key === chatKey) {
      openChat(wholeProject ? 'project' : 'file', file?.path, crypto.randomUUID(), selection)
    }
    return true
  }

  async function chooseProvider(label, credentials = {}) {
    const result = await perform(
      () =>
        api('/ai/settings', {
          method: 'PUT',
          body: { provider: providerIds[providers.indexOf(label)], ...credentials },
        }),
      'Saving AI settings…'
    )
    if (result) {
      setProviderId(result.provider)
      setAiSettings(result)
    }
    return Boolean(result)
  }

  async function removeProviderKey(label) {
    const id = providerIds[providers.indexOf(label)]
    const result = await perform(
      () => api('/ai/settings/credentials/' + id, { method: 'DELETE' }),
      'Removing saved API key…'
    )
    if (result) {
      setProviderId(result.provider)
      setAiSettings(result)
    }
    return Boolean(result)
  }

  function refreshAccount() {
    return perform(() => session.refresh(session.account, true), 'Checking email verification…')
  }

  async function joinProject() {
    if (!invitation) return
    const joined = await perform(() =>
      api('/projects/' + invitation.id + '/join', {
        method: 'POST',
        body: { token: invitation.token },
      })
    )
    if (!joined) return
    rememberProject(joined)
    setInvitation(null)
    await selectProject(joined.id)
  }

  const signOutDialog = confirmSignOut && (
    <ConfirmDialog
      title="Sign out of Codence?"
      confirmLabel="Sign out"
      confirmKind="primary"
      confirm={async () => {
        try {
          await signOut()
        } finally {
          setConfirmSignOut(false)
        }
      }}
      dismiss={() => setConfirmSignOut(false)}
    >
      <p>You'll need to sign in again to open your workspace.</p>
    </ConfirmDialog>
  )

  if (session.loading || (user && loadingProjects)) return <WorkspaceLoading />
  if (session.account && !user && session.error)
    return (
      <main className="workspace-loading">
        <div className="auth-box">
          <p role="alert">{session.error}</p>
          <Button onClick={refreshAccount}>Retry</Button>
          <Button onClick={requestSignOut}>Sign out</Button>
        </div>
        {signOutDialog}
      </main>
    )
  if (!user) return <Auth key={page} page={page} invitation={invitation} />
  if (!user.emailVerified && !user.signInMethods?.includes('Google')) {
    return (
      <main className="workspace-loading">
        <div className="auth-box stack-form">
          <h1>Verify your email</h1>
          <p className="muted">
            Confirm <strong>{user.email}</strong> before using Codence. Check your inbox or spam folder for the verification link.
          </p>
          {notice && <p className="notice" role="status">{notice}</p>}
          <div className="actions">
            <Button kind="primary" onClick={() => refreshAccount(true)}>
              I’ve verified my email
            </Button>
            <Button
              onClick={async () => {
                const res = await resendVerificationEmail(user.email).catch(() => null)
                if (!res || res.via === 'firebase') await verifyEmail()
                setNotice(`Verification link sent to ${user.email}.`)
              }}
            >
              Resend verification email
            </Button>
            <Button onClick={requestSignOut}>Sign out</Button>
          </div>
        </div>
        {signOutDialog}
      </main>
    )
  }

  let screen
  switch (page) {
    case 'overview':
      screen = <Overview project={project} go={go} openFile={openFile} />
      break
    case 'projects':
      screen = <Projects projects={projects} go={go} selectProject={selectProject} />
      break
    case 'join':
      screen = invitation ? (
        <JoinProject
          user={user}
          join={joinProject}
          go={go}
          invitation={invitation}
          loadInvitation={loadInvitation}
        />
      ) : (
        <Projects projects={projects} go={go} selectProject={selectProject} />
      )
      break
    case 'account':
      screen = (
        <Account
          user={user}
          projects={projects}
          selectProject={selectProject}
          go={go}
          loadContributions={loadContributions}
          searchUsers={searchUsers}
          openUserProfile={openUserProfile}
          deleteAccount={deleteAccount}
          updatePhoto={photoURL => {
            return perform(async () => {
              await api('/me/photo', { method: photoURL ? 'PUT' : 'DELETE', body: photoURL ? { photoURL } : undefined })
              await session.refresh()
              if (project.id) await refreshNotifications()
              return true
            }, 'Updating profile photo…')
          }}
          updateProfile={async changes => {
            const profile = await api('/me', { method: 'PATCH', body: changes })
            await session.refresh(session.account, changes.displayName !== undefined)
            return profile
          }}
        />
      )
      break
    case 'profile':
      screen = (
        <UserProfile
          targetUserId={route.params.get('user')}
          currentUserId={user.id}
          loadUserProfile={loadUserProfile}
          selectProject={id => openPublicProject(id, route.params.get('user'))}
          go={go}
        />
      )
      break
    case 'public-project':
      screen = (
        <PublicProject
          project={publicProject?.detail}
          backToProfile={() =>
            publicProject?.fromUserId ? openUserProfile(publicProject.fromUserId) : go('account')
          }
          go={go}
        />
      )
      break
    case 'new-project':
      screen = <ProjectForm go={go} createProject={createProject} />
      break
    case 'files':
      screen = (
        <Files
          project={project}
          file={file}
          fileOpened={route.params.has('file')}
          go={go}
          openFile={openFile}
          removeFile={removeFile}
          removeFolder={removeFolder}
          askAboutLines={(path, range) => openChat('file', path, crypto.randomUUID(), range)}
        />
      )
      break
    case 'edit-file':
      screen = (
        <EditFile
          file={file}
          go={go}
          reviewUpload={reviewUpload}
          completeCode={project.canAskAI && project.canDraft && aiAutocomplete ? completeCode : undefined}
        />
      )
      break
    case 'history':
      screen = (
        <History
          file={file}
          project={project}
          user={user}
          postComment={postReviewComment}
          resolveThread={resolveReviewThread}
          go={go}
          compare={number => go('review', { file: file.path, v: number })}
        />
      )
      break
    case 'review':
      screen = (
        <Review
          file={file}
          project={project}
          user={user}
          postComment={postReviewComment}
          resolveThread={resolveReviewThread}
          before={before}
          task={task}
          go={go}
          openTask={openTask}
          canRestore={project.canRestore}
          reviewCode={reviewCode}
          restore={version =>
            publish(
              {
                ...version,
                path: file.path,
                base: latest.number,
                note: `Restored v${version.number}`,
              },
              version.number
            )
          }
        />
      )
      break
    case 'upload':
      screen = (
        <Upload
          key={project.id + ':' + (route.params.get('task') || '')}
          project={project}
          file={file}
          preferredMode={route.params.get('mode') === 'version' ? 'version' : 'new'}
          initialUpload={route.params.has('reuse') ? pending : null}
          initialTaskId={
            project.tasks.some(task => task.id === route.params.get('task'))
              ? route.params.get('task')
              : ''
          }
          go={go}
          reviewUpload={reviewUpload}
          addFiles={addFiles}
        />
      )
      break
    case 'duplicate':
      screen = (
        <Duplicate
          draft={upload}
          go={go}
          onUpdate={() => {
            setPending({ ...upload, base: uploadFile.versions[0].number })
            go('upload', { mode: 'version', reuse: 'yes' })
          }}
        />
      )
      break
    case 'rename':
      screen = <RenameUpload draft={upload} project={project} go={go} reviewUpload={reviewUpload} />
      break
    case 'conflict':
    case 'review-upload':
      screen = (
        <ReviewUpload
          draft={upload}
          draftSaved={drafts.some(entry => entry.id === upload.id)}
          file={uploadFile}
          project={project}
          go={go}
          publish={publish}
          saveDraft={saveDraft}
          updateDraft={setPending}
          submitDraft={submitDraft}
          publishSubmitted={publishSubmitted}
          postComment={postReviewComment}
          resolveThread={resolveReviewThread}
          decideReview={decideReview}
          completeCode={project.canAskAI && project.canDraft && aiAutocomplete ? completeCode : undefined}
          suggestChangelog={project.canAskAI && project.canDraft ? suggestChangelog : undefined}
          fromReviewInbox={route.params.get('from') === 'reviews'}
          reviewInboxView={route.params.get('view')}
          userId={user.id || user.email}
          ownDraft={!upload.authorId || upload.authorId === (user.id || user.email)}
          reviewCode={reviewCode}
          readOnly={Boolean(upload.authorId && upload.authorId !== (user.id || user.email))}
          discardDraft={async () => {
            if (await perform(() => changeProject('/drafts/' + encodeURIComponent(upload.id), 'DELETE'))) {
              setPending(null)
              go('overview')
            }
          }}
        />
      )
      break
    case 'reviews':
      screen = <ReviewInbox project={project} user={user} go={go}
        view={route.params.get('view')} resumeDraft={resumeDraft} />
      break
    case 'published':
      screen = <Published file={file} project={project} go={go} />
      break
    case 'tasks':
      screen = <Tasks key={project.id} project={project} user={user} go={go} openTask={openTask} />
      break
    case 'new-task':
    case 'task-details':
      screen = (
        <TaskForm
          key={project.id + ':' + (page === 'task-details' ? task.id : 'new-task')}
          task={page === 'task-details' ? task : null}
          project={project}
          user={user}
          go={go}
          saveTask={saveTask}
          removeTask={removeTask}
          openFile={openFile}
          reviewUpload={reviewUpload}
          linkFiles={linkFilesToTask}
          postComment={postTaskComment}
          loadImages={loadTaskImages}
        />
      )
      break
    case 'members':
      screen = (
        <Members
          project={project}
          go={go}
          user={user}
          onlineIds={onlineIds}
          openUserProfile={openUserProfile}
          updateVisibility={
            project.canManage
              ? visibility =>
                  perform(
                    () =>
                      changeProject('', 'PATCH', {
                        name: project.name,
                        description: project.description,
                        visibility,
                      }),
                    visibility === 'public' ? 'Making project public…' : 'Making project private…'
                  )
              : null
          }
          manage={
            project.canManage
              ? {
                  access: (id, role, permissions) =>
                    perform(
                      () =>
                        changeProject('/members/' + encodeURIComponent(id), 'PATCH', {
                          role,
                          permissions,
                        }),
                      'Saving member access…'
                    ),
                  remove: id =>
                    perform(() => changeProject('/members/' + encodeURIComponent(id), 'DELETE')),
                  revoke: id =>
                    perform(() => changeProject('/invites/' + encodeURIComponent(id), 'DELETE')),
                  update: (name, description) =>
                    perform(() => changeProject('', 'PATCH', { name, description })),
                  delete: () =>
                    perform(async () => {
                      await changeProject('', 'DELETE')
                      setProjects(current => current.filter(entry => entry.id !== project.id))
                      const next = projects.find(entry => entry.id !== project.id)
                      if (next) await selectProject(next.id)
                      else setProjectId('')
                      go('projects')
                    }),
                }
              : null
          }
        />
      )
      break
    case 'invite':
      screen = <Invite project={project} go={go} invite={invite} searchRecipients={searchInviteRecipients} />
      break
    case 'ask-ai':
      screen = (
        <AskAI
          files={project.files}
          file={file}
          wholeProject={wholeProject}
          selectScope={scope => {
            if ((scope === 'project') !== wholeProject) openChat(scope, '', 'default')
          }}
          selectFile={path => openFile(path, 'ask-ai')}
          canUpload={project.canDraft}
          canAskAI={project.canAskAI}
          go={go}
          messages={chat?.messages || []}
          send={send}
          provider={provider}
          busy={aiBusy}
          drafts={drafts}
          chatKey={chatKey}
          history={project.canAskAI ? recentChats(chats, project) : []}
          hasHistory={project.canAskAI && hasProjectChats(chats, project.id)}
          selectChat={entry => openChat(entry.scope, entry.path, entry.thread, entry.selection)}
          newChat={() => openChat(wholeProject ? 'project' : 'file', file?.path, crypto.randomUUID(), selection)}
          removeChats={removeChats}
          selection={selection}
          selectedCode={excerpt?.content}
          selectionError={selectionError}
          clearSelection={() => openChat('file', file?.path, 'default')}
        />
      )
      break
    case 'settings':
      screen = <Settings theme={theme} setTheme={setTheme} provider={provider} go={go} />
      break
    case 'ai-settings':
      screen = (
        <AISettings
          provider={provider}
          chooseProvider={chooseProvider}
          autocomplete={aiAutocomplete}
          setAutocomplete={setAiAutocomplete}
          go={go}
          settings={aiSettings}
          loading={loadingAiSettings}
          error={aiSettingsError}
          retry={() => setAiSettingsReload(value => value + 1)}
        />
      )
      break
    case 'provider':
      screen = (
        <ProviderForm
          provider={route.params.get('name') || provider}
          chooseProvider={chooseProvider}
          go={go}
          settings={aiSettings}
          loading={loadingAiSettings}
          error={aiSettingsError}
          retry={() => setAiSettingsReload(value => value + 1)}
          removeKey={removeProviderKey}
        />
      )
      break
    default:
      screen = null
  }

  const noFiles =
    !project.files.length &&
    ['overview', 'tasks', 'task-details', 'members', 'ask-ai'].includes(page)
  const busy = operations.at(-1)
  const screenKey = [page, project.id, page === 'ask-ai' ? '' : route.params.toString()].join(':')
  return (
    <OperationBusy.Provider value={Boolean(busy)}>
      <Workspace
        page={page}
        reviewFromInbox={route.params.get('from') === 'reviews'}
        project={project}
        user={user}
        signOut={requestSignOut}
        resumeDraft={resumeDraft}
        go={go}
        openFile={openFile}
        refreshNotifications={project.id ? refreshNotifications : undefined}
        syncStatus={project.id ? syncStatus : undefined}
        onlineIds={onlineIds}
      >
        {busy && (
          <div className="operation-status" role="status">
            <Spinner />
            {busy.label}
          </div>
        )}
        {notice && (
          <p className="notice global-notice" role="alert">
            {notice}
          </p>
        )}
        {noFiles && (
          <div className="notice global-notice" role="status">
            <span className="grow">
              {project.id
                ? 'This project has no published files yet. You can still use Tasks and Members.'
                : 'Create or open a project to start adding files, tasks, and members.'}
            </span>
            {!project.id && (
              <Button kind="compact" onClick={() => go('projects')}>
                My projects
              </Button>
            )}
            {project.canDraft && (
              <Button kind="compact" onClick={() => go('upload')}>
                Upload files
              </Button>
            )}
          </div>
        )}
        {page === 'overview' && route.params.has('submitted') && (
          <p className="notice global-notice" role="status">
            Draft submitted for review.
          </p>
        )}
        {page === 'overview' && route.params.has('returned') && (
          <p className="notice global-notice" role="status">
            The file changed. The draft was returned to its author to resolve the conflict.
          </p>
        )}
        <React.Fragment key={screenKey}>{screen}</React.Fragment>
      </Workspace>
      {signOutDialog}
    </OperationBusy.Provider>
  )
}
