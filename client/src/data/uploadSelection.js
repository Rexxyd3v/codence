const generatedFolders = new Set([
  'node_modules', '.git', 'dist', 'build', 'coverage', '.next',
  '__pycache__', '.venv', 'venv', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.tox', '.nox',
])

export function skipFolderFile(file) {
  const path = (file.webkitRelativePath || file.name).toLowerCase().split('/')
  const name = path.pop()
  return (
    path.some(part => generatedFolders.has(part)) ||
    /\.(pyc|pyo)$/.test(name) ||
    name === '.env' ||
    (name.startsWith('.env.') && name !== '.env.example')
  )
}
