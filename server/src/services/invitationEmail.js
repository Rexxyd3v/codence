import { createInvitationLink } from '../../../shared/invitationLink.mjs'
import { gmailConfiguration, sendGmail } from './gmail.js'
import { fail } from './validation.js'

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

export function invitationEmailConfiguration() {
  const config = gmailConfiguration('Invitation email is unavailable. Check the Gmail sender settings.')
  const { protocol, hostname } = new URL(config.origin)
  const host = hostname.replace(/\.$/, '')
  if (protocol !== 'https:' || host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || host.startsWith('127.'))
    fail(503, 'Invitation emails need the deployed Codence address.')
  return config
}

export async function deliverInvitation(config, project, invite, token) {
  const link = createInvitationLink(config.origin, project.id, token)
  const introduction = `${invite.inviter.name} invited you to join ${project.name} as ${invite.role === 'Editor' ? 'an Editor' : 'a Viewer'}.`
  const instructions = `Sign in with ${invite.email} to accept. This invitation expires in seven days.`
  const href = escapeHtml(link)
  await sendGmail(config, invite.email, {
    subject: 'You’re invited to a Codence project',
    text: `${introduction}\n\nAccept invitation:\n${link}\n\n${instructions}`,
    html: `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Codence invitation</title></head>
<body style="margin:0;padding:32px 16px;background:#0b0b0d;color:#f4f4f5;font-family:Arial,sans-serif">
  <table role="presentation" style="width:100%;max-width:480px;margin:0 auto;border-spacing:0;background:#161618;border:1px solid #38383c;border-radius:14px"><tr><td style="padding:32px">
    <p style="margin:0 0 32px;font-size:22px;font-weight:700;color:#f4f4f5">codence</p>
    <h1 style="margin:0 0 12px;font-size:26px;line-height:1.25;color:#f4f4f5">Join ${escapeHtml(project.name)}</h1>
    <p style="margin:0 0 28px;font-size:15px;line-height:1.6;color:#b6b6bf">${escapeHtml(introduction)}</p>
    <a href="${href}" style="display:inline-block;padding:14px 24px;background:#f4f4f5;color:#111113;border:1px solid #f4f4f5;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none">Accept invitation</a>
    <p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#b6b6bf">${escapeHtml(instructions)}</p>
  </td></tr></table>
</body></html>`,
  }, 'Could not send the invitation email. Check the Gmail sender settings and try again.')
}
