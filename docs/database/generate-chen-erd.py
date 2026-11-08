"""Generate local, editable Chen-style SVGs from the captured MySQL metadata."""
from pathlib import Path
from html import escape
import json
import math
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
DATA = json.loads((ROOT / 'schema-metadata.json').read_text(encoding='utf-8'))
COLS = {}
for column in DATA['columns']:
    COLS.setdefault(column['tableName'], []).append(column)
FKS = {}
for key in DATA['keys']:
    FKS.setdefault((key['childTable'], key['constraintName']), []).append(key)
KEYS = list(FKS.values())
W = 3300
NUMBERS = {name: index + 1 for index, name in enumerate([
    'users', 'projects', 'project_members', 'project_invites', 'tasks', 'files',
    'task_file_links', 'file_path_counters', 'change_drafts', 'file_versions',
    'project_activity', 'ai_settings', 'ai_credentials', 'project_audit', 'codence_migrations'])}
LABELS = {
    ('project_members', 'users'): 'joins as', ('project_members', 'projects'): 'has members',
    ('project_invites', 'projects'): 'issues invite', ('tasks', 'projects'): 'contains task',
    ('tasks', 'users'): 'assigned to', ('files', 'projects'): 'contains file',
    ('task_file_links', 'tasks'): 'links task', ('task_file_links', 'files'): 'links file',
    ('file_path_counters', 'projects'): 'tracks path', ('change_drafts', 'users'): 'writes draft',
    ('change_drafts', 'projects'): 'has draft', ('change_drafts', 'tasks'): 'supports task',
    ('file_versions', 'users'): 'authors', ('file_versions', 'tasks'): 'fulfills task',
    ('file_versions', 'files'): 'has versions', ('project_activity', 'files'): 'records activity',
    ('ai_settings', 'users'): 'has settings', ('ai_credentials', 'users'): 'stores keys',
}

PAGES = [
    dict(number=1, title='Accounts and project access', height=1780,
         guide='Start at 01 users. Follow membership into projects, then project invitations.',
         primary=['users', 'projects', 'project_members', 'project_invites'],
         nodes={'users': (700, 600), 'projects': (2300, 600), 'project_members': (700, 1350), 'project_invites': (2300, 1350)},
         lanes={('project_members', 'users'): 150, ('project_members', 'projects'): 1500, ('project_invites', 'projects'): 2900}),
    dict(number=2, title='Tasks, files and their links', height=2350,
         guide='Continue from projects to tasks and files. task_file_links connects the two.',
         primary=['tasks', 'files', 'task_file_links', 'file_path_counters'],
         nodes={'users': (700, 500), 'projects': (2300, 500), 'tasks': (700, 1100), 'files': (2300, 1100), 'task_file_links': (700, 1850), 'file_path_counters': (2300, 1850)},
         lanes={('tasks', 'users'): 150, ('tasks', 'projects'): 1500, ('files', 'projects'): 2900, ('task_file_links', 'tasks'): 150, ('task_file_links', 'files'): 1500, ('file_path_counters', 'projects'): 3150}),
    dict(number=3, title='Draft work before publishing', height=1700,
         guide='A user writes a draft for a project. Linking that draft to a task is optional.',
         primary=['change_drafts'],
         nodes={'users': (500, 500), 'projects': (1650, 500), 'tasks': (2800, 500), 'change_drafts': (1650, 1250)},
         lanes={('change_drafts', 'users'): 800, ('change_drafts', 'projects'): 1100, ('change_drafts', 'tasks'): 2200}),
    dict(number=4, title='Published versions and file activity', height=2380,
         guide='Files keep published versions. Each file also keeps an activity history.',
         primary=['file_versions', 'project_activity'],
         nodes={'users': (500, 500), 'files': (1650, 500), 'tasks': (2800, 500), 'file_versions': (1650, 1250), 'project_activity': (1650, 1950)},
         lanes={('file_versions', 'users'): 800, ('file_versions', 'files'): 1100, ('file_versions', 'tasks'): 2200, ('project_activity', 'files'): 3000}),
    dict(number=5, title='AI preferences, audit and maintenance', height=2330,
         guide='Users have AI preferences and credentials. Audit and migration tables are standalone.',
         primary=['ai_settings', 'ai_credentials', 'project_audit', 'codence_migrations'],
         nodes={'users': (1650, 500), 'ai_settings': (700, 1100), 'ai_credentials': (2600, 1100), 'project_audit': (700, 1850), 'codence_migrations': (2600, 1850)},
         lanes={('ai_settings', 'users'): 1200, ('ai_credentials', 'users'): 2000}),
]

