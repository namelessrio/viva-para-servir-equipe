'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  Inbox,
  Loader2,
  Mail,
  MailOpen,
  Paperclip,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';

type FolderKey = 'INBOX' | 'SENT' | 'TRASH';

interface Addr {
  name: string;
  address: string;
}

interface MailSummary {
  uid: number;
  subject: string;
  from: Addr[];
  to: Addr[];
  date: string;
  seen: boolean;
  hasAttachments: boolean;
}

interface MailDetail {
  uid: number;
  folder: FolderKey;
  messageId: string;
  inReplyTo: string;
  subject: string;
  from: Addr[];
  to: Addr[];
  cc: Addr[];
  replyTo: Addr[];
  date: string;
  text: string;
  html: string;
  attachments: Array<{ index: number; filename: string; contentType: string; size: number }>;
}

interface AccountInfo {
  id: string;
  label: string;
  email: string;
  shared: boolean;
}

function fmtAddr(list: Addr[], fallback = 'Desconhecido'): string {
  if (!list?.length) return fallback;
  const first = list[0];
  return first.name || first.address || fallback;
}

function fmtFullAddr(list: Addr[]): string {
  if (!list?.length) return '—';
  return list.map((a) => (a.name && a.address ? `${a.name} <${a.address}>` : a.address || a.name)).join(', ');
}

function fmtDateShort(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(+d)) return '';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

