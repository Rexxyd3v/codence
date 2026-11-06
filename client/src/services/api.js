export async function request(path, { method = 'GET', body, account } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (account) headers.Authorization = 'Bearer ' + await account.getIdToken()
  let response
  try {
    response = await fetch('/api' + path, { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) })
  } catch (error) {
    if (error.name === 'TimeoutError') throw new Error('The request took too long. Refresh to check whether it finished.')
    throw new Error('Could not connect to the Codence server.')
  }
  if (response.status === 204) return null
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    throw Object.assign(new Error(data?.error || 'The Codence API is unavailable.'), { status: response.status, data })
  }
  return data
}

export const getApiHealth = () => request('/health')
