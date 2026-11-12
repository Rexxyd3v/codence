import { useEffect, useState } from 'react'

const historyPrefix = 'codence-ai-history:'

function loadChats(owner) {
  if (!owner) return {}
  try {
    const saved = JSON.parse(localStorage.getItem(historyPrefix + owner))
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      return Object.fromEntries(Object.entries(saved).filter(([, chat]) =>
        Number.isFinite(chat?.updatedAt) && typeof chat.title === 'string' &&
        Array.isArray(chat.messages) && chat.messages.every(message => typeof message?.text === 'string')
      ))
    }
  } catch {
    // The active chat still works if browser storage is unavailable.
  }
  return {}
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
  if (state.owner !== owner) setState({ owner, chats: loadChats(owner) })

  useEffect(() => {
    if (owner && state.owner === owner) saveChats(owner, state.chats)
  }, [owner, state])

  function setChats(update) {
    setState(current => current.owner === owner ? { owner, chats: update(current.chats) } : current)
  }

  return [state.owner === owner ? state.chats : {}, setChats]
}

export function recentChats(chats, project) {
  return Object.entries(chats)
    .flatMap(([key, chat]) => {
      let context
      try {
        context = JSON.parse(key)
      } catch {
        return []
      }
      if (!Array.isArray(context) || context.length !== 4 || !Array.isArray(chat?.messages)) return []
      const [projectId, scope, path, thread] = context
      const title = chat.title || chat.messages.find(message => message.from === 'you')?.text
      if (projectId !== project.id || !title) return []
      if (path && !project.files.some(file => file.path === path)) return []
      return [{ key, scope, path, thread, title, selection: chat.selection, updatedAt: chat.updatedAt }]
    })
    .sort((left, right) => right.updatedAt - left.updatedAt)
    .slice(0, 20)
}
