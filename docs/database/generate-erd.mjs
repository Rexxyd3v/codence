import { readFileSync, writeFileSync } from 'node:fs'

const folder = new URL('./', import.meta.url)
const schema = JSON.parse(readFileSync(new URL('schema-metadata.json', folder), 'utf8'))
const order = ['users', 'projects', 'project_members', 'project_invites', 'tasks', 'files', 'task_file_links', 'file_versions', 'change_drafts', 'project_activity', 'file_path_counters', 'ai_settings', 'ai_credentials', 'project_audit', 'codence_migrations']
const tables = new Map(order.map(name => [name, schema.columns.filter(column => column.tableName === name)]))
const groups = new Map()
for (const key of schema.keys) {
  const name = key.childTable + ':' + key.constraintName
  if (!groups.has(name)) groups.set(name, [])
  groups.get(name).push(key)
}
const id = name => name.replace(/_([a-z])/g, (_, character) => character.toUpperCase())
const isForeign = column => schema.keys.some(key => key.childTable === column.tableName && key.childColumn === column.name)
const compactFields = new Set(['name', 'email', 'role', 'status', 'provider', 'stage'])
function diagram(compact) {
  const lines = ['erDiagram', '    direction TB']
  for (const [table, columns] of tables) {
    lines.push(`    ${id(table)}["${table}"] {`)
    for (const column of columns) {
      const primary = column.columnKey === 'PRI'
      const foreign = isForeign(column)
      if (compact && !primary && !foreign && !compactFields.has(column.name)) continue
      const flags = [primary && 'PK', foreign && 'FK', column.columnKey === 'UNI' && 'UK'].filter(Boolean)
      const type = compact ? column.type.split('(')[0].split(' ')[0] : column.type.startsWith('enum(') ? 'enum' : column.type.replace(/ /g, '_')
      const comments = []
      if (column.nullable === 'YES') comments.push('nullable')
      if (!compact && column.extra.includes('GENERATED')) comments.push('generated')
      if (!compact && column.type.startsWith('enum(')) comments.push(column.type.slice(5, -1).replaceAll("'", '').replaceAll(',', ' | '))
      if (!compact && column.tableName === 'files' && column.name === 'path_key') comments.push('unique with project_id')
      lines.push(`        ${type} ${column.name}${flags.length ? ' ' + flags.join(', ') : ''}${comments.length ? ' "' + comments.join('; ') + '"' : ''}`)
    }
    lines.push('    }')
  }
  lines.push('')
  for (const keys of groups.values()) {
    const { parentTable, childTable } = keys[0]
    const columns = tables.get(childTable)
    const childColumns = keys.map(key => key.childColumn)
    const optional = columns.some(column => childColumns.includes(column.name) && column.nullable === 'YES')
    const primary = columns.filter(column => column.columnKey === 'PRI')
    const identifying = childColumns.every(name => primary.some(column => column.name === name))
    const uniqueChild = primary.length === childColumns.length && primary.every(column => childColumns.includes(column.name))
    lines.push(`    ${id(parentTable)} ${optional ? '|o' : '||'}${identifying ? '--' : '..'}${uniqueChild ? 'o|' : 'o{'} ${id(childTable)} : "${compact ? (childColumns.length > 1 ? childColumns.at(-1) : childColumns[0]) : childColumns.join(' + ')}"`)
  }
  return lines.join('\n') + '\n'
}
const sources = { overview: diagram(true), full: diagram(false) }
writeFileSync(new URL('codence-erd.mmd', folder), sources.full)
writeFileSync(new URL('codence-erd-overview.mmd', folder), sources.overview)

