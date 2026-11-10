import { createHash } from 'node:crypto'
import { notificationCandidates } from '../../../shared/notificationIds.mjs'
import { recordAudit } from './permissions.js'

export function notificationTarget(id) {
  return createHash('sha256').update(id).digest('hex')
}

export function recordNotificationEvents(project, previous, identity) {
  const before = new Set(notificationCandidates(previous).map(item => item.id))
  const recipients = previous.members
    .filter(member => project.members.some(current => current.id === member.id))
    .map(member => member.id)
  if (!recipients.length) return
  for (const item of notificationCandidates(project)) {
    if (!before.has(item.id))
      recordAudit(project, identity, 'notifications.emit', notificationTarget(item.id), { recipients })
  }
}

export function notificationScope(project, identity) {
  const events = [...(project._notificationAudit || []), ...(project.auditEvents || [])]
  const joined = events.findLastIndex(event => event.action === 'invites.accept' && event.actorId === identity.id)
  const candidates = notificationCandidates(project)
  if (joined < 0) return { membershipKey: null, allowedIds: candidates.map(item => item.id) }

  const membership = events[joined]
  const emitted = new Set(events.slice(joined + 1)
    .filter(event => event.action === 'notifications.emit' && event.details?.recipients?.includes(identity.id))
    .map(event => event.target))
  const joinedAt = Date.parse(membership.createdAt)
  const legacyMembership = membership.details?.notificationPolicy !== 1
  return {
    membershipKey: membership.details?.membershipId || String(membership.id),
    allowedIds: candidates.filter(item => emitted.has(notificationTarget(item.id)) ||
      (legacyMembership && Number.isFinite(joinedAt) && Date.parse(item.date) > joinedAt))
      .map(item => item.id),
  }
}
