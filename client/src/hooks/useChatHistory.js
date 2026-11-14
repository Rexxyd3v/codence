import { useEffect, useRef, useState } from 'react'

const historyPrefix = 'codence-ai-history:'

function loadChats(owner) {
  if (!owner) return {}
  try {
    return parseChats(localStorage.getItem(historyPrefix + owner))
  } catch {
    // The active chat still works if browser storage is unavailable.
  }
  return {}
}

function parseChats(value) {
  try {
    const saved = JSON.parse(value)
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      return Object.fromEntries(Object.entries(saved).filter(([, chat]) =>
        Number.isFinite(chat?.updatedAt) && typeof chat.title === 'string' &&
        Array.isArray(chat.messages) && chat.messages.every(message => typeof message?.text === 'string')
      ))
    }
  } catch {
    // Ignore invalid browser storage entries.
  }
  return {}
}

function chatContext(key) {
  try {
    const context = JSON.parse(key)
    if (Array.isArray(context) && context.length === 4) return context
  } catch {
    // Ignore unrecognized chat keys.
  }
  return []
}

function saveChats(owner, chats) {
  const latest = loadChats(owner)
  for (const [key, chat] of Object.entries(chats)) {
    if (chat.messages?.length && chat.updatedAt >= (latest[key]?.updatedAt ?? 0)) latest[key] = chat
  }
  const recent = Object.entries(latest)
    .sort(([, left], [, right]) => right.updatedAt - left.updatedAt)
    .slice(0, 20)
  const snapshot = {}
  let remaining = 750_000
  for (const [key, chat] of recent) {
    const saved = { ...chat, messages: [] }
    let size = JSON.stringify([key, saved]).length
    const messages = chat.messages.filter(message => !message.error).slice(-40)
    for (const message of messages.reverse()) {
      const nextSize = size + JSON.stringify(message).length + 1
      if (nextSize > Math.min(160_000, remaining)) break
      saved.messages.unshift(message)
      size = nextSize
    }
    if (!saved.messages.length) continue
    snapshot[key] = saved
    remaining -= size
  }
  try {
    localStorage.setItem(historyPrefix + owner, JSON.stringify(snapshot))
  } catch {
    // Keep the conversation usable in memory when storage is full or blocked.
  }
}

export function useChatHistory(owner) {
  const [state, setState] = useState(() => ({ owner, chats: loadChats(owner) }))
  const currentState = useRef(state)

  useEffect(() => {
    if (currentState.current.owner !== owner) {
      const next = { owner, chats: loadChats(owner) }
      currentState.current = next
      setState(next)
    }
    if (!owner) return

    function syncDeletes(event) {
      if (event.storageArea !== localStorage || (event.key !== historyPrefix + owner && event.key !== null)) return
      const previous = Object.keys(parseChats(event.oldValue))
      const saved = loadChats(owner)
      const current = currentState.current
      const removed = previous.filter(key => Object.hasOwn(current.chats, key) && !Object.hasOwn(saved, key))
      if (event.key !== null && !removed.length) return
      const chats = event.key === null ? {} : { ...current.chats }
      for (const key of removed) delete chats[key]
      const next = { owner, chats }
      currentState.current = next
      setState(next)
    }

    window.addEventListener('storage', syncDeletes)
    return () => window.removeEventListener('storage', syncDeletes)
  }, [owner])

  function setChats(update) {
    const current = currentState.current
    if (!owner || current.owner !== owner) return
    const chats = update(current.chats)
    if (chats === current.chats) return
    // Save only the chats changed by this action. Other tabs may have deleted older chats.
    const changed = Object.fromEntries(Object.entries(chats).filter(([key, chat]) => current.chats[key] !== chat))
    saveChats(owner, changed)
    const next = { owner, chats }
    currentState.current = next
    setState(next)
  }

  function deleteChats(projectId, chatKey) {
    const current = currentState.current
    if (!owner || current.owner !== owner) return false
    const keep = ([key]) => chatContext(key)[0] !== projectId || (chatKey != null && key !== chatKey)

    try {
      const storageKey = historyPrefix + owner
      const saved = parseChats(localStorage.getItem(storageKey))
      const remaining = Object.entries(saved).filter(keep)
      if (remaining.length !== Object.keys(saved).length) {
        if (remaining.length) localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(remaining)))
        else localStorage.removeItem(storageKey)
      }
    } catch {
      return false
    }

    const next = { owner, chats: Object.fromEntries(Object.entries(current.chats).filter(keep)) }
    currentState.current = next
    setState(next)
    return true
  }

  return [state.owner === owner ? state.chats : {}, setChats, deleteChats]
}

export function recentChats(chats, project) {
  return Object.entries(chats)
    .flatMap(([key, chat]) => {
      if (!Array.isArray(chat?.messages)) return []
      const [projectId, scope, path, thread] = chatContext(key)
      const title = chat.title || chat.messages.find(message => message.from === 'you')?.text
      if (projectId !== project.id || !title) return []
      if (path && !project.files.some(file => file.path === path)) return []
      return [{ key, scope, path, thread, title, selection: chat.selection, updatedAt: chat.updatedAt }]
    })
    .sort((left, right) => right.updatedAt - left.updatedAt)
    .slice(0, 20)
}

export function hasProjectChats(chats, projectId) {
  return Object.keys(chats).some(key => chatContext(key)[0] === projectId)
}
