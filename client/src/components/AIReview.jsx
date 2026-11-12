import { useEffect, useRef, useState } from 'react'
import { reviewLineId } from '../data/codeDiff.js'
import { Button, Icon } from './ui.jsx'

function jumpToLine(side, line) {
  const row = document.getElementById(reviewLineId(side, line))
  row?.focus({ preventScroll: true })
  row?.scrollIntoView({ block: 'center', inline: 'nearest' })
}

export default function AIReview({ target, onReview }) {
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef(null)

  useEffect(() => () => active.current?.abort(), [])

  async function review() {
    if (active.current) return
    setError('')
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    try {
      const next = await onReview(target, controller.signal)
      if (!controller.signal.aborted) setResult(next)
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message)
    } finally {
      if (!controller.signal.aborted) {
        active.current = null
        setBusy(false)
      }
    }
  }

  return (
    <section className="panel padded ai-review">
      <div className="panel-heading">
        <div className="actions">
          <Icon name="spark-button" />
          <h2>AI review</h2>
        </div>
        <Button kind="compact" icon="spark-button" busy={busy} onClick={review}>
          {busy ? 'Reviewing…' : result ? 'Review again' : 'Review with AI'}
        </Button>
      </div>
      <div aria-live="polite">
        {error && <p className="ai-review-error" role="alert">{error}</p>}
        {result ? (
          <div className="ai-review-results">
            <p>{result.summary}</p>
            <div className="ai-review-section">
              <h3>Findings</h3>
              {result.findings.length ? (
                <ul className="ai-findings">
                  {result.findings.map((finding, index) => (
                    <li key={index}>
                      <strong>{finding.title}</strong>
                      <p>{finding.detail}</p>
                      <Button kind="compact" onClick={() => jumpToLine(finding.side, finding.line)}>
                        {finding.side === 'before' ? 'Before' : 'After'} · {target.path}:{finding.line}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : <p className="muted">No line-specific findings were reported.</p>}
            </div>
            {result.tests.length > 0 && (
              <div className="ai-review-section">
                <h3>Suggested tests</h3>
                <ul className="ai-review-tests">
                  {result.tests.map((test, index) => <li key={index}>{test}</li>)}
                </ul>
              </div>
            )}
          </div>
        ) : !error && <p className="muted">Get a change summary, line-specific findings, and suggested tests.</p>}
      </div>
    </section>
  )
}
