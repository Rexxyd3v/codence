export function fail(status, message, details) {
  throw Object.assign(new Error(message), { status, publicMessage: message, details })
}

export function field(value, label, max, required = true) {
  if (value == null && !required) return ''
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    fail(400, label + ' must be ' + (required ? '1 to ' : 'at most ') + max + ' characters.')
  }
  return value.trim()
}

export function emailAddress(value) {
  const email = field(value, 'Email', 254).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.')
  return email
}

export function usernameValue(value) {
  const username = field(value, 'Username', 30).toLowerCase()
  if (!/^[a-z0-9_]{3,30}$/.test(username))
    fail(400, 'Use 3–30 letters, numbers, or underscores for the username.')
  return username
}

export function displayNameValue(value) {
  return field(value, 'Display name', 100)
}
