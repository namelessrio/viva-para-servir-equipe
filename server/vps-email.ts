import { VPS_EMAIL_BRAND, buildVpsLetterEmail, type VpsEmailAttachment } from './vps-email-templates';
import { resolveEffectiveTitanConfig } from './mail-config';
import { appendRawMessageToTitanSent } from './mailbox';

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

export async function emailProviderStatusAsync(): Promise<{
  configured: boolean;
  provider: 'smtp' | 'resend' | 'bridge' | 'none';
  from: string;
}> {
  const titan = await resolveEffectiveTitanConfig();
  if (titan) {
    const from =
      process.env.VPS_MAIL_FROM ||
      process.env.SMTP_FROM ||
      `${VPS_EMAIL_BRAND.projectName} <${titan.email}>`;
    return { configured: true, provider: 'smtp', from };
  }
  return emailProviderStatus();
}

export async function sendExternalEmail(input: {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  attachments?: VpsEmailAttachment[];
}): Promise<
  | { ok: true; provider: string; messageId?: string; savedToSent?: boolean }
  | { ok: false; configured: boolean; error: string }
> {
  const status = await emailProviderStatusAsync();
  if (!status.configured) {
    return {
      ok: false,
      configured: false,
      error:
        'O e-mail ainda não foi conectado. Abra a aba "E-mail" no menu lateral, informe a senha de contato@vivaparaservir.com e clique em "Testar e conectar" — depois volte aqui e envie a carta!',
    };
  }

  const from = status.from.includes('<') ? status.from : `${VPS_EMAIL_BRAND.projectName} <${status.from}>`;

  if (status.provider === 'smtp') {
    const titan = await resolveEffectiveTitanConfig();
    if (!titan) {
      return {
        ok: false,
        configured: false,
        error: 'Credenciais SMTP do Titan não encontradas. Conecte sua conta na aba "E-mail".',
      };
    }
    const replyTo = input.replyTo || titan.email || VPS_EMAIL_BRAND.contactEmail;
    const nodemailer = await import('nodemailer');
    const transporter = nodemailer.default.createTransport({
      host: titan.smtpHost,
      port: titan.smtpPort,
      secure: titan.smtpPort === 465,
      auth: {
        user: titan.email,
        pass: titan.pass,
      },
      connectionTimeout: 15000,
      greetingTimeout: 12000,
    });
    const mailOptions = {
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
    };
    const info = await transporter.sendMail(mailOptions);

    // Save exact copy (including PDF/photo attachment!) in Titan Sent folder so it shows up in Enviados
    const savedToSent = await appendRawMessageToTitanSent(titan, mailOptions, info.messageId);
    return { ok: true, provider: 'smtp', messageId: info.messageId, savedToSent };
  }

  const replyTo = input.replyTo || VPS_EMAIL_BRAND.contactEmail;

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