STYLE = '''
text{font-family:Arial,Helvetica,sans-serif;fill:#18181b} .title{font-size:38px;font-weight:700;letter-spacing:-.5px}
.subtitle{font-size:23px;fill:#52525b}.legend{font-size:19px;fill:#3f3f46}.entity{fill:#f4f4f5;stroke:#27272a;stroke-width:2.4}
.entity-name{font-size:24px;font-weight:700}.attribute{fill:white;stroke:#52525b;stroke-width:1.8}.attribute-name{font-size:19px}
.key{text-decoration:underline;font-weight:700}.derived{stroke-dasharray:7 5}.attribute-line{fill:none;stroke:#a1a1aa;stroke-width:1.5}
.relationship-line{fill:none;stroke:#3f3f46;stroke-width:2.2;stroke-linejoin:round}.diamond{fill:white;stroke:#27272a;stroke-width:2.3}
.relationship-name{font-size:19px;font-weight:600}.count{font-size:21px;font-weight:700;paint-order:stroke;stroke:white;stroke-width:8px;stroke-linejoin:round}
.context-label{font-size:18px;fill:#71717a}.footer{font-size:19px;fill:#52525b}.section{font-size:21px;font-weight:700}
'''

def text(x, y, value, css='', anchor='middle'):
    return f'<text x="{x:g}" y="{y:g}" class="{css}" text-anchor="{anchor}" dominant-baseline="middle">{escape(str(value))}</text>'

def rect(x, y, width, height, css='entity'):
    return f'<rect x="{x:g}" y="{y:g}" width="{width:g}" height="{height:g}" class="{css}"/>'

def line(points, css):
    return '<polyline points="' + ' '.join(f'{x:g},{y:g}' for x, y in points) + f'" class="{css}"/>'

def header(page):
    out = [text(75, 64, f"{page['number']:02d} / {page['title']}", 'title', 'start'), text(75, 111, page['guide'], 'subtitle', 'start')]
    out += [rect(75, 150, 94, 39), text(186, 171, 'Entity / table', 'legend', 'start')]
    out += ['<ellipse cx="572" cy="171" rx="57" ry="24" class="attribute"/>', text(648, 171, 'Attribute / column', 'legend', 'start')]
    out += ['<polygon points="1065,145 1110,171 1065,197 1020,171" class="diamond"/>', text(1135, 171, 'Relationship', 'legend', 'start')]
    out += [text(1535, 171, 'id', 'legend key'), text(1580, 171, 'Underlined = primary key', 'legend', 'start')]
    out += [text(1990, 171, '(FK) = foreign key', 'legend', 'start'), text(2350, 171, '1 = one   0..1 = optional one   0..N = many', 'legend', 'start')]
    out += ['<path d="M75 222 H3225" stroke="#d4d4d8" stroke-width="2"/>']
    return out

def attributes(table, x, y, context):
    columns = [column for column in COLS[table] if not context or column['columnKey'] == 'PRI']
    split = len(columns) if context else math.ceil(len(columns) / 2)
    out = []
    shapes = []
    for index, column in enumerate(columns):
        top = index < split
        group = columns[:split] if top else columns[split:]
        local = index if top else index - split
        start, stop = (-160, -20) if top else (20, 160)
        angle = -90 if len(group) == 1 and top else 90 if len(group) == 1 else start + (stop - start) * local / (len(group) - 1)
        radians = math.radians(angle)
        ax, ay = x + 380 * math.cos(radians), y + 180 * math.sin(radians)
        out.append(line([(x, y), (ax, ay)], 'attribute-line'))
        derived = 'GENERATED' in column['extra'] and 'DEFAULT_GENERATED' not in column['extra']
        shapes.append(f'<ellipse cx="{ax:g}" cy="{ay:g}" rx="92" ry="29" class="attribute{" derived" if derived else ""}"/>')
        foreign = any(key['childTable'] == table and key['childColumn'] == column['name'] for key in DATA['keys'])
        label = column['name'] + (' (FK)' if foreign else '')
        css = 'attribute-name' + (' key' if column['columnKey'] == 'PRI' else '')
        shapes.append(text(ax, ay, label, css))
    return out + shapes

def entity(table, x, y, context=False):
    out = attributes(table, x, y, context)
    out += [rect(x - 155, y - 35, 310, 70), text(x, y, f'{NUMBERS[table]:02d}  {table}', 'entity-name')]
    if context:
        out.append(text(x, y + 70, 'Context entity — attributes on its main sheet', 'context-label'))
    return out

