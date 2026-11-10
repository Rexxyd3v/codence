import React, { useCallback, useEffect, useRef, useState } from 'react'
import Workspace, { pageNames } from './components/Workspace.jsx'
import Auth, { authPages } from './pages/Auth.jsx'
import Overview from './pages/Overview.jsx'
import { EditFile, Files, History, Review } from './pages/Files.jsx'
import { Tasks, TaskForm } from './pages/Tasks.jsx'
import { Invite, Members, ProjectForm, Projects } from './pages/Team.jsx'
import { Duplicate, Published, RenameUpload, ReviewUpload, Upload } from './pages/Upload.jsx'
import { AIEdit, AISettings, AskAI, ProviderForm, providers } from './pages/Assistant.jsx'
import { starterProjects } from './data/demo.js'
import { useStoredState } from './data/storage.js'
import { request } from './services/api.js'
import { demoMode, logout, verifyEmail } from './services/firebase.js'
import { useAccount } from './hooks/useAccount.js'
import { useProjectSync } from './hooks/useProjectSync.js'
import { Account, JoinProject } from './pages/Account.jsx'
import Settings from './pages/Settings.jsx'
import WorkspaceLoading from './components/WorkspaceLoading.jsx'
import { addTaskFileLinks } from './data/taskFiles.js'
import { Button, OperationBusy, Spinner } from './components/ui.jsx'
import { createInvitationLink, invitationBaseUrl } from './data/invitationLink.js'
import EmailAction from './pages/EmailAction.jsx'
import { readEmailAction } from './data/emailAction.js'
import ConfirmDialog from './components/ConfirmDialog.jsx'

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

