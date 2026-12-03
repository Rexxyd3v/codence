import { useState } from 'react'

export function useStoredState(key, fallback) {
  const [value, setValue] = useState(() => {
    try {
      const saved = localStorage.getItem(key)
      return saved ? JSON.parse(saved) : fallback
    } catch {
      return fallback
    }
  })

  function save(nextValue) {
    localStorage.setItem(key, JSON.stringify(nextValue))
    setValue(nextValue)
  }

  return [value, save]
}

export function initials(name) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(word => word[0])
    .join('')
    .toUpperCase()
}

export function resolveMember(project, user, id, fallbackName, fallbackPhotoURL) {
  const member = project.members?.find(entry =>
    id ? entry.id === id || entry.email === id : fallbackName && entry.name === fallbackName
  )
  const isSelf = Boolean(user?.id && (id ? id === user.id : member?.id === user.id))
  return {
    name: (isSelf ? user.name : undefined) || member?.name || fallbackName || 'A teammate',
    photoURL: (isSelf ? user.photoURL : undefined) || member?.photoURL || fallbackPhotoURL,
  }
}

export function activityDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value || '')) return { label: value || 'Date unavailable' }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return { label: 'Date unavailable' }
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
  let label
  if (date.toDateString() === today.toDateString()) label = `Today, ${time}`
  else if (date.toDateString() === yesterday.toDateString()) label = `Yesterday, ${time}`
  else label = new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', ...(date.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
  }).format(date)
  return { label, iso: date.toISOString(), full: date.toLocaleString() }
}
