import { diffLines } from 'diff'

// Compare code lines independently of editor and platform newline conventions.
export function compareCode(before, after) {
  return diffLines(before, after, { stripTrailingCr: true, ignoreNewlineAtEof: true })
}
