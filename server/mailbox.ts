import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';
import type { Actor } from './policy';
import { isDirector } from './policy';
import { resolveEffectiveTitanConfig } from './mail-config';

export type MailboxFolderKey = 'INBOX' | 'SENT' | 'TRASH';

export interface MailboxAccountConfig {
  id: string;
  label: string;
  email: string;
  pass: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  shared: boolean;
}

// Temporarily restricted to Daniel only while validating the integrated inbox.
export function canUseMailbox(u: Actor | null | undefined): boolean {
  if (!u) return false;
  const key = String(u.username || u.id || '').trim().toLowerCase();
  return isDirector(u) || key === 'daniel';
}

function normalizedEnvKey(u: Actor): string {
  const raw = String(u.username || u.id || '').trim().toLowerCase();
  if (raw === 'doge') return 'DOJE';
  return raw.replace(/[^a-z0-9]/g, '').toUpperCase();
}

export function resolveMailboxAccounts(u: Actor): {
  accounts: MailboxAccountConfig[];
  defaultEmail: string;
} {
  const imapHost = process.env.IMAP_HOST || 'imap.titan.email';
  const imapPort = Number(process.env.IMAP_PORT || 993);
  const smtpHost = process.env.SMTP_HOST || 'smtp.titan.email';
  const smtpPort = Number(process.env.SMTP_PORT || 465);

  const accounts: MailboxAccountConfig[] = [];
  const envKey = normalizedEnvKey(u);

  const personalEmail = (process.env[`MAIL_USER_${envKey}`] || '').trim();
  const personalPass = (process.env[`MAIL_PASS_${envKey}`] || '').trim();
  if (personalEmail && personalPass) {
    accounts.push({
      id: `personal:${envKey.toLowerCase()}`,
      label: `${u.name.split(' ')[0]} (${personalEmail})`,
      email: personalEmail,
      pass: personalPass,
      imapHost,
      imapPort,
      smtpHost,
      smtpPort,
      shared: false,
    });
  }

  const sharedEmail = (process.env.SMTP_USER || 'contato@vivaparaservir.com').trim();
  const sharedPass = (process.env.SMTP_PASS || '').trim();
  if (sharedEmail && sharedPass && !accounts.some((a) => a.email.toLowerCase() === sharedEmail.toLowerCase())) {
    accounts.push({
      id: 'shared:contato',
      label: `Projeto (${sharedEmail})`,
      email: sharedEmail,
      pass: sharedPass,
      imapHost,
      imapPort,
      smtpHost,
      smtpPort,
      shared: true,
    });
  }

  return {
    accounts,
    defaultEmail: personalEmail || sharedEmail || 'contato@vivaparaservir.com',
  };
}

export async function resolveMailboxAccountsAsync(u: Actor): Promise<{
  accounts: MailboxAccountConfig[];
  defaultEmail: string;
}> {
  const base = resolveMailboxAccounts(u);
  const accounts = [...base.accounts];
  let defaultEmail = base.defaultEmail;

  const stored = await resolveEffectiveTitanConfig();
  if (stored && !accounts.some((a) => a.email.toLowerCase() === stored.email.toLowerCase())) {
    accounts.push({
      id: 'shared:contato',
      label: `Projeto (${stored.email})`,
      email: stored.email,
      pass: stored.pass,
      imapHost: stored.imapHost,
      imapPort: stored.imapPort,
      smtpHost: stored.smtpHost,
      smtpPort: stored.smtpPort,
      shared: true,
    });
    defaultEmail = stored.email;
  }

  return { accounts, defaultEmail };
}

export async function pickMailboxAccountAsync(
  u: Actor,
  requestedId?: string | null
): Promise<MailboxAccountConfig | null> {
  const { accounts } = await resolveMailboxAccountsAsync(u);
  if (!accounts.length) return null;
  if (requestedId) {
    const match = accounts.find((a) => a.id === requestedId || a.email.toLowerCase() === requestedId.toLowerCase());
    if (match) return match;
  }
  return accounts[0];
}