function fmtDateLong(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(+d)) return '';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export default function MailboxPanel({
  profile,
  onToast,
  onConfigChanged,
}: {
  profile: string;
  onToast: (msg: string) => void;
  onConfigChanged?: () => Promise<void>;
}) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [defaultEmail, setDefaultEmail] = useState('contato@vivaparaservir.com');
  const [cfgEmail, setCfgEmail] = useState('contato@vivaparaservir.com');
  const [cfgPass, setCfgPass] = useState('');
  const [cfgImapHost, setCfgImapHost] = useState('imap.titan.email');
  const [cfgSmtpHost, setCfgSmtpHost] = useState('smtp.titan.email');
  const [savingCfg, setSavingCfg] = useState(false);
  const [cfgError, setCfgError] = useState('');
  const [showCfgPanel, setShowCfgPanel] = useState(false);
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [activeAccountId, setActiveAccountId] = useState('');
  const [activeAccount, setActiveAccount] = useState<AccountInfo | null>(null);

  const [folder, setFolder] = useState<FolderKey>('INBOX');
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [counts, setCounts] = useState<Record<FolderKey, { total: number; unseen: number }>>({
    INBOX: { total: 0, unseen: 0 },
    SENT: { total: 0, unseen: 0 },
    TRASH: { total: 0, unseen: 0 },
  });
  const [messages, setMessages] = useState<MailSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [selectedUid, setSelectedUid] = useState<number | null>(null);
  const [detail, setDetail] = useState<MailDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeCc, setComposeCc] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeText, setComposeText] = useState('');
  const [composeInReplyTo, setComposeInReplyTo] = useState('');
  const [composeFiles, setComposeFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [composeError, setComposeError] = useState('');

  const fetchList = useCallback(
    async (opts?: { folder?: FolderKey; page?: number; q?: string; account?: string }) => {
      const f = opts?.folder ?? folder;
      const p = opts?.page ?? page;
      const q = opts?.q ?? searchQuery;
      const acc = opts?.account ?? activeAccountId;
      setLoadingList(true);
      setListError('');
      try {
        const qs = new URLSearchParams({ action: 'list', folder: f, page: String(p) });
        if (q) qs.set('q', q);
        if (acc) qs.set('account', acc);
        const r = await fetch(`/api/vps2/mailbox?${qs.toString()}`, {
          headers: { 'x-vps-profile': profile },
          cache: 'no-store',
        });
        const out = (await r.json().catch(() => ({}))) as any;
        if (!r.ok) throw new Error(out.error || 'Não foi possível carregar os e-mails.');
        setConfigured(Boolean(out.configured));
        if (out.defaultEmail) setDefaultEmail(out.defaultEmail);
        setAccounts(out.accounts || []);
        setActiveAccount(out.activeAccount || null);
        if (out.activeAccount?.id && !acc) setActiveAccountId(out.activeAccount.id);
        setCounts(out.counts || { INBOX: { total: 0, unseen: 0 }, SENT: { total: 0, unseen: 0 }, TRASH: { total: 0, unseen: 0 } });
        setMessages(out.messages || []);
        setTotal(Number(out.total || 0));
      } catch (e: any) {
        setListError(e?.message || 'Erro ao conectar ao servidor de e-mail.');
      } finally {
        setLoadingList(false);
      }
    },
    [folder, page, searchQuery, activeAccountId, profile]
  );

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  async function openMessage(m: MailSummary) {
    setSelectedUid(m.uid);
    setLoadingDetail(true);
    setDetail(null);
    try {
      const qs = new URLSearchParams({ action: 'read', folder, uid: String(m.uid) });
      if (activeAccountId) qs.set('account', activeAccountId);
      const r = await fetch(`/api/vps2/mailbox?${qs.toString()}`, {
        headers: { 'x-vps-profile': profile },
        cache: 'no-store',
      });
      const out = (await r.json().catch(() => ({}))) as any;
      if (!r.ok) throw new Error(out.error || 'Não foi possível abrir este e-mail.');
      setDetail(out.message);
      if (!m.seen) {
        setMessages((prev) => prev.map((x) => (x.uid === m.uid ? { ...x, seen: true } : x)));
        setCounts((prev) => ({
          ...prev,
          [folder]: { ...prev[folder], unseen: Math.max(0, (prev[folder]?.unseen || 0) - 1) },
        }));
      }
    } catch (e: any) {
      onToast(e?.message || 'Erro ao abrir mensagem.');
    } finally {
      setLoadingDetail(false);
    }
  }

  async function markUnread(uid: number) {
    try {
      const r = await fetch('/api/vps2/mailbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-vps-profile': profile },
        body: JSON.stringify({ action: 'flag', folder, uid, seen: false, account: activeAccountId }),
      });
      const out = (await r.json().catch(() => ({}))) as any;
      if (!r.ok) throw new Error(out.error || 'Falha ao atualizar status.');
      setMessages((prev) => prev.map((x) => (x.uid === uid ? { ...x, seen: false } : x)));
      setCounts((prev) => ({ ...prev, [folder]: { ...prev[folder], unseen: (prev[folder]?.unseen || 0) + 1 } }));
      onToast('Marcado como não lido.');
    } catch (e: any) {
      onToast(e?.message || 'Erro ao marcar como não lido.');
    }
  }

  async function removeMessage(uid: number) {
    try {
      const r = await fetch('/api/vps2/mailbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-vps-profile': profile },
        body: JSON.stringify({ action: 'delete', folder, uid, account: activeAccountId }),
      });
      const out = (await r.json().catch(() => ({}))) as any;
      if (!r.ok) throw new Error(out.error || 'Falha ao excluir mensagem.');
      setMessages((prev) => prev.filter((x) => x.uid !== uid));
      if (selectedUid === uid) {
        setSelectedUid(null);
        setDetail(null);
      }
      onToast(folder === 'TRASH' ? 'E-mail excluído permanentemente.' : 'E-mail movido para a lixeira.');
      fetchList();
    } catch (e: any) {
      onToast(e?.message || 'Erro ao excluir mensagem.');
    }
  }

  function startNewCompose() {
    setComposeTo('');
    setComposeCc('');
    setComposeSubject('');
    setComposeText('\n\n--\nEquipe Projeto Viva para Servir\nCanapi · Alagoas\nhttps://vivaparaservir.com');
    setComposeInReplyTo('');
    setComposeFiles([]);
    setComposeError('');
    setComposeOpen(true);
  }

  function startReply(d: MailDetail) {
    const replyTarget = d.replyTo?.[0]?.address || d.from?.[0]?.address || '';
    const subj = /^re:/i.test(d.subject) ? d.subject : `Re: ${d.subject}`;
    const quoted = d.text
      ? `\n\n--- Em ${fmtDateLong(d.date)}, ${fmtAddr(d.from)} escreveu: ---\n${d.text.slice(0, 2000)}`
      : '';
    setComposeTo(replyTarget);
    setComposeCc('');
    setComposeSubject(subj);
    setComposeText(`\n\n--\nEquipe Projeto Viva para Servir${quoted}`);
    setComposeInReplyTo(d.messageId || '');
    setComposeFiles([]);
    setComposeError('');
    setComposeOpen(true);
  }

  async function handleSendEmail(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setComposeError('');
    setSending(true);
    try {
      const fd = new FormData();
      fd.set('to', composeTo.trim());
      if (composeCc.trim()) fd.set('cc', composeCc.trim());
      fd.set('subject', composeSubject.trim());
      fd.set('text', composeText);
      if (composeInReplyTo) {
        fd.set('inReplyTo', composeInReplyTo);
        fd.set('references', composeInReplyTo);
      }
      if (activeAccountId) fd.set('account', activeAccountId);
      for (const f of composeFiles) fd.append('attachments', f, f.name);

      const r = await fetch('/api/vps2/mailbox', {
        method: 'POST',
        headers: { 'x-vps-profile': profile },
        body: fd,
      });
      const out = (await r.json().catch(() => ({}))) as any;
      if (!r.ok) throw new Error(out.error || 'Não foi possível enviar o e-mail.');
      onToast(`E-mail enviado para ${composeTo.trim()}!`);
      setComposeOpen(false);
      if (folder === 'SENT') fetchList();
    } catch (err: any) {
      setComposeError(err?.message || 'Erro ao enviar e-mail.');
    } finally {
      setSending(false);
    }
  }

  async function downloadAttachment(attIdx: number, filename: string) {
    if (!detail) return;
    try {
      const qs = new URLSearchParams({
        action: 'attachment',
        folder: detail.folder,
        uid: String(detail.uid),
        idx: String(attIdx),
      });
      if (activeAccountId) qs.set('account', activeAccountId);
      const r = await fetch(`/api/vps2/mailbox?${qs.toString()}`, {
        headers: { 'x-vps-profile': profile },
      });
      if (!r.ok) throw new Error('Não foi possível baixar este anexo.');
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (e: any) {
      onToast(e?.message || 'Erro ao baixar anexo.');
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (savingCfg) return;
    setSavingCfg(true);
    setCfgError('');
    try {
      const r = await fetch('/api/vps2/mailbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-vps-profile': profile },
        body: JSON.stringify({
          action: 'saveConfig',
          email: cfgEmail.trim(),
          pass: cfgPass,
          imapHost: cfgImapHost.trim() || 'imap.titan.email',
          imapPort: 993,
          smtpHost: cfgSmtpHost.trim() || 'smtp.titan.email',
          smtpPort: 465,
        }),
      });
      const out = (await r.json().catch(() => ({}))) as any;
      if (!r.ok) throw new Error(out.error || 'Não foi possível conectar ao Titan Email.');
      setCfgPass('');
      setShowCfgPanel(false);
      onToast(`E-mail ${out.email} conectado! Caixa de entrada e envio das Cartas VPS ativados.`);
      await onConfigChanged?.();
      await fetchList({ page: 1 });
    } catch (err: any) {
      setCfgError(err?.message || 'Erro ao testar conexão com o Titan Email.');
    } finally {
      setSavingCfg(false);
    }
  }

  async function handleDisconnect() {
    if (!confirm('Desconectar a conta de e-mail salva?')) return;
    try {
      const r = await fetch('/api/vps2/mailbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-vps-profile': profile },
        body: JSON.stringify({ action: 'disconnect' }),
      });
      if (!r.ok) throw new Error('Falha ao desconectar.');
      setConfigured(false);
      setShowCfgPanel(false);
      setMessages([]);
      setDetail(null);
      setSelectedUid(null);
      await onConfigChanged?.();
      onToast('Conta de e-mail desconectada.');
    } catch (err: any) {
      onToast(err?.message || 'Erro ao desconectar.');
    }
  }

  if (configured === false || showCfgPanel) {
    return (
      <section className="card mailbox-setup-card">
        <div className="section-head">
          <div>
            <h2>{configured ? 'Configuração da conta de e-mail' : 'Conectar Titan Email no aplicativo'}</h2>
            <p>
              Conecte <strong>contato@vivaparaservir.com</strong> uma única vez: ativa a <strong>Caixa de Entrada / Enviados</strong> aqui e também o envio automático das <strong>Cartas VPS</strong> (salvando tudo em Enviados).
            </p>
          </div>
          {configured && (
            <button type="button" className="button" onClick={() => setShowCfgPanel(false)}>
              Voltar para a caixa
            </button>
          )}
        </div>

        <div className="notice" style={{ marginBottom: 16 }}>
          <ShieldCheck size={19} />
          <span>
            A senha é testada ao vivo no servidor (IMAP + SMTP do Titan) e salva criptografada (AES-256) no banco do projeto — nunca fica visível no navegador.
            Antes de conectar, confira no{' '}
            <a href="https://app.titan.email" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline', fontWeight: 700 }}>
              Titan Webmail
            </a>{' '}
            se <em>Configurações → Acesso por aplicativos de terceiros (IMAP/POP)</em> está ativado.
          </span>
        </div>

        <form onSubmit={handleSaveConfig} className="form-grid" style={{ maxWidth: 640 }}>
          <label className="field wide">
            <span>E-mail institucional (Titan) *</span>
            <input
              type="email"
              required
              value={cfgEmail}
              onChange={(e) => setCfgEmail(e.target.value)}
              placeholder="contato@vivaparaservir.com"
            />
          </label>
          <label className="field wide">
            <span>Senha da conta de e-mail *</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={cfgPass}
              onChange={(e) => setCfgPass(e.target.value)}
              placeholder="Digite a senha do e-mail contato@vivaparaservir.com"
            />
          </label>
          <details className="wide" style={{ fontSize: 13 }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600, color: 'var(--muted)' }}>
              Servidores Titan (já preenchidos automaticamente)
            </summary>
            <div className="form-grid" style={{ marginTop: 10 }}>
              <label className="field">
                <span>Servidor IMAP (porta 993 SSL)</span>
                <input type="text" value={cfgImapHost} onChange={(e) => setCfgImapHost(e.target.value)} />
              </label>
              <label className="field">
                <span>Servidor SMTP (porta 465 SSL)</span>
                <input type="text" value={cfgSmtpHost} onChange={(e) => setCfgSmtpHost(e.target.value)} />
              </label>
            </div>
          </details>

          {cfgError && (
            <div role="alert" className="notice error wide">
              {cfgError}
            </div>
          )}

          <div className="modal-actions wide" style={{ justifyContent: 'flex-start' }}>
            <button type="submit" className="button primary" disabled={savingCfg}>
              {savingCfg ? <Loader2 size={16} className="spin" /> : <ShieldCheck size={16} />}
              {savingCfg ? 'Testando IMAP e SMTP no Titan…' : 'Testar e conectar Titan Email'}
            </button>
            <a className="button" href="https://app.titan.email" target="_blank" rel="noopener noreferrer">
              <ExternalLink size={15} /> Abrir Titan Webmail
            </a>
            {configured && (
              <button type="button" className="button danger" onClick={handleDisconnect}>
                Desconectar conta
              </button>
            )}
          </div>
        </form>
      </section>
    );
  }

  const totalPages = Math.max(1, Math.ceil(total / 25));

  return (
    <section className="card mailbox-card">
      {/* Top toolbar */}
      <div className="mailbox-topbar">
        <div className="mailbox-account-row">
          <span className="badge purple">
            <Mail size={14} style={{ marginRight: 5 }} />
            {activeAccount?.email || defaultEmail}
          </span>
          {accounts.length > 1 && (
            <select
              aria-label="Escolher caixa de e-mail"
              value={activeAccountId}
              onChange={(e) => {
                setActiveAccountId(e.target.value);
                setSelectedUid(null);
                setDetail(null);
                setPage(1);
              }}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="mailbox-top-actions">
          <button type="button" className="button" onClick={() => setShowCfgPanel(true)}>
            Configurar conta
          </button>
          <button type="button" className="button" disabled={loadingList} onClick={() => fetchList()}>
            <RefreshCw size={15} className={loadingList ? 'spin' : ''} /> Atualizar
          </button>
          <button type="button" className="button primary" onClick={startNewCompose}>
            <PenSquare size={16} /> Escrever e-mail
          </button>
        </div>
      </div>

      {/* Folder tabs + search */}
      <div className="mailbox-controls">
        <div className="mailbox-folders" role="tablist" aria-label="Pastas de e-mail">
          {(
            [
              { key: 'INBOX', label: 'Entrada', icon: Inbox, count: counts.INBOX?.unseen || 0 },
              { key: 'SENT', label: 'Enviados', icon: Send, count: 0 },
              { key: 'TRASH', label: 'Lixeira', icon: Trash2, count: 0 },
            ] as const
          ).map((f) => {
            const Icon = f.icon;
            return (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={folder === f.key}
                className={'mailbox-folder-btn' + (folder === f.key ? ' active' : '')}
                onClick={() => {
                  setFolder(f.key);
                  setPage(1);
                  setSelectedUid(null);
                  setDetail(null);
                }}
              >
                <Icon size={15} />
                <span>{f.label}</span>
                {f.count > 0 && <b>{f.count}</b>}
              </button>
            );
          })}
        </div>

        <form
          className="mailbox-search"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearchQuery(searchInput.trim());
          }}
        >
          <label className="search" style={{ flex: 1 }}>
            <Search size={16} />
            <input
              placeholder="Buscar por remetente, assunto ou texto"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </label>
          {searchQuery && (
            <button
              type="button"
              className="button"
              onClick={() => {
                setSearchInput('');
                setSearchQuery('');
                setPage(1);
              }}
            >
              Limpar
            </button>
          )}
          <button type="submit" className="button">
            Buscar
          </button>
        </form>
      </div>

      {listError && (
        <div role="alert" className="notice error" style={{ marginBottom: 14 }}>
          {listError}
        </div>
      )}

      {/* Split view: message list + message reader */}
      <div className={'mailbox-split' + (selectedUid ? ' has-selection' : '')}>
        <div className="mailbox-list-pane">
          {loadingList && !messages.length ? (
            <div className="mailbox-empty">
              <Loader2 size={26} className="spin" />
              <p>Carregando mensagens…</p>
            </div>
          ) : !messages.length ? (
            <div className="mailbox-empty">
              <Inbox size={28} />
              <p>{searchQuery ? 'Nenhum e-mail encontrado nesta busca.' : 'Nenhuma mensagem nesta pasta.'}</p>
            </div>
          ) : (
            <>
              <div className="mailbox-rows">
                {messages.map((m) => {
                  const active = selectedUid === m.uid;
                  const counterparty = folder === 'SENT' ? fmtAddr(m.to, 'Sem destinatário') : fmtAddr(m.from);
                  return (
                    <button
                      key={m.uid}
                      type="button"
                      className={'mailbox-row' + (active ? ' active' : '') + (!m.seen ? ' unread' : '')}
                      onClick={() => openMessage(m)}
                    >
                      <div className="mailbox-row-top">
                        <strong className="mailbox-sender">
                          {!m.seen && <i className="unread-dot" aria-label="Não lido" />}
                          {counterparty}
                        </strong>
                        <small className="mailbox-date">{fmtDateShort(m.date)}</small>
                      </div>
                      <div className="mailbox-row-subject">
                        <span>{m.subject}</span>
                        {m.hasAttachments && <Paperclip size={13} />}
                      </div>
                    </button>
                  );
                })}
              </div>

              {totalPages > 1 && (
                <div className="mailbox-pager">
                  <button type="button" className="button" disabled={page <= 1 || loadingList} onClick={() => setPage((p) => p - 1)}>
                    Anterior
                  </button>
                  <small className="muted">
                    Página {page} de {totalPages}
                  </small>
                  <button
                    type="button"
                    className="button"
                    disabled={page >= totalPages || loadingList}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Próxima
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="mailbox-reader-pane">
          {!selectedUid ? (
            <div className="mailbox-empty">
              <MailOpen size={30} />
              <p>Selecione um e-mail na lista para ler, baixar anexos ou responder.</p>
            </div>
          ) : loadingDetail ? (
            <div className="mailbox-empty">
              <Loader2 size={26} className="spin" />
              <p>Abrindo mensagem…</p>
            </div>
          ) : !detail ? (
            <div className="mailbox-empty">
              <p>Não foi possível carregar o conteúdo desta mensagem.</p>
            </div>
          ) : (
            <article className="mailbox-reader">
              <div className="mailbox-reader-toolbar">
                <button
                  type="button"
                  className="button mailbox-back-btn"
                  onClick={() => {
                    setSelectedUid(null);
                    setDetail(null);
                  }}
                >
                  <ArrowLeft size={16} /> Voltar
                </button>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginLeft: 'auto' }}>
                  <button type="button" className="button primary" onClick={() => startReply(detail)}>
                    <Reply size={15} /> Responder
                  </button>
                  <button type="button" className="button" onClick={() => markUnread(detail.uid)}>
                    <Mail size={15} /> Não lido
                  </button>
                  <button type="button" className="button danger" onClick={() => removeMessage(detail.uid)}>
                    <Trash2 size={15} /> {folder === 'TRASH' ? 'Excluir definitivo' : 'Lixeira'}
                  </button>
                </div>
              </div>

              <header className="mailbox-reader-head">
                <h3>{detail.subject}</h3>
                <div className="mailbox-meta">
                  <div>
                    <strong>De:</strong> {fmtFullAddr(detail.from)}
                  </div>
                  <div>
                    <strong>Para:</strong> {fmtFullAddr(detail.to)}
                  </div>
                  {detail.cc?.length > 0 && (
                    <div>
                      <strong>Cc:</strong> {fmtFullAddr(detail.cc)}
                    </div>
                  )}
                  <div>
                    <strong>Data:</strong> {fmtDateLong(detail.date)}
                  </div>
                </div>
              </header>

              {detail.attachments?.length > 0 && (
                <div className="mailbox-attachments">
                  <small>Anexos ({detail.attachments.length}):</small>
                  <div className="mailbox-att-list">
                    {detail.attachments.map((att) => (
                      <button
                        key={att.index}
                        type="button"
                        className="button"
                        onClick={() => downloadAttachment(att.index, att.filename)}
                      >
                        <Paperclip size={14} /> {att.filename} <small>({fmtBytes(att.size)})</small>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="mailbox-body">
                {detail.html ? (
                  <div className="mailbox-html" dangerouslySetInnerHTML={{ __html: detail.html }} />
                ) : (
                  <pre className="mailbox-plain">{detail.text || '(Mensagem sem conteúdo de texto)'}</pre>
                )}
              </div>
            </article>
          )}
        </div>
      </div>

      {/* Compose / Reply Modal */}
      {composeOpen && (
        <div className="scrim photo-capture-scrim" onClick={() => !sending && setComposeOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Escrever e-mail"
            className="dialog"
            style={{ maxWidth: 640 }}
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <div>
                <small>E-MAIL · {activeAccount?.email || defaultEmail}</small>
                <h2>{composeInReplyTo ? 'Responder e-mail' : 'Novo e-mail'}</h2>
              </div>
              <button type="button" className="icon-btn" aria-label="Fechar" onClick={() => !sending && setComposeOpen(false)}>
                <X size={20} />
              </button>
            </header>

            <form onSubmit={handleSendEmail} className="form-grid">
              <label className="field wide">
                <span>Para *</span>
                <input
                  type="text"
                  required
                  placeholder="nome@exemplo.com"
                  value={composeTo}
                  onChange={(e) => setComposeTo(e.target.value)}
                />
              </label>
              <label className="field wide">
                <span>Cc (opcional)</span>
                <input
                  type="text"
                  placeholder="outro@exemplo.com"
                  value={composeCc}
                  onChange={(e) => setComposeCc(e.target.value)}
                />
              </label>
              <label className="field wide">
                <span>Assunto *</span>
                <input
                  type="text"
                  required
                  placeholder="Assunto da mensagem"
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                />
              </label>
              <label className="field wide">
                <span>Mensagem *</span>
                <textarea
                  rows={10}
                  required
                  value={composeText}
                  onChange={(e) => setComposeText(e.target.value)}
                  placeholder="Escreva sua mensagem aqui…"
                />
              </label>
              <div className="field wide">
                <span>Anexos (opcional · até 10 MB no total)</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <label className="button" style={{ cursor: 'pointer' }}>
                    <Paperclip size={15} /> Adicionar arquivo(s)
                    <input
                      type="file"
                      multiple
                      className="file-input"
                      onChange={(e) => {
                        const list = Array.from(e.target.files || []);
                        if (list.length) setComposeFiles((prev) => [...prev, ...list]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {composeFiles.map((f, idx) => (
                    <span key={`${f.name}-${idx}`} className="badge gray" style={{ gap: 6 }}>
                      {f.name} ({fmtBytes(f.size)})
                      <button
                        type="button"
                        className="text-button"
                        style={{ padding: 0, lineHeight: 1 }}
                        aria-label={`Remover ${f.name}`}
                        onClick={() => setComposeFiles((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              {composeError && (
                <div role="alert" className="notice error wide">
                  {composeError}
                </div>
              )}

              <div className="modal-actions wide">
                <button type="button" className="button" disabled={sending} onClick={() => setComposeOpen(false)}>
                  Cancelar
                </button>
                <button type="submit" className="button primary" disabled={sending}>
                  {sending ? <Loader2 size={16} className="spin" /> : <Send size={16} />}
                  {sending ? 'Enviando…' : 'Enviar e-mail'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
