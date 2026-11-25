import { useMemo, useState } from 'react'
import { Badge, Button } from './ui.jsx'

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function toIsoDate(date) {
  return date.toISOString().slice(0, 10)
}

function formatReadableDate(dateStr) {
  if (!dateStr) return ''
  const [year, month, day] = dateStr.split('-').map(Number)
  return `${MONTH_SHORT[month - 1]} ${day}, ${year}`
}

function formatMonthYear(dateStr) {
  const [year, month] = dateStr.split('-').map(Number)
  return `${MONTH_LONG[month - 1]} ${year}`
}

function buildCalendarGrid(mode, selectedYear, daysMap) {
  const now = new Date()
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))

  let rangeStart
  let rangeEnd
  if (mode === 'year' && selectedYear) {
    rangeStart = new Date(Date.UTC(selectedYear, 0, 1))
    rangeEnd = new Date(Date.UTC(selectedYear, 11, 31))
  } else {
    rangeEnd = todayUtc
    rangeStart = new Date(todayUtc)
    rangeStart.setUTCDate(rangeStart.getUTCDate() - 364)
  }

  const gridStart = new Date(rangeStart)
  gridStart.setUTCDate(gridStart.getUTCDate() - gridStart.getUTCDay())

  const gridEnd = new Date(rangeEnd)
  gridEnd.setUTCDate(gridEnd.getUTCDate() + (6 - gridEnd.getUTCDay()))

  const weeks = []
  const months = new Map()
  let lastMonth = -1
  let lastLabelCol = -3
  let maxCount = 0

  const cursor = new Date(gridStart)
  let colIndex = 0
  while (cursor <= gridEnd) {
    const week = []
    let monthForCol = null
    for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek += 1) {
      const dateStr = toIsoDate(cursor)
      const outside = cursor < rangeStart || cursor > rangeEnd
      const count = outside ? 0 : (daysMap?.[dateStr] || 0)
      if (count > maxCount) maxCount = count
      if (!outside && monthForCol === null && cursor.getUTCDate() <= 7) {
        monthForCol = cursor.getUTCMonth()
      }
      week.push({ date: dateStr, count, outside })
      cursor.setUTCDate(cursor.getUTCDate() + 1)
    }
    if (monthForCol !== null && monthForCol !== lastMonth) {
      if (colIndex - lastLabelCol >= 2) {
        months.set(colIndex, MONTH_SHORT[monthForCol])
        lastLabelCol = colIndex
      }
      lastMonth = monthForCol
    }
    weeks.push(week)
    colIndex += 1
  }

  return { weeks, months, maxCount }
}

function levelForCount(count, maxCount) {
  if (!count || count <= 0) return 0
  if (maxCount <= 4) return Math.min(4, count)
  return Math.max(1, Math.min(4, Math.ceil((count / maxCount) * 4)))
}

function describeActivity(item) {
  if (!item.projectId) {
    if (item.category === 'code') return { verb: 'Published code update in a private project', target: '' }
    if (item.category === 'review') return { verb: 'Contributed to a code review in a private project', target: '' }
    return { verb: 'Updated a task in a private project', target: '' }
  }
  const title = item.details?.taskTitle ? `“${item.details.taskTitle}”` : item.target
  switch (item.action) {
    case 'files.create':
      return { verb: 'Created file', target: item.target }
    case 'files.publish':
      return {
        verb: item.details?.version ? `Published v${item.details.version} of` : 'Published update to',
        target: item.target,
      }
    case 'files.restore':
      return { verb: 'Restored earlier version of', target: item.target }
    case 'drafts.submit':
      return { verb: 'Submitted draft for review:', target: item.target }
    case 'drafts.approve':
      return { verb: 'Approved review on', target: item.target }
    case 'drafts.changes':
      return { verb: 'Requested changes on', target: item.target }
    case 'reviews.comment':
      return { verb: 'Commented on review for', target: item.target }
    case 'reviews.resolve':
      return { verb: 'Resolved review thread on', target: item.target }
    case 'tasks.create':
      return { verb: 'Created task', target: title }
    case 'tasks.update':
      return { verb: 'Updated task', target: title }
    case 'tasks.comment':
      return { verb: 'Commented on task', target: title }
    default:
      return { verb: 'Contributed to', target: item.target }
  }
}

