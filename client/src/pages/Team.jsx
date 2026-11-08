import { useEffect, useRef, useState } from 'react'
import { Avatar, Badge, Button, Heading, Icon } from '../components/ui.jsx'
import { isLocalInvitationLink } from '../data/invitationLink.js'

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
  ['ai.ask', 'Use AI on project code'],
]
const defaultAccess = ['tasks.updateAssigned', 'files.draft']
const presets = [
  ['Task contributor', ['tasks.updateAssigned']],
  ['Code contributor', ['files.draft']],
  ['Maintainer', ['tasks.manage', 'files.draft', 'files.publish']],
]

function accessSummary(member) {
  if (member.permissions == null) return 'Existing access'
  const labels = permissionOptions
    .filter(([key]) => member.permissions.includes(key))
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
    member.role === 'Editor'
      ? (member.permissions ?? permissionOptions.map(([value]) => value))
      : defaultAccess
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
        <p className="muted">Existing access. Saving applies your selected permissions.</p>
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

export function Members({ project, go, user, manage }) {
  const [editing, setEditing] = useState(false)
  const [memberId, setMemberId] = useState(null)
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
                    <span className="actions">
                      <Avatar name={member.name} photoURL={member.photoURL} />
                      <strong>{member.name}</strong>
                    </span>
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
                          onClick={() => {
                            if (window.confirm('Remove ' + member.name + ' from this project?'))
                              return manage.remove(member.id)
                          }}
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
              <div key={invite.id} className="actions">
                <span className="grow">
                  {invite.email} · {invite.role}
                  {invite.expiresAt < Date.now() ? ' · Expired' : ''}
                </span>
                <Button
                  kind="compact"
                  onClick={() => {
                    if (window.confirm('Revoke the invitation for ' + invite.email + '?'))
                      return manage.revoke(invite.id)
                  }}
                >
                  Revoke
                </Button>
              </div>
            ))}
        </section>
      )}
      {manage && (
        <section className="panel padded stack-form">
          <h2>Project settings</h2>
          <div className="actions">
            <Button onClick={() => setEditing(!editing)}>Edit project</Button>
            <Button
              onClick={() => {
                if (window.confirm('Delete ' + project.name + ' and all its data?'))
                  return manage.delete()
              }}
            >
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
    </div>
  )
}

export function InvitationLinkResult({ invitation }) {
  const input = useRef(null)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState('')

  async function copyLink() {
    setCopyError('')
    try {
      await navigator.clipboard.writeText(invitation.link)
      setCopied(true)
    } catch {
      setCopied(false)
      input.current?.focus()
      input.current?.select()
      setCopyError('Select the link and copy it manually, then share it in Messenger.')
    }
  }

  return (
    <div className="stack-form invitation-result">
      <div role="status"><h2>Invitation link ready</h2><p className="muted">Share this link with {invitation.email} through Messenger or any messaging app.</p></div>
      <label>
        Invitation link
        <input ref={input} type="text" value={invitation.link} readOnly onFocus={event => event.currentTarget.select()} />
      </label>
      <Button kind="primary" icon={copied ? 'check' : 'link'} onClick={copyLink}>{copied ? 'Copied' : 'Copy link'}</Button>
      {copied && <small role="status">Link copied. Paste it into your message.</small>}
      {copyError && <small role="alert">{copyError}</small>}
      <small>Expires in seven days. Your teammate must sign in with {invitation.email} to accept.</small>
      {isLocalInvitationLink(invitation.link) && <p className="notice">This is a local link. It works on this computer while Codence is running. Use your deployed Codence address for teammates on other devices.</p>}
    </div>
  )
}

