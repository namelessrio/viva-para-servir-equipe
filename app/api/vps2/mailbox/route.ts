import { actor, isSameOrigin } from '../../../../server/api';
import { isDirector } from '../../../../server/policy';
import {
  clearStoredTitanMailConfig,
  saveStoredTitanMailConfig,
} from '../../../../server/mail-config';
import {
  canUseMailbox,
  deleteMailboxMessage,
  downloadMailboxAttachment,
  flagMailboxMessage,
  listMailboxMessages,
  pickMailboxAccountAsync,
  readMailboxMessage,
  resolveMailboxAccountsAsync,
  sendMailboxMessage,
  testTitanConnection,
  type MailboxFolderKey,
} from '../../../../server/mailbox';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const json = (body: any, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

function parseFolder(raw?: string | null): MailboxFolderKey {
  const up = String(raw || 'INBOX').toUpperCase();
  if (up === 'SENT' || up === 'TRASH') return up;
  return 'INBOX';
}

function friendlyMailboxError(err: any): string {
  const msg = String(err?.responseText || err?.message || '');
  if (/AUTHENTICATIONFAILED|Invalid credentials|auth|535/i.test(msg)) {
    return 'Não foi possível autenticar no Titan Email. Confira a senha e verifique se o acesso de aplicativos externos (IMAP/SMTP) está habilitado nas configurações do Titan Webmail.';
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|timeout/i.test(msg)) {
    return 'Não foi possível conectar ao servidor do Titan Email (imap.titan.email / smtp.titan.email). Tente novamente em alguns segundos.';
  }
  return msg || 'Não foi possível concluir a operação no e-mail.';
}

export async function GET(req: Request) {
  try {
    const u = await actor(req);
    if (!canUseMailbox(u)) {
      return json({ error: 'Acesso ao e-mail restrito à direção.' }, 403);
    }

    const url = new URL(req.url);
    const action = url.searchParams.get('action') || 'list';
    const accountId = url.searchParams.get('account');
    const { accounts, defaultEmail } = await resolveMailboxAccountsAsync(u);
    const publicAccounts = accounts.map((a) => ({ id: a.id, label: a.label, email: a.email, shared: a.shared }));

    const account = await pickMailboxAccountAsync(u, accountId);
    if (!account) {
      return json({
        configured: false,
        defaultEmail,
        accounts: [],
        activeAccount: null,
        folder: parseFolder(url.searchParams.get('folder')),
        counts: { INBOX: { total: 0, unseen: 0 }, SENT: { total: 0, unseen: 0 }, TRASH: { total: 0, unseen: 0 } },
        messages: [],
      });
    }

    const folder = parseFolder(url.searchParams.get('folder'));

    if (action === 'read') {
      const uid = Number(url.searchParams.get('uid') || 0);
      if (!Number.isInteger(uid) || uid <= 0) return json({ error: 'Mensagem inválida.' }, 400);
      const message = await readMailboxMessage(account, folder, uid);
      if (!message) return json({ error: 'E-mail não encontrado.' }, 404);
      return json({
        configured: true,
        accounts: publicAccounts,
        activeAccount: { id: account.id, label: account.label, email: account.email, shared: account.shared },
        message,
      });
    }

    if (action === 'attachment') {
      const uid = Number(url.searchParams.get('uid') || 0);
      const idx = Number(url.searchParams.get('idx') || 0);
      if (!Number.isInteger(uid) || uid <= 0 || !Number.isInteger(idx) || idx < 0) {
        return json({ error: 'Anexo inválido.' }, 400);
      }
      const att = await downloadMailboxAttachment(account, folder, uid, idx);
      if (!att) return json({ error: 'Anexo não encontrado.' }, 404);
      return new Response(new Uint8Array(att.content), {
        headers: {
          'Content-Type': att.contentType,
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(att.filename)}`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    const page = Math.max(1, Number(url.searchParams.get('page') || 1));
    const q = (url.searchParams.get('q') || '').slice(0, 120);
    const data = await listMailboxMessages(account, folder, page, 25, q);
    return json({
      configured: true,
      accounts: publicAccounts,
      activeAccount: { id: account.id, label: account.label, email: account.email, shared: account.shared },
      ...data,
    });
  } catch (e: any) {
    return json({ error: friendlyMailboxError(e) }, e?.status || 502);
  }
}

export async function POST(req: Request) {
  try {
    const u = await actor(req);
    if (!canUseMailbox(u)) {
      return json({ error: 'Acesso ao e-mail restrito à direção.' }, 403);
    }
    const url = new URL(req.url);
    if (!isSameOrigin(req, url)) return json({ error: 'Origem não autorizada.' }, 403);

    const contentType = req.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const account = await pickMailboxAccountAsync(u, String(form.get('account') || ''));
      if (!account) return json({ error: 'Conecte primeiro sua conta Titan na aba "E-mail".' }, 409);

      const to = String(form.get('to') || '').trim();
      const cc = String(form.get('cc') || '').trim();
      const subject = String(form.get('subject') || '').trim();
      const text = String(form.get('text') || '');
      const inReplyTo = String(form.get('inReplyTo') || '').trim();
      const references = String(form.get('references') || '').trim();
      if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+/.test(to.split(/[,;]/)[0].trim())) {
        return json({ error: 'Informe um destinatário válido.' }, 400);
      }
      if (!subject) return json({ error: 'Informe o assunto do e-mail.' }, 400);

      const attachments: Array<{ filename: string; content: Buffer; contentType: string }> = [];
      let totalSize = 0;
      for (const entry of form.getAll('attachments')) {
        if (entry instanceof File && entry.size > 0) {
          totalSize += entry.size;
          if (totalSize > 10 * 1024 * 1024) {
            return json({ error: 'Os anexos ultrapassaram o limite de 10 MB por e-mail.' }, 400);
          }
          const buf = Buffer.from(await entry.arrayBuffer());
          attachments.push({
            filename: entry.name || 'anexo',
            content: buf,
            contentType: entry.type || 'application/octet-stream',
          });
        }
      }

      const res = await sendMailboxMessage(account, {
        to,
        cc,
        subject,
        text,
        inReplyTo,
        references,
        senderName: u.name,
        attachments,
      });
      return json(res);
    }

    const body = (await req.json().catch(() => ({}))) as any;

    // Direct Titan account connection (Daniel / Director only, encrypted at rest with AES-256-GCM)
    if (body.action === 'saveConfig') {
      if (!isDirector(u)) return json({ error: 'Somente a direção pode conectar a conta de e-mail.' }, 403);
      const email = String(body.email || '').trim().toLowerCase();
      const pass = String(body.pass || '');
      const imapHost = String(body.imapHost || 'imap.titan.email').trim();
      const imapPort = Number(body.imapPort || 993);
      const smtpHost = String(body.smtpHost || 'smtp.titan.email').trim();
      const smtpPort = Number(body.smtpPort || 465);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return json({ error: 'Informe um endereço de e-mail válido (ex.: contato@vivaparaservir.com).' }, 400);
      }
      if (!pass || pass.length < 3) {
        return json({ error: 'Informe a senha da conta de e-mail Titan.' }, 400);
      }

      const check = await testTitanConnection({ email, pass, imapHost, imapPort, smtpHost, smtpPort });
      if (!check.ok) {
        return json({ error: check.error, stage: check.stage }, 400);
      }
      await saveStoredTitanMailConfig({
        email,
        pass,
        imapHost,
        imapPort,
        smtpHost,
        smtpPort,
        updatedBy: u.id,
      });
      return json({ ok: true, email });
    }

    if (body.action === 'disconnect') {
      if (!isDirector(u)) return json({ error: 'Somente a direção pode desconectar a conta.' }, 403);
      await clearStoredTitanMailConfig();
      return json({ ok: true });
    }

    const account = await pickMailboxAccountAsync(u, body.account);
    if (!account) return json({ error: 'Conecte primeiro sua conta Titan na aba "E-mail".' }, 409);

    const folder = parseFolder(body.folder);
    const uid = Number(body.uid || 0);

    if (body.action === 'send') {
      const to = String(body.to || '').trim();
      const subject = String(body.subject || '').trim();
      if (!to || !subject) return json({ error: 'Informe destinatário e assunto.' }, 400);
      const res = await sendMailboxMessage(account, {
        to,
        cc: String(body.cc || '').trim(),
        subject,
        text: String(body.text || ''),
        inReplyTo: String(body.inReplyTo || '').trim(),
        references: String(body.references || '').trim(),
        senderName: u.name,
      });
      return json(res);
    }

    if (!Number.isInteger(uid) || uid <= 0) return json({ error: 'Mensagem inválida.' }, 400);

    if (body.action === 'flag') {
      await flagMailboxMessage(account, folder, uid, Boolean(body.seen));
      return json({ ok: true });
    }
    if (body.action === 'delete') {
      await deleteMailboxMessage(account, folder, uid);
      return json({ ok: true });
    }

    return json({ error: 'Ação de e-mail não reconhecida.' }, 400);
  } catch (e: any) {
    return json({ error: friendlyMailboxError(e) }, e?.status || 502);
  }
}
