import nodemailer from 'nodemailer'
import { fail } from './validation.js'

export function gmailConfiguration(message) {
  const user = process.env.GMAIL_USER?.trim()
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, '')
  let app
  try {
    app = new URL(process.env.PASSWORD_RESET_APP_URL)
  } catch {
    fail(503, message)
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(app.hostname)
  if (
    !user || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(user) || !pass || pass.length !== 16 ||
    (app.protocol !== 'https:' && !(app.protocol === 'http:' && local)) ||
    app.username || app.password || app.pathname !== '/' || app.search || app.hash
  ) fail(503, message)
  return { user, pass, origin: app.origin }
}

export async function sendGmail(config, email, message, failureMessage) {
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    disableFileAccess: true, disableUrlAccess: true,
  })
  let delivery
  try {
    delivery = await transport.sendMail({
      from: { name: 'Codence', address: config.user },
      to: email,
      ...message,
    })
  } catch {
    fail(502, failureMessage)
  }
  if (!delivery.accepted?.some(address => address.toLowerCase() === email.toLowerCase()) || delivery.rejected?.length)
    fail(502, failureMessage)
}
