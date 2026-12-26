export function recoveryEmail(link: URL, minutes: number) {
  const href = link.href.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return {
    subject: "Reset your Twiggy Genie password",
    text: `Use this link to choose a new password within ${minutes} minutes.\n\n${link.href}\n\nIf you didn’t request a password reset, you can ignore this email.`,
    html: `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Reset your Twiggy Genie password</title></head>
<body style="margin:0;background:#f8f7f0;color:#102e25;font-family:Arial,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden">Your password reset link expires in ${minutes} minutes.</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#fffef9;border:1px solid #e4e6dc;border-radius:16px">
      <tr><td style="padding:20px 24px;background:#174638;color:#efc977;font-size:19px;font-weight:bold;border-radius:15px 15px 0 0">Twiggy Genie</td></tr>
      <tr><td style="padding:28px 24px;font-size:16px;line-height:1.55">
        <h1 style="margin:0 0 12px;font-size:26px;line-height:1.2">Reset your password</h1>
        <p style="margin:0 0 20px">Use the link below to choose a new password. It expires in <strong>${minutes} minutes</strong> and can be used once.</p>
        <a href="${href}" style="display:inline-block;background:#174638;color:#fffef9;font-weight:bold;text-decoration:none;padding:12px 18px;border-radius:8px">Reset password</a>
        <p style="margin:20px 0 0;color:#536257">If you didn’t request a password reset, you can ignore this email.</p>
      </td></tr>
    </table>
  </td></tr></table>
</body>
</html>`
  };
}
