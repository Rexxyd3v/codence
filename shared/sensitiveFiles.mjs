const safeEnvExamples = new Set(['.env.example', '.env.sample', '.env.template'])
const sensitiveFolders = new Set(['secrets', '.secrets', 'credentials', 'certs', 'private-keys'])

const secretPatterns = [
  { kind: 'private-key', label: 'Private key', pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
  { kind: 'google-key', label: 'Google API key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  {
    kind: 'api-key',
    label: 'API secret key',
    pattern: /\bsk-(?:proj-|ant-api\d+-)?[A-Za-z0-9_-]{20,}\b/,
  },
  {
    kind: 'github-token',
    label: 'GitHub token',
    pattern: /\b(?:(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{22,})\b/,
  },
  { kind: 'aws-key', label: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  {
    kind: 'db-url',
    label: 'Database URL with password',
    pattern: /\b(?:mysql|postgres(?:ql)?|mongodb(?:\+srv)?|redis):\/\/[^:\s/]+:[^@\s/]+@/i,
  },
]

export function isSensitivePath(path = '') {
  const parts = String(path).toLowerCase().split('/').filter(Boolean)
  const name = parts.pop() || ''
  if (!name) return false
  if (parts.some(part => sensitiveFolders.has(part))) return true
  if (name === '.env' || (name.startsWith('.env.') && !safeEnvExamples.has(name))) return true
  if (/^(id_rsa|id_ed25519|id_ecdsa|id_dsa)$/.test(name)) return true
  if (/\.(pem|key|p12|pfx|keystore|jks)$/.test(name)) return true
  return name === '.npmrc' || name === '.pypirc' || name === '.netrc'
}

export function isPrivateSource(path = '', content = '') {
  if (isSensitivePath(path)) return true
  const name = String(path).split('/').at(-1)?.toLowerCase() || ''
  return (
    /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(content) ||
    (name.endsWith('.json') &&
      /"type"\s*:\s*"service_account"/.test(content) &&
      /"private_key"\s*:/.test(content))
  )
}

export function scanSecrets(path = '', content = '') {
  const findings = []
  const name = String(path).split('/').at(-1)?.toLowerCase() || ''
  if (isPrivateSource(path, content)) {
    findings.push({ kind: 'sensitive-file', label: 'Credential or environment file' })
  }
  if (!safeEnvExamples.has(name) && typeof content === 'string' && content) {
    for (const rule of secretPatterns) {
      if (rule.pattern.test(content)) {
        findings.push({ kind: rule.kind, label: rule.label })
      }
    }
  }
  return findings
}

export function scanProjectSecrets(files = []) {
  const sensitiveFiles = []
  const secretMatches = []
  for (const file of files) {
    const latest = file.versions?.[0]
    const content = typeof latest?.content === 'string' ? latest.content : ''
    const findings = scanSecrets(file.path, content)
    if (!findings.length) continue
    if (findings.some(item => item.kind === 'sensitive-file')) {
      sensitiveFiles.push(file.path)
    }
    const contentLabels = findings
      .filter(item => item.kind !== 'sensitive-file')
      .map(item => item.label)
    if (contentLabels.length) {
      secretMatches.push({ path: file.path, labels: contentLabels })
    }
  }
  return { sensitiveFiles, secretMatches }
}
