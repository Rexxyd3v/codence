export function getHealth(request, response) {
  response.json({ status: 'ok', service: 'codence-api' })
}
