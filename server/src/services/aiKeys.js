import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { fail } from './validation.js'

function encryptionKey() {
  const key = Buffer.from(process.env.AI_KEY_ENCRYPTION_SECRET || '', 'base64')
  if (key.length !== 32) fail(503, 'Personal AI keys are not configured on the server.')
  return key
}

export function encryptAiKey(apiKey, userId, provider) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  // The encrypted value belongs to this account and provider only.
  cipher.setAAD(Buffer.from(JSON.stringify([userId, provider])))
  const encrypted = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()])
  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.')
}

export function decryptAiKey(value, userId, provider) {
  const key = encryptionKey()
  try {
    const [version, nonce, tag, content] = value.split('.')
    if (version !== 'v1') throw new Error('Unsupported key format.')
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(nonce, 'base64url'))
    decipher.setAAD(Buffer.from(JSON.stringify([userId, provider])))
    decipher.setAuthTag(Buffer.from(tag, 'base64url'))
    return Buffer.concat([
      decipher.update(Buffer.from(content, 'base64url')),
      decipher.final(),
    ]).toString('utf8')
  } catch {
    fail(503, 'The saved AI key could not be read. Replace it in AI settings.')
  }
}
