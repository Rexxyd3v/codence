import { useEffect, useId, useState } from 'react'
import { Avatar, Badge, Button, Heading, Icon } from '../components/ui.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import { inviteSearch } from '../../../shared/inviteSearch.mjs'
import { scanProjectSecrets } from '../../../shared/sensitiveFiles.mjs'

const roles = [
  { name: 'Owner', icon: 'lock-card', description: 'Manage members, roles, files, and tasks.' },
  {
    name: 'Editor',
    icon: 'code-card',
    description: 'The Owner chooses their access to tasks, code, and AI.',
  },
  { name: 'Viewer', icon: 'file-card', description: 'Open files, check history, and view tasks.' },
]

const permissionOptions = [
  ['tasks.updateAssigned', 'Update assigned task status'],
  ['tasks.manage', 'Create and edit tasks'],
  ['tasks.delete', 'Delete tasks'],
  ['files.draft', 'Draft file changes'],
  ['files.publish', 'Publish file changes'],
  ['files.restore', 'Restore older versions'],
  ['files.delete', 'Delete files'],
  ['files.viewSecrets', 'View .env and credential files'],
  ['ai.ask', 'Use AI on project code'],
]
const defaultAccess = ['tasks.updateAssigned', 'files.draft']
const presets = [
  ['Task contributor', ['tasks.updateAssigned']],
  ['Code contributor', ['files.draft']],
  ['Maintainer', ['tasks.manage', 'files.draft', 'files.publish']],
]

function accessSummary(member) {
  const labels = permissionOptions
    .filter(([key]) => (member.permissions ?? defaultAccess).includes(key))
    .map(([, label]) => label)
  if (!labels.length) return 'Read only'
  return (
    labels.slice(0, 2).join(', ') + (labels.length > 2 ? ' +' + (labels.length - 2) + ' more' : '')
  )
}

