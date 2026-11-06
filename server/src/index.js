import app from './app.js'
import { host, port } from './config/env.js'

const server = app.listen(port, host, () => {
  console.log(`Codence server is running at http://${host}:${port}`)
})

server.on('error', error => {
  console.error(`Could not start Codence: ${error.message}`)
  process.exitCode = 1
})