export default function ContributionGraph({
  data,
  loading,
  error,
  selectedYear,
  onSelectYear,
  onSelectProject,
}) {
  const [hovered, setHovered] = useState(null)
  const [selectedDate, setSelectedDate] = useState('')
  const [showInfo, setShowInfo] = useState(false)
  const [visibleLimit, setVisibleLimit] = useState(12)

  const mode = selectedYear === 'last' ? 'last' : 'year'
  const numericYear = selectedYear === 'last' ? null : Number(selectedYear)

  const { weeks, months, maxCount } = useMemo(
    () => buildCalendarGrid(mode, numericYear, data?.days),
    [mode, numericYear, data?.days]
  )

  const years = useMemo(() => {
    const current = new Date().getUTCFullYear()
    const list = data?.years?.length ? data.years : [current]
    return ['last', ...list.map(String)]
  }, [data?.years])

  const filteredActivity = useMemo(() => {
    const items = data?.activity || []
    if (!selectedDate) return items
    return items.filter(item => item.date === selectedDate)
  }, [data?.activity, selectedDate])

  const groupedActivity = useMemo(() => {
    const sliced = filteredActivity.slice(0, visibleLimit)
    const groups = []
    let currentLabel = ''
    for (const item of sliced) {
      const label = formatMonthYear(item.date)
      if (label !== currentLabel) {
        currentLabel = label
        groups.push({ label, items: [] })
      }
      groups[groups.length - 1].items.push(item)
    }
    return groups
  }, [filteredActivity, visibleLimit])

  const total = data?.total ?? 0
  const periodLabel = selectedYear === 'last' ? 'in the last 12 months' : `in ${selectedYear}`

  function handleYearChange(year) {
    setSelectedDate('')
    setVisibleLimit(12)
    onSelectYear(year)
  }

  return (
    <div className="contrib-section">
      <section className="panel contrib-card" aria-label="Contribution calendar">
        <div className="contrib-header">
          <div className="contrib-title-group">
            <h2>
              {loading
                ? 'Loading contributions…'
                : `${total} contribution${total === 1 ? '' : 's'} ${periodLabel}`}
            </h2>
            {data?.breakdown && (
              <div className="contrib-breakdown">
                <span className="contrib-chip">
                  <strong>{data.breakdown.code}</strong> Code
                </span>
                <span className="contrib-chip">
                  <strong>{data.breakdown.review}</strong> Reviews
                </span>
                <span className="contrib-chip">
                  <strong>{data.breakdown.task}</strong> Tasks
                </span>
              </div>
            )}
          </div>

          <div className="contrib-year-pills" role="group" aria-label="Contribution period">
            {years.map(year => (
              <button
                key={year}
                type="button"
                className="contrib-year-pill"
                aria-pressed={selectedYear === year}
                onClick={() => handleYearChange(year)}
              >
                {year === 'last' ? 'Last 12m' : year}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="contrib-scroll">
          <div
            className="contrib-matrix"
            style={{ '--weeks': weeks.length }}
            role="grid"
            aria-label="Contribution dot matrix"
          >
            <span aria-hidden="true" />
            {weeks.map((_, colIdx) => (
              <span key={`m-${colIdx}`} className="contrib-month-cell" aria-hidden="true">
                {months.get(colIdx) || ''}
              </span>
            ))}

            {[0, 1, 2, 3, 4, 5, 6].map(dayOfWeek => (
              <div key={`row-${dayOfWeek}`} className="contrib-row-group" role="row">
                <span className="contrib-day-label" aria-hidden="true">
                  {dayOfWeek === 1 ? 'Mon' : dayOfWeek === 3 ? 'Wed' : dayOfWeek === 5 ? 'Fri' : ''}
                </span>
                {weeks.map((week, wIdx) => {
                  const day = week[dayOfWeek]
                  const level = levelForCount(day.count, maxCount)
                  const label = `${day.count || 'No'} contribution${day.count === 1 ? '' : 's'} on ${formatReadableDate(day.date)}`
                  return (
                    <button
                      key={`${wIdx}-${day.date}`}
                      type="button"
                      className="contrib-dot"
                      data-level={level}
                      data-outside={day.outside ? 'true' : undefined}
                      data-selected={selectedDate === day.date ? 'true' : undefined}
                      aria-label={day.outside ? undefined : label}
                      tabIndex={day.outside ? -1 : 0}
                      title={day.outside ? undefined : label}
                      onMouseEnter={() => !day.outside && setHovered(day)}
                      onMouseLeave={() => setHovered(null)}
                      onFocus={() => !day.outside && setHovered(day)}
                      onBlur={() => setHovered(null)}
                      onClick={() => {
                        if (day.outside) return
                        setSelectedDate(prev => (prev === day.date ? '' : day.date))
                      }}
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </div>

        <div className="contrib-footer">
          <div>
            {hovered ? (
              <span className="contrib-hover-status">
                <strong>{hovered.count || 'No'}</strong>{' '}
                contribution{hovered.count === 1 ? '' : 's'} on {formatReadableDate(hovered.date)}
              </span>
            ) : (
              <button
                type="button"
                className="text-button"
                onClick={() => setShowInfo(prev => !prev)}
              >
                How contributions are counted
              </button>
            )}
          </div>
          <div className="contrib-legend" aria-label="Contribution intensity legend">
            <span>Less</span>
            {[0, 1, 2, 3, 4].map(level => (
              <span
                key={level}
                className="contrib-legend-dot contrib-dot"
                data-level={level}
                aria-hidden="true"
              />
            ))}
            <span>More</span>
          </div>
        </div>

        {showInfo && (
          <div className="contrib-info-box">
            Contributions count your published file updates, new files, draft submissions,
            code review decisions and comments, and task updates across all Codence projects
            you belong to. Click any circle to filter activity for that day.
          </div>
        )}
      </section>

      <section className="contrib-activity-section" aria-label="Contribution activity">
        <div className="contrib-activity-header">
          <h3>
            {selectedDate
              ? `Activity on ${formatReadableDate(selectedDate)}`
              : 'Recent activity'}
          </h3>
          {selectedDate && (
            <Button kind="soft" className="button-compact" onClick={() => setSelectedDate('')}>
              Show all days
            </Button>
          )}
        </div>

        {!loading && groupedActivity.length === 0 ? (
          <div className="panel padded">
            <p className="muted">
              {selectedDate
                ? `No recorded contributions on ${formatReadableDate(selectedDate)}.`
                : `No contributions recorded ${periodLabel}. Publish files, review drafts, or complete tasks to build your activity log.`}
            </p>
          </div>
        ) : (
          groupedActivity.map(group => (
            <div key={group.label} className="contrib-month-group">
              <div className="contrib-month-heading">{group.label}</div>
              <ul className="contrib-timeline">
                {group.items.map(item => {
                  const desc = describeActivity(item)
                  return (
                    <li
                      key={item.id}
                      className="contrib-timeline-item"
                      data-category={item.category}
                    >
                      <div className="contrib-timeline-body">
                        <div className="contrib-timeline-title">
                          <span>{desc.verb}{desc.target ? ' ' : ''}</span>
                          {desc.target && <span className="contrib-timeline-target">{desc.target}</span>}
                        </div>
                        <div className="contrib-timeline-meta">
                          <Badge>{item.category}</Badge>
                          {item.projectId && onSelectProject ? (
                            <button
                              type="button"
                              className="text-button"
                              onClick={() => onSelectProject(item.projectId)}
                            >
                              {item.projectName}
                            </button>
                          ) : (
                            <span>{item.projectName}</span>
                          )}
                        </div>
                      </div>
                      <time className="contrib-timeline-time" dateTime={item.timestamp}>
                        {formatReadableDate(item.date)}
                      </time>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))
        )}

        {filteredActivity.length > visibleLimit && (
          <div className="actions">
            <Button onClick={() => setVisibleLimit(limit => limit + 15)}>
              Show more activity
            </Button>
          </div>
        )}
      </section>
    </div>
  )
}
