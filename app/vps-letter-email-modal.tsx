'use client';
import { useEffect, useMemo, useState } from 'react';
import { Check, Download, FileText, Image as ImageIcon, Mail, Paperclip, Save, Send, Trash2, Upload, X } from 'lucide-react';
import { buildVpsLetterPdfBytes, type VpsPdfPhotoAttachment } from './letter-download';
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

function isImageFileMeta(f: Row): boolean {
  return /^image\/(jpeg|jpg|png|webp)/i.test(String(f?.mime || '')) || /\.(jpe?g|png|webp)$/i.test(String(f?.name || ''));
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
  onDownloadFile,
  onOpenMailbox,
  onSaveDraft,
  onSend,
  onDelete,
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
  onDownloadFile?: (fileId: string) => Promise<void>;
  onOpenMailbox?: () => void;
  onSaveDraft: (patch: Row) => Promise<any>;
  onSend: (payload: Row) => Promise<any>;
  onDelete?: (letter: Row) => Promise<void>;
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
  const attachedPhotos = useMemo(() => attachedFiles.filter(isImageFileMeta), [attachedFiles]);

  const [mode, setMode] = useState<'text_pdf' | 'file_attach'>(
    attachedFiles.length > 0 && !String(letter.body || '').trim() && !attachedPhotos.length ? 'file_attach' : 'text_pdf'
  );
  const [selectedSponsorId, setSelectedSponsorId] = useState(linkedSponsor?.id || '');
  const [toEmail, setToEmail] = useState(linkedSponsor?.email || letter.sentTo || '');
  const [sponsorName, setSponsorName] = useState(linkedSponsor?.name || '');
  const [bodyText, setBodyText] = useState(String(letter.body || ''));
  const [verseText, setVerseText] = useState(String(letter.verse || ''));
  const [selectedFileId, setSelectedFileId] = useState(attachedFiles[0]?.id || '');
  const [includedPhotoIds, setIncludedPhotoIds] = useState<string[]>(() => attachedPhotos.map((f) => f.id));
  const [customNote, setCustomNote] = useState('');
  const [sending, setSending] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!selectedFileId && attachedFiles.length > 0) {
      setSelectedFileId(attachedFiles[0].id);
    }
  }, [attachedFiles, selectedFileId]);

  // Automatically include newly uploaded photos for the next PDF page
  useEffect(() => {
    setIncludedPhotoIds((prev) => {
      const existingIds = new Set(attachedPhotos.map((p) => p.id));
      const kept = prev.filter((id) => existingIds.has(id));
      const added = attachedPhotos.filter((p) => !prev.includes(p.id)).map((p) => p.id);
      return [...kept, ...added];
    });
  }, [attachedPhotos]);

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
        participantSex: person.sex || '',
        sponsorName: sponsorName || activeSponsor?.name || 'Padrinho / Madrinha',
        attachmentKind,
        customNote,
      }),
    [letter.type, letter.letterCode, letter.id, person.name, person.codeVps, person.codeBr, person.sex, sponsorName, activeSponsor?.name, attachmentKind, customNote]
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

  async function loadSelectedPhotoAttachments(): Promise<VpsPdfPhotoAttachment[]> {
    const picked = attachedPhotos.filter((f) => includedPhotoIds.includes(f.id));
    if (!picked.length) return [];
    const results: VpsPdfPhotoAttachment[] = [];
    for (const f of picked) {
      try {
        const r = await fetch(`/api/vps2/files?id=${encodeURIComponent(f.id)}`, {
          headers: { 'x-vps-profile': profile },
          cache: 'no-store',
        });
        if (!r.ok) continue;
        const buf = new Uint8Array(await r.arrayBuffer());
        results.push({ bytes: buf, mime: f.mime || 'image/jpeg', name: f.name });
      } catch {
        // Ignore single failed attachment fetch
      }
    }
    return results;
  }

  async function handlePreviewPdf(blank = false) {
    setLocalError('');
    setGeneratingPdf(true);
    try {
      const effectiveBlank = blank || (!bodyText.trim() && includedPhotoIds.length === 0);
      const photoAtts = effectiveBlank ? [] : await loadSelectedPhotoAttachments();
      const { bytes, filename } = await buildVpsLetterPdfBytes(
        { ...letter, body: bodyText, verse: verseText },
        person,
        activeSponsor,
        { blank: effectiveBlank, bodyOverride: bodyText, verse: verseText, attachments: photoAtts }
      );
      download(bytes, filename, 'application/pdf');
    } catch (e: any) {
      setLocalError(e?.message || 'Não foi possível gerar o PDF.');
    } finally {
      setGeneratingPdf(false);
    }
  }

  async function handleUploadForTextAttachments(fileList: FileList | null) {
    if (!fileList || !fileList.length) return;
    setUploading(true);
    setLocalError('');
    try {
      for (const file of Array.from(fileList)) {
        await onUploadFile(file, letter.id);
      }
    } catch (e: any) {
      setLocalError(e?.message || 'Erro ao anexar foto.');
    } finally {
      setUploading(false);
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
      setLocalError(e?.message || 'Não foi possível salvar os dados da carta.');
    } finally {
      setSavingDraft(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError('');
    const cleanEmail = toEmail.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Informe um e-mail válido do padrinho ou madrinha antes de enviar.');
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
          setLocalError('Digite ou cole o texto da carta do participante para gerar o PDF, ou mude para "Subir foto ou PDF da carta".');
          setSending(false);
          return;
        }
        const photoAtts = await loadSelectedPhotoAttachments();
        const { bytes, filename } = await buildVpsLetterPdfBytes(
          { ...letter, body: bodyText, verse: verseText },
          person,
          activeSponsor,
          { blank: false, bodyOverride: bodyText, verse: verseText, attachments: photoAtts }
        );
        payload.body = bodyText;
        payload.verse = verseText;
        payload.generatedPdfBase64 = bytesToBase64(bytes);
        payload.generatedFilename = filename;
      } else {
        if (!selectedFileId) {
          setLocalError('Anexe ou selecione a foto (JPEG/PNG) ou o PDF da carta antes de enviar.');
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
        aria-label="Organizar e enviar carta VPS"
        className="dialog"
        style={{ maxWidth: 700 }}
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <small>CARTA VPS · {letter.type || 'Correspondência'}</small>
            <h2>
              {person.name} · {letter.letterCode}
            </h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Fechar" onClick={() => !sending && onClose()}>
            <X size={20} />
          </button>
        </header>

        <form onSubmit={handleSubmit}>
          {/* STEP 1: Letter Content (Text + Attached Photos -> Purple VPS PDF OR Handwritten Scan) */}
          <div className="tabs" style={{ marginBottom: 14 }}>
            <button type="button" className={mode === 'text_pdf' ? 'active' : ''} onClick={() => setMode('text_pdf')}>
              <FileText size={15} /> Digitar texto (gera PDF da carta)
            </button>
            <button type="button" className={mode === 'file_attach' ? 'active' : ''} onClick={() => setMode('file_attach')}>
              <ImageIcon size={15} /> Subir carta manuscrita ({attachedFiles.length})
            </button>
          </div>

          <div className="form-grid">
            {mode === 'text_pdf' ? (
              <>
                <label className="field wide">
                  <span>Texto da carta do participante (inserido automaticamente no PDF da carta)</span>
                  <textarea
                    rows={7}
                    placeholder="Digite ou cole aqui a carta do participante... Se preferir preencher depois, basta fechar — a carta já está salva em Correspondências."
                    value={bodyText}
                    onChange={(e) => setBodyText(e.target.value)}
                  />
                </label>
                <label className="field wide">
                  <span>Versículo ou recado especial (opcional — quadro inferior do PDF)</span>
                  <input
                    type="text"
                    placeholder='Ex.: "Tudo posso naquele que me fortalece." - Filipenses 4:13'
                    value={verseText}
                    onChange={(e) => setVerseText(e.target.value)}
                  />
                </label>

                {/* ANEXOS: Photos appended to the next page(s) of the generated VPS PDF */}
                <div className="field wide vps-pdf-attachments-box">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                      <Paperclip size={15} /> Anexos (fotos incluídas na próxima página do PDF)
                    </span>
                    <label className="button" style={{ cursor: uploading ? 'wait' : 'pointer', minHeight: 36, padding: '6px 12px', fontSize: 13 }}>
                      <Upload size={14} /> {uploading ? 'Enviando foto…' : 'Anexar foto(s)'}
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                        multiple
                        className="file-input"
                        disabled={uploading}
                        onChange={async (e) => {
                          await handleUploadForTextAttachments(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                  {attachedPhotos.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                      {attachedPhotos.map((f) => {
                        const checked = includedPhotoIds.includes(f.id);
                        return (
                          <div key={f.id} className="vps-att-item">
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', flex: 1 }}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setIncludedPhotoIds((prev) =>
                                    e.target.checked ? [...new Set([...prev, f.id])] : prev.filter((x) => x !== f.id)
                                  )
                                }
                              />
                              <ImageIcon size={15} />
                              <strong>{f.name}</strong>
                              <small className="muted">({Math.max(1, Math.ceil((f.size || 0) / 1024))} KB)</small>
                            </label>
                            {onDownloadFile && (
                              <button
                                type="button"
                                className="button"
                                style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
                                onClick={() => onDownloadFile(f.id)}
                              >
                                <Download size={13} /> Baixar
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <small className="muted" style={{ display: 'block', marginTop: 6 }}>
                      Opcional: suba uma ou mais fotos (JPG/PNG) do participante ou desenho para aparecerem automaticamente na próxima página do PDF da carta.
                    </small>
                  )}
                </div>
              </>
            ) : (
              <div className="field wide">
                <span>Arquivo da carta manuscrita (foto JPEG/PNG ou PDF)</span>
                {attachedFiles.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                    {attachedFiles.map((f) => (
                      <div key={f.id} className="vps-att-item">
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', flex: 1 }}>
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
                        {onDownloadFile && (
                          <button
                            type="button"
                            className="button"
                            style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
                            onClick={() => onDownloadFile(f.id)}
                          >
                            <Download size={13} /> Baixar
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted" style={{ marginBottom: 10 }}>
                    Nenhum arquivo enviado ainda. Suba abaixo a foto (JPEG/PNG) ou o PDF da carta escrita à mão.
                  </p>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <label className="button primary" style={{ cursor: uploading ? 'wait' : 'pointer' }}>
                    <Upload size={15} /> {uploading ? 'Enviando arquivo…' : 'Subir foto (JPEG/PNG) ou PDF'}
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
                </div>
              </div>
            )}

            {/* Quick PDF Downloads — works both filled (+ attached photo pages!) AND blank! */}
            <div className="field wide" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className="button" disabled={generatingPdf} onClick={() => handlePreviewPdf(false)}>
                <Download size={15} />{' '}
                {generatingPdf
                  ? 'Gerando PDF…'
                  : bodyText.trim()
                    ? includedPhotoIds.length > 0
                      ? `Baixar PDF + ${includedPhotoIds.length} foto(s)`
                      : 'Baixar PDF preenchido'
                    : 'Baixar carta (PDF)'}
              </button>
              <button type="button" className="button" disabled={generatingPdf} onClick={() => handlePreviewPdf(true)}>
                <FileText size={15} /> Baixar em branco (p/ imprimir)
              </button>
              <button type="button" className="button" disabled={savingDraft || sending || busy} onClick={handleSaveDraft}>
                <Save size={15} /> {savingDraft ? 'Salvando…' : 'Salvar texto'}
              </button>
            </div>

            {/* STEP 2: Sponsor & Email details */}
            <div className="wide" style={{ borderTop: '1px solid var(--line)', paddingTop: 14, marginTop: 4 }}>
              <small style={{ fontWeight: 700, letterSpacing: '.06em', color: 'var(--violet)' }}>
                ENVIO POR E-MAIL AO PADRINHO / MADRINHA
              </small>
            </div>

            {!emailStatus?.configured && (
              <div className="notice wide" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flex: 1 }}>
                  <Mail size={17} />
                  <span>
                    O e-mail ainda não está conectado. Conecte <strong>contato@vivaparaservir.com</strong> na aba <strong>E-mail</strong> para ativar o envio direto e o salvamento automático em <strong>Enviados</strong>.
                  </span>
                </span>
                {onOpenMailbox && (
                  <button type="button" className="button primary" style={{ minHeight: 36, padding: '6px 12px', fontSize: 13 }} onClick={onOpenMailbox}>
                    Conectar e-mail agora
                  </button>
                )}
              </div>
            )}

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
              <span>E-mail de destino</span>
              <input
                type="email"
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
              <span>Corpo do e-mail (inclui WhatsApp (82) 98786-4817, site oficial e PIX CNPJ 51.329.490/0001-05)</span>
              <textarea
                rows={7}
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
            {onDelete && (
              <button
                type="button"
                className="button danger"
                disabled={sending || savingDraft || busy}
                style={{ marginRight: 'auto' }}
                onClick={async () => {
                  await onDelete(letter);
                }}
              >
                <Trash2 size={15} /> Excluir carta
              </button>
            )}
            <button type="button" className="button" disabled={sending || savingDraft || busy} onClick={onClose}>
              Fechar (deixar em Correspondências)
            </button>
            <button type="button" className="button" disabled={sending || savingDraft || busy} onClick={handleSaveDraft}>
              <Save size={16} /> {savingDraft ? 'Salvando…' : 'Salvar alterações'}
            </button>
            <button type="submit" className="button primary" disabled={sending || savingDraft || busy || uploading || generatingPdf}>
              {sending ? <Check size={16} /> : <Send size={16} />}
              {sending ? 'Enviando e-mail…' : 'Enviar ao padrinho'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