const renderer = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Codence ER diagram renderer</title><style>body{margin:0;background:#fff;font-family:Arial,sans-serif}#status{padding:12px}#diagram svg{max-width:none!important;width:100%;height:auto}</style></head><body><div id="status" role="status">Rendering diagram…</div><div id="diagram"></div><script id="sources" type="application/json">${JSON.stringify(sources).replaceAll('<', '\\u003c')}</script><script type="module">
import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@12.3.0/dist/mermaid.esm.min.mjs';
const view = new URLSearchParams(location.search).get('view') === 'full' ? 'full' : 'overview';
mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:'base',fontFamily:'Arial, sans-serif',themeVariables:{primaryColor:'#f4f4f5',primaryTextColor:'#18181b',primaryBorderColor:'#52525b',lineColor:'#71717a',secondaryColor:'#fff',tertiaryColor:'#fff',background:'#fff',fontSize:'15px'},er:{useMaxWidth:false,layoutDirection:'TB',diagramPadding:30,entityPadding:14}});
try { const {svg}=await mermaid.render('codence'+view,JSON.parse(document.getElementById('sources').textContent)[view]); document.getElementById('diagram').innerHTML=svg; document.getElementById('status').textContent='Diagram ready: '+view; }
catch(error){document.getElementById('status').textContent='Render failed: '+error.message;}
</script></body></html>`
writeFileSync(new URL('render-erd.html', folder), renderer)

const relationships = [...groups.values()].map(keys => `| ${keys[0].childTable} | ${keys.map(key => key.childColumn).join(', ')} | ${keys[0].parentTable} (${keys.map(key => key.parentColumn).join(', ')}) | ${keys[0].deleteRule} |`)
writeFileSync(new URL('README.md', folder), `# Codence database ER diagram

Reverse-engineered from the live MySQL information_schema on 2026-11-08. Only schema metadata was read; no account data or credentials are included. The database was not changed.

${tables.size} tables, ${schema.columns.length} columns, ${groups.size} foreign-key constraints (${schema.keys.length} participating column mappings).

## Files

- [Offline interactive viewer](codence-erd.html): overview/full schema, zoom, download SVG.
- [Full diagram](codence-erd.svg): every table and column, scalable for printing and zooming.
- [Overview diagram](codence-erd-overview.svg): keys and a smaller set of descriptive fields.
- [Editable Mermaid source](codence-erd.mmd) and [overview source](codence-erd-overview.mmd).
- [Schema metadata](schema-metadata.json): source of truth captured from the database.

## Notation

PK = primary key; FK = declared foreign key; UK = single-column unique key. A composite primary key uses all the PK-marked columns together. The files table also has a composite unique key on (project_id, path_key).

Crow's-foot ends mean many; a circle means optional; a bar means one. Parent-to-child ends show zero or more children unless the FK is also the child's complete primary key (ai_settings: zero or one). Nullable FK columns allow zero or one parent. Solid lines are identifying relationships (the child FK is part of its PK); dotted lines are non-identifying relationships. Both line styles represent real database constraints.

## Important implementation details

- users and projects have a many-to-many relationship through project_members.
- tasks and files have a many-to-many relationship through task_file_links.
- file_versions belongs to files by the composite (project_id, path) key.
- project_audit has no foreign keys intentionally, so history survives deleted projects/accounts. Its project_id and actor_id are logical references used by the application.
- project_invites.email is checked against registered users by the application; it is not a declared FK. The actual inviter is recovered from project_audit.action = invites.create and project_audit.target = invite ID.
- codence_migrations is a standalone migration checkpoint table.
- change_drafts.path/base_version are not declared foreign keys to files/file_versions. A draft can create a new file.
- Comments and permission lists are JSON columns, not separate relational tables.
- users.email is not marked unique in the current database. Username is unique. No missing constraint has been invented in this ERD.

## Declared foreign keys

| Child table | Child columns | Parent table and columns | On delete |
| --- | --- | --- | --- |
${relationships.join('\n')}

## Regeneration

Run \`node docs/database/generate-erd.mjs\` to regenerate the Mermaid sources from schema-metadata.json. Open render-erd.html through a local web server to render with Mermaid 12.3.0 (internet needed for that development renderer). Export its SVG to update the two SVG artifacts. The final codence-erd.html viewer uses local SVG files and does not need a CDN.

Notation reference: [Mermaid ER diagram documentation](https://mermaid.js.org/syntax/entityRelationshipDiagram.html).
`)
console.log(JSON.stringify({ tables: tables.size, columns: schema.columns.length, relationships: groups.size }))
