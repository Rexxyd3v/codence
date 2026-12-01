import express from 'express'
import { fileURLToPath } from 'node:url'
import { waitUntil } from '@vercel/functions'
import healthRoutes from './routes/health.js'
import { handleError, notFound } from './middleware/errors.js'
import { verifyFirebaseToken } from './config/firebase.js'
import { store as mysqlStore } from './db/store.js'
import { accountRoutes } from './routes/accounts.js'
import { projectRoutes } from './routes/projects.js'
import { assistantRoutes } from './routes/assistant.js'
import { presenceRoutes } from './routes/presence.js'
import { fail } from './services/validation.js'

const clientBuild = fileURLToPath(new URL('../../client/dist/', import.meta.url))

export function createApp({
  store = mysqlStore,
  verifyToken = verifyFirebaseToken,
  ask,
  validateKey,
  firebaseAuth,
  defer = waitUntil,
} = {}) {
  const app = express()
  const proxyHops = Number(process.env.VERCEL === '1' ? 1 : process.env.TRUST_PROXY_HOPS || 0)
  if (Number.isSafeInteger(proxyHops) && proxyHops > 0) app.set('trust proxy', proxyHops)
  app.disable('x-powered-by')
  app.use((request, response, next) => {
    response.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin',
    })
    next()
  })
  app.use('/api', (request, response, next) => {
    response.set('Cache-Control', 'no-store')
    next()
  })
  async function authenticate(request, response, next) {
    const match = /^Bearer ([^\s]+)$/i.exec(request.get('authorization') || '')
    if (!match) fail(401, 'Sign in to continue.')
    request.identity = await verifyToken(match[1])
    next()
  }
  app.use('/api', projectRoutes(store, authenticate, { firebaseAuth }))
  app.use('/api', presenceRoutes(store, authenticate))
  app.use(express.json({ limit: '2mb' }))
  app.use('/api', healthRoutes)
  app.use('/api', accountRoutes(store, authenticate, { firebaseAuth, defer }))
  app.use('/api', assistantRoutes(store, authenticate, ask, validateKey))
  app.use('/api', notFound)
  app.use(express.static(clientBuild))
  app.use(notFound)
  app.use(handleError)
  return app
}

export default createApp()
