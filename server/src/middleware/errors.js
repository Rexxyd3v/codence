export function notFound(request, response) {
  response.status(404).json({ error: 'Route not found.' })
}

export function handleError(error, request, response, next) {
  if (response.headersSent) return next(error)

  const status =
    Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500
  const message =
    error.publicMessage ||
    (status >= 500 ? 'Something went wrong on the server.' : 'Invalid request.')
  if (status >= 500 && !error.publicMessage) console.error('API error:', error.code || error.name)
  response.status(status).json({ error: message, ...error.details })
}
