export function invitationBaseUrl(publicUrl, currentUrl) {
  const configured = publicUrl?.trim()
  let url
  try { url = new URL(configured || currentUrl) } catch {
    throw new Error('The invitation app address is invalid.')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw new Error('Use an HTTP or HTTPS app address for invitation links.')
  if (configured && url.protocol !== 'https:')
    throw new Error('Use your deployed HTTPS app address for public invitation links.')
  url.search = ''
  url.hash = ''
  return url.href
}

export function createInvitationLink(baseUrl, projectId, token) {
  const url = new URL(baseUrl)
  url.search = ''
  url.hash = 'join?' + new URLSearchParams({ project: projectId, token })
  return url.href
}

export function isLocalInvitationLink(link) {
  const host = new URL(link).hostname.toLowerCase().replace(/\.$/, '')
  return host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || /^127\./.test(host)
}
