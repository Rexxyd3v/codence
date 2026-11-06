import mysql from 'mysql2/promise'
import { readFileSync } from 'node:fs'
import { fail } from '../services/validation.js'

let pool

export function database() {
  if (pool) return pool
  if (!process.env.MYSQL_HOST || !process.env.MYSQL_USER || !process.env.MYSQL_DATABASE) {
    fail(503, 'Configure MySQL in server/.env, then run the database migration.')
  }
  const tls = process.env.MYSQL_TLS !== 'false'
  pool = mysql.createPool({
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    connectionLimit: 8,
    connectTimeout: 8000,
    ssl: tls ? {
      rejectUnauthorized: true,
      ca: process.env.MYSQL_CA_FILE ? readFileSync(process.env.MYSQL_CA_FILE, 'utf8') : undefined,
    } : undefined,
  })
  return pool
}
