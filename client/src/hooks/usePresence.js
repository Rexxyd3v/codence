import { useEffect, useRef, useState } from 'react'
import { request } from '../services/api.js'

const HEARTBEAT_INTERVAL = 20_000
const POLL_INTERVAL = 20_000

/**
 * usePresence — sends a heartbeat while the tab/window is open, clears it on
 * tab close or sign-out, and polls for online members.
 * Returns a Set of online member IDs (always includes the current user).
 */
export function usePresence({ account, projectId, userId }) {
  const [onlineIds, setOnlineIds] = useState(() => new Set(userId ? [userId] : []))
  const timerRef = useRef(null)
  const pollRef = useRef(null)
  const tokenRef = useRef('')

  useEffect(() => {
    if (!account || !projectId || !userId) return

    const path = '/projects/' + encodeURIComponent(projectId) + '/presence'
    const opts = { account }
    let stopped = false

    async function refreshToken() {
      try {
        tokenRef.current = await account.getIdToken()
      } catch { /* ignore */ }
    }

    async function heartbeat() {
      if (stopped) return
      await refreshToken()
      if (stopped) return
      try { await request(path, { ...opts, method: 'POST' }) } catch { /* ignore */ }
    }

    async function poll() {
      if (stopped) return
      try {
        const data = await request(path, opts)
        if (!stopped && Array.isArray(data?.online)) {
          setOnlineIds(new Set([userId, ...data.online]))
        }
      } catch { /* ignore */ }
    }

    function leave() {
      const token = tokenRef.current
      if (!token) return
      fetch('/api' + path, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + token },
        keepalive: true,
      }).catch(() => {})
    }

    heartbeat()
    poll()

    timerRef.current = setInterval(heartbeat, HEARTBEAT_INTERVAL)
    pollRef.current = setInterval(poll, POLL_INTERVAL)

    function resume() {
      if (!document.hidden) {
        heartbeat()
        poll()
      }
    }
    window.addEventListener('focus', resume)
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', resume)

    return () => {
      stopped = true
      clearInterval(timerRef.current)
      clearInterval(pollRef.current)
      window.removeEventListener('focus', resume)
      window.removeEventListener('pagehide', leave)
      document.removeEventListener('visibilitychange', resume)
      leave()
    }
  }, [account, projectId, userId])

  return onlineIds
}
