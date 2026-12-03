import { useEffect, useId, useRef, useState } from 'react'
import { projectNotifications } from '../data/notifications.js'
import { activityDate } from '../data/storage.js'
import { Avatar, Icon, Spinner } from './ui.jsx'
import { FileActionMenu } from './FileActions.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'

const filters = [
  { id: 'all', label: 'All' },
  { id: 'reviews', label: 'To review' },
  { id: 'drafts', label: 'My drafts' },
  { id: 'updates', label: 'Updates' },
]

function loadIds(key, previousKey) {
  try {
    const saved = JSON.parse(
      localStorage.getItem(key) ?? (previousKey && localStorage.getItem(previousKey)) ?? '[]'
    )
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

function saveIds(key, ids) {
  try {
    localStorage.setItem(key, JSON.stringify(ids))
  } catch {
    // Keep the state for this session when browser storage is unavailable.
  }
}

function isUnread(item, read) {
  return !item.passive && !read.includes(item.id)
}

export default function Notifications({
  project,
  user,
  resumeDraft,
  go,
  openFile,
  refresh,
  syncStatus,
}) {
  const id = useId()
  const panel = useRef(null)
  const trigger = useRef(null)
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('all')
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const membershipKey = project.notifications?.membershipKey
  const storageKey = 'codence-notifications:' + (user.id || user.email) + ':' + project.id +
    (membershipKey ? ':membership:' + membershipKey : '')
  const previousKey = project.legacyId && !membershipKey
    ? 'codence-notifications:' + (user.id || user.email) + ':' + project.legacyId
    : null
  const [read, setRead] = useState(() => loadIds(storageKey, previousKey))
  const [deleted, setDeleted] = useState(() =>
    loadIds(storageKey + ':deleted', previousKey && previousKey + ':deleted')
  )
  const [lastDeleted, setLastDeleted] = useState(null)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState([])
  const [deletion, setDeletion] = useState(null)
  const items = projectNotifications(project, user).filter(item => !deleted.includes(item.id))
  const unread = items.filter(item => isUnread(item, read)).length
  const visible = filter === 'all' ? items : items.filter(item => item.category === filter)
  const selectedIds = visible.filter(item => selected.includes(item.id)).map(item => item.id)
  const allSelected = visible.length > 0 && selectedIds.length === visible.length

  useEffect(() => {
    function dismissPanel() {
      if (panel.current?.matches(':popover-open')) panel.current.hidePopover()
    }
    window.addEventListener('hashchange', dismissPanel)
    window.addEventListener('resize', dismissPanel)
    return () => {
      window.removeEventListener('hashchange', dismissPanel)
      window.removeEventListener('resize', dismissPanel)
    }
  }, [])

  function markRead(ids) {
    const next = [...new Set([...read, ...ids])].slice(-1000)
    setRead(next)
    saveIds(storageKey, next)
  }

  function deleteNotifications(ids) {
    const next = [...new Set([...deleted, ...ids])].slice(-1000)
    setDeleted(next)
    setLastDeleted(ids)
    setSelected(current => current.filter(id => !ids.includes(id)))
    saveIds(storageKey + ':deleted', next)
    panel.current.querySelector('[aria-pressed="true"]')?.focus()
  }

  function undoDelete() {
    const next = deleted.filter(id => !lastDeleted.includes(id))
    setDeleted(next)
    setLastDeleted(null)
    saveIds(storageKey + ':deleted', next)
  }

  function positionPanel() {
    const anchor = trigger.current.getBoundingClientRect()
    const width = Math.min(408, window.innerWidth - 24)
    panel.current.style.left =
      Math.max(12, Math.min(anchor.right - width, window.innerWidth - width - 12)) + 'px'
    panel.current.style.top = anchor.bottom + 10 + 'px'
  }

  function toggleSelection(id) {
    setSelected(current =>
      current.includes(id) ? current.filter(value => value !== id) : [...current, id]
    )
  }

  function dismissConfirmation() {
    setDeletion(null)
    positionPanel()
    if (!panel.current.matches(':popover-open')) panel.current.showPopover()
    panel.current.querySelector('[aria-pressed="true"]')?.focus()
  }

  async function refreshItems() {
    if (!refresh || refreshing) return
    setRefreshing(true)
    setError('')
    try {
      await refresh()
    } catch (error) {
      setError(error.message)
    } finally {
      setRefreshing(false)
    }
  }

  function close() {
    panel.current.hidePopover()
    trigger.current?.focus()
  }

  function openItem(item) {
    markRead([item.id])
    close()
    if (item.draft) resumeDraft(item.draft)
    else if (item.taskId) go('task-details', { task: item.taskId })
    else if (item.page) go(item.page)
    else openFile(item.path, 'files')
  }

  return (
    <div className="notifications">
      <button
        ref={trigger}
        type="button"
        className="notification-trigger"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        aria-controls={id}
        aria-haspopup="dialog"
        popoverTarget={id}
        onClick={positionPanel}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        {unread > 0 && (
          <span className="notification-count" aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      <span className="sr-only" role="status" aria-atomic="true">
        {unread} unread notifications in {project.name}
      </span>
      <section
        id={id}
        ref={panel}
        popover="auto"
        role="dialog"
        aria-labelledby={id + '-heading'}
        className="notification-panel"
        onToggle={event => {
          if (event.target !== event.currentTarget) return
          setOpen(event.newState === 'open')
          if (event.newState === 'open') refreshItems()
        }}
      >
        <header className="notification-header">
          <div>
            <h2 id={id + '-heading'}>Notifications</h2>
            <p>{project.name}</p>
            {syncStatus && (
              <small className="notification-sync">
                {syncStatus === 'connected'
                  ? 'Automatic updates on'
                  : syncStatus === 'connecting'
                    ? 'Connecting…'
                    : 'Reconnecting…'}
              </small>
            )}
          </div>
          <button
            type="button"
            className="notification-close"
            aria-label="Close notifications"
            onClick={close}
          >
            ×
          </button>
        </header>
        <div className="notification-tools">
          <span>{unread ? unread + ' unread' : 'No unread notifications'}</span>
          <div>
            <button
              type="button"
              disabled={!items.length && !selecting}
              onClick={() => {
                setSelecting(!selecting)
                setSelected([])
              }}
            >
              {selecting ? 'Done' : 'Select'}
            </button>
            {refresh && (
              <button
                type="button"
                disabled={refreshing}
                onClick={refreshItems}
                aria-label="Refresh notifications"
              >
                {refreshing ? <Spinner /> : 'Refresh'}
              </button>
            )}
            <button
              type="button"
              disabled={!unread}
              onClick={() => markRead(items.filter(item => !item.passive).map(item => item.id))}
            >
              Mark all as read
            </button>
          </div>
        </div>
        <div className="notification-filters" role="group" aria-label="Filter notifications">
          {filters.map(entry => (
            <button
              key={entry.id}
              type="button"
              aria-pressed={filter === entry.id}
              onClick={() => {
                setFilter(entry.id)
                setSelected([])
              }}
            >
              {entry.label}
            </button>
          ))}
        </div>
        {selecting && (
          <div className="notification-selection">
            <div className="notification-selection-heading">
              <label>
                <input
                  type="checkbox"
                  aria-label="Select all visible notifications"
                  checked={allSelected}
                  disabled={!visible.length}
                  ref={input => {
                    if (input) input.indeterminate = selectedIds.length > 0 && !allSelected
                  }}
                  onChange={() => setSelected(allSelected ? [] : visible.map(item => item.id))}
                />
                Select all
              </label>
              <span role="status">{selectedIds.length} selected</span>
            </div>
            <div className="notification-bulk-actions">
              <button
                type="button"
                disabled={!selectedIds.length}
                onClick={() => markRead(selectedIds)}
              >
                Mark as read
              </button>
              <button
                type="button"
                className="notification-delete-selected"
                disabled={!selectedIds.length}
                onClick={() => setDeletion(selectedIds)}
              >
                Delete selected
              </button>
            </div>
          </div>
        )}
        {error && (
          <p className="notification-error" role="alert">
            {error} Reopen notifications to try again.
          </p>
        )}
        <div className="notification-list" aria-busy={refreshing}>
          {visible.length ? (
            <ul>
              {visible.map(item => (
                <li key={item.id} className="notification-item">
                  {selecting && (
                    <label className="notification-checkbox">
                      <input
                        type="checkbox"
                        checked={selected.includes(item.id)}
                        onChange={() => toggleSelection(item.id)}
                      />
                      <span className="sr-only">
                        Select {item.label.toLowerCase()} {item.title}
                      </span>
                    </label>
                  )}
                  <button
                    type="button"
                    className={
                      'notification-row' +
                      (isUnread(item, read) ? ' is-unread' : '') +
                      (selecting ? ' is-selecting' : '') +
                      (selecting && selected.includes(item.id) ? ' is-selected' : '')
                    }
                    aria-pressed={selecting ? selected.includes(item.id) : undefined}
                    onClick={() => (selecting ? toggleSelection(item.id) : openItem(item))}
                  >
                    {!selecting && (
                      <span className={'notification-symbol ' + item.category}>
                        {item.author ? (
                          <Avatar name={item.author} photoURL={item.photoURL} />
                        ) : (
                          <Icon name={item.icon} />
                        )}
                      </span>
                    )}
                    <span className="notification-copy">
                      <span className="notification-label">{item.label}</span>
                      <strong>{item.title}</strong>
                      <span>{item.description}</span>
                      <small>{item.detail}</small>
                      {item.date && (() => {
                        const date = activityDate(item.date)
                        return <small title={date.full}><time dateTime={date.iso}>{date.label}</time></small>
                      })()}
                    </span>
                    {isUnread(item, read) && (
                      <span className="notification-unread-dot" aria-label="Unread" />
                    )}
                  </button>
                  {!selecting && (
                    <FileActionMenu
                      label={'Notification actions for ' + item.title}
                      items={[
                        {
                          label: 'Delete notification',
                          danger: true,
                          action: () => setDeletion([item.id]),
                        },
                      ]}
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="notification-empty">
              <Icon name={filter === 'drafts' ? 'file-button' : 'task-button'} />
              <strong>
                {filter === 'reviews'
                  ? 'Nothing waiting for review'
                  : filter === 'drafts'
                    ? 'No saved drafts'
                    : 'You’re all caught up'}
              </strong>
              <p>
                {filter === 'drafts'
                  ? 'Your saved file and AI drafts will appear here.'
                  : 'New project updates will appear here.'}
              </p>
            </div>
          )}
        </div>
        <footer className="notification-footer">
          {lastDeleted ? (
            <>
              <span role="status">
                {lastDeleted.length === 1
                  ? 'Notification deleted'
                  : lastDeleted.length + ' notifications deleted'}
              </span>
              <button type="button" onClick={undoDelete}>
                Undo
              </button>
            </>
          ) : (
            <span>
              {items.length} {items.length === 1 ? 'item' : 'items'} in this project
            </span>
          )}
        </footer>
      </section>
      {deletion && (
        <ConfirmDialog
          title={
            deletion.length === 1
              ? 'Delete notification?'
              : 'Delete ' + deletion.length + ' notifications?'
          }
          confirmLabel={deletion.length === 1 ? 'Delete notification' : 'Delete selected'}
          confirm={() => deleteNotifications(deletion)}
          dismiss={dismissConfirmation}
        >
          <p className="muted">
            {deletion.length === 1
              ? 'Remove this notification from your list?'
              : 'Remove these ' + deletion.length + ' notifications from your list?'}
          </p>
        </ConfirmDialog>
      )}
    </div>
  )
}
