'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Camera, Check, Image as ImageIcon, RotateCcw, X } from 'lucide-react';

type Row = Record<string, any>;

const PhotoCaptureContext = createContext<((person: Row) => void) | null>(null);

export function usePhotoCapture() {
  return useContext(PhotoCaptureContext);
}

async function compressSquarePhoto(file: File): Promise<{ blob: Blob; previewUrl: string }> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) {
    return { blob: file, previewUrl: URL.createObjectURL(file) };
  }
  try {
    const maxDim = 900;
    const minSide = Math.min(bitmap.width, bitmap.height);
    const sx = Math.max(0, Math.floor((bitmap.width - minSide) / 2));
    // Slight upward bias (35%) so portraits keep head/face well centered
    const sy = Math.max(0, Math.floor((bitmap.height - minSide) * 0.35));
    const target = Math.min(maxDim, minSide);
    const canvas = document.createElement('canvas');
    canvas.width = target;
    canvas.height = target;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { blob: file, previewUrl: URL.createObjectURL(file) };
    ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, target, target);
    const blob: Blob = await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao processar foto.'))), 'image/jpeg', 0.86)
    );
    return { blob, previewUrl: URL.createObjectURL(blob) };
  } finally {
    bitmap.close();
  }
}

export function PhotoCaptureProvider({
  profile,
  onUploaded,
  onToast,
  children,
}: {
  profile: string;
  onUploaded: (personId: string) => Promise<void>;
  onToast: (msg: string) => void;
  children: ReactNode;
}) {
  const [target, setTarget] = useState<Row | null>(null);
  const [captured, setCaptured] = useState<{ blob: Blob; previewUrl: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    return () => {
      if (captured?.previewUrl) URL.revokeObjectURL(captured.previewUrl);
    };
  }, [captured]);

  function open(person: Row) {
    if (!person?.id) return;
    if (captured?.previewUrl) URL.revokeObjectURL(captured.previewUrl);
    setCaptured(null);
    setErr('');
    setTarget(person);
  }

  function close() {
    if (uploading) return;
    if (captured?.previewUrl) URL.revokeObjectURL(captured.previewUrl);
    setCaptured(null);
    setErr('');
    setTarget(null);
  }

  async function onPickFile(file: File | undefined) {
    if (!file) return;
    setErr('');
    try {
      if (captured?.previewUrl) URL.revokeObjectURL(captured.previewUrl);
      const processed = await compressSquarePhoto(file);
      setCaptured(processed);
    } catch (e: any) {
      setErr(e?.message || 'Não foi possível ler a imagem.');
    }
  }

  async function confirmSave() {
    if (!target || !captured) return;
    setUploading(true);
    setErr('');
    try {
      const fd = new FormData();
      fd.set('kind', 'people');
      fd.set('recordId', target.id);
      fd.set('file', new File([captured.blob], `${target.id}.jpg`, { type: captured.blob.type || 'image/jpeg' }));
      const r = await fetch('/api/vps2/files', {
        method: 'POST',
        headers: { 'x-vps-profile': profile },
        body: fd,
      });
      const out = (await r.json().catch(() => ({}))) as any;
      if (!r.ok) throw Error(out.error || 'Não foi possível salvar a foto.');
      await onUploaded(target.id);
      onToast(`Foto de ${target.name} salva no perfil do beneficiário!`);
      if (captured.previewUrl) URL.revokeObjectURL(captured.previewUrl);
      setCaptured(null);
      setTarget(null);
    } catch (e: any) {
      setErr(e?.message || 'Erro ao enviar foto.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <PhotoCaptureContext.Provider value={open}>
      {children}
      {target && (
        <div className="scrim" onClick={close}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label={`Foto de ${target.name}`}
            className="dialog photo-capture-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <div>
                <small>FOTO DO BENEFICIÁRIO</small>
                <h2>{target.name}</h2>
              </div>
              <button type="button" className="icon-btn" aria-label="Fechar" onClick={close}>
                <X size={20} />
              </button>
            </header>

            <p className="muted" style={{ marginBottom: 14 }}>
              {[target.codeBr, target.codeVps].filter(Boolean).join(' · ') || 'Beneficiário'} · A foto salva aparecerá imediatamente para toda a equipe em todos os módulos.
            </p>

            {!captured ? (
              <div className="photo-pick-actions">
                <label className="button primary wide" style={{ cursor: 'pointer', minHeight: 50, fontSize: 15 }}>
                  <Camera size={20} /> Abrir câmera e tirar foto
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="file-input"
                    onChange={(e) => {
                      onPickFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                <label className="button wide" style={{ cursor: 'pointer', minHeight: 46 }}>
                  <ImageIcon size={18} /> Escolher foto da galeria
                  <input
                    type="file"
                    accept="image/*"
                    className="file-input"
                    onChange={(e) => {
                      onPickFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            ) : (
              <div className="photo-confirm-box">
                <div className="photo-preview-circle">
                  <img src={captured.previewUrl} alt={`Prévia da foto de ${target.name}`} />
                </div>
                <p style={{ fontWeight: 600, margin: '8px 0 4px' }}>A foto ficou boa?</p>
                <small className="muted">
                  Ao confirmar, a foto já entra automaticamente no perfil de {target.name}.
                </small>
                <div className="photo-confirm-actions">
                  <button
                    type="button"
                    className="button primary"
                    disabled={uploading}
                    onClick={confirmSave}
                  >
                    <Check size={17} /> {uploading ? 'Salvando foto…' : 'A foto está boa · Salvar'}
                  </button>
                  <label className="button" style={{ cursor: uploading ? 'wait' : 'pointer' }}>
                    <RotateCcw size={16} /> Tirar outra
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={uploading}
                      className="file-input"
                      onChange={(e) => {
                        onPickFile(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
            )}

            {err && (
              <p className="notice error" role="alert" style={{ marginTop: 12 }}>
                {err}
              </p>
            )}
          </section>
        </div>
      )}
    </PhotoCaptureContext.Provider>
  );
}