export async function testTitanConnection(cfg: {
  email: string;
  pass: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
}): Promise<{ ok: true } | { ok: false; stage: 'imap' | 'smtp'; error: string }> {
  // 1. Test SMTP login
  try {
    const transporter = nodemailer.createTransport({
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      secure: cfg.smtpPort === 465,
      auth: { user: cfg.email, pass: cfg.pass },
      connectionTimeout: 15000,
      greetingTimeout: 12000,
    });
    await transporter.verify();
  } catch (err: any) {
    const msg = String(err?.response || err?.message || '');
    return {
      ok: false,
      stage: 'smtp',
      error: /535|auth|credentials|invalid/i.test(msg)
        ? 'Falha no login SMTP do Titan. Verifique o e-mail, a senha e se o acesso de aplicativos externos (IMAP/SMTP) está habilitado nas configurações do Titan Webmail.'
        : `Não foi possível conectar ao SMTP (${cfg.smtpHost}:${cfg.smtpPort}): ${msg || 'erro de conexão'}`,
    };
  }

  // 2. Test IMAP login
  const client = new ImapFlow({
    host: cfg.imapHost,
    port: cfg.imapPort,
    secure: cfg.imapPort === 993,
    auth: { user: cfg.email, pass: cfg.pass },
    logger: false,
    connectionTimeout: 15000,
    greetingTimeout: 12000,
    socketTimeout: 20000,
  });
  try {
    await client.connect();
    await client.logout().catch(() => {});
  } catch (err: any) {
    const msg = String(err?.responseText || err?.message || '');
    return {
      ok: false,
      stage: 'imap',
      error: /auth|credentials|invalid|NO/i.test(msg)
        ? 'SMTP funcionou, mas o IMAP do Titan recusou o acesso. Entre no Titan Webmail → Configurações → Ative "Acesso de aplicativos de terceiros (IMAP/POP)".'
        : `Não foi possível conectar ao IMAP (${cfg.imapHost}:${cfg.imapPort}): ${msg || 'erro de conexão'}`,
    };
  }
  return { ok: true };
}

export async function appendRawMessageToTitanSent(
  account: Pick<MailboxAccountConfig, 'email' | 'pass' | 'imapHost' | 'imapPort'>,
  mailOptions: Record<string, any>,
  messageId?: string
): Promise<boolean> {
  try {
    const rawBuilder = nodemailer.createTransport({ streamTransport: true, buffer: true });
    const built = await rawBuilder.sendMail({ ...mailOptions, messageId: messageId || undefined });
    if (!built.message || !Buffer.isBuffer(built.message)) return false;
    const client = new ImapFlow({
      host: account.imapHost,
      port: account.imapPort,
      secure: account.imapPort === 993,
      auth: { user: account.email, pass: account.pass },
      logger: false,
      connectionTimeout: 15000,
      greetingTimeout: 12000,
      socketTimeout: 25000,
    });
    await client.connect();
    try {
      const folders = await resolveFolderMap(client);
      await client.append(folders.SENT, built.message, ['\\Seen']);
      return true;
    } finally {
      await client.logout().catch(() => {});
    }
  } catch {
    return false;
  }
}

export function pickMailboxAccount(u: Actor, requestedId?: string | null): MailboxAccountConfig | null {
  const { accounts } = resolveMailboxAccounts(u);
  if (!accounts.length) return null;
  if (requestedId) {
    const match = accounts.find((a) => a.id === requestedId || a.email.toLowerCase() === requestedId.toLowerCase());
    if (match) return match;
  }
  return accounts[0];
}

function createImapClient(account: MailboxAccountConfig): ImapFlow {
  return new ImapFlow({
    host: account.imapHost,
    port: account.imapPort,
    secure: account.imapPort === 993,
    auth: {
      user: account.email,
      pass: account.pass,
    },
    logger: false,
    connectionTimeout: 15000,
    greetingTimeout: 12000,
    socketTimeout: 25000,
  });
}

