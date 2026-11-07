import { useEffect, useRef, useState } from 'react'
import { request } from '../services/api.js'

const refreshInterval = 3000

export function useProjectSync({ account, projectId, revision, onProject, onRemoved }) {
  const latestRevision = useRef(revision)
  const [status, setStatus] = useState('connecting')

  useEffect(() => {
    latestRevision.current = revision
  }, [projectId, revision])

  useEffect(() => {
    if (!account || !projectId) return
    const controller = new AbortController()
    let stopped = false
    let running = false
    let firstCheck = true
    let timer
    const path = '/projects/' + encodeURIComponent(projectId)
    const options = { account, signal: controller.signal }

    async function check(force = firstCheck) {
      if (stopped || running || document.hidden) return
      window.clearTimeout(timer)
      running = true
      try {
        if (!navigator.onLine) {
          setStatus('reconnecting')
          return
        }
        const next = await request(path + '/revision', options)
        if (force || next.revision > (latestRevision.current ?? -1)) {
          const project = await request(path, options)
          if (stopped) return
          latestRevision.current = Math.max(latestRevision.current ?? -1, project.revision)
          onProject(project)
        }
        firstCheck = false
        if (!stopped) setStatus('connected')
      } catch (error) {
        if (stopped) return
        if (error.status === 403 || error.status === 404) {
          stopped = true
          onRemoved(projectId)
        } else {
          setStatus('reconnecting')
        }
      } finally {
        running = false
        if (!stopped && !document.hidden) timer = window.setTimeout(check, refreshInterval)
      }
    }

    function resume() {
      if (document.hidden) window.clearTimeout(timer)
      else check()
    }

    check(true)
    window.addEventListener('focus', resume)
    window.addEventListener('online', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      stopped = true
      controller.abort()
      window.clearTimeout(timer)
      window.removeEventListener('focus', resume)
      window.removeEventListener('online', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [account, projectId, onProject, onRemoved])

  return status
}
