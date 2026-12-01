import { useEffect, useRef, useState } from 'react'
import { request } from '../services/api.js'

const HEARTBEAT_INTERVAL = 15_000
const POLL_INTERVAL = 5_000

/**
 * usePresence — sends a global user heartbeat while the tab/window is open,
 * clears it on tab close or sign-out, and polls for online members of the
 * active project (regardless of which project each member is currently viewing).
 * Returns a Set of online member IDs (always includes the current user).
 */
export function usePresence({ account, projectId, userId }) {
  const [onlineIds, setOnlineIds] = useState(() => new Set(userId ? [userId] : []))
  const timerRef = useRef(null)
  const pollRef = useRef(null)
  const tokenRef = useRef('')

  // Clear global presence only when closing the tab/window or signing out
  useEffect(() => {
    if (!account || !userId) return

    function leave() {
      const token = tokenRef.current
      if (!token) return
      fetch('/api/presence', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + token },
        keepalive: true,
      }).catch(() => {})
    }

    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [account, userId])

  useEffect(() => {
    if (!account || !projectId || !userId) return

    const path = '/projects/' + encodeURIComponent(projectId) + '/presence'
    const opts = { account }
    let stopped = false

    function applyOnline(list) {
      if (!stopped && Array.isArray(list)) {
        setOnlineIds(new Set([userId, ...list]))
      }
    }

    async function refreshToken() {
      try {
        tokenRef.current = await account.getIdToken()
      } catch { /* ignore */ }
    }

    async function heartbeat() {
      if (stopped) return
      await refreshToken()
      if (stopped) return
      try {
        const data = await request(path, { ...opts, method: 'POST' })
        applyOnline(data?.online)
      } catch { /* ignore */ }
    }

    async function poll() {
      if (stopped) return
      try {
        const data = await request(path, opts)
        applyOnline(data?.online)
      } catch { /* ignore */ }
    }

    heartbeat()

    timerRef.current = setInterval(heartbeat, HEARTBEAT_INTERVAL)
    pollRef.current = setInterval(poll, POLL_INTERVAL)

    function resume() {
      if (!document.hidden) heartbeat()
    }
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
