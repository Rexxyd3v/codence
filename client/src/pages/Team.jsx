import React, { useState } from 'react'
import { Avatar, Badge, Button, Heading, Icon } from '../components/ui.jsx'

const roles = [
  { name: 'Owner', icon: 'lock-card', description: 'Manage members, roles, files, and tasks.' },
  { name: 'Editor', icon: 'code-card', description: 'Upload and publish file changes. Work on tasks.' },
  { name: 'Viewer', icon: 'file-card', description: 'Open files, check history, and view tasks.' },
]

export function Members({ project, go, user, manage }) {
  const [editing, setEditing] = useState(false)
  return <div className="members-page">
    <Heading label={<><span className="desktop-copy">Project access</span><span className="mobile-copy">{project.name}</span></>} title="Members" description={<>
      <span className="desktop-copy">Invite groupmates and choose who can view or edit project files.</span>
      <span className="mobile-copy">See who has access to this workspace.</span>
    </>}>
      {project.canManage && <Button kind="primary" icon="plus" onClick={() => go('invite')}>Invite teammate</Button>}
    </Heading>
    <section className="panel padded">
      <div className="panel-heading desktop-copy"><h2>{project.name} team</h2><Badge>{project.members.length} members</Badge></div>
      <div className="table-wrap">
        <table className="members-table">
          <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Access</th></tr></thead>
          <tbody>{project.members.map(member => <tr key={member.email}>
            <td><span className="actions"><Avatar name={member.name} /><strong>{member.name}</strong></span></td>
            <td>{member.email}</td><td>{manage && member.id !== user.id ? <div className="actions">
              <select aria-label={'Access level for ' + member.name} value={member.role} onChange={event => manage.role(member.id, event.target.value)}>
                {roles.map(role => <option key={role.name}>{role.name}</option>)}
              </select>
              <Button kind="compact" onClick={() => {
                if (window.confirm('Remove ' + member.name + ' from this project?')) manage.remove(member.id)
              }}>Remove</Button>
            </div> : <Badge>{member.role}</Badge>}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>
    {manage && project.invites.some(invite => !invite.accepted) && <section className="panel padded stack-form">
      <h2>Invitations</h2>
      {project.invites.filter(invite => !invite.accepted).map(invite => <div key={invite.id} className="actions">
        <span className="grow">{invite.email} · {invite.role}{invite.expiresAt < Date.now() ? ' · Expired' : ''}</span>
        <Button kind="compact" onClick={() => manage.revoke(invite.id)}>Revoke</Button>
      </div>)}
    </section>}
    {manage && <section className="panel padded stack-form">
      <h2>Project settings</h2>
      <div className="actions">
        <Button onClick={() => setEditing(!editing)}>Edit project</Button>
        <Button onClick={() => {
          if (window.confirm('Delete ' + project.name + ' and all its data?')) manage.delete()
        }}>Delete project</Button>
      </div>
      {editing && <form className="stack-form" onSubmit={async event => {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        if (await manage.update(fields.get('name'), fields.get('description'))) setEditing(false)
      }}>
        <label>Project name<input name="name" defaultValue={project.name} maxLength={80} required /></label>
        <label>Description<input name="description" defaultValue={project.description} maxLength={300} /></label>
        <Button kind="primary" type="submit">Save project</Button>
      </form>}
    </section>}
    <div className="roles-grid desktop-copy">
      {roles.map(role => <section className="panel padded" key={role.name}><Icon name={role.icon} /><h3>{role.name}</h3><p className="muted">{role.description}</p></section>)}
    </div>
  </div>
}

export function Invite({ project, go, invite }) {
  const [role, setRole] = useState('Editor')
  const [error, setError] = useState('')
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const email = new FormData(event.currentTarget).get('email').trim().toLowerCase()
    if (project.members.some(member => member.email.toLowerCase() === email)) {
      setError('This email is already in the project.')
      return
    }
    setBusy(true)
    setLink('')
    setCopied(false)
    setError('')
    const url = await invite({ name: email.split('@')[0].replace(/[._-]/g, ' ').trim() || email, email, role })
    if (url) setLink(url)
    setBusy(false)
  }

  return <>
    <Heading label="Project access" title="Invite a teammate" description={`Give a groupmate access to ${project.name}.`}>
      <Button icon="back" onClick={() => go('members')}>Back to members</Button>
    </Heading>
    <form className="panel padded form-panel stack-form" onSubmit={submit}>
      <label>Email<input name="email" type="email" placeholder="teammate@example.com" required /></label>
      <label>Access level<select value={role} onChange={event => setRole(event.target.value)}><option>Editor</option><option>Viewer</option></select>
        <small>{roles.find(item => item.name === role).description}</small>
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="actions form-actions"><Button onClick={() => go('members')}>Back</Button><Button kind="primary" icon="invite" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create invite'}</Button></div>
      {link && <div className="stack-form">
        <label>Invitation link<input value={link} readOnly onFocus={event => event.target.select()} /></label>
        <small>Share this link with the invited person. It expires after seven days.</small>
        <Button onClick={async () => {
          try { await navigator.clipboard.writeText(link); setCopied(true) }
          catch { setError('Select and copy the invitation link manually.') }
        }}>{copied ? 'Copied' : 'Copy link'}</Button>
      </div>}
    </form>
  </>
}

export function Projects({ projects, go, selectProject }) {
  return <>
    <Heading label="Your workspace" title="My projects" description="Open a shared project or start one for your team.">
      <Button kind="primary" icon="plus" onClick={() => go('new-project')}>New project</Button>
    </Heading>
    <div className="project-grid">
      {!projects.length && <section className="panel padded"><h2>No projects yet</h2><p className="muted">Create your first project or open a teammate’s invitation link.</p></section>}
      {projects.map(project => <section className="panel padded project-card" key={project.id}>
        <Badge>Private workspace</Badge><h2>{project.name}</h2><p className="muted">{project.description}</p>
        <div className="actions muted">
          {project.members.slice(0, 3).map(member => <Avatar key={member.email} name={member.name} />)}
          {project.members.length} {project.members.length === 1 ? 'member' : 'members'} · {project.tasks.filter(task => task.status === 'Done').length} of {project.tasks.length} tasks done
        </div>
        <Button kind="primary" icon="arrow" onClick={() => selectProject(project.id)}>Open project</Button>
      </section>)}
    </div>
  </>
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

  return <>
    <Heading label="Your workspace" title="Create project" description="Start a private space for your group’s code and tasks.">
      <Button icon="back" onClick={() => go('projects')}>Back to projects</Button>
    </Heading>
    <form className="panel padded form-panel stack-form" onSubmit={submit}>
      <label>Project name<input name="name" placeholder="School Portal" maxLength={80} required /></label>
      <label>Description<input name="description" placeholder="A shared workspace for our school portal project." maxLength={300} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="actions form-actions"><Button onClick={() => go('projects')}>Cancel</Button><Button kind="primary" icon="plus" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create project'}</Button></div>
    </form>
  </>
}
