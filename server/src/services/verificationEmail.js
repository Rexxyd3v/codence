export function verificationEmail(link) {
  const href = link
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
  return {
    subject: 'Verify your Codence email',
    text: `Verify your Codence email\n\nOpen this link to confirm your email address and activate your Codence account:\n${link}\n\nThis link can be used once. If it has expired, request a new verification email from the Codence sign-in page.\n\nIf you did not create a Codence account, you can ignore this email.`,
    html: `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>Verify your Codence email</title></head>
<body style="margin:0;padding:32px 16px;background:#0b0b0d;color:#f4f4f5;font-family:Arial,sans-serif">
  <table role="presentation" style="width:100%;max-width:480px;margin:0 auto;border-spacing:0;background:#161618;border:1px solid #38383c;border-radius:14px"><tr><td style="padding:32px">
    <p style="margin:0 0 32px;font-size:22px;font-weight:700;letter-spacing:-.5px;color:#f4f4f5">codence</p>
    <h1 style="margin:0 0 12px;font-size:26px;line-height:1.25;color:#f4f4f5">Verify your email</h1>
    <p style="margin:0 0 28px;font-size:15px;line-height:1.6;color:#b6b6bf">Confirm your email address to activate your Codence account and start collaborating with your team.</p>
    <a href="${href}" style="display:inline-block;padding:14px 24px;background:#f4f4f5;color:#111113;border:1px solid #f4f4f5;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none">Verify email</a>
    <p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#b6b6bf">This link can be used once. If it has expired, request a new verification email from Codence.</p>
    <p style="margin:24px 0 12px;padding-top:24px;border-top:1px solid #38383c;font-size:12px;line-height:1.6;color:#b6b6bf">If you didn't create a Codence account, you can safely ignore this email.</p>
    <p style="margin:0;font-size:12px;line-height:1.6;color:#b6b6bf">Button not working? Copy this link into your browser:<br><a href="${href}" style="color:#f4f4f5;word-break:break-all">${href}</a></p>
  </td></tr></table>
</body></html>`,
  }
}
