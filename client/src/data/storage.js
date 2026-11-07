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
