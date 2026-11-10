const unavailable = 'The Codence API is unavailable. Try again in a moment.'

export function apiErrorMessage(data, headers = {}) {
  if (headers['x-vercel-error'] === 'FUNCTION_INVOCATION_FAILED')
    return 'The Codence server could not start. Check the Vercel runtime logs.'

  const message = typeof data?.error === 'string' ? data.error : data?.error?.message
  if (typeof message === 'string' && message.trim() && message.trim() !== '[object Object]')
    return message.trim()
  return unavailable
}
