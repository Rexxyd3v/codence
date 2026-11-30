import { Router } from 'express'
import { projectMember } from '../services/permissions.js'

// In-memory store: { [projectId]: { [memberId]: lastSeenMs } }
const heartbeats = new Map()

const ONLINE_TIMEOUT_MS = 35_000

function projectHeartbeats(projectId) {
  if (!heartbeats.has(projectId)) heartbeats.set(projectId, new Map())
  return heartbeats.get(projectId)
}

export function presenceRoutes(authenticate) {
  const router = Router()
  router.use('/projects/:id/presence', authenticate)

  // POST /projects/:id/presence — record heartbeat
  router.post('/projects/:id/presence', (request, response) => {
    const memberId = request.identity.id
    projectHeartbeats(request.params.id).set(memberId, Date.now())
    response.json({ ok: true })
  })

  // GET /projects/:id/presence — list online member IDs
  router.get('/projects/:id/presence', (request, response) => {
    const now = Date.now()
    const map = projectHeartbeats(request.params.id)
    const online = []
    for (const [id, ts] of map) {
      if (now - ts < ONLINE_TIMEOUT_MS) online.push(id)
      else map.delete(id)
    }
    response.json({ online })
  })

  return router
}
