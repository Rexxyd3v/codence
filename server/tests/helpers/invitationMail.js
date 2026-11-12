import nodemailer from 'nodemailer'

export function mockInvitationMail(t, { env = {}, send } = {}) {
  for (const [key, value] of Object.entries({
    GMAIL_USER: 'sender@gmail.com', GMAIL_APP_PASSWORD: 'abcdefghijklmnop',
    PASSWORD_RESET_APP_URL: 'https://codence.example/', ...env,
  })) {
    const original = process.env[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
    t.after(() => {
      if (original === undefined) delete process.env[key]
      else process.env[key] = original
    })
  }
  const messages = []
  t.mock.method(nodemailer, 'createTransport', () => ({
    async sendMail(message) {
      messages.push(message)
      return send ? send(message) : { accepted: [message.to], rejected: [] }
    },
  }))
  function link() {
    return new URL(messages.at(-1).text.match(/Accept invitation:\n(\S+)/)[1])
  }
  return { messages, link, token: () => new URLSearchParams(link().hash.slice('#join?'.length)).get('token') }
}
