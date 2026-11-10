import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createProject, publicProject } from '../src/services/projects.js'
import { recordAudit } from '../src/services/permissions.js'
import { recordNotificationEvents, notificationTarget } from '../src/services/notifications.js'
import { loadNotificationAudit } from '../src/db/workspace.js'
import { projectNotifications } from '../../client/src/data/notifications.js'
import { activityNotificationId, taskNotificationId } from '../../shared/notificationIds.mjs'

const owner = { id: 'owner', name: 'Owner' }
const newcomer = { id: 'newcomer', name: 'New member' }
const activity = (date, action = 'published v1') => ({ path: 'main.py', date, action, author: 'Owner' })

function fixture() {
  const project = { ...createProject({ name: 'Notifications' }, owner), id: '1',
    files: [{ path: 'main.py', versions: [{ number: 1 }] }],
    tasks: [{ id: 'SP-01', title: 'Old review', status: 'For review', assigneeId: 'owner' }],
    drafts: [{ id: 'old-draft', path: 'main.py', base: 1, authorId: 'owner', submissionId: 'old-submission' }],
    activity: [activity('2026-01-01T00:00:00.000Z')] }
  let sequence = 0
  function change(work) {
    const previous = structuredClone(project)
    work(project)
    recordNotificationEvents(project, previous, owner)
    project._notificationAudit ||= []
    project._notificationAudit.push(...(project.auditEvents || []).map(event => ({ ...event, id: String(++sequence) })))
    delete project.auditEvents
  }
  function join() {
    change(fresh => {
      fresh.members.push({ ...newcomer, role: 'Editor', permissions: ['files.draft'] })
      recordAudit(fresh, newcomer, 'invites.accept', 'invite', {
        membershipId: 'membership-' + sequence, notificationPolicy: 1,
      })
    })
  }
  function notifications(user) {
    const data = publicProject(structuredClone(project), user)
    return projectNotifications({ ...data, canPublish: data.access.includes('files.publish') }, user)
  }
  return { project, change, join, notifications }
}

test('new members start with no historical notifications while existing members keep theirs', () => {
  const f = fixture()
  assert.equal(f.notifications(owner).length, 3)
  f.join()
  assert.equal(f.notifications(newcomer).length, 0)
  assert.equal(f.notifications(owner).length, 3)
  f.change(project => {
    project.activity.unshift(activity('2026-02-01T00:00:00.000Z', 'published v2'))
    Object.assign(project.tasks[0], { status: 'To do', assigneeId: newcomer.id })
  })
  const items = f.notifications(newcomer)
  assert.equal(items.length, 2)
  assert(items.some(item => item.taskId === 'SP-01'))
  assert(items.some(item => item.date === '2026-02-01T00:00:00.000Z'))
  assert(!items.some(item => item.draft))
  const emissions = f.project._notificationAudit.filter(event => event.action === 'notifications.emit')
  assert(emissions.every(event => event.actorId === owner.id && event.details.recipients.includes(newcomer.id)))
})

test('task status cycles still notify members when the change occurs after joining', () => {
  const f = fixture()
  f.join()
  f.change(project => { project.tasks[0].status = 'Done' })
  f.change(project => { project.tasks[0].status = 'For review' })
  assert.equal(f.notifications(newcomer).filter(item => item.taskId).length, 1)
})

test('removed members see nothing and a new membership excludes notifications from the gap', () => {
  const f = fixture()
  f.join()
  const firstKey = publicProject(f.project, newcomer).notifications.membershipKey
  f.change(project => { project.members = project.members.filter(member => member.id !== newcomer.id) })
  f.change(project => { project.activity.unshift(activity('2026-02-01T00:00:00.000Z', 'published v2')) })
  assert.deepEqual(projectNotifications(f.project, newcomer), [])
  assert.throws(() => publicProject(f.project, newcomer), error => error.status === 404)
  f.join()
  assert.notEqual(publicProject(f.project, newcomer).notifications.membershipKey, firstKey)
  assert.equal(f.notifications(newcomer).length, 0)
  f.change(project => { project.activity.unshift(activity('2026-03-01T00:00:00.000Z', 'published v3')) })
  assert.equal(f.notifications(newcomer).length, 1)
  assert.equal(f.notifications(newcomer)[0].date, '2026-03-01T00:00:00.000Z')
})

test('another project and private drafts cannot leak into notification data', () => {
  const f = fixture()
  f.join()
  f.change(project => { project.drafts.push({ id: 'private-draft', authorId: owner.id, path: 'main.py', base: 1 }) })
  const visible = publicProject(f.project, newcomer)
  assert(!JSON.stringify(visible).includes('private-draft'))
  assert.equal(visible._notificationAudit, undefined)
  const unrelated = { ...f.project, id: '2', members: [{ ...owner, role: 'Owner' }] }
  assert.deepEqual(projectNotifications(unrelated, newcomer), [])
})

test('persisted membership boundaries and current events retain order beyond safe integer IDs', async () => {
  const project = fixture().project
  project.members.push({ ...newcomer, role: 'Viewer' })
  const oldTaskId = taskNotificationId(project.tasks[0])
  const currentActivityId = activityNotificationId(project.activity[0])
  const connection = { async execute(sql, params) {
    assert.equal(params[0], '1')
    if (sql.includes("action = 'invites.accept'")) return [[{
      id: '9007199254740993', actorId: newcomer.id, action: 'invites.accept',
      details: JSON.stringify({ membershipId: 'saved-membership', notificationPolicy: 1 }),
    }]]
    assert(params.slice(1).every(target => /^[a-f0-9]{64}$/.test(target)))
    return [[
      { id: '9007199254740992', action: 'notifications.emit', target: notificationTarget(oldTaskId), details: { recipients: [newcomer.id] } },
      { id: '9007199254740994', action: 'notifications.emit', target: notificationTarget(currentActivityId), details: { recipients: [newcomer.id] } },
    ]]
  } }
  await loadNotificationAudit(connection, project)
  const view = publicProject(project, newcomer)
  assert.equal(view.notifications.membershipKey, 'saved-membership')
  assert.deepEqual(view.notifications.allowedIds, [currentActivityId])
})

test('older invitation records use known activity timestamps without replaying earlier history', () => {
  const project = fixture().project
  project.members.push({ ...newcomer, role: 'Viewer' })
  project._notificationAudit = [{ id: '1', actorId: newcomer.id, action: 'invites.accept',
    createdAt: '2026-02-01T00:00:00.000Z', details: {} }]
  project.activity.unshift(activity('2026-03-01T00:00:00.000Z', 'published v2'))
  const visible = publicProject(project, newcomer)
  const items = projectNotifications(visible, newcomer)
  assert.equal(items.length, 1)
  assert.equal(items[0].date, '2026-03-01T00:00:00.000Z')
})
