'use client';
import { useEffect, useMemo, useState } from 'react';
import { Check, Download, FileText, Image as ImageIcon, Mail, Save, Send, Upload, X } from 'lucide-react';
import { buildVpsLetterPdfBytes } from './letter-download';
import { download } from './spreadsheets';
import { buildVpsLetterEmail } from '../server/vps-email-templates';

type Row = Record<string, any>;

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export default function VpsLetterEmailModal({
  letter,
  person,
  sponsors,
  files,
  emailStatus,
  profile,
  busy,
  onUploadFile,
  onSaveDraft,
  onSend,
  onClose,
}: {
  letter: Row;
  person: Row;
  sponsors: Row[];
  files: Row[];
  emailStatus?: { configured?: boolean; provider?: string; from?: string };
  profile: string;
  busy: boolean;
  onUploadFile: (file: File, letterId: string) => Promise<void>;
  onSaveDraft: (patch: Row) => Promise<any>;
  onSend: (payload: Row) => Promise<any>;
  onClose: () => void;
}) {
  const linkedSponsor = useMemo(
    () =>
      sponsors.find((sp) => sp.id === letter.sponsorId) ||
      sponsors.find((sp) => (sp.personIds || []).includes(person.id)) ||
      null,
    [sponsors, letter.sponsorId, person.id]
  );

  const attachedFiles = useMemo(
    () => files.filter((f) => f.kind === 'letters' && f.record_id === letter.id),
    [files, letter.id]
  );

  const [mode, setMode] = useState<'text_pdf' | 'file_attach'>(
    attachedFiles.length > 0 && !String(letter.body || '').trim() ? 'file_attach' : 'text_pdf'
  );
  const [selectedSponsorId, setSelectedSponsorId] = useState(linkedSponsor?.id || '');
  const [toEmail, setToEmail] = useState(linkedSponsor?.email || letter.sentTo || '');
  const [sponsorName, setSponsorName] = useState(linkedSponsor?.name || '');
  const [bodyText, setBodyText] = useState(String(letter.body || ''));
  const [verseText, setVerseText] = useState(String(letter.verse || ''));
  const [selectedFileId, setSelectedFileId] = useState(attachedFiles[0]?.id || '');
  const [customNote, setCustomNote] = useState('');
  const [sending, setSending] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!selectedFileId && attachedFiles.length > 0) {
      setSelectedFileId(attachedFiles[0].id);
    }
  }, [attachedFiles, selectedFileId]);

  const activeSponsor = useMemo(() => {
    const found = sponsors.find((sp) => sp.id === selectedSponsorId);
    return found || (sponsorName ? { name: sponsorName, email: toEmail } : linkedSponsor);
  }, [sponsors, selectedSponsorId, sponsorName, toEmail, linkedSponsor]);

  const selectedFile = attachedFiles.find((f) => f.id === selectedFileId) || null;
  const attachmentKind: 'pdf' | 'image' =
    mode === 'file_attach' && selectedFile && /^image\//i.test(selectedFile.mime || '') ? 'image' : 'pdf';

  const previewEmail = useMemo(
    () =>
      buildVpsLetterEmail({
        letterType: letter.type || 'Carta de Relacionamento',
        letterCode: letter.letterCode || letter.id,
        participantName: person.name || 'Participante',
        participantCode: person.codeVps || person.codeBr || '',
        sponsorName: sponsorName || activeSponsor?.name || 'Padrinho / Madrinha',
        attachmentKind,
        customNote,
      }),
    [letter.type, letter.letterCode, letter.id, person.name, person.codeVps, person.codeBr, sponsorName, activeSponsor?.name, attachmentKind, customNote]
  );

  const [subject, setSubject] = useState(previewEmail.subject);
  const [emailText, setEmailText] = useState(previewEmail.text);
  const [editedManually, setEditedManually] = useState(false);

  useEffect(() => {
    if (!editedManually) {
      setSubject(previewEmail.subject);
      setEmailText(previewEmail.text);
    }
  }, [previewEmail.subject, previewEmail.text, editedManually]);

  function onSelectSponsor(id: string) {
    setSelectedSponsorId(id);
    const sp = sponsors.find((x) => x.id === id);
    if (sp) {
      setSponsorName(sp.name || '');
      setToEmail(sp.email || '');
      setEditedManually(false);
    }
  }

  async function handlePreviewPdf(blank = false) {
    setLocalError('');
    try {
      const { bytes, filename } = await buildVpsLetterPdfBytes(
        { ...letter, body: bodyText, verse: verseText },
        person,
        activeSponsor,
        { blank, bodyOverride: bodyText, verse: verseText }
      );
      download(bytes, filename, 'application/pdf');
    } catch (e: any) {
      setLocalError(e?.message || 'Não foi possível gerar o PDF.');
    }
  }

  async function handleQuickUpload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setLocalError('');
    try {
      await onUploadFile(file, letter.id);
      setMode('file_attach');
    } catch (e: any) {
      setLocalError(e?.message || 'Erro ao anexar arquivo.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveDraft() {
    setLocalError('');
    setSavingDraft(true);
    try {
      await onSaveDraft({
        ...letter,
        body: bodyText,
        verse: verseText,
        sponsorId: selectedSponsorId || letter.sponsorId || '',
      });
    } catch (e: any) {
      setLocalError(e?.message || 'Não foi possível salvar o texto da carta.');
    } finally {
      setSavingDraft(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError('');
    const cleanEmail = toEmail.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Informe um e-mail válido do padrinho ou madrinha.');
      return;
    }

    setSending(true);
    try {
      const payload: Row = {
        action: 'sendVpsLetterEmail',
        id: letter.id,
        toEmail: cleanEmail,
        sponsorId: selectedSponsorId || undefined,
        sponsorName: sponsorName.trim() || activeSponsor?.name || '',
        subject: subject.trim() || previewEmail.subject,
        emailText: emailText.trim() || previewEmail.text,
        customNote: customNote.trim(),
        mode,
      };

      if (mode === 'text_pdf') {
        if (!bodyText.trim()) {
          setLocalError('Digite ou cole o texto da carta do participante para gerar o PDF, ou mude para "Enviar foto / PDF anexado".');
          setSending(false);
          return;
        }
        const { bytes, filename } = await buildVpsLetterPdfBytes(
          { ...letter, body: bodyText, verse: verseText },
          person,
          activeSponsor,
          { blank: false, bodyOverride: bodyText, verse: verseText }
        );
        payload.body = bodyText;
        payload.verse = verseText;
        payload.generatedPdfBase64 = bytesToBase64(bytes);
        payload.generatedFilename = filename;
      } else {
        if (!selectedFileId) {
          setLocalError('Anexe ou selecione a foto (JPEG/PNG) ou o PDF da carta escrita à mão antes de enviar.');
          setSending(false);
          return;
        }
        payload.fileId = selectedFileId;
      }

      const res = await onSend(payload);
      if (res?.ok) {
        onClose();
      }
    } catch (e: any) {
      setLocalError(e?.message || 'Não foi possível enviar o e-mail.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="scrim photo-capture-scrim" onClick={() => !sending && onClose()}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Enviar carta VPS por e-mail"
        className="dialog"
        style={{ maxWidth: 680 }}
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <small>CORRESPONDÊNCIA VPS · ENVIO POR E-MAIL</small>
            <h2>
              {person.name} · {letter.letterCode}
            </h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Fechar" onClick={() => !sending && onClose()}>
            <X size={20} />
          </button>
        </header>

        {!emailStatus?.configured && (
          <div className="notice" style={{ marginBottom: 12 }}>
            <Mail size={18} />
            <span>
              <strong>Envio externo aguardando credencial:</strong> configure <code>SMTP_USER</code> e <code>SMTP_PASS</code> (ou{' '}
              <code>RESEND_API_KEY</code>) na Vercel para disparar o e-mail real. Você já pode testar o PDF e conferir o corpo completo abaixo.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="tabs" style={{ marginBottom: 14 }}>
            <button type="button" className={mode === 'text_pdf' ? 'active' : ''} onClick={() => setMode('text_pdf')}>
              <FileText size={15} /> Texto → PDF roxo VPS
            </button>
            <button type="button" className={mode === 'file_attach' ? 'active' : ''} onClick={() => setMode('file_attach')}>
              <ImageIcon size={15} /> Foto (JPEG/PNG) ou PDF manuscrito
            </button>
          </div>

          <div className="form-grid">
            <label className="field">
              <span>Padrinho / Madrinha vinculado</span>
              <select value={selectedSponsorId} onChange={(e) => onSelectSponsor(e.target.value)}>
                <option value="">Selecionar ou preencher manualmente</option>
                {sponsors.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.name} {sp.email ? `(${sp.email})` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>E-mail de destino *</span>
              <input
                type="email"
                required
                placeholder="padrinho@exemplo.com"
                value={toEmail}
                onChange={(e) => setToEmail(e.target.value)}
              />
            </label>
            <label className="field wide">
              <span>Nome do padrinho / madrinha na saudação</span>
              <input
                type="text"
                placeholder="Ex.: Marcelo Tenório Ramos"
                value={sponsorName}
                onChange={(e) => {
                  setSponsorName(e.target.value);
                  setEditedManually(false);
                }}
              />
            </label>

            {mode === 'text_pdf' ? (
              <>
                <label className="field wide">
                  <span>Texto da carta do participante (será inserido automaticamente no PDF roxo VPS)</span>
                  <textarea
                    rows={6}
                    placeholder="Cole ou digite aqui a carta escrita pelo participante..."
                    value={bodyText}
                    onChange={(e) => setBodyText(e.target.value)}
                  />
                </label>
                <label className="field wide">
                  <span>Versículo, pedido de oração ou recado especial (opcional — quadro inferior do PDF)</span>
                  <input
                    type="text"
                    placeholder='Ex.: "Tudo posso naquele que me fortalece." - Filipenses 4:13'
                    value={verseText}
                    onChange={(e) => setVerseText(e.target.value)}
                  />
                </label>
                <div className="field wide" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" className="button" onClick={() => handlePreviewPdf(false)}>
                    <Download size={15} /> Baixar prévia do PDF preenchido
                  </button>
                  <button type="button" className="button" onClick={() => handlePreviewPdf(true)}>
                    <FileText size={15} /> Baixar modelo em branco p/ imprimir
                  </button>
                </div>
              </>
            ) : (
              <div className="field wide">
                <span>Arquivo da carta manuscrita (JPEG, PNG ou PDF)</span>
                {attachedFiles.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                    {attachedFiles.map((f) => (
                      <label
                        key={f.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '8px 10px',
                          borderRadius: 10,
                          border: '1px solid var(--line)',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="radio"
                          name="vpsAttachFile"
                          checked={selectedFileId === f.id}
                          onChange={() => {
                            setSelectedFileId(f.id);
                            setEditedManually(false);
                          }}
                        />
                        <strong>{f.name}</strong>
                        <small className="muted">({Math.max(1, Math.ceil((f.size || 0) / 1024))} KB)</small>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="muted" style={{ marginBottom: 8 }}>
                    Nenhum arquivo anexado ainda nesta carta. Suba abaixo a foto (JPEG/PNG) ou o PDF escaneado.
                  </p>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <label className="button" style={{ cursor: uploading ? 'wait' : 'pointer' }}>
                    <Upload size={15} /> {uploading ? 'Enviando anexo…' : 'Anexar foto (JPEG/PNG) ou PDF'}
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,image/jpeg,image/png,application/pdf"
                      className="file-input"
                      disabled={uploading}
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        await handleQuickUpload(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button type="button" className="button" onClick={() => handlePreviewPdf(true)}>
                    <Download size={15} /> Baixar folha roxa p/ imprimir
                  </button>
                </div>
              </div>
            )}

            <label className="field wide">
              <span>Assunto do e-mail ({previewEmail.type})</span>
              <input
                type="text"
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setEditedManually(true);
                }}
              />
            </label>
            <label className="field wide">
              <span>Corpo do e-mail (inclui site oficial e PIX CNPJ 51.329.490/0001-05)</span>
              <textarea
                rows={9}
                value={emailText}
                onChange={(e) => {
                  setEmailText(e.target.value);
                  setEditedManually(true);
                }}
              />
            </label>
          </div>

          {localError && (
            <p className="notice error" role="alert" style={{ marginTop: 10 }}>
              {localError}
            </p>
          )}

          <div className="modal-actions" style={{ marginTop: 14 }}>
            <button type="button" className="button" disabled={sending || savingDraft || busy} onClick={onClose}>
              Cancelar
            </button>
            <button type="button" className="button" disabled={sending || savingDraft || busy} onClick={handleSaveDraft}>
              <Save size={16} /> {savingDraft ? 'Salvando texto…' : 'Salvar texto'}
            </button>
            <button type="submit" className="button primary" disabled={sending || savingDraft || busy || uploading}>
              {sending ? <Check size={16} /> : <Send size={16} />}
              {sending ? 'Enviando e-mail…' : 'Enviar carta por e-mail'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
