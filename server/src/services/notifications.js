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
  for (const item of notificationCandidates(project)) {
    if (before.has(item.id)) continue
    const eventRecipients = item.notification
      ? recipients.filter(id => id !== item.notification.actorId &&
        (!item.notification.recipientIds || item.notification.recipientIds.includes(id)))
      : recipients
    if (eventRecipients.length)
      recordAudit(project, identity, 'notifications.emit', notificationTarget(item.id), {
        recipients: eventRecipients,
        ...(item.notification ? { notification: { id: item.id, ...item.notification } } : {}),
      })
  }
}

export function notificationScope(project, identity) {
  const events = [...(project._notificationAudit || []), ...(project.auditEvents || [])]
  const orderedEvents = [...new Map(events.map((event, index) => [
    event.id === undefined
      ? 'pending:' + event.action + ':' + (event.details?.notificationId || index)
      : 'stored:' + event.id,
    event,
  ])).values()]
    .sort((a, b) => BigInt(a.id || 0) < BigInt(b.id || 0) ? -1 : BigInt(a.id || 0) > BigInt(b.id || 0) ? 1 : 0)
  const joined = orderedEvents.findLast(event => event.action === 'invites.accept' && event.actorId === identity.id)
  const candidates = notificationCandidates(project)
  const visibleEvents = orderedEvents.filter(event =>
    event.action === 'notifications.emit' &&
    event.details?.recipients?.includes(identity.id) &&
    (!joined || BigInt(event.id || 0) > BigInt(joined.id || 0))
  )
  const emitted = new Set(visibleEvents
    .map(event => event.target))
  const legacyMembership = joined?.details?.notificationPolicy !== 1
  const joinedAt = Date.parse(joined?.createdAt)
  const allowedIds = candidates.filter(item => !joined || emitted.has(notificationTarget(item.id)) ||
    (joined && legacyMembership && Number.isFinite(joinedAt) && Date.parse(item.date) > joinedAt))
    .map(item => item.id)
  const items = visibleEvents
    .filter(event => event.details?.notification)
    .map(event => {
      const { recipientIds, ...notification } = event.details.notification
      return { ...notification, date: event.createdAt }
    })
  return {
    membershipKey: joined?.details?.membershipId || (joined ? String(joined.id) : null),
    allowedIds: [...new Set([
      ...allowedIds,
      ...items.map(item => item.id),
    ])],
    items,
  }
}