function PermissionFields({ access, setAccess }) {
  function toggle(permission, checked) {
    if (checked) setAccess([...access, permission])
    else
      setAccess(
        access.filter(
          value =>
            value !== permission && !(permission === 'files.publish' && value === 'files.restore')
        )
      )
  }
  return (
    <fieldset className="permission-fields">
      <legend>Editor permissions</legend>
      <div className="actions">
        {presets.map(([name, values]) => (
          <Button kind="compact" key={name} onClick={() => setAccess(values)}>
            {name}
          </Button>
        ))}
      </div>
      <div className="permission-options">
        {permissionOptions.map(([permission, label]) => (
          <label key={permission}>
            <input
              type="checkbox"
              checked={access.includes(permission)}
              disabled={permission === 'files.restore' && !access.includes('files.publish')}
              onChange={event => toggle(permission, event.target.checked)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function EditAccess({ member, save, close }) {
  const [role, setRole] = useState(member.role)
  const [access, setAccess] = useState(
    member.role === 'Editor' ? (member.permissions ?? defaultAccess) : defaultAccess
  )
  return (
    <form
      className="panel padded stack-form"
      onSubmit={async event => {
        event.preventDefault()
        if (await save(member.id, role, role === 'Editor' ? access : undefined)) close()
      }}
    >
      <h2>Edit access for {member.name}</h2>
      {member.role === 'Editor' && member.permissions == null && (
        <p className="muted">This editor uses the default permissions.</p>
      )}
      <label>
        Project role
        <select value={role} onChange={event => setRole(event.target.value)}>
          {roles.map(entry => (
            <option key={entry.name}>{entry.name}</option>
          ))}
        </select>
      </label>
      {role === 'Editor' && <PermissionFields access={access} setAccess={setAccess} />}
      <div className="actions">
        <Button onClick={close}>Cancel</Button>
        <Button type="submit" kind="primary">
          Save access
        </Button>
      </div>
    </form>
  )
}

export function Members({ project, go, user, onlineIds = new Set(), manage, openUserProfile, updateVisibility }) {
  const [editing, setEditing] = useState(false)
  const [memberId, setMemberId] = useState(null)
  const [confirmation, setConfirmation] = useState(null)
  const [visibilityBusy, setVisibilityBusy] = useState(false)
  const selected = project.members.find(member => member.id === memberId)
  return (
    <div className="members-page">
      <Heading
        label={
          <>
            <span className="desktop-copy">Project access</span>
            <span className="mobile-copy">{project.name}</span>
          </>
        }
        title="Members"
        description={
          <>
            <span className="desktop-copy">
              Invite groupmates and choose who can view or edit project files.
            </span>
            <span className="mobile-copy">See who has access to this workspace.</span>
          </>
        }
      >
        {project.canManage && (
          <Button kind="primary" icon="plus" onClick={() => go('invite')}>
            Invite teammate
          </Button>
        )}
      </Heading>
      <section className="panel padded">
        <div className="panel-heading desktop-copy">
          <h2>{project.name} team</h2>
          <Badge>{project.members.length} members</Badge>
        </div>
        <div className="table-wrap">
          <table className="members-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Access</th>
              </tr>
            </thead>
            <tbody>
              {project.members.map(member => (
                <tr key={member.email}>
                  <td>
                    {openUserProfile && member.id ? (
                      <button
                        type="button"
                        className="member-profile-link"
                        onClick={() => openUserProfile(member.id)}
                        title={`View ${member.name}'s profile`}
                      >
                        <Avatar name={member.name} photoURL={member.photoURL} online={onlineIds.has(member.id)} />
                        <strong>{member.name}</strong>
                      </button>
                    ) : (
                      <span className="actions">
                        <Avatar name={member.name} photoURL={member.photoURL} online={onlineIds.has(member.id)} />
                        <strong>{member.name}</strong>
                      </span>
                    )}
                  </td>
                  <td>{member.email}</td>
                  <td>
                    {manage && member.id !== user.id ? (
                      <div className="actions">
                        <Badge>{member.role}</Badge>
                        {member.role === 'Editor' && <small>{accessSummary(member)}</small>}
                        <Button kind="compact" onClick={() => setMemberId(member.id)}>
                          Edit access
                        </Button>
                        <Button
                          kind="compact"
                          onClick={() => setConfirmation({ type: 'member', member })}
                        >
                          Remove
                        </Button>
                      </div>
                    ) : (
                      <Badge>{member.role}</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {manage && selected && (
        <EditAccess
          key={selected.id}
          member={selected}
          save={manage.access}
          close={() => setMemberId(null)}
        />
      )}
      {manage && project.invites.some(invite => !invite.accepted) && (
        <section className="panel padded stack-form">
          <h2>Invitations</h2>
          {project.invites
            .filter(invite => !invite.accepted)
            .map(invite => (
              <div key={invite.id} className="invite-pending-row">
                <Avatar name={invite.recipient?.name || invite.email} photoURL={invite.recipient?.photoURL} />
                <span className="invite-pending-copy">
                  <strong>{invite.recipient?.name || invite.email}</strong>
                  <small>{invite.email}</small>
                </span>
                <Badge>{invite.role}</Badge>
                {invite.expiresAt < Date.now() && <small className="muted">Expired</small>}
                <Button
                  kind="compact"
                  onClick={() => setConfirmation({ type: 'invite', invite })}
                >
                  Revoke
                </Button>
              </div>
            ))}
        </section>
      )}
      {manage && (
        <section className="panel padded stack-form">
          <div className="panel-heading">
            <div>
              <h2>Project settings</h2>
              <p className="muted">
                {project.visibility === 'public'
                  ? 'Public: visible on member profiles and readable by any Codence user.'
                  : 'Private: only invited project members can view or contribute.'}
              </p>
            </div>
            <Badge>{project.visibility === 'public' ? 'Public' : 'Private'}</Badge>
          </div>
          <div className="actions">
            <Button onClick={() => setEditing(!editing)}>Edit project</Button>
            {updateVisibility && (
              <Button
                disabled={visibilityBusy}
                busy={visibilityBusy}
                onClick={async () => {
                  if (project.visibility !== 'public') {
                    setConfirmation({
                      type: 'visibility',
                      scan: scanProjectSecrets(project.files),
                    })
                    return
                  }
                  setVisibilityBusy(true)
                  try {
                    await updateVisibility('private')
                  } finally {
                    setVisibilityBusy(false)
                  }
                }}
              >
                {project.visibility === 'public' ? 'Make private' : 'Make public'}
              </Button>
            )}
            <Button onClick={() => setConfirmation({ type: 'project' })}>
              Delete project
            </Button>
          </div>
          {editing && (
            <form
              className="stack-form"
              onSubmit={async event => {
                event.preventDefault()
                const fields = new FormData(event.currentTarget)
                if (await manage.update(fields.get('name'), fields.get('description')))
                  setEditing(false)
              }}
            >
              <label>
                Project name
                <input name="name" defaultValue={project.name} maxLength={80} required />
              </label>
              <label>
                Description
                <input name="description" defaultValue={project.description} maxLength={300} />
              </label>
              <Button kind="primary" type="submit">
                Save project
              </Button>
            </form>
          )}
        </section>
      )}
      <div className="roles-grid desktop-copy">
        {roles.map(role => (
          <section className="panel padded" key={role.name}>
            <Icon name={role.icon} />
            <h3>{role.name}</h3>
            <p className="muted">{role.description}</p>
          </section>
        ))}
      </div>
      {manage && confirmation?.type === 'project' && (
        <ConfirmDialog title="Delete project?" confirmLabel="Delete project"
          confirm={manage.delete} dismiss={() => setConfirmation(null)}>
          <p>This permanently deletes <strong>{project.name}</strong>, including its files, versions, tasks, and drafts.</p>
        </ConfirmDialog>
      )}
      {manage && confirmation?.type === 'member' && (
        <ConfirmDialog title="Remove member?" confirmLabel="Remove member"
          confirm={() => manage.remove(confirmation.member.id)} dismiss={() => setConfirmation(null)}>
          <p><strong>{confirmation.member.name}</strong> will lose access to <strong>{project.name}</strong>. Their saved drafts in this project will be deleted.</p>
        </ConfirmDialog>
      )}
      {manage && confirmation?.type === 'invite' && (
        <ConfirmDialog title="Revoke invitation?" confirmLabel="Revoke invitation"
          confirm={() => manage.revoke(confirmation.invite.id)} dismiss={() => setConfirmation(null)}>
          <p>The invitation link sent to <strong>{confirmation.invite.email}</strong> will stop working.</p>
        </ConfirmDialog>
      )}
      {updateVisibility && confirmation?.type === 'visibility' && (
        <ConfirmDialog
          title="Make project public?"
          confirmLabel={confirmation.scan.secretMatches.length ? 'Make public anyway' : 'Make public'}
          confirmKind={confirmation.scan.secretMatches.length ? 'danger' : 'primary'}
          confirm={() => updateVisibility('public')}
          dismiss={() => setConfirmation(null)}
        >
          <p>
            Any signed-in Codence user will be able to view <strong>{project.name}</strong> and its published files.
          </p>
          {confirmation.scan.sensitiveFiles.length > 0 && (
            <p>
              {confirmation.scan.sensitiveFiles.length}{' '}
              {confirmation.scan.sensitiveFiles.length === 1
                ? 'credential or environment file'
                : 'credential or environment files'}{' '}
              will stay hidden from public visitors and members without secret access.
            </p>
          )}
          {confirmation.scan.secretMatches.length > 0 && (
            <p className="form-error">
              Possible hardcoded secrets detected in:{' '}
              {confirmation.scan.secretMatches.map(item => item.path).join(', ')}. Review or remove them before publishing.
            </p>
          )}
        </ConfirmDialog>
      )}
    </div>
  )
}

function InviteAccount({ account }) {
  return (
    <>
      <Avatar name={account.name || account.username} photoURL={account.photoURL} />
      <span className="invite-account-name">
        <strong>{account.name || (account.username ? `@${account.username}` : account.email)}</strong>
        {account.email && <small>{account.email}</small>}
        {account.username && <small>@{account.username}</small>}
      </span>
    </>
  )
}

function InviteRecipient({ selected, onSelect, searchRecipients }) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [search, setSearch] = useState(null)
  const normalized = query.trim().toLowerCase()
  const lookup = inviteSearch(normalized)
  const searchable = Boolean(!selected && lookup)
  const result = searchable && search?.query === normalized ? search : null
  const accounts = result?.accounts || []
  const expanded = open && accounts.length > 0
  const pendingEmail = Boolean(lookup?.type === 'email' && result && !result.error && !accounts.length)
  const emptyMessage = 'No matching account. Try a display name, @username, or full email address.'
  const message = result?.error || (searchable && !result ? 'Searching Codence accounts…' :
    result && !accounts.length && !pendingEmail ? emptyMessage : '')
  const invalid = Boolean(result && !accounts.length && !pendingEmail)

  useEffect(() => {
    if (!searchable) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const { accounts } = await searchRecipients(normalized, controller.signal)
        if (!controller.signal.aborted) {
          setSearch({ query: normalized, accounts })
          if (lookup?.type === 'email' && !accounts.length) {
            onSelect({ id: null, email: normalized, name: normalized.split('@')[0], pending: true })
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) setSearch({ query: normalized, accounts: [], error: error.message })
      }
    }, 300)
    return () => { clearTimeout(timer); controller.abort() }
  }, [lookup?.type, normalized, onSelect, searchable, searchRecipients])

  useEffect(() => {
    if (expanded && active >= 0) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, expanded, id])

  function select(account) {
    setQuery(account.username ? `@${account.username}` : account.name || query.trim())
    setOpen(false)
    setActive(-1)
    onSelect(account)
  }

  function navigate(event) {
    if (event.key === 'Escape' && expanded) {
      event.preventDefault()
      setOpen(false)
      setActive(-1)
    }
    if (!accounts.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      setActive(index => {
        if (event.key === 'ArrowDown') return (index + 1) % accounts.length
        return index <= 0 ? accounts.length - 1 : index - 1
      })
    }
    if (event.key === 'Enter' && expanded) {
      event.preventDefault()
      select(accounts[active] || accounts[0])
    }
  }

  return (
    <div className="invite-recipient">
      <label htmlFor={id}>Teammate</label>
      <div className="invite-search" onBlur={event => {
        if (event.currentTarget.contains(event.relatedTarget)) return
        setOpen(false)
        setActive(-1)
      }}>
        <input id={id} type="text" role="combobox" autoComplete="off" maxLength={254}
          placeholder="Search by display name, username, or email" value={query}
          className="invite-recipient-input" data-recipient-status={selected || accounts.length ? 'found' : invalid ? 'error' : undefined}
          aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? id + '-accounts' : undefined}
          aria-activedescendant={expanded && active >= 0 ? `${id}-option-${active}` : undefined}
          aria-invalid={invalid || undefined} aria-describedby={id + '-status'}
          onFocus={() => setOpen(true)} onKeyDown={navigate}
          onChange={event => {
            setQuery(event.target.value)
            setSearch(null)
            setOpen(true)
            setActive(-1)
            onSelect(null)
          }} />
        {expanded && (
          <ul className="invite-suggestions" id={id + '-accounts'} role="listbox" aria-label="Matching Codence accounts">
            {accounts.map((account, index) => (
              <li key={account.id} role="presentation">
                <button type="button" id={`${id}-option-${index}`} role="option" tabIndex={-1}
                  aria-selected={index === active} className="invite-account"
                  onPointerDown={event => {
                    if (event.button === 0) event.preventDefault()
                  }}
                  onClick={() => select(account)}>
                  <InviteAccount account={account} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div id={id + '-status'} role="status" className={invalid ? 'form-error' : 'muted'}>
        {selected?.pending ? (
          <small>No Codence account yet — we’ll email an invitation to <strong>{selected.email}</strong>. They can join with Google or create an account.</small>
        ) : selected ? (
          <div className="invite-account invite-account-selected"><span className="sr-only">Selected teammate </span><InviteAccount account={selected} /></div>
        ) : (
          <small>{message || 'Search by display name or username. Enter any email to invite someone new.'}</small>
        )}
      </div>
    </div>
  )
}

export function Invite({ project, go, invite, searchRecipients }) {
  const [recipient, setRecipient] = useState(null)
  const [role, setRole] = useState('Editor')
  const [access, setAccess] = useState(defaultAccess)
  const [error, setError] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (!recipient || busy) return
    setBusy(true)
    setSentTo('')
    setError('')
    try {
      const result = await invite({
        ...(recipient.id ? { recipientId: recipient.id } : { email: recipient.email }),
        role,
        permissions: role === 'Editor' ? access : undefined,
      })
      if (result.sent) setSentTo(result.email)
    } catch (error) {
      setError(error.message || 'The invitation could not be created. Please try again.')
    } finally { setBusy(false) }
  }

  return (
    <>
      <Heading
        label="Project access"
        title="Invite a teammate"
        description={`Send an email invitation to join ${project.name}.`}
      >
        <Button icon="back" onClick={() => go('members')}>
          Back to members
        </Button>
      </Heading>
      <form className="panel padded stack-form" onSubmit={submit}>
        <fieldset className="stack-form invitation-fields" disabled={busy} onChange={() => { setSentTo(''); setError('') }}>
          <div className="form-grid">
            <div className={role === 'Editor' ? 'stack-form' : 'form-grid'}>
              <InviteRecipient selected={recipient} searchRecipients={searchRecipients} onSelect={account => {
                setRecipient(account)
                setError('')
                setSentTo('')
              }} />
              <label>
                Access level
                <select value={role} onChange={event => setRole(event.target.value)}>
                  <option>Editor</option>
                  <option>Viewer</option>
                </select>
                <small>{roles.find(item => item.name === role).description}</small>
              </label>
            </div>
            {role === 'Editor' && <PermissionFields access={access} setAccess={setAccess} />}
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="actions form-actions">
            <Button kind="primary" icon="invite" type="submit" busy={busy} disabled={!recipient}>
              {busy ? 'Sending…' : 'Send invitation'}
            </Button>
          </div>
        </fieldset>
        {sentTo && <p className="notice" role="status">Invitation sent to {sentTo}.</p>}
      </form>
    </>
  )
}

export function Projects({ projects, go, selectProject }) {
  return (
    <>
      <Heading
        label="Your workspace"
        title="My projects"
        description="Open a shared project or start one for your team."
      >
        <Button kind="primary" icon="plus" onClick={() => go('new-project')}>
          New project
        </Button>
      </Heading>
      <div className="project-grid">
        {!projects.length && (
          <section className="panel padded">
            <h2>No projects yet</h2>
            <p className="muted">Create your first project or open a teammate’s invitation link.</p>
          </section>
        )}
        {projects.map(project => (
          <section className="panel padded project-card" key={project.id}>
            <Badge>{project.visibility === 'public' ? 'Public project' : 'Private workspace'}</Badge>
            <h2>{project.name}</h2>
            <p className="muted">{project.description}</p>
            <div className="actions muted">
              <span
                className="avatar-stack"
                role="img"
                aria-label={project.members
                  .slice(0, 3)
                  .map(member => member.name)
                  .join(', ')}
              >
                {project.members.slice(0, 3).map(member => (
                  <Avatar
                    key={member.id || member.email}
                    name={member.name}
                    photoURL={member.photoURL}
                  />
                ))}
              </span>
              {project.members.length} {project.members.length === 1 ? 'member' : 'members'} ·{' '}
              {project.tasks.filter(task => task.status === 'Done').length} of{' '}
              {project.tasks.length} tasks done
            </div>
            <Button kind="primary" icon="arrow" onClick={() => selectProject(project.id)}>
              Open project
            </Button>
          </section>
        ))}
      </div>
    </>
  )
}

export function ProjectForm({ go, createProject }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const name = fields.get('name').trim()
    if (!name) {
      setError('Enter a project name.')
      return
    }
    setBusy(true)
    try {
      await createProject(name, fields.get('description').trim(), fields.get('visibility') || 'private')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Heading
        label="Your workspace"
        title="Create project"
        description="Start a private or public space for your group’s code and tasks."
      >
        <Button icon="back" onClick={() => go('projects')}>
          Back to projects
        </Button>
      </Heading>
      <form className="panel padded stack-form" onSubmit={submit}>
        <div className="form-grid">
          <label>
            Project name
            <input name="name" placeholder="School Portal" maxLength={80} required />
          </label>
          <label>
            Description
            <input
              name="description"
              placeholder="A shared workspace for our school portal project."
              maxLength={300}
            />
          </label>
        </div>
        <label>
          Visibility
          <select name="visibility" defaultValue="private">
            <option value="private">Private — only invited members can access</option>
            <option value="public">Public — visible on profiles and readable by Codence users</option>
          </select>
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="actions form-actions">
          <Button onClick={() => go('projects')}>Cancel</Button>
          <Button kind="primary" icon="plus" type="submit" busy={busy}>
            {busy ? 'Creating…' : 'Create project'}
          </Button>
        </div>
      </form>
    </>
  )
}
