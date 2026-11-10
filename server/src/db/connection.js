import mysql from 'mysql2/promise'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fail } from '../services/validation.js'

let pool

export function database() {
  if (pool) return pool
  if (!process.env.MYSQL_HOST || !process.env.MYSQL_USER || !process.env.MYSQL_DATABASE) {
    fail(503, 'Configure MySQL in server/.env, then run the database migration.')
  }
  const tls = process.env.MYSQL_TLS !== 'false'
  const caPem = process.env.MYSQL_CA_PEM
  const caFile = process.env.MYSQL_CA_FILE
  let ca
  if (tls && caPem) ca = caPem.replace(/\\n/g, '\n')
  else if (tls && caFile)
    ca = readFileSync(resolve(fileURLToPath(new URL('../../', import.meta.url)), caFile), 'utf8')
  pool = mysql.createPool({
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    charset: 'utf8mb4',
    connectionLimit: 8,
    connectTimeout: 8000,
    ssl: tls
      ? {
          rejectUnauthorized: true,
          ca,
        }
      : undefined,
  })
  return pool
}
