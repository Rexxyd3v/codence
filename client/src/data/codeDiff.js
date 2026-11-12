import { diffLines } from 'diff'

export function compareCode(before, after) {
  return diffLines(before, after, { stripTrailingCr: true, ignoreNewlineAtEof: true })
}

export function reviewLineId(side, line) {
  return `review-code-${side}-${line}`
}
