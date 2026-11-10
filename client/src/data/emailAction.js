export function readEmailAction(url) {
  const params = new URL(url).searchParams
  if (!params.has('mode')) return null
  return { mode: params.get('mode'), code: params.get('oobCode') || '' }
}

export function validateNewPassword(password, confirmation) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128)
    return 'Use a password with 8 to 128 characters.'
  if (password !== confirmation) return 'Your passwords do not match. Enter the same password in both fields.'
  return ''
}
