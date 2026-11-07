const sourceBudget = 160_000

export function isPrivateSource(path, content) {
  const name = path.split('/').at(-1).toLowerCase()
  return (
    name === '.env' ||
    (name.startsWith('.env.') && name !== '.env.example') ||
    /^(id_rsa|id_ed25519|id_ecdsa)$/.test(name) ||
    /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(content) ||
    (name.endsWith('.json') &&
      /"type"\s*:\s*"service_account"/.test(content) &&
      /"private_key"\s*:/.test(content))
  )
}

function searchTerms(prompt) {
  const ignored = new Set([
    'project',
    'code',
    'whole',
    'files',
    'does',
    'what',
    'about',
    'this',
    'explain',
    'analyze',
    'summarize',
    'architecture',
  ])
  return [...new Set(prompt.toLowerCase().match(/[a-z0-9_]{3,}/g) || [])]
    .filter(word => !ignored.has(word))
    .slice(0, 12)
}

function rankSource(file, terms) {
  const path = file.path.toLowerCase()
  const name = path.split('/').at(-1)
  const priority =
    /^(readme(?:\.|$)|package\.json$|cmakelists\.txt$|cargo\.toml$|go\.mod$|pyproject\.toml$|requirements\.txt$)/.test(
      name
    )
      ? 8
      : /^(main|index|app|server|routes?)\./.test(name)
        ? 4
        : 0
  const beginning = file.content.slice(0, 24_000).toLowerCase()
  return (
    priority +
    terms.reduce(
      (score, word) => score + (path.includes(word) ? 10 : beginning.includes(word) ? 2 : 0),
      0
    )
  )
}

function excerpt(content, limit) {
  const bytes = Buffer.from(content)
  return bytes.length <= limit
    ? content
    : bytes
        .subarray(0, limit)
        .toString('utf8')
        .replace(/\uFFFD$/, '')
}

export function buildProjectContext(project, prompt) {
  const terms = searchTerms(prompt)
  const allFiles = project.files
    .filter(file => file.versions[0])
    .map(file => {
      const latest = file.versions[0]
      return {
        path: file.path,
        version: latest.number,
        content: latest.content,
        bytes: Buffer.byteLength(latest.content),
      }
    })
  const files = allFiles.filter(file => !isPrivateSource(file.path, file.content))
  const ranked = files
    .map(file => ({ ...file, score: rankSource(file, terms) }))
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))

  let remaining = sourceBudget
  const minimum = Math.floor((sourceBudget * 0.4) / Math.max(1, ranked.length))
  const preferred = Math.max(
    12_000,
    Math.floor(sourceBudget / Math.min(10, Math.max(1, ranked.length)))
  )
  const budgets = new Map()
  for (const file of ranked) {
    const length = Math.min(file.bytes, minimum)
    budgets.set(file.path, length)
    remaining -= length
  }
  for (const file of ranked) {
    const current = budgets.get(file.path)
    const extra = Math.min(file.bytes - current, preferred - current, remaining)
    budgets.set(file.path, current + extra)
    remaining -= extra
  }
  for (const file of ranked) {
    if (!remaining) break
    const current = budgets.get(file.path)
    const extra = Math.min(file.bytes - current, remaining)
    budgets.set(file.path, current + extra)
    remaining -= extra
  }

  let fullFiles = 0
  const sources = ranked.map(file => {
    const limit = budgets.get(file.path)
    const complete = limit >= file.bytes
    if (complete) fullFiles++
    return {
      path: file.path,
      version: file.version,
      complete,
      content: excerpt(file.content, limit),
    }
  })
  return {
    name: project.name,
    description: project.description,
    inventory: files.map(({ path, version, bytes }) => ({ path, version, bytes })),
    sources,
    coverage: {
      totalFiles: allFiles.length,
      fullFiles,
      excerptFiles: sources.length - fullFiles,
      excludedFiles: allFiles.length - sources.length,
    },
  }
}
