export function selectedLines(content, { startLine, endLine }) {
  if (!Number.isSafeInteger(startLine) || !Number.isSafeInteger(endLine) ||
      startLine < 1 || endLine < startLine) return null

  const parts = content.split(/(\r\n|\r|\n)/)
  const start = (startLine - 1) * 2
  const end = (endLine - 1) * 2 + 1
  if (end > parts.length) return null

  return {
    content: parts.slice(start, end).join(''),
    before: parts.slice(0, start).join(''),
    after: parts.slice(end).join(''),
    newline: parts[start + 1] || parts[start - 1] || parts[1] || '\n',
  }
}