async function resolveFolderMap(client: ImapFlow): Promise<Record<MailboxFolderKey, string>> {
  const boxes = await client.list();
  let sent = '';
  let trash = '';
  for (const b of boxes) {
    const su = String(b.specialUse || '').toLowerCase();
    const pathLower = String(b.path || '').toLowerCase();
    if (!sent && (su === '\\sent' || /^(sent|enviados|sent items|sent messages|itens enviados)$/i.test(pathLower) || pathLower.endsWith('.sent'))) {
      sent = b.path;
    }
    if (!trash && (su === '\\trash' || /^(trash|lixeira|deleted|deleted items|deleted messages)$/i.test(pathLower) || pathLower.endsWith('.trash'))) {
      trash = b.path;
    }
  }
  return {
    INBOX: 'INBOX',
    SENT: sent || 'Sent',
    TRASH: trash || 'Trash',
  };
}

function formatAddrList(list: any): Array<{ name: string; address: string }> {
  if (!Array.isArray(list)) return [];
  return list
    .filter((x) => x && (x.address || x.name))
    .map((x) => ({
      name: String(x.name || '').trim(),
      address: String(x.address || '').trim(),
    }));
}

function hasAttachmentsInStruct(node: any): boolean {
  if (!node) return false;
  if (node.disposition && String(node.disposition).toLowerCase() === 'attachment') return true;
  if (node.dispositionParameters?.filename || node.parameters?.name) {
    const t = String(node.type || '').toLowerCase();
    if (!t.startsWith('text/')) return true;
  }
  if (Array.isArray(node.childNodes)) {
    return node.childNodes.some((child: any) => hasAttachmentsInStruct(child));
  }
  return false;
}

