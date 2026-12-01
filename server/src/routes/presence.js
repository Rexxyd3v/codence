import { Router } from 'express'

// Fallback in-memory global user presence for tests/environments without DB table
const userHeartbeats = new Map()

const ONLINE_TIMEOUT_MS = 90_000

function memoryOnline(since) {
  const online = []
  for (const [id, ts] of userHeartbeats) {
    if (ts >= since) online.push(id)
    else userHeartbeats.delete(id)
  }
  return online
}

export function presenceRoutes(store, authenticate) {
  const router = Router()
  router.use('/projects/:id/presence', authenticate)
  router.use('/presence', authenticate)

  // POST /projects/:id/presence — record global user heartbeat and return online members
  router.post('/projects/:id/presence', async (request, response) => {
    const projectId = request.params.id
    const memberId = request.identity.id
    const now = Date.now()
    const since = now - ONLINE_TIMEOUT_MS

    const dbOnline = store?.touchUserPresence
      ? await store.touchUserPresence(projectId, memberId, now, since).catch(() => null)
      : null

    if (dbOnline) {
      return response.json({ ok: true, online: dbOnline })
    }

    userHeartbeats.set(memberId, now)
    return response.json({ ok: true, online: memoryOnline(since) })
  })

  // GET /projects/:id/presence — list online member IDs for this project
  router.get('/projects/:id/presence', async (request, response) => {
    const projectId = request.params.id
    const since = Date.now() - ONLINE_TIMEOUT_MS

    const dbOnline = store?.onlineProjectMembers
      ? await store.onlineProjectMembers(projectId, since).catch(() => null)
      : null

    if (dbOnline) {
      return response.json({ online: dbOnline })
    }

    return response.json({ online: memoryOnline(since) })
  })

  // DELETE /presence (and /projects/:id/presence) — mark user offline on tab close / sign-out
  async function clearPresence(request, response) {
    const userId = request.identity.id
    userHeartbeats.delete(userId)
    if (store?.clearUserPresence) {
      await store.clearUserPresence(userId).catch(() => false)
    }
    response.sendStatus(204)
  }

  router.delete('/presence', clearPresence)
  router.delete('/projects/:id/presence', clearPresence)

  return router
}
