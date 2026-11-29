const FILE_TYPES = {
  ino: { label: 'INO', color: '#00979D', category: 'Arduino Sketch' },
  pde: { label: 'PDE', color: '#00979D', category: 'Arduino / Processing' },
  c: { label: 'C', color: '#5C6BC0', category: 'C Source' },
  h: { label: 'H', color: '#7E57C2', category: 'C Header' },
  cpp: { label: 'C++', color: '#00599C', category: 'C++ Source' },
  cc: { label: 'C++', color: '#00599C', category: 'C++ Source' },
  cxx: { label: 'C++', color: '#00599C', category: 'C++ Source' },
  hpp: { label: 'H++', color: '#6A4C93', category: 'C++ Header' },
  hh: { label: 'H++', color: '#6A4C93', category: 'C++ Header' },
  hxx: { label: 'H++', color: '#6A4C93', category: 'C++ Header' },
  js: { label: 'JS', color: '#C88A00', category: 'JavaScript' },
  mjs: { label: 'MJS', color: '#C88A00', category: 'JavaScript Module' },
  cjs: { label: 'CJS', color: '#C88A00', category: 'CommonJS' },
  jsx: { label: 'JSX', color: '#087EA4', category: 'React JSX' },
  ts: { label: 'TS', color: '#3178C6', category: 'TypeScript' },
  tsx: { label: 'TSX', color: '#087EA4', category: 'React TSX' },
  py: { label: 'PY', color: '#3572A5', category: 'Python' },
  go: { label: 'GO', color: '#00ADD8', category: 'Go' },
  rs: { label: 'RS', color: '#CE422B', category: 'Rust' },
  java: { label: 'JAVA', color: '#B07219', category: 'Java' },
  kt: { label: 'KT', color: '#7F52FF', category: 'Kotlin' },
  kts: { label: 'KTS', color: '#7F52FF', category: 'Kotlin Script' },
  swift: { label: 'SWFT', color: '#F05138', category: 'Swift' },
  m: { label: 'M', color: '#438EFF', category: 'Objective-C' },
  mm: { label: 'MM', color: '#438EFF', category: 'Objective-C++' },
  html: { label: 'HTML', color: '#E34F26', category: 'HTML' },
  htm: { label: 'HTM', color: '#E34F26', category: 'HTML' },
  css: { label: 'CSS', color: '#264DE4', category: 'Stylesheet' },
  scss: { label: 'SCSS', color: '#C6538C', category: 'Sass' },
  json: { label: 'JSON', color: '#64748B', category: 'JSON' },
  yaml: { label: 'YAML', color: '#CB171E', category: 'YAML' },
  yml: { label: 'YML', color: '#CB171E', category: 'YAML' },
  xml: { label: 'XML', color: '#D97706', category: 'XML' },
  svg: { label: 'SVG', color: '#D97706', category: 'SVG Vector' },
  md: { label: 'MD', color: '#475569', category: 'Markdown' },
  mdx: { label: 'MDX', color: '#475569', category: 'MDX' },
  sql: { label: 'SQL', color: '#0D9488', category: 'SQL' },
  sh: { label: 'SH', color: '#16A34A', category: 'Shell Script' },
  bash: { label: 'SH', color: '#16A34A', category: 'Bash Script' },
  zsh: { label: 'ZSH', color: '#16A34A', category: 'Zsh Script' },
  ps1: { label: 'PS1', color: '#2563EB', category: 'PowerShell' },
  graphql: { label: 'GQL', color: '#E10098', category: 'GraphQL' },
  gql: { label: 'GQL', color: '#E10098', category: 'GraphQL' },
  env: { label: 'ENV', color: '#64748B', category: 'Environment' },
  txt: { label: 'TXT', color: '#64748B', category: 'Plain Text' },
  toml: { label: 'TOML', color: '#9C4221', category: 'TOML' },
  ini: { label: 'INI', color: '#64748B', category: 'Config' },
}

const SPECIAL_NAMES = {
  dockerfile: { label: 'DOCK', color: '#2496ED', category: 'Dockerfile' },
  makefile: { label: 'MAKE', color: '#427819', category: 'Makefile' },
  '.gitignore': { label: 'GIT', color: '#F05032', category: 'Git Ignore' },
  '.env': { label: 'ENV', color: '#64748B', category: 'Environment' },
}

export function getFileMeta(filename = '') {
  const base = filename.split('/').at(-1)?.toLowerCase() || ''
  if (Object.hasOwn(SPECIAL_NAMES, base)) {
    return { ext: base, ...SPECIAL_NAMES[base] }
  }
  const match = base.match(/\.([^.]+)$/)
  const ext = match ? match[1] : ''
  if (ext && Object.hasOwn(FILE_TYPES, ext)) {
    return { ext, ...FILE_TYPES[ext] }
  }
  if (ext) {
    return {
      ext,
      label: ext.slice(0, 4).toUpperCase(),
      color: '#64748B',
      category: `${ext.toUpperCase()} File`,
    }
  }
  return {
    ext: '',
    label: 'FILE',
    color: '#64748B',
    category: 'Text File',
  }
}

export function FileIcon({ filename, size = 'sm', className = '' }) {
  const { label, color } = getFileMeta(filename)
  const fontSize = label.length >= 4 ? '6.6' : label.length === 3 ? '7.6' : '8.8'

  return (
    <span
      className={`file-type-icon file-type-icon-${size} ${className}`.trim()}
      style={{ '--file-accent': color }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 36" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path
          d="M4.5 2.5H20.5L27.5 9.5V31.5C27.5 32.6046 26.6046 33.5 25.5 33.5H4.5C3.39543 33.5 2.5 32.6046 2.5 31.5V4.5C2.5 3.39543 3.39543 2.5 4.5 2.5Z"
          className="file-type-sheet"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M20.5 2.5V8.5C20.5 9.05228 20.9477 9.5 21.5 9.5H27.5"
          className="file-type-fold"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <rect x="4" y="17.5" width="24" height="12.5" rx="3" fill={color} />
        <text
          x="16"
          y="26.3"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize={fontSize}
          fontWeight="700"
          fontFamily="var(--mono), monospace"
          letterSpacing="-0.03em"
        >
          {label}
        </text>
      </svg>
    </span>
  )
}
