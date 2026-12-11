import { normalizeVpsLetterType, type VpsLetterType } from './vps-letters';

export const VPS_EMAIL_BRAND = {
  projectName: 'Projeto Viva para Servir',
  churchName: 'Primeira Igreja Batista em Canapi — Alagoas',
  siteUrl: 'https://vivaparaservir.com',
  sponsorsUrl: 'https://vivaparaservir.com/padrinhos/',
  pixUrl: 'https://vivaparaservir.com/quero-apoiar/#oferta-avulsa',
  pixCnpj: '51.329.490/0001-05',
  contactEmail: 'contato@vivaparaservir.com',
} as const;

export interface VpsEmailAttachment {
  filename: string;
  contentType: string;
  contentBase64: string;
}

export interface VpsLetterEmailParams {
  letterType: string;
  letterCode: string;
  participantName: string;
  participantCode: string;
  sponsorName: string;
  sponsorTitle?: 'Padrinho' | 'Madrinha' | string;
  attachmentKind?: 'pdf' | 'image';
  customNote?: string;
}

function firstName(full: string): string {
  const clean = String(full || '').trim();
  if (!clean) return '';
  return clean.split(/\s+/)[0];
}

function guessSponsorRole(name: string, explicit?: string): 'Padrinho' | 'Madrinha' {
  if (explicit && /^madrinha$/i.test(explicit.trim())) return 'Madrinha';
  if (explicit && /^padrinho$/i.test(explicit.trim())) return 'Padrinho';
  const f = firstName(name).toLowerCase();
  if (/(a|ane|ene|ine|elle|ele|ice|ise|ete|ite|iz|ys|is)$/.test(f) && !/(luca|joshua|elias|jonas|lucas|matias|nicolas|davi|josue)$/.test(f)) {
    return 'Madrinha';
  }
  return 'Padrinho';
}