function publicationDate() {
  return new Date().toLocaleString('en', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export default function App() {
  const [emailAction] = useState(() => readEmailAction(window.location.href))
  return emailAction ? <EmailAction action={emailAction} /> : <WorkspaceApp />
}

function WorkspaceApp() {
  const [route, setRoute] = useState(readRoute)
  const [demoUser, setUser] = useStoredState('codence-user', null)
  const [demoProjects, setProjects] = useStoredState('codence-projects', starterProjects)
  const [demoProjectId, setProjectId] = useStoredState('codence-project', starterProjects[0].id)
  const [demoNextProjectId, setNextProjectId] = useStoredState('codence-next-project-id', 1)
  const [demoProvider, setProvider] = useStoredState('codence-provider', providers[0])
  const [savedTheme, setTheme] = useStoredState('codence-theme', 'dark')
  const session = useAccount()
  const user = demoMode ? demoUser : session.profile
  const theme = savedTheme === 'light' ? 'light' : 'dark'
  const displayedTheme = user ? theme : 'dark'
  const [liveProjects, setLiveProjects] = useState([])
  const [liveProjectId, setLiveProjectId] = useState('')
  const [liveProvider, setLiveProvider] = useState('gemini')
  const [aiSettings, setAiSettings] = useState(null)
  const [loadingAiSettings, setLoadingAiSettings] = useState(false)
  const [aiSettingsError, setAiSettingsError] = useState('')
  const [aiSettingsReload, setAiSettingsReload] = useState(0)
  const [loadingProjects, setLoadingProjects] = useState(false)
  const [activeAiChat, setActiveAiChat] = useState(null)
  const aiRequest = useRef(null)
  const [invitation, setInvitation] = useState(null)
  const projects = demoMode ? demoProjects : liveProjects
  const projectId = demoMode ? demoProjectId : liveProjectId
  const provider = demoMode
    ? demoProvider
    : providers[providerIds.indexOf(liveProvider)] || providers[0]
  const [selectedPath, setSelectedPath] = useState('')
  const [pending, setPending] = useState(null)
  const [chats, setChats] = useState({})
  const [notice, setNotice] = useState('')
  const [operations, setOperations] = useState([])
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const currentProject =
    projects.find(entry => entry.id === projectId) || projects[0] || emptyProject
  const role = demoMode
    ? 'Owner'
    : currentProject.members.find(member => member.id === user?.id)?.role
  const allows = permission =>
    Boolean(currentProject.id && (demoMode || currentProject.access?.includes(permission)))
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
  const assistantPage = ['ask-ai', 'ai-edit'].includes(route.page)
  const file = assistantPage ? selectedFile : selectedFile || project.files[0]
  const latest = file?.versions[0]
  const before =
    file?.versions.slice(1).find(version => String(version.number) === route.params.get('v')) ||
    file?.versions[1]
  const task = project.tasks.find(
    entry => entry.id === (route.params.get('task') || latest?.taskId)
  )
  const chatKey = JSON.stringify([project.id, wholeProject ? 'project' : 'file', file?.path])
  const aiBusy = activeAiChat === chatKey
  const chat = chats[chatKey] || { messages: [], suggestion: null }
  const suggestion = chat.suggestion?.base === latest?.number ? chat.suggestion : null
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
  if (user && page === 'ai-edit' && !suggestion) page = 'ask-ai'
  const viewingAiSettings = Boolean(user && ['ai-settings', 'provider'].includes(page))

  useEffect(() => {
    if (demoMode || !viewingAiSettings || !session.account) return
    const controller = new AbortController()
    setLoadingAiSettings(true)
    setAiSettingsError('')
    request('/ai/settings', { account: session.account, signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return
        setAiSettings(result)
        setLiveProvider(result.provider)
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
    setChats({})
    return () => {
      aiRequest.current?.controller.abort()
      aiRequest.current = null
    }
  }, [session.account])

  useEffect(() => {
    if (demoMode || route.page !== 'join') return
    const id = route.params.get('project')
    const token = route.params.get('token')
    if (id && token) setInvitation({ id, token })
  }, [route])

  useEffect(() => {
    if (demoMode || !user?.id || !session.account) return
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
            setLiveProjects(list.map(entry => (entry.id === detail.id ? detail : entry)))
            setLiveProjectId(detail.id)
            localStorage.setItem('codence-live-project', detail.id)
          }
        } else if (!cancelled) setLiveProjects([])
        if (!cancelled) setLiveProvider(user.provider || 'gemini')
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
    if (!demoMode && user && invitation && authPages.includes(route.page))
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
      if (!demoMode && project.id && [403, 404, 409].includes(error.status)) {
        try {
          rememberProject(await api('/projects/' + project.id))
        } catch (refreshError) {
          if (refreshError.status === 404)
            setLiveProjects(current => current.filter(entry => entry.id !== project.id))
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

  const rememberProject = useCallback(next => {
    if (next.legacyId) {
      setLiveProjectId(current => (current === next.legacyId ? next.id : current))
      if (localStorage.getItem('codence-live-project') === next.legacyId)
        localStorage.setItem('codence-live-project', next.id)
    }
    setLiveProjects(current =>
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
    setLiveProjects(current => current.filter(entry => entry.id !== id))
    setNotice('This project is no longer available to your account.')
  }, [])

  const syncStatus = useProjectSync({
    account: !demoMode && user ? session.account : null,
    projectId: project.id,
    revision: project.revision,
    onProject: rememberProject,
    onRemoved: forgetProject,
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

  function signIn(account) {
    setUser(account)
    go('overview')
  }

  function requestSignOut() {
    setConfirmSignOut(true)
  }

  async function signOut() {
    if (demoMode) setUser(null)
    else {
      if (
        (await perform(async () => {
          await logout()
          return true
        })) === false
      )
        return
      setLiveProjects([])
      setLiveProjectId('')
    }
    setPending(null)
    setChats({})
    go('sign-in')
  }

  function saveProjects(nextProjects) {
    try {
      setProjects(nextProjects)
      return true
    } catch {
      setNotice('This browser is out of storage. Your latest change is still open on this page.')
      return false
    }
  }

  function updateProject(changes) {
    return saveProjects(
      projects.map(entry => (entry.id === project.id ? { ...project, ...changes } : entry))
    )
  }

  async function selectProject(id) {
    if (demoMode) setProjectId(id)
    else {
      const detail = await perform(() => api('/projects/' + id), 'Opening project…')
      if (!detail) return
      rememberProject(detail)
      setLiveProjectId(detail.id)
      localStorage.setItem('codence-live-project', detail.id)
    }
    setSelectedPath('')
    setPending(null)
    go('overview')
  }

  async function createProject(name, description) {
    if (!demoMode) {
      const next = await perform(
        () => api('/projects', { method: 'POST', body: { name, description } }),
        'Creating project…'
      )
      if (next) {
        rememberProject(next)
        setLiveProjectId(next.id)
        localStorage.setItem('codence-live-project', next.id)
        setSelectedPath('')
        setPending(null)
        go('overview')
      }
      return
    }
    const id = String(
      Math.max(
        Number(demoNextProjectId) || 1,
        ...projects.map(project => (Number(project.id) || 0) + 1)
      )
    )
    if (
      saveProjects([
        ...projects,
        { id, name, description, members: [user], tasks: [], files: [], activity: [] },
      ])
    ) {
      setNextProjectId(Number(id) + 1)
      selectProject(id)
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
    if (!demoMode) {
      const path = taskData.id ? '/tasks/' + encodeURIComponent(taskData.id) : '/tasks'
      const body = project.canManageTasks ? taskData : { status: taskData.status }
      const result = await perform(
        () => changeProject(path, taskData.id ? 'PATCH' : 'POST', body),
        'Saving task…'
      )
      if (result) {
        if (!taskData.id && (taskData.linkedPaths?.length || taskData.upload))
          go('task-details', { task: result.taskId })
        else go('tasks')
      }
      return
    }
    const nextNumber =
      project.nextTaskNumber ||
      Math.max(0, ...project.tasks.map(entry => Number(entry.id.split('-')[1]))) + 1
    const id = taskData.id || 'SP-' + String(nextNumber).padStart(2, '0')
    const { linkedPaths = [], upload, ...fields } = taskData
    const tasks = taskData.id
      ? project.tasks.map(entry => (entry.id === id ? fields : entry))
      : [...project.tasks, { ...fields, id }]
    let taskFileLinks = addTaskFileLinks(project.taskFileLinks, id, linkedPaths)
    let files = project.files
    let activity = project.activity
    if (upload) {
      const current = files.find(file => file.path === upload.path)
      if ((current?.versions[0]?.number ?? null) !== upload.base) {
        setNotice('The file changed. Choose its latest version before creating this task.')
        return
      }
      const version = {
        number: (current?.versions[0]?.number || 0) + 1,
        content: upload.content,
        author: user.name,
        date: publicationDate(),
        taskId: id,
        note: fields.title,
      }
      files = current
        ? files.map(file =>
            file.path === upload.path ? { ...file, versions: [version, ...file.versions] } : file
          )
        : [
            ...files,
            { path: upload.path, name: upload.path.split('/').at(-1), versions: [version] },
          ]
      for (const linkedTask of new Set([current?.versions[0]?.taskId, id].filter(Boolean)))
        taskFileLinks = addTaskFileLinks(taskFileLinks, linkedTask, [upload.path])
      activity = [
        {
          path: upload.path,
          author: user.name,
          date: version.date,
          note: fields.title,
          action: 'published v' + version.number,
        },
        ...activity,
      ].slice(0, 60)
    }
    if (
      updateProject({
        tasks,
        files,
        activity,
        taskFileLinks,
        nextTaskNumber: taskData.id ? nextNumber : nextNumber + 1,
      })
    ) {
      if (!taskData.id && (linkedPaths.length || upload)) go('task-details', { task: id })
      else go('tasks')
    }
  }

  async function removeTask(id) {
    if (!demoMode) {
      if (
        await perform(
          () => changeProject('/tasks/' + encodeURIComponent(id), 'DELETE'),
          'Deleting task…'
        )
      )
        go('tasks')
      return
    }
    const nextTaskNumber =
      project.nextTaskNumber ||
      Math.max(...project.tasks.map(entry => Number(entry.id.split('-')[1]))) + 1
    if (
      updateProject({
        tasks: project.tasks.filter(entry => entry.id !== id),
        nextTaskNumber,
        taskFileLinks: (project.taskFileLinks || []).filter(link => link.taskId !== id),
      })
    )
      go('tasks')
  }

  async function linkFilesToTask(taskId, paths) {
    if (!demoMode)
      return perform(
        () => changeProject('/tasks/' + encodeURIComponent(taskId) + '/files', 'POST', { paths }),
        'Linking files…'
      )
    return updateProject({ taskFileLinks: addTaskFileLinks(project.taskFileLinks, taskId, paths) })
  }

  async function removeFile(path) {
    if (!demoMode) {
      const base = project.files.find(file => file.path === path)?.versions[0].number
      const query = new URLSearchParams({ path, base })
      if (!(await perform(() => changeProject('/files?' + query, 'DELETE'), 'Removing file…')))
        return false
      setSelectedPath('')
      go('files')
      return true
    }
    const files = project.files.filter(entry => entry.path !== path)
    const activity = project.activity.filter(entry => entry.path !== path)
    if (
      !updateProject({
        files,
        activity,
        taskFileLinks: (project.taskFileLinks || []).filter(link => link.path !== path),
      })
    )
      return false
    if (files.length) openFile(files[0].path)
    else {
      setSelectedPath('')
      go('files')
    }
    return true
  }

  async function removeFolder(path) {
    const prefix = path + '/'
    if (demoMode) {
      const files = project.files.filter(file => !file.path.startsWith(prefix))
      const activity = project.activity.filter(entry => !entry.path.startsWith(prefix))
      const drafts = (project.drafts || []).filter(draft => !draft.path.startsWith(prefix))
      if (
        !updateProject({
          files,
          activity,
          drafts,
          taskFileLinks: (project.taskFileLinks || []).filter(
            link => !link.path.startsWith(prefix)
          ),
        })
      )
        return false
    } else {
      const query = new URLSearchParams({ path, revision: project.revision })
      if (!(await perform(() => changeProject('/folders?' + query, 'DELETE'), 'Deleting folder…')))
        return false
    }
    setPending(current => (current?.path.startsWith(prefix) ? null : current))
    if (file?.path.startsWith(prefix)) {
      setSelectedPath('')
      go('files')
    }
    return true
  }

  const checkInviteRecipient = useCallback((email, signal) => request('/projects/' + project.id + '/invites/recipient', {
    account: session.account, method: 'POST', body: { email }, signal,
  }), [project.id, session.account])

  const loadInvitation = useCallback((invitation, signal) => request('/projects/' + invitation.id + '/invites/preview', {
    account: session.account, method: 'POST', body: { token: invitation.token }, signal,
  }), [session.account])

  async function invite(member) {
    if (!demoMode) {
      return perform(async () => {
        const baseUrl = invitationBaseUrl(import.meta.env.VITE_PUBLIC_APP_URL, window.location.href)
        const result = await changeProject('/invites', 'POST', member)
        return { link: createInvitationLink(baseUrl, project.id, result.token) }
      }, 'Generating invitation link…')
    }
    setNotice('Invitation links are available in live mode. The demo cannot invite real teammates.')
    return null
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

  function resumeDraft(draft) {
    const savedFile = project.files.find(entry => entry.path === draft.path)
    setPending(null)
    go((savedFile?.versions[0].number ?? null) !== draft.base ? 'conflict' : 'review-upload', {
      draft: draft.id,
    })
  }

  async function saveDraft(draft) {
    if (!demoMode) {
      const result = await perform(() => changeProject('/drafts', 'POST', draft), 'Saving draft…')
      if (result) setPending(current => (current?.id === draft.id ? null : current))
      return Boolean(result)
    }
    const nextDrafts = drafts.some(entry => entry.id === draft.id)
      ? drafts.map(entry => (entry.id === draft.id ? draft : entry))
      : [...drafts, draft]
    if (!updateProject({ drafts: nextDrafts })) return false
    setPending(draft)
    return true
  }

  async function postReviewComment(target, content) {
    if (!demoMode) {
      if (target.draft && !drafts.some(entry => entry.id === target.draft.id)) {
        if (!(await saveDraft(target.draft))) return false
      }
      const endpoint = target.draft
        ? '/drafts/' + encodeURIComponent(target.draft.id) + '/comments'
        : '/files/comments'
      const result = await perform(() => changeProject(endpoint, 'POST', {
        content, path: target.path, version: target.version,
      }), 'Posting comment…')
      if (result && target.draft) setPending(null)
      return Boolean(result)
    }
    const comment = {
      id: crypto.randomUUID(), authorId: user.id || user.email, author: user.name,
      content, date: new Date().toISOString(),
    }
    if (target.draft) {
      const saved = drafts.find(entry => entry.id === target.draft.id) || target.draft
      const next = { ...saved, authorId: saved.authorId || user.id || user.email, comments: [...(saved.comments || []), comment] }
      const updated = drafts.some(entry => entry.id === next.id)
        ? drafts.map(entry => entry.id === next.id ? next : entry) : [...drafts, next]
      if (!updateProject({ drafts: updated })) return false
      setPending(next)
      return true
    }
    return updateProject({ files: project.files.map(entry => entry.path === target.path ? {
      ...entry, versions: entry.versions.map(version => version.number === target.version
        ? { ...version, comments: [...(version.comments || []), comment] } : version),
    } : entry) })
  }

  async function postTaskComment(id, content) {
    if (!demoMode) return Boolean(await perform(() =>
      changeProject('/tasks/' + encodeURIComponent(id) + '/comments', 'POST', { content }),
    'Posting task comment…'))
    const comment = { id: crypto.randomUUID(), authorId: user.id || user.email,
      author: user.name, content, date: new Date().toISOString() }
    return updateProject({ tasks: project.tasks.map(task => task.id === id
      ? { ...task, comments: [...(task.comments || []), comment] } : task) })
  }

  async function publish(draft, restoreVersion) {
    if (!demoMode) {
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
      return
    }
    const entry = project.files.find(item => item.path === draft.path)
    if (entry && draft.base === null) {
      reviewUpload(draft)
      return
    }
    const number = (entry?.versions[0].number || 0) + 1
    const note =
      draft.note ||
      project.tasks.find(taskEntry => taskEntry.id === draft.taskId)?.title ||
      'File update'
    const date = publicationDate()
    const version = {
      number,
      content: draft.content,
      author: user.name,
      date,
      note,
      taskId: draft.taskId,
      authorId: user.id || user.email,
      comments: drafts.find(entry => entry.id === draft.id)?.comments || draft.comments || [],
    }
    const files = entry
      ? project.files.map(item =>
          item.path === draft.path ? { ...item, versions: [version, ...item.versions] } : item
        )
      : [
          ...project.files,
          { name: draft.path.split('/').at(-1), path: draft.path, versions: [version] },
        ]
    const activity = [
      { path: draft.path, author: user.name, date, note, action: `published v${number}` },
      ...project.activity,
    ]
    const remainingDrafts = drafts.filter(entry => entry.id !== draft.id)
    let taskFileLinks = project.taskFileLinks || []
    for (const taskId of new Set([entry?.versions[0]?.taskId, draft.taskId].filter(Boolean))) {
      taskFileLinks = addTaskFileLinks(taskFileLinks, taskId, [draft.path])
    }
    if (updateProject({ files, activity, drafts: remainingDrafts, taskFileLinks })) {
      if (page === 'ai-edit') clearSuggestion()
      setPending(null)
      openFile(draft.path, 'published')
    }
  }

  async function submitDraft(draft) {
    const result = await perform(
      () => changeProject('/drafts/submit', 'POST', draft),
      'Submitting for review…'
    )
    if (!result) return
    setPending(null)
    if (result.conflict) go('conflict', { draft: result.draftId })
    else go('overview', { submitted: 'yes' })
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
    if (!demoMode) {
      const endpoint = project.canPublish ? '/files/batch' : '/drafts/batch'
      const result = await perform(
        () => changeProject(endpoint, 'POST', { entries }),
        'Uploading folder…'
      )
      if (result?.published) openFile(result.published)
      else if (result?.draftId) go('review-upload', { draft: result.draftId })
      return
    }
    const date = publicationDate()
    const files = entries.map(({ name, path, content, taskId }) => ({
      name,
      path,
      versions: [{ number: 1, content, taskId, author: user.name, date, note: 'Folder upload' }],
    }))
    const activity = files.map(file => ({
      path: file.path,
      author: user.name,
      date,
      note: 'Folder upload',
      action: 'uploaded v1',
    }))
    if (
      updateProject({
        files: [...project.files, ...files],
        activity: [...activity, ...project.activity],
      })
    ) {
      setPending(null)
      openFile(files[0].path)
    }
  }

  function send(prompt, retryId) {
    if (!project.canAskAI || (!project.files.length && !project.canDraft)) return false
    if (!demoMode) {
      if (aiRequest.current) return false
      const questionId = retryId || crypto.randomUUID()
      const controller = new AbortController()
      const attempt = { questionId, controller }
      aiRequest.current = attempt
      setActiveAiChat(chatKey)
      setChats(current => ({
        ...current,
        [chatKey]: {
          ...current[chatKey],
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
        : { scope: 'file', path: file.path, prompt }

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
          setChats(current => ({
            ...current,
            [chatKey]: {
              ...current[chatKey],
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
          setChats(current => ({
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
    if (wholeProject || !file) {
      const paths = project.files
        .slice(0, 5)
        .map(entry => '- ' + entry.path)
        .join('\n')
      const answer =
        project.name +
        ' is a sample workspace with ' +
        project.files.length +
        ' published files. These paths are a starting point for understanding it:\n\n' +
        paths
      setChats(current => ({
        ...current,
        [chatKey]: {
          messages: [
            ...chat.messages,
            { from: 'you', text: prompt },
            { from: 'assistant', text: answer },
          ],
        },
      }))
      return true
    }
    const editPrompt = /make|clearer|shorten|change the|update the|rewrite|edit/i.test(prompt)
    const errorMessage = 'Enter your email address.'
    let answer =
      'This demo can summarize the latest version or preview a shorter missing-email error in Login.jsx.'
    let action
    let nextSuggestion = suggestion

    if (editPrompt && latest.content.includes(errorMessage)) {
      answer = 'I drafted a shorter missing-email message. Review the change before publishing it.'
      action = 'ai-edit'
      nextSuggestion = {
        prompt,
        before: errorMessage,
        after: 'Email is required.',
        base: latest.number,
      }
    } else if (!editPrompt && /version|changed|explain|summary|summarize|compare/i.test(prompt)) {
      answer =
        latest.number === 4 && file.path === 'src/pages/Login.jsx'
          ? 'Version 4 checks whether the email field is empty before signing in. It shows an error if the field is blank and connects the login form to the submit handler.'
          : `The latest version of ${file.name} is v${latest.number}, published by ${latest.author}. Its version note is “${latest.note}.”`
      if (file.versions.length > 1) action = 'review'
    }

    setChats({
      ...chats,
      [chatKey]: {
        messages: [
          ...chat.messages,
          { from: 'you', text: prompt },
          { from: 'assistant', text: answer, action },
        ],
        suggestion: nextSuggestion,
      },
    })
    return true
  }

  function clearSuggestion() {
    const messages = chat.messages.map(message =>
      message.action === 'ai-edit' ? { ...message, action: null } : message
    )
    setChats({ ...chats, [chatKey]: { messages, suggestion: null } })
  }

  async function chooseProvider(label, credentials = {}) {
    if (demoMode) {
      setProvider(label)
      return true
    }
    const result = await perform(
      () =>
        api('/ai/settings', {
          method: 'PUT',
          body: { provider: providerIds[providers.indexOf(label)], ...credentials },
        }),
      'Saving AI settings…'
    )
    if (result) {
      setLiveProvider(result.provider)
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
      setLiveProvider(result.provider)
      setAiSettings(result)
    }
    return Boolean(result)
  }

  function refreshAccount() {
    return perform(() => session.refresh(session.account, true), 'Checking email verification…')
  }

  function resendVerification() {
    return perform(async () => {
      await verifyEmail()
      return true
    })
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
  if (!demoMode && session.account && !user && session.error)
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
  if (!user) return <Auth key={page} page={page} signIn={signIn} />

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
          updatePhoto={photoURL => {
            if (demoMode) {
              setUser({ ...user, photoURL })
              if (project.id) updateProject({ members: project.members.map(member => member.name === user.name ? { ...member, photoURL } : member) })
              return true
            }
            return perform(async () => {
              await api('/me/photo', { method: photoURL ? 'PUT' : 'DELETE', body: photoURL ? { photoURL } : undefined })
              await session.refresh()
              if (project.id) await refreshNotifications()
              return true
            }, 'Updating profile photo…')
          }}
          resendVerification={resendVerification}
          refreshAccount={refreshAccount}
          updateUsername={username =>
            perform(async () => {
              if (demoMode) { setUser({ ...user, username }); return true }
              await api('/me', { method: 'PATCH', body: { username } })
              await session.refresh()
              return true
            })
          }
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
        />
      )
      break
    case 'edit-file':
      screen = <EditFile file={file} go={go} reviewUpload={reviewUpload} />
      break
    case 'history':
      screen = (
        <History
          file={file}
          project={project}
          user={user}
          postComment={postReviewComment}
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
          before={before}
          task={task}
          go={go}
          openTask={openTask}
          canRestore={project.canRestore}
          canAskAI={project.canAskAI}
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
          demo={demoMode}
          submitDraft={!demoMode ? submitDraft : undefined}
          publishSubmitted={publishSubmitted}
          postComment={postReviewComment}
          readOnly={Boolean(upload.authorId && upload.authorId !== (user.id || user.email))}
          discardDraft={
            !demoMode
              ? async () => {
                  if (
                    await perform(() =>
                      changeProject('/drafts/' + encodeURIComponent(upload.id), 'DELETE')
                    )
                  ) {
                    setPending(null)
                    go('overview')
                  }
                }
              : undefined
          }
        />
      )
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
          key={page === 'task-details' ? task.id : 'new-task'}
          task={page === 'task-details' ? task : null}
          project={project}
          user={user}
          go={go}
          saveTask={saveTask}
          removeTask={removeTask}
          openFile={openFile}
          demo={demoMode}
          reviewUpload={reviewUpload}
          linkFiles={linkFilesToTask}
          postComment={postTaskComment}
        />
      )
      break
    case 'members':
      screen = (
        <Members
          project={project}
          go={go}
          user={user}
          manage={
            !demoMode && project.canManage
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
                      setLiveProjects(current => current.filter(entry => entry.id !== project.id))
                      const next = projects.find(entry => entry.id !== project.id)
                      if (next) await selectProject(next.id)
                      else setLiveProjectId('')
                      go('projects')
                    }),
                }
              : null
          }
        />
      )
      break
    case 'invite':
      screen = <Invite project={project} go={go} invite={invite} checkRecipient={!demoMode ? checkInviteRecipient : undefined} />
      break
    case 'ask-ai':
      screen = (
        <AskAI
          files={project.files}
          file={file}
          wholeProject={wholeProject}
          selectScope={scope => go('ask-ai', scope === 'file' ? { scope: 'file' } : {})}
          selectFile={path => openFile(path, 'ask-ai')}
          canUpload={project.canDraft}
          canAskAI={project.canAskAI}
          go={go}
          messages={chat.messages}
          send={send}
          provider={provider}
          demo={demoMode}
          busy={aiBusy}
          drafts={drafts}
        />
      )
      break
    case 'ai-edit':
      screen = (
        <AIEdit
          file={file}
          suggestion={suggestion}
          project={project}
          go={go}
          publish={publish}
          provider={provider}
          send={send}
          discard={() => {
            clearSuggestion()
            go('ask-ai', { file: file.path })
          }}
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
          go={go}
          demo={demoMode}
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
          demo={demoMode}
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
        project={project}
        user={user}
        signOut={requestSignOut}
        demo={demoMode}
        resumeDraft={resumeDraft}
        go={go}
        openFile={openFile}
        refreshNotifications={!demoMode && project.id ? refreshNotifications : undefined}
        syncStatus={!demoMode && project.id ? syncStatus : undefined}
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