def cardinality(keys):
    child = keys[0]['childTable']
    names = {key['childColumn'] for key in keys}
    optional = any(column['name'] in names and column['nullable'] == 'YES' for column in COLS[child])
    primary = {column['name'] for column in COLS[child] if column['columnKey'] == 'PRI'}
    return ('0..1' if optional else '1', '0..1' if names == primary else '0..N')

def relationship(keys, page):
    child, parent = keys[0]['childTable'], keys[0]['parentTable']
    px, py = page['nodes'][parent]
    cx, cy = page['nodes'][child]
    lane = page['lanes'][(child, parent)]
    mid = (py + cy) / 2
    pside = -155 if lane < px else 155
    cside = -155 if lane < cx else 155
    parent_points = [(px + pside, py), (lane, py), (lane, mid - 54)]
    parent_count = (lane + 30, py + 28)
    if (child, parent) == ('project_activity', 'files'):
        parent_points = [(px + pside, py), (2150, py), (2150, 780), (lane, 780), (lane, mid - 54)]
        parent_count = (2100, py - 24)
    out = [line(parent_points, 'relationship-line'),
           line([(lane, mid + 54), (lane, cy), (cx + cside, cy)], 'relationship-line')]
    out.append(f'<polygon points="{lane:g},{mid-54:g} {lane+90:g},{mid:g} {lane:g},{mid+54:g} {lane-90:g},{mid:g}" class="diamond"/>')
    words = LABELS[(child, parent)].split()
    if len(words) == 1:
        out.append(text(lane, mid, words[0], 'relationship-name'))
    else:
        out += [text(lane, mid - 12, ' '.join(words[:-1]), 'relationship-name'), text(lane, mid + 13, words[-1], 'relationship-name')]
    pc, cc = cardinality(keys)
    out += [text(*parent_count, pc, 'count'), text(lane + 36, cy - 24, cc, 'count')]
    return out

def body(page):
    out = header(page)
    for keys in KEYS:
        pair = (keys[0]['childTable'], keys[0]['parentTable'])
        if pair in page['lanes']:
            out += relationship(keys, page)
    for table, (x, y) in page['nodes'].items():
        out += entity(table, x, y, table not in page['primary'])
    if page['number'] == 5:
        out += [text(75, 1525, 'History and maintenance — no declared foreign keys', 'section', 'start')]
    out += [f'<path d="M75 {page["height"]-125} H3225" stroke="#d4d4d8" stroke-width="2"/>',
            text(75, page['height'] - 83, 'Numbers guide reading order. PKs with multiple underlined attributes are composite keys. Dashed oval = generated attribute.', 'footer', 'start'),
            text(75, page['height'] - 45, 'Schema: 15 tables / 88 columns / 18 declared FK constraints. JSON values remain single stored attributes. Source: MySQL schema, 8 November 2026.', 'footer', 'start')]
    return '\n'.join(out)

def svg(page):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{page["height"]}" viewBox="0 0 {W} {page["height"]}" role="img" aria-label="{escape(page["title"])}"><style>{STYLE}</style><rect width="100%" height="100%" fill="white"/>{body(page)}</svg>'

files = []
for page in PAGES:
    name = f'codence-chen-{page["number"]:02d}.svg'
    (ROOT / name).write_text(svg(page), encoding='utf-8')
    files.append(dict(file=name, title=f'{page["number"]:02d} — {page["title"]}'))

total = sum(page['height'] for page in PAGES) + 100 * (len(PAGES) - 1)
combined = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{total}" viewBox="0 0 {W} {total}"><style>{STYLE}</style><rect width="100%" height="100%" fill="white"/>']
offset = 0
for page in PAGES:
    combined.append(f'<g transform="translate(0,{offset})">{body(page)}</g>')
    offset += page['height'] + 100
combined.append('</svg>')
(ROOT / 'codence-chen-erd.svg').write_text('\n'.join(combined), encoding='utf-8')

primary_tables = [table for page in PAGES for table in page['primary']]
assert len(primary_tables) == len(set(primary_tables)) == len(COLS) == 15
assert sum(len(COLS[table]) for table in primary_tables) == 88
assert sum(len(page['lanes']) for page in PAGES) == len(KEYS) == 18
for file in [item['file'] for item in files] + ['codence-chen-erd.svg']:
    ET.parse(ROOT / file)
(ROOT / 'chen-pages.json').write_text(json.dumps(files, indent=2), encoding='utf-8')
print('Created 5 ordered Chen sheets and a combined SVG: 15 tables, 88 attributes, 18 relationships.')
