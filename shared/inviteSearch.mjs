export function inviteSearch(query) {
  if (query.startsWith('@')) {
    const username = query.slice(1)
    return /^[a-z0-9_]{2,30}$/.test(username) ? { type: 'username', value: username } : null
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(query)) return { type: 'email', value: query }
  if (/^[^\s@]{2,}(?:@[^\s@]*)?$/.test(query))
    return { type: 'prefix', value: query }
  return null
}
