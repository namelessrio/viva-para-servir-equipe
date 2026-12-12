import { normalizeVpsLetterType, type VpsLetterType } from './vps-letters';

export const VPS_EMAIL_BRAND = {
  projectName: 'Projeto Viva para Servir',
  churchName: 'Primeira Igreja Batista em Canapi — Alagoas',
  siteUrl: 'https://vivaparaservir.com',
  sponsorsUrl: 'https://vivaparaservir.com/padrinhos/',
  pixUrl: 'https://vivaparaservir.com/quero-apoiar/#oferta-avulsa',
  pixCnpj: '51.329.490/0001-05',
  whatsappDisplay: '(82) 98786-4817',
  whatsappUrl: 'https://wa.me/5582987864817',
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
  participantSex?: string;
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
  if (
    /(a|ane|ene|ine|elle|ele|ice|ise|ete|ite|iz|ys|is)$/.test(f) &&
    !/(luca|joshua|elias|jonas|lucas|matias|nicolas|davi|josue)$/.test(f)
  ) {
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
  const isChildFem = String(params.participantSex || '').trim().toLowerCase().startsWith('f');
  const childPronoun = isChildFem ? 'ela' : 'ele';
  const code = String(params.letterCode || '').trim();
  const vpsCode = String(params.participantCode || '').trim();
  const attachLabel = params.attachmentKind === 'image' ? 'a foto da carta manuscrita' : 'o PDF da carta';
  const wa = VPS_EMAIL_BRAND.whatsappDisplay;

  let subject = '';
  let headline = '';
  let paragraphs: string[] = [];

  if (type === 'Carta de Primeiro Contato') {
    subject = `Primeira carta de ${participantFirst} para você! · Projeto Viva para Servir (${code})`;
    headline = `Chegou a primeira carta de ${participantFirst}!`;
    paragraphs = [
      `Olá, ${roleLower} *${sponsorFirst}*!`,
      `Que alegria iniciar oficialmente esta caminhada com você. Segue em anexo ${attachLabel} de *${participant}*${vpsCode ? ` (${vpsCode})` : ''} — a primeira correspondência desse vínculo tão especial aqui no Projeto Viva para Servir, em Canapi (AL).`,
      `O seu apadrinhamento caminha junto com o cuidado diário, o aprendizado e o futuro de ${participantFirst}. Sempre que quiser enviar uma resposta, você pode responder a este e-mail, escrever pela Área dos Padrinhos ou falar conosco no WhatsApp.`,
      `Para manter esse acompanhamento ainda mais próximo, nossa equipe também entrará em contato com você pelo WhatsApp oficial do projeto: *${wa}*.`,
    ];
  } else if (type === 'Carta Programada') {
    subject = `Novidades de ${participantFirst} · Projeto Viva para Servir (${code})`;
    headline = `Notícias de ${participantFirst} no Projeto Viva para Servir`;
    paragraphs = [
      `Olá, ${roleLower} *${sponsorFirst}*! Tudo bem por aí?`,
      `Segue em anexo ${attachLabel} programada de *${participant}*${vpsCode ? ` (${vpsCode})` : ''}, com notícias sobre os estudos, as oficinas e o dia a dia aqui no Projeto Viva para Servir.`,
      `É muito especial ver o desenvolvimento de ${participantFirst} com o seu apoio constante. Se desejar responder ou deixar uma palavra de ânimo, fique à vontade para responder a este e-mail, acessar a Área dos Padrinhos ou nos chamar no WhatsApp.`,
      `Lembrando que também entraremos em contato com você pelo nosso WhatsApp oficial *${wa}* para compartilhar novidades e facilitar nossa comunicação.`,
    ];
  } else if (type === 'Carta de Agradecimento') {
    subject = `${participantFirst} enviou um agradecimento especial para você! · Projeto Viva para Servir (${code})`;
    headline = `Um agradecimento especial de ${participantFirst}`;
    paragraphs = [
      `Olá, ${roleLower} *${sponsorFirst}*!`,
      `Com o coração cheio de gratidão, enviamos em anexo ${attachLabel} de agradecimento que *${participant}*${vpsCode ? ` (${vpsCode})` : ''} preparou para você pelo presente e pelo carinho enviados.`,
      `Gestos como o seu marcam de verdade a história dos nossos participantes e de suas famílias aqui no sertão de Canapi. Muito obrigado por fazer parte dessa missão conosco!`,
      `Nossa equipe também entrará em contato com você pelo WhatsApp oficial do projeto *${wa}* sempre que precisarmos alinhar novidades ou próximas entregas.`,
    ];
  } else {
    subject = `${participantFirst} escreveu uma carta para você · Projeto Viva para Servir (${code})`;
    headline = `${participantFirst} escreveu uma carta para você!`;
    paragraphs = [
      `Olá, ${roleLower} *${sponsorFirst}*! Esperamos que você e sua família estejam bem.`,
      `Chegou uma nova carta de *${participant}*${vpsCode ? ` (${vpsCode})` : ''}! Estamos enviando ${attachLabel} em anexo para você acompanhar de perto o que ${childPronoun} tem vivido, aprendido e sonhado aqui no Projeto Viva para Servir.`,
      `Cada palavra de incentivo sua faz muita diferença nessa fase da vida. Quando quiser responder, basta responder a este e-mail, usar a Área dos Padrinhos ou mandar sua mensagem pelo nosso WhatsApp — entregamos tudo com muito carinho.`,
      `Nossa equipe também entrará em contato com você pelo WhatsApp oficial do projeto *${wa}* para seguirmos caminhando bem de perto.`,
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
    `WhatsApp do projeto: ${VPS_EMAIL_BRAND.whatsappDisplay} — ${VPS_EMAIL_BRAND.whatsappUrl}\n` +
    `Site oficial: ${VPS_EMAIL_BRAND.siteUrl}\n` +
    `Área dos Padrinhos: ${VPS_EMAIL_BRAND.sponsorsUrl}\n` +
    `Contribuição via PIX (CNPJ): ${VPS_EMAIL_BRAND.pixCnpj} — ${VPS_EMAIL_BRAND.pixUrl}\n`;

  const htmlParagraphs = paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 15px;color:#2b243b;font-size:15px;line-height:1.7;">${escapeHtml(p).replace(
          /\*([^*]+)\*/g,
          '<strong style="color:#4b2683;">$1</strong>'
        )}</p>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f0fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f0fa;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e6def2;box-shadow:0 8px 28px rgba(75,38,131,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg,#4b2386 0%,#6c3eb5 100%);background-color:#52298f;padding:26px 30px;border-bottom:4px solid #9a70df;">
              <p style="margin:0 0 6px;font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#e3d7fa;font-weight:700;">${VPS_EMAIL_BRAND.projectName} · Canapi, AL</p>
              <h1 style="margin:0;font-size:22px;line-height:1.3;color:#ffffff;font-weight:700;">${escapeHtml(headline)}</h1>
              <p style="margin:8px 0 0;font-size:12.5px;color:#efe9fc;">${escapeHtml(type)} &nbsp;·&nbsp; Código ${escapeHtml(code)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:30px;">
              ${htmlParagraphs}
              <div style="margin:22px 0;padding:14px 18px;border-left:4px solid #6b40ad;background:#f8f5fc;border-radius:0 12px 12px 0;">
                <p style="margin:0;font-size:13.5px;color:#3d3550;"><strong>Anexo incluído:</strong> ${escapeHtml(type)} de ${escapeHtml(participant)}${vpsCode ? ` (${escapeHtml(vpsCode)})` : ''}.</p>
              </div>
              <div style="margin:22px 0 24px;">
                <a href="${VPS_EMAIL_BRAND.whatsappUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#1f8f4d;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;padding:11px 20px;border-radius:10px;margin-right:8px;margin-bottom:8px;">Falar no WhatsApp · ${VPS_EMAIL_BRAND.whatsappDisplay}</a>
                <a href="${VPS_EMAIL_BRAND.sponsorsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#f1eafb;color:#4b2683;font-size:14px;font-weight:700;text-decoration:none;padding:11px 18px;border-radius:10px;border:1px solid #d9c8f2;margin-bottom:8px;">Abrir Área dos Padrinhos</a>
              </div>
              <p style="margin:0 0 4px;font-size:14.5px;color:#2b243b;">Com gratidão,</p>
              <p style="margin:0;font-size:15.5px;font-weight:700;color:#52298f;">Equipe do ${VPS_EMAIL_BRAND.projectName}</p>
              <p style="margin:2px 0 0;font-size:12.5px;color:#6e6782;">${VPS_EMAIL_BRAND.churchName}</p>
            </td>
          </tr>
          <tr>
            <td style="background:#f8f5fc;padding:20px 30px;border-top:1px solid #e6def2;">
              <p style="margin:0 0 8px;font-size:13px;color:#3c3550;">
                <strong>WhatsApp oficial do projeto:</strong>
                <a href="${VPS_EMAIL_BRAND.whatsappUrl}" style="color:#1b7a42;font-weight:700;text-decoration:none;">${VPS_EMAIL_BRAND.whatsappDisplay}</a>
                <span style="color:#6e6782;"> (nossa equipe também entra em contato por este número)</span>
              </p>
              <p style="margin:0 0 10px;font-size:13px;color:#3c3550;">
                <strong>Contribuição via PIX (CNPJ):</strong>
                <span style="font-family:monospace;background:#ece4f8;color:#4b2683;padding:2px 7px;border-radius:5px;font-weight:700;">${VPS_EMAIL_BRAND.pixCnpj}</span>
                — ${VPS_EMAIL_BRAND.projectName}
              </p>
              <p style="margin:0;font-size:12.5px;line-height:1.7;">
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
