export const CONTRIBUTION_ACTIONS = {
  'files.publish': 'code',
  'files.create': 'code',
  'files.restore': 'code',
  'drafts.submit': 'review',
  'drafts.approve': 'review',
  'drafts.changes': 'review',
  'reviews.comment': 'review',
  'reviews.resolve': 'review',
  'tasks.create': 'task',
  'tasks.update': 'task',
  'tasks.comment': 'task',
}

export const AUDIT_CONTRIBUTION_ACTIONS = [
  'drafts.submit',
  'drafts.approve',
  'drafts.changes',
  'reviews.comment',
  'reviews.resolve',
  'tasks.create',
  'tasks.update',
  'tasks.comment',
]

export const CONTRIBUTION_ACTION_LIST = Object.keys(CONTRIBUTION_ACTIONS)

const EXTENSION_LANGUAGES = {
  js: { name: 'JavaScript', color: '#f1e05a' },
  jsx: { name: 'JavaScript', color: '#f1e05a' },
  mjs: { name: 'JavaScript', color: '#f1e05a' },
  cjs: { name: 'JavaScript', color: '#f1e05a' },
  ts: { name: 'TypeScript', color: '#3178c6' },
  tsx: { name: 'TypeScript', color: '#3178c6' },
  py: { name: 'Python', color: '#3572A5' },
  cpp: { name: 'C++', color: '#f34b7d' },
  cc: { name: 'C++', color: '#f34b7d' },
  cxx: { name: 'C++', color: '#f34b7d' },
  hpp: { name: 'C++', color: '#f34b7d' },
  h: { name: 'C++', color: '#f34b7d' },
  c: { name: 'C', color: '#555555' },
  java: { name: 'Java', color: '#b07219' },
  html: { name: 'HTML', color: '#e34c26' },
  htm: { name: 'HTML', color: '#e34c26' },
  css: { name: 'CSS', color: '#563d7c' },
  scss: { name: 'CSS', color: '#563d7c' },
  sql: { name: 'SQL', color: '#e38c00' },
  go: { name: 'Go', color: '#00ADD8' },
  rs: { name: 'Rust', color: '#dea584' },
  php: { name: 'PHP', color: '#4F5D95' },
  rb: { name: 'Ruby', color: '#701516' },
  cs: { name: 'C#', color: '#178600' },
  md: { name: 'Markdown', color: '#083fa1' },
  json: { name: 'JSON', color: '#8b949e' },
}

export function primaryLanguageForPaths(paths) {
  const counts = new Map()
  for (const path of paths) {
    const ext = String(path || '').split('.').pop()?.toLowerCase()
    const lang = EXTENSION_LANGUAGES[ext]
    if (!lang) continue
    const entry = counts.get(lang.name) || { ...lang, count: 0 }
    entry.count += 1
    counts.set(lang.name, entry)
  }
  let top = null
  for (const entry of counts.values()) {
    if (!top || entry.count > top.count) top = entry
  }
  return top ? { name: top.name, color: top.color } : null
}

function isoDate(date) {
  return date.toISOString().slice(0, 10)
}

export function dateRangeForYear(yearParam, now = new Date()) {
  const currentYear = now.getUTCFullYear()
  if (yearParam && /^\d{4}$/.test(String(yearParam))) {
    const year = Number(yearParam)
    const startDate = `${year}-01-01`
    const endDate = `${year}-12-31`
    return {
      mode: 'year',
      year,
      currentYear,
      startDate,
      endDate,
      startSql: `${startDate} 00:00:00`,
      endSql: `${endDate} 23:59:59`,
    }
  }
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const start = new Date(end)
  start.setUTCDate(start.getUTCDate() - 370)
  const startDate = isoDate(start)
  const endDate = isoDate(end)
  return {
    mode: 'last',
    year: null,
    currentYear,
    startDate,
    endDate,
    startSql: `${startDate} 00:00:00`,
    endSql: `${endDate} 23:59:59`,
  }
}

function parseDetails(raw) {
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

function computeStreaks(daysMap, endDateStr) {
  const dates = Object.keys(daysMap).sort()
  if (!dates.length) return { current: 0, longest: 0 }

  let longest = 0
  let run = 0
  let prevTime = null
  const dayMs = 86_400_000

  for (const dateStr of dates) {
    if ((daysMap[dateStr] || 0) <= 0) continue
    const t = Date.parse(`${dateStr}T00:00:00Z`)
    if (prevTime !== null && t - prevTime === dayMs) {
      run += 1
    } else {
      run = 1
    }
    if (run > longest) longest = run
    prevTime = t
  }

  let current = 0
  const end = new Date(`${endDateStr}T00:00:00Z`)
  const cursor = new Date(end)
  if (!daysMap[isoDate(cursor)]) {
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }
  while (daysMap[isoDate(cursor)] > 0) {
    current += 1
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }

  return { current, longest }
}

export function summarizeContributions(rows, { startDate, endDate }) {
  const days = {}
  const breakdown = { code: 0, review: 0, task: 0 }
  const activity = []

  // For file publishes in the same project within the same minute, deduplicate
  // so that a batch folder upload counts as 1 contribution (like a single commit).
  // We track seen "batch keys" per category so other action types are unaffected.
  const seenBatchKeys = new Set()

  for (const row of rows) {
    const category = CONTRIBUTION_ACTIONS[row.action]
    if (!category) continue
    const date = row.date
    if (date >= startDate && date <= endDate) {
      // Group same-project file publishes within the same minute as 1 contribution
      let countThisRow = true
      if (row.action === 'files.publish' || row.action === 'files.create') {
        const minute = String(row.timestamp || '').slice(0, 16) // "YYYY-MM-DDTHH:MM"
        const batchKey = `${row.projectId}:${date}:${minute}`
        if (seenBatchKeys.has(batchKey)) {
          countThisRow = false
        } else {
          seenBatchKeys.add(batchKey)
        }
      }
      if (countThisRow) {
        days[date] = (days[date] || 0) + 1
        breakdown[category] += 1
      }
    }
    if (activity.length < 80) {
      activity.push({
        id: String(row.id),
        projectId: row.projectId ? String(row.projectId) : null,
        projectName: row.projectName,
        action: row.action,
        category,
        target: row.target,
        details: parseDetails(row.details),
        date,
        timestamp: row.timestamp,
      })
    }
  }

  const total = breakdown.code + breakdown.review + breakdown.task
  const streak = computeStreaks(days, endDate)
  return { total, days, breakdown, streak, activity }
}
