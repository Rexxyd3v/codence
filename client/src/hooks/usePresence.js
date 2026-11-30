import { useEffect, useRef, useState } from 'react'
import { request } from '../services/api.js'

const HEARTBEAT_INTERVAL = 20_000
const POLL_INTERVAL = 20_000

/**
 * usePresence — sends a heartbeat and polls for online members.
 * Returns a Set of online member IDs (always includes the current user).
 */
export function usePresence({ account, projectId, userId }) {
  const [onlineIds, setOnlineIds] = useState(() => new Set(userId ? [userId] : []))
  const timerRef = useRef(null)
  const pollRef = useRef(null)

  useEffect(() => {
    if (!account || !projectId || !userId) return

    const path = '/projects/' + encodeURIComponent(projectId) + '/presence'
    const opts = { account }
    let stopped = false

    async function heartbeat() {
      if (stopped || document.hidden) return
      try { await request(path, { ...opts, method: 'POST' }) } catch { /* ignore */ }
    }

    async function poll() {
      if (stopped) return
      try {
        const data = await request(path, opts)
        if (!stopped && Array.isArray(data?.online)) {
          // Always include self
          setOnlineIds(new Set([userId, ...data.online]))
        }
      } catch { /* ignore */ }
    }

    // Send initial heartbeat + poll, then schedule both
    heartbeat()
    poll()

    timerRef.current = setInterval(heartbeat, HEARTBEAT_INTERVAL)
    pollRef.current = setInterval(poll, POLL_INTERVAL)

    function resume() { if (!document.hidden) { heartbeat(); poll() } }
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)

    return () => {
      stopped = true
      clearInterval(timerRef.current)
      clearInterval(pollRef.current)
      window.removeEventListener('focus', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [account, projectId, userId])

  return onlineIds
}
