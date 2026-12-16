'use client';
import { useState } from 'react';
import { Check, Copy, Mail, MessageCircle, Send, X } from 'lucide-react';

type Row = Record<string, any>;

const PROJECT_WHATSAPP = '(82) 98786-4817';
const PROJECT_SITE = 'https://vivaparaservir.com/';

function firstName(full: string): string {
  const clean = String(full || '').trim();
  return clean ? clean.split(/\s+/)[0] : 'Padrinho(a)';
}

function normalizeWhatsAppDigits(rawPhone: string): string {
  if (!rawPhone) return '';
  const first = String(rawPhone).split(/[\/;,|]/)[0] || '';
  let digits = first.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10 || digits.length === 11) digits = '55' + digits;
  return digits.length >= 12 ? digits : '';
}

export function buildChristmasServiceInvite(sponsor: Row, linkedPeople: Row[], senderName: string) {
  const spName = firstName(sponsor?.name || '');
  const sender = firstName(senderName || 'Daniel');
  const childNames = linkedPeople.map((p) => String(p?.name || '').trim()).filter(Boolean);
  const childMention =
    childNames.length === 1
      ? `em nome de *${childNames[0]}* e de toda a equipe`
      : childNames.length > 1
        ? `em nome de *${childNames.join(' e ')}* e de toda a equipe`
        : 'em nome de toda a equipe';

  const subject = 'Convite Especial: Culto de Natal · Projeto Viva para Servir (20/12 às 19h)';
  const text =
    `Olá, ${spName}! Tudo bem?\n` +
    `Aqui é ${sender}, do *Projeto Viva para Servir*.\n\n` +
    `Passando ${childMention} para fazer um convite muito especial para você: nosso *Culto de Natal*, que vai acontecer no dia *20 de dezembro, às 19h*! 🎄✨\n\n` +
    `Será uma noite de gratidão, celebração e muita alegria com as crianças, famílias e amigos que fazem parte dessa história — sua presença vai tornar esse momento ainda mais especial.\n\n` +
    `Aproveitamos para avisar que, para facilitar nossa comunicação e deixar você ainda mais à vontade para conversar conosco, tirar dúvidas e acompanhar tudo de perto, passaremos a entrar em contato tanto por *e-mail* quanto por *WhatsApp*.\n\n` +
    `Se precisar de qualquer informação, estamos por aqui no WhatsApp ${PROJECT_WHATSAPP}.\n` +
    `Site do projeto: ${PROJECT_SITE}\n\n` +
    `Com carinho e gratidão,\n` +
    `Equipe Projeto Viva para Servir`;

  return { subject, text };
}

export default function SponsorInviteModal({
  sponsor,
  linkedPeople,
  senderName,
  emailConfigured,
  onSendEmail,
  onClose,
}: {
  sponsor: Row;
  linkedPeople: Row[];
  senderName: string;
  emailConfigured?: boolean;
  onSendEmail: (payload: { sponsorId: string; toEmail: string; subject: string; text: string }) => Promise<any>;
  onClose: () => void;
}) {
  const initial = buildChristmasServiceInvite(sponsor, linkedPeople, senderName);
  const [subject, setSubject] = useState(initial.subject);
  const [text, setText] = useState(initial.text);
  const [toEmail, setToEmail] = useState(String(sponsor?.email || ''));
  const [phoneInput, setPhoneInput] = useState(String(sponsor?.phone || ''));
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  const phoneDigits = normalizeWhatsAppDigits(phoneInput);
  const plainForEmail = text.replace(/\*/g, '');
  const mailtoHref = toEmail
    ? `mailto:${encodeURIComponent(toEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plainForEmail)}`
    : '';

  async function handleSendEmail() {
    if (!toEmail.trim()) {
      setFeedback({ kind: 'err', msg: 'Informe o e-mail do padrinho antes de enviar.' });
      return;
    }
    setSending(true);
    setFeedback(null);
    try {
      const res = await onSendEmail({
        sponsorId: sponsor.id,
        toEmail: toEmail.trim(),
        subject: subject.trim() || initial.subject,
        text: plainForEmail,
      });
      if (res?.ok) {
        setFeedback({
          kind: 'ok',
          msg: `Convite enviado por e-mail para ${toEmail.trim()}!` + (res.savedToSent ? ' (salvo em Enviados)' : ''),
        });
      }
    } catch (e: any) {
      setFeedback({ kind: 'err', msg: e?.message || 'Não foi possível enviar o e-mail agora.' });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="scrim" onClick={() => !sending && onClose()}>
      <section
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Convite do Culto de Natal para Padrinho"
        style={{ maxWidth: 640 }}
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <small>PADRINHOS · CULTO DE NATAL (20/12 ÀS 19H)</small>
            <h2>{sponsor.name}</h2>
          </div>
          <button className="icon-btn" aria-label="Fechar" onClick={() => !sending && onClose()}>
            <X size={20} />
          </button>
        </header>

        {linkedPeople.length > 0 && (
          <p className="muted" style={{ marginBottom: 10 }}>
            Apadrinhado(a): <strong>{linkedPeople.map((p) => p.name).join(', ')}</strong>
          </p>
        )}

        <div className="form-grid" style={{ marginBottom: 10 }}>
          <label className="field">
            <span>E-mail do padrinho</span>
            <input
              type="email"
              value={toEmail}
              onChange={(e) => setToEmail(e.target.value)}
              placeholder="email@exemplo.com"
            />
          </label>
          <label className="field">
            <span>WhatsApp do padrinho</span>
            <input
              type="text"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="(82) 99999-9999"
            />
          </label>
          <label className="field wide">
            <span>Assunto (para o e-mail)</span>
            <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </label>
          <label className="field wide">
            <span>Mensagem do convite (você pode ajustar antes de enviar)</span>
            <textarea
              rows={10}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setCopied(false);
              }}
            />
          </label>
        </div>

        {feedback && (
          <p
            className={'notice' + (feedback.kind === 'err' ? ' error' : '')}
            style={{ marginBottom: 12 }}
          >
            {feedback.msg}
          </p>
        )}

        <div className="modal-actions" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copiado!' : 'Copiar texto'}
          </button>

          {phoneDigits ? (
            <a
              className="button primary"
              style={{ background: '#15803d', borderColor: '#15803d' }}
              href={`https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={16} /> Enviar no WhatsApp
            </a>
          ) : (
            <span className="badge amber">Informe o WhatsApp acima para abrir direto</span>
          )}

          {emailConfigured !== false ? (
            <button
              type="button"
              className="button primary"
              disabled={sending || !toEmail.trim()}
              onClick={handleSendEmail}
            >
              <Send size={16} /> {sending ? 'Enviando e-mail…' : 'Enviar por E-mail'}
            </button>
          ) : null}

          {mailtoHref && (
            <a className="button" href={mailtoHref}>
              <Mail size={16} /> Abrir no app de E-mail
            </a>
          )}
        </div>
      </section>
    </div>
  );
}
