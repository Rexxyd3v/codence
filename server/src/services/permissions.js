import { randomUUID } from 'node:crypto'
import { notificationAuditActions } from '../../../shared/notificationIds.mjs'
import { fail } from './validation.js'

export const permissions = [
  'tasks.updateAssigned',
  'tasks.manage',
  'tasks.delete',
  'files.draft',
  'files.publish',
  'files.restore',
  'files.delete',
  'files.viewSecrets',
  'ai.ask',
]
export const defaultEditorPermissions = ['tasks.updateAssigned', 'files.draft']

export function projectMember(project, identity) {
  const member = project?.members.find(entry => entry.id === identity.id)
  if (!member) fail(404, 'Project not found.')
  return member
}

export function effectivePermissions(member) {
  if (member.role === 'Owner') return permissions
  if (member.role === 'Editor') return member.permissions ?? defaultEditorPermissions
  return []
}

export function can(member, permission) {
  return effectivePermissions(member).includes(permission)
}

export function requirePermission(project, identity, permission) {
  const member = projectMember(project, identity)
  if (!can(member, permission)) fail(403, 'Your project access does not allow this action.')
  return member
}

export function editorPermissions(value = defaultEditorPermissions) {
  if (!Array.isArray(value) || value.some(permission => !permissions.includes(permission))) {
    fail(400, 'Choose valid Editor permissions.')
  }
  const granted = permissions.filter(permission => value.includes(permission))
  if (granted.includes('files.restore') && !granted.includes('files.publish')) {
    fail(400, 'Restore versions requires publish access.')
  }
  return granted
}

export function recordAudit(project, identity, action, target, details = {}) {
  project.auditEvents ||= []
  const auditDetails = notificationAuditActions.has(action)
    ? {
        ...details,
        notificationId: randomUUID(),
        actorName: identity.name,
        photoURL: identity.photoURL || null,
      }
    : details
  project.auditEvents.push({
    actorId: identity.id,
    action,
    target,
    details: auditDetails,
  })
}