export function sanitizeEmailHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  let html = String(rawHtml);
  html = html.replace(/<script[\s\S]*?<\/script>/gi, '');
  html = html.replace(/<style[\s\S]*?<\/style>/gi, '');
  html = html.replace(/<(iframe|object|embed|form|meta|link|base)[^>]*>[\s\S]*?<\/\1>/gi, '');
  html = html.replace(/<(iframe|object|embed|form|meta|link|base|input|button)[^>]*\/?>/gi, '');
  html = html.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/href\s*=\s*(['"])\s*javascript:[^'"]*\1/gi, 'href="#"');
  html = html.replace(/src\s*=\s*(['"])\s*javascript:[^'"]*\1/gi, 'src=""');
  return html.trim();
}

export async function listMailboxMessages(
  account: MailboxAccountConfig,
  folderKey: MailboxFolderKey = 'INBOX',
  page = 1,
  pageSize = 25,
  query = ''
) {
  const client = createImapClient(account);
  await client.connect();
  try {
    const folders = await resolveFolderMap(client);
    const targetPath = folders[folderKey] || 'INBOX';

    const counts: Record<MailboxFolderKey, { total: number; unseen: number }> = {
      INBOX: { total: 0, unseen: 0 },
      SENT: { total: 0, unseen: 0 },
      TRASH: { total: 0, unseen: 0 },
    };

    for (const k of ['INBOX', 'SENT', 'TRASH'] as MailboxFolderKey[]) {
      try {
        const st = await client.status(folders[k], { messages: true, unseen: true });
        if (st && typeof st === 'object') {
          counts[k] = { total: st.messages || 0, unseen: st.unseen || 0 };
        }
      } catch {
        counts[k] = { total: 0, unseen: 0 };
      }
    }

    let lock;
    try {
      lock = await client.getMailboxLock(targetPath);
    } catch {
      return { folder: folderKey, page, pageSize, total: 0, counts, messages: [] };
    }

    try {
      const totalInBox = (client.mailbox && typeof client.mailbox === 'object' ? client.mailbox.exists : 0) || 0;
      if (totalInBox === 0) {
        return { folder: folderKey, page, pageSize, total: 0, counts, messages: [] };
      }

      const trimmedQ = query.trim();
      let messages: Array<{
        uid: number;
        subject: string;
        from: Array<{ name: string; address: string }>;
        to: Array<{ name: string; address: string }>;
        date: string;
        seen: boolean;
        hasAttachments: boolean;
      }> = [];
      let totalMatched = totalInBox;

      if (trimmedQ) {
        const matchedUids = await client.search(
          {
            or: [{ subject: trimmedQ }, { from: trimmedQ }, { to: trimmedQ }, { body: trimmedQ }],
          },
          { uid: true }
        );
        const sortedUids = Array.isArray(matchedUids) ? [...matchedUids].sort((a, b) => b - a) : [];
        totalMatched = sortedUids.length;
        const slice = sortedUids.slice((page - 1) * pageSize, page * pageSize);
        if (slice.length) {
          for await (const msg of client.fetch(slice, { uid: true, envelope: true, flags: true, bodyStructure: true }, { uid: true })) {
            messages.push({
              uid: msg.uid,
              subject: msg.envelope?.subject || '(Sem assunto)',
              from: formatAddrList(msg.envelope?.from),
              to: formatAddrList(msg.envelope?.to),
              date: msg.envelope?.date ? new Date(msg.envelope.date).toISOString() : '',
              seen: Boolean(msg.flags?.has('\\Seen')),
              hasAttachments: hasAttachmentsInStruct(msg.bodyStructure),
            });
          }
        }
      } else {
        const end = Math.max(1, totalInBox - (page - 1) * pageSize);
        const start = Math.max(1, end - pageSize + 1);
        if (end >= 1 && (page - 1) * pageSize < totalInBox) {
          for await (const msg of client.fetch(`${start}:${end}`, { uid: true, envelope: true, flags: true, bodyStructure: true })) {
            messages.push({
              uid: msg.uid,
              subject: msg.envelope?.subject || '(Sem assunto)',
              from: formatAddrList(msg.envelope?.from),
              to: formatAddrList(msg.envelope?.to),
              date: msg.envelope?.date ? new Date(msg.envelope.date).toISOString() : '',
              seen: Boolean(msg.flags?.has('\\Seen')),
              hasAttachments: hasAttachmentsInStruct(msg.bodyStructure),
            });
          }
        }
      }

      messages.sort((a, b) => b.uid - a.uid);
      return { folder: folderKey, page, pageSize, total: totalMatched, counts, messages };
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
}

export async function readMailboxMessage(account: MailboxAccountConfig, folderKey: MailboxFolderKey, uid: number) {
  const client = createImapClient(account);
  await client.connect();
  try {
    const folders = await resolveFolderMap(client);
    const lock = await client.getMailboxLock(folders[folderKey] || 'INBOX');
    try {
      const msg = await client.fetchOne(String(uid), { uid: true, source: true, flags: true }, { uid: true });
      if (!msg || !msg.source) return null;
      if (!msg.flags?.has('\\Seen')) {
        await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true }).catch(() => {});
      }
      const parsed = await simpleParser(msg.source);
      const addrList = (v: any) => {
        if (!v) return [];
        const arr = Array.isArray(v) ? v : [v];
        return arr.flatMap((x) => (Array.isArray(x?.value) ? x.value : [])).map((a: any) => ({
          name: String(a.name || '').trim(),
          address: String(a.address || '').trim(),
        }));
      };
      return {
        uid: msg.uid,
        folder: folderKey,
        messageId: parsed.messageId || '',
        inReplyTo: parsed.inReplyTo || '',
        subject: parsed.subject || '(Sem assunto)',
        from: addrList(parsed.from),
        to: addrList(parsed.to),
        cc: addrList(parsed.cc),
        replyTo: addrList(parsed.replyTo),
        date: parsed.date ? parsed.date.toISOString() : '',
        text: parsed.text || '',
        html: parsed.html ? sanitizeEmailHtml(String(parsed.html)) : '',
        attachments: (parsed.attachments || []).map((att, idx) => ({
          index: idx,
          filename: att.filename || `anexo-${idx + 1}`,
          contentType: att.contentType || 'application/octet-stream',
          size: att.size || att.content?.length || 0,
        })),
      };
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
}

export async function downloadMailboxAttachment(
  account: MailboxAccountConfig,
  folderKey: MailboxFolderKey,
  uid: number,
  index: number
) {
  const client = createImapClient(account);
  await client.connect();
  try {
    const folders = await resolveFolderMap(client);
    const lock = await client.getMailboxLock(folders[folderKey] || 'INBOX');
    try {
      const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
      if (!msg || !msg.source) return null;
      const parsed = await simpleParser(msg.source);
      const att = parsed.attachments?.[index];
      if (!att) return null;
      return {
        filename: att.filename || `anexo-${index + 1}`,
        contentType: att.contentType || 'application/octet-stream',
        content: att.content,
      };
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
}

export async function flagMailboxMessage(
  account: MailboxAccountConfig,
  folderKey: MailboxFolderKey,
  uid: number,
  seen: boolean
) {
  const client = createImapClient(account);
  await client.connect();
  try {
    const folders = await resolveFolderMap(client);
    const lock = await client.getMailboxLock(folders[folderKey] || 'INBOX');
    try {
      if (seen) await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
      else await client.messageFlagsRemove(String(uid), ['\\Seen'], { uid: true });
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
}

export async function deleteMailboxMessage(account: MailboxAccountConfig, folderKey: MailboxFolderKey, uid: number) {
  const client = createImapClient(account);
  await client.connect();
  try {
    const folders = await resolveFolderMap(client);
    const lock = await client.getMailboxLock(folders[folderKey] || 'INBOX');
    try {
      if (folderKey === 'TRASH') {
        await client.messageDelete(String(uid), { uid: true });
      } else {
        await client.messageMove(String(uid), folders.TRASH, { uid: true });
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
}

export async function sendMailboxMessage(
  account: MailboxAccountConfig,
  input: {
    to: string;
    cc?: string;
    subject: string;
    text: string;
    inReplyTo?: string;
    references?: string;
    senderName?: string;
    attachments?: Array<{ filename: string; content: Buffer; contentType: string }>;
  }
) {
  const displayFrom = account.shared
    ? `Projeto Viva para Servir <${account.email}>`
    : `${input.senderName || 'Equipe Viva para Servir'} <${account.email}>`;

  const mailOptions: any = {
    from: displayFrom,
    to: input.to,
    cc: input.cc || undefined,
    replyTo: account.email,
    subject: input.subject,
    text: input.text,
    inReplyTo: input.inReplyTo || undefined,
    references: input.references || undefined,
    attachments: (input.attachments || []).map((a) => ({
      filename: a.filename,
      content: a.content,
      contentType: a.contentType,
    })),
  };

  const transporter = nodemailer.createTransport({
    host: account.smtpHost,
    port: account.smtpPort,
    secure: account.smtpPort === 465,
    auth: {
      user: account.email,
      pass: account.pass,
    },
  });

  const info = await transporter.sendMail(mailOptions);

  // Best-effort copy into Titan's Sent folder so it appears in Enviados everywhere
  try {
    const rawBuilder = nodemailer.createTransport({ streamTransport: true, buffer: true });
    const built = await rawBuilder.sendMail({ ...mailOptions, messageId: info.messageId });
    if (built.message && Buffer.isBuffer(built.message)) {
      const client = createImapClient(account);
      await client.connect();
      try {
        const folders = await resolveFolderMap(client);
        await client.append(folders.SENT, built.message, ['\\Seen']);
      } finally {
        await client.logout().catch(() => {});
      }
    }
  } catch {
    // SMTP already succeeded; ignore IMAP Sent append errors
  }

  return { ok: true, messageId: info.messageId, from: account.email };
}
