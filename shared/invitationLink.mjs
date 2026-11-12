export function createInvitationLink(baseUrl, projectId, token) {
  const url = new URL(baseUrl)
  url.search = ''
  url.hash = 'join?' + new URLSearchParams({ project: projectId, token })
  return url.href
}