export function Invite({ project, go, invite, checkRecipient }) {
  const [email, setEmail] = useState('')
  const normalizedEmail = email.trim().toLowerCase()
  const [recipient, setRecipient] = useState({ status: 'idle', email: '', message: '' })
  const [role, setRole] = useState('Editor')
  const [access, setAccess] = useState(defaultAccess)
  const [error, setError] = useState('')
  const [invitation, setInvitation] = useState(null)
  const [busy, setBusy] = useState(false)
  const accountFound = recipient.status === 'found' && recipient.email === normalizedEmail

  useEffect(() => {
    if (!checkRecipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setRecipient({ status: 'idle', email: normalizedEmail, message: '' })
      return
    }
    const controller = new AbortController()
    setRecipient({ status: 'checking', email: normalizedEmail, message: 'Checking Codence account…' })
    const timer = setTimeout(async () => {
      try {
        await checkRecipient(normalizedEmail, controller.signal)
        if (!controller.signal.aborted) setRecipient({ status: 'found', email: normalizedEmail, message: 'Codence account found.' })
      } catch (error) {
        if (!controller.signal.aborted) setRecipient({ status: 'error', email: normalizedEmail, message: error.message })
      }
    }, 500)
    return () => { clearTimeout(timer); controller.abort() }
  }, [normalizedEmail, checkRecipient])

  async function submit(event) {
    event.preventDefault()
    const email = new FormData(event.currentTarget).get('email').trim().toLowerCase()
    if (checkRecipient && !accountFound) {
      setError('Use an email registered with Codence before generating a link.')
      return
    }
    if (project.members.some(member => member.email.toLowerCase() === email)) {
      setError('This email is already in the project.')
      return
    }
    setBusy(true)
    setInvitation(null)
    setError('')
    try {
      const result = await invite({
        email,
        role,
        permissions: role === 'Editor' ? access : undefined,
      })
      if (result?.link) setInvitation({ email, role, link: result.link })
    } catch (error) {
      setError(error.message || 'The invitation could not be created. Please try again.')
    } finally { setBusy(false) }
  }

  return (
    <>
      <Heading
        label="Project access"
        title="Invite a teammate"
        description={`Create a link to join ${project.name}, then share it with your teammate.`}
      >
        <Button icon="back" onClick={() => go('members')}>
          Back to members
        </Button>
      </Heading>
      <form className="panel padded form-panel stack-form" onSubmit={submit}>
        <fieldset className="stack-form invitation-fields" disabled={busy} onChange={() => setInvitation(null)}>
        <label>
          Teammate's email
          <input name="email" type="email" placeholder="teammate@example.com" required maxLength={254}
            className="invite-recipient-input" data-recipient-status={recipient.email === normalizedEmail ? recipient.status : undefined}
            value={email} onChange={event => { setEmail(event.target.value); setError('') }}
            aria-describedby="invite-recipient-status" aria-invalid={recipient.email === normalizedEmail && recipient.status === 'error' || undefined} />
          <small>Use the email from their registered Codence account.</small>
          <small id="invite-recipient-status" role={recipient.status === 'error' ? 'alert' : 'status'}
            className={recipient.status === 'error' ? 'form-error' : undefined}>{recipient.email === normalizedEmail ? recipient.message : ''}</small>
        </label>
        <label>
          Access level
          <select value={role} onChange={event => setRole(event.target.value)}>
            <option>Editor</option>
            <option>Viewer</option>
          </select>
          <small>{roles.find(item => item.name === role).description}</small>
        </label>
        {role === 'Editor' && <PermissionFields access={access} setAccess={setAccess} />}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="actions form-actions">
          <Button onClick={() => go('members')}>Back</Button>
          <Button kind="primary" icon="link" type="submit" busy={busy} disabled={Boolean(checkRecipient && !accountFound)}>
            {busy ? 'Generating…' : 'Generate invitation link'}
          </Button>
        </div>
        </fieldset>
        {invitation && <InvitationLinkResult key={invitation.link} invitation={invitation} />}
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
            <Badge>Private workspace</Badge>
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
      await createProject(name, fields.get('description').trim())
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Heading
        label="Your workspace"
        title="Create project"
        description="Start a private space for your group’s code and tasks."
      >
        <Button icon="back" onClick={() => go('projects')}>
          Back to projects
        </Button>
      </Heading>
      <form className="panel padded form-panel stack-form" onSubmit={submit}>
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