function escapeHtml(s: string): string {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function buildVpsLetterEmail(params: VpsLetterEmailParams): {
  type: VpsLetterType;
  sponsorRole: 'Padrinho' | 'Madrinha';
  subject: string;
  text: string;
  html: string;
} {
  const type = normalizeVpsLetterType(params.letterType);
  const sponsorFull = String(params.sponsorName || '').trim() || 'Padrinho / Madrinha';
  const sponsorFirst = firstName(sponsorFull) || sponsorFull;
  const sponsorRole = guessSponsorRole(sponsorFull, params.sponsorTitle);
  const roleLower = sponsorRole.toLowerCase();
  const participant = String(params.participantName || 'seu apadrinhado').trim();
  const participantFirst = firstName(participant) || participant;
  const code = String(params.letterCode || '').trim();
  const vpsCode = String(params.participantCode || '').trim();
  const attachLabel = params.attachmentKind === 'image' ? 'a foto da carta manuscrita' : 'o PDF da carta';

  let subject = '';
  let headline = '';
  let paragraphs: string[] = [];

  if (type === 'Carta de Primeiro Contato') {
    subject = `Primeira carta de ${participantFirst} para você! · Projeto Viva para Servir (${code})`;
    headline = `Chegou a primeira carta de ${participantFirst}!`;
    paragraphs = [
      `Olá, ${roleLower} ${sponsorFirst}! Que alegria iniciar oficialmente esta caminhada com você.`,
      `Estamos enviando em anexo ${attachLabel} de *${participant}*${vpsCode ? ` (${vpsCode})` : ''} — a primeira correspondência desse vínculo tão especial no Projeto Viva para Servir.`,
      `Seu apadrinhamento fortalece o cuidado diário, o aprendizado e o crescimento de ${participantFirst} aqui em Canapi. Quando quiser responder, basta enviar sua mensagem pela Área dos Padrinhos ou respondendo a este e-mail; nossa equipe entrega com todo carinho.`,
    ];
  } else if (type === 'Carta Programada') {
    subject = `Nova carta programada de ${participantFirst} · Projeto Viva para Servir (${code})`;
    headline = `Notícias de ${participantFirst} no Projeto Viva para Servir`;
    paragraphs = [
      `Olá, ${roleLower} ${sponsorFirst}! Tudo bem com você?`,
      `Segue em anexo ${attachLabel} programada de *${participant}*${vpsCode ? ` (${vpsCode})` : ''}, trazendo novidades sobre como estão os estudos, as oficinas e o dia a dia aqui no Projeto Viva para Servir.`,
      `Cada carta é uma forma linda de acompanhar o desenvolvimento de ${participantFirst} de perto. Se desejar enviar uma resposta de incentivo, você pode escrever pela Área dos Padrinhos ou responder diretamente a este e-mail.`,
    ];
  } else if (type === 'Carta de Agradecimento') {
    subject = `${participantFirst} enviou uma carta de agradecimento! · Projeto Viva para Servir (${code})`;
    headline = `Uma carta especial de agradecimento de ${participantFirst}`;
    paragraphs = [
      `Olá, ${roleLower} ${sponsorFirst}!`,
      `Com muita gratidão, enviamos em anexo ${attachLabel} de agradecimento escrita por *${participant}*${vpsCode ? ` (${vpsCode})` : ''} pelo presente e pelo carinho que você enviou.`,
      `Gestos como o seu marcam profundamente a vida e a história dos nossos participantes e suas famílias. Muito obrigado por caminhar junto conosco nessa missão!`,
    ];
  } else {
    subject = `Nova carta de ${participantFirst} para você · Projeto Viva para Servir (${code})`;
    headline = `${participantFirst} escreveu uma carta para você!`;
    paragraphs = [
      `Olá, ${roleLower} ${sponsorFirst}! Esperamos que você e sua família estejam bem.`,
      `Enviamos em anexo ${attachLabel} de relacionamento escrita por *${participant}*${vpsCode ? ` (${vpsCode})` : ''}, compartilhando um pouco do que tem vivido e aprendido aqui no Projeto Viva para Servir.`,
      `O seu incentivo faz muita diferença nessa jornada! Sempre que quiser responder, acesse a Área dos Padrinhos no nosso site ou responda a este e-mail que encaminharemos sua carta para ${participantFirst}.`,
    ];
  }

  if (params.customNote && params.customNote.trim()) {
    paragraphs.push(params.customNote.trim());
  }

  const plainBody = paragraphs.map((p) => p.replaceAll('*', '')).join('\n\n');
  const text =
    `${plainBody}\n\n` +
    `Com gratidão,\n` +
    `Equipe do ${VPS_EMAIL_BRAND.projectName}\n` +
    `${VPS_EMAIL_BRAND.churchName}\n\n` +
    `────────────────────────────────────\n` +
    `Código da carta: ${code}${vpsCode ? ` · Participante: ${vpsCode}` : ''}\n` +
    `Site oficial: ${VPS_EMAIL_BRAND.siteUrl}\n` +
    `Área dos Padrinhos: ${VPS_EMAIL_BRAND.sponsorsUrl}\n` +
    `Contribuição / Oferta via PIX (CNPJ): ${VPS_EMAIL_BRAND.pixCnpj}\n` +
    `Link PIX e dados bancários: ${VPS_EMAIL_BRAND.pixUrl}\n`;

  const htmlParagraphs = paragraphs
    .map((p) => `<p style="margin:0 0 14px;color:#2a2538;font-size:15px;line-height:1.65;">${escapeHtml(p).replace(/\*([^*]+)\*/g, '<strong style="color:#4b2683;">$1</strong>')}</p>`)
    .join('');

  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f5f2fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f2fa;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6def2;">
          <tr>
            <td style="background:#52298f;padding:22px 28px;border-bottom:4px solid #8c5ed6;">
              <p style="margin:0 0 4px;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#dfd2f7;font-weight:700;">${VPS_EMAIL_BRAND.projectName} · Programa VPS</p>
              <h1 style="margin:0;font-size:21px;line-height:1.3;color:#ffffff;font-weight:700;">${escapeHtml(headline)}</h1>
              <p style="margin:6px 0 0;font-size:12.5px;color:#e9e1fa;">${escapeHtml(type)} · Código ${escapeHtml(code)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              ${htmlParagraphs}
              <div style="margin:22px 0;padding:14px 16px;border-left:4px solid #6b40ad;background:#f8f5fc;border-radius:0 10px 10px 0;">
                <p style="margin:0;font-size:13.5px;color:#3d3550;"><strong>Anexo incluído:</strong> ${escapeHtml(type)} de ${escapeHtml(participant)}${vpsCode ? ` (${escapeHtml(vpsCode)})` : ''}.</p>
              </div>
              <p style="margin:0 0 4px;font-size:14.5px;color:#2a2538;">Com gratidão,</p>
              <p style="margin:0;font-size:15px;font-weight:700;color:#52298f;">Equipe do ${VPS_EMAIL_BRAND.projectName}</p>
              <p style="margin:2px 0 0;font-size:12.5px;color:#6e6782;">${VPS_EMAIL_BRAND.churchName}</p>
            </td>
          </tr>
          <tr>
            <td style="background:#f8f5fc;padding:20px 28px;border-top:1px solid #e6def2;">
              <p style="margin:0 0 10px;font-size:13px;color:#3c3550;">
                <strong>PIX para contribuições (CNPJ):</strong>
                <span style="font-family:monospace;background:#ece4f8;color:#4b2683;padding:2px 7px;border-radius:5px;font-weight:700;">${VPS_EMAIL_BRAND.pixCnpj}</span>
                — ${VPS_EMAIL_BRAND.projectName}
              </p>
              <p style="margin:0;font-size:13px;line-height:1.7;">
                <a href="${VPS_EMAIL_BRAND.siteUrl}" style="color:#52298f;font-weight:600;text-decoration:none;">Site oficial (vivaparaservir.com)</a>
                &nbsp;·&nbsp;
                <a href="${VPS_EMAIL_BRAND.sponsorsUrl}" style="color:#52298f;font-weight:600;text-decoration:none;">Área dos Padrinhos</a>
                &nbsp;·&nbsp;
                <a href="${VPS_EMAIL_BRAND.pixUrl}" style="color:#52298f;font-weight:600;text-decoration:none;">Dados PIX e apoio</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { type, sponsorRole, subject, text, html };
}
