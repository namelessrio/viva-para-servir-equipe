import { VPS_EMAIL_BRAND, buildVpsLetterEmail, type VpsEmailAttachment } from './vps-email-templates';

export { VPS_EMAIL_BRAND, buildVpsLetterEmail };
export type { VpsEmailAttachment };

export function emailProviderStatus(): {
  configured: boolean;
  provider: 'smtp' | 'resend' | 'bridge' | 'none';
  from: string;
} {
  const from =
    process.env.VPS_MAIL_FROM ||
    process.env.SMTP_FROM ||
    process.env.SMTP_USER ||
    `${VPS_EMAIL_BRAND.projectName} <${VPS_EMAIL_BRAND.contactEmail}>`;
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    return { configured: true, provider: 'smtp', from };
  }
  if (process.env.RESEND_API_KEY) {
    return { configured: true, provider: 'resend', from };
  }
  if (process.env.VPS_MAIL_BRIDGE_TOKEN) {
    return { configured: true, provider: 'bridge', from };
  }
  return { configured: false, provider: 'none', from };
}

export async function sendExternalEmail(input: {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  attachments?: VpsEmailAttachment[];
}): Promise<{ ok: true; provider: string; messageId?: string } | { ok: false; configured: boolean; error: string }> {
  const status = emailProviderStatus();
  if (!status.configured) {
    return {
      ok: false,
      configured: false,
      error:
        'O servidor de e-mail ainda precisa da credencial na Vercel (configure SMTP_USER + SMTP_PASS do e-mail contato@vivaparaservir.com ou RESEND_API_KEY).',
    };
  }

  const from = status.from.includes('<') ? status.from : `${VPS_EMAIL_BRAND.projectName} <${status.from}>`;
  const replyTo = input.replyTo || VPS_EMAIL_BRAND.contactEmail;

  if (status.provider === 'smtp') {
    const nodemailer = await import('nodemailer');
    const host = process.env.SMTP_HOST || 'smtp.titan.email';
    const port = Number(process.env.SMTP_PORT || 465);
    const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;
    const transporter = nodemailer.default.createTransport({
      host,
      port,
      secure,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
    const info = await transporter.sendMail({
      from,
      to: input.to,
      replyTo,
      subject: input.subject,
      text: input.text,
      html: input.html,
      attachments: (input.attachments || []).map((a) => ({
        filename: a.filename,
        content: Buffer.from(a.contentBase64, 'base64'),
        contentType: a.contentType,
      })),
    });
    return { ok: true, provider: 'smtp', messageId: info.messageId };
  }

  if (status.provider === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        reply_to: replyTo,
        subject: input.subject,
        text: input.text,
        html: input.html,
        attachments: (input.attachments || []).map((a) => ({
          filename: a.filename,
          content: a.contentBase64,
        })),
      }),
    });
    const out = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) {
      return { ok: false, configured: true, error: out.message || `Falha no envio via Resend (HTTP ${res.status}).` };
    }
    return { ok: true, provider: 'resend', messageId: out.id };
  }

  const bridgeUrl = process.env.VPS_MAIL_BRIDGE_URL || 'https://vivaparaservir.com/api/mail-bridge';
  const res = await fetch(bridgeUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.VPS_MAIL_BRIDGE_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
      replyTo,
      attachments: input.attachments || [],
    }),
  });
  const out = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    return { ok: false, configured: true, error: out.error || `Falha no envio via bridge (HTTP ${res.status}).` };
  }
  return { ok: true, provider: 'bridge', messageId: out.id || out.messageId };
}
