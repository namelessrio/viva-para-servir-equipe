'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Camera, Check, Image as ImageIcon, Loader2, RotateCcw, Upload, X } from 'lucide-react';

type Row = Record<string, any>;

const PhotoCaptureContext = createContext<((person: Row) => void) | null>(null);

export function usePhotoCapture() {
  return useContext(PhotoCaptureContext);
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mime = (header.match(/data:([^;]+);/) || [])[1] || 'image/jpeg';
  const bin = atob(base64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo da imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Formato de imagem não suportado por este aparelho.'));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.82): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (b) => {
          if (b && b.size > 0) {
            resolve(b);
            return;
          }
          try {
            resolve(dataUrlToBlob(canvas.toDataURL('image/jpeg', quality)));
          } catch {
            reject(new Error('Não foi possível preparar a foto para envio.'));
          }
        },
        'image/jpeg',
        quality
      );
    } catch {
      try {
        resolve(dataUrlToBlob(canvas.toDataURL('image/jpeg', quality)));
      } catch {
        reject(new Error('Não foi possível preparar a foto para envio.'));
      }
    }
  });
}

async function compressSquarePhoto(file: File): Promise<{ blob: Blob; previewUrl: string }> {
  let source: CanvasImageSource | null = null;
  let width = 0;
  let height = 0;
  let cleanup = () => {};

  // Stage 1: Try createImageBitmap (fast and respects EXIF orientation on modern mobile browsers)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
      cleanup = () => bitmap.close();
    } catch {
      source = null;
    }
  }

  // Stage 2: Reliable fallback via FileReader + HTMLImageElement (handles iOS/Android camera quirks)
  if (!source) {
    try {
      const img = await loadImageElement(file);
      source = img;
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
    } catch {
      source = null;
    }
  }

  if (source && width > 0 && height > 0) {
    try {
      const maxDim = 800;
      const minSide = Math.min(width, height);
      const sx = Math.max(0, Math.floor((width - minSide) / 2));
      // Slight upward bias (35%) so portraits keep head/face well centered
      const sy = Math.max(0, Math.floor((height - minSide) * 0.35));
      const target = Math.min(maxDim, minSide);
      const canvas = document.createElement('canvas');
      canvas.width = target;
      canvas.height = target;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, target, target);
        ctx.drawImage(source, sx, sy, minSide, minSide, 0, 0, target, target);
        const blob = await canvasToJpegBlob(canvas, 0.82);
        return { blob, previewUrl: URL.createObjectURL(blob) };
      }
    } finally {
      cleanup();
    }
  }

  // Final safeguard: only allow raw upload if it's already a supported format and small enough for serverless upload
  const validRawType = /^image\/(jpeg|jpg|png|webp)$/i.test(file.type || '');
  if (!validRawType) {
    throw new Error('Formato de foto não suportado. Tente tirar a foto pela câmera ou enviar um arquivo JPG, PNG ou WebP.');
  }
  if (file.size > 3.8 * 1024 * 1024) {
    throw new Error('A imagem original é muito grande e o aparelho não conseguiu reduzi-la. Tente tirar outra foto ou escolher uma imagem menor.');
  }
  return { blob: file, previewUrl: URL.createObjectURL(file) };
}

export function PhotoCaptureProvider({
  profile,
  onUploaded,
  onToast,
  children,
}: {
  profile: string;
  onUploaded: (personId: string, photoUpdatedAt?: string) => Promise<void>;
  onToast: (msg: string) => void;
  children: ReactNode;
}) {
  const [target, setTarget] = useState<Row | null>(null);
  const [captured, setCaptured] = useState<{ blob: Blob; previewUrl: string } | null>(null);
  const [processing, setProcessing] = useState(false);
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
    setProcessing(false);
    setErr('');
    setTarget(person);
  }

  function close() {
    if (uploading || processing) return;
    if (captured?.previewUrl) URL.revokeObjectURL(captured.previewUrl);
    setCaptured(null);
    setErr('');
    setTarget(null);
  }

  async function onPickFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setErr('');
    setProcessing(true);
    try {
      const processed = await compressSquarePhoto(file);
      setCaptured((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return processed;
      });
    } catch (e: any) {
      setErr(e?.message || 'Não foi possível ler a imagem selecionada.');
    } finally {
      setProcessing(false);
      // Reset AFTER reading/processing so mobile browsers never invalidate the File handle mid-read
      try {
        input.value = '';
      } catch {}
    }
  }

  async function confirmSave() {
    if (!target || !captured || uploading) return;
    setUploading(true);
    setErr('');
    try {
      const fd = new FormData();
      fd.set('kind', 'people');
      fd.set('recordId', target.id);
      const mime = captured.blob.type || 'image/jpeg';
      const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
      fd.set('file', captured.blob, `${target.id}.${ext}`);
      const r = await fetch('/api/vps2/files', {
        method: 'POST',
        headers: { 'x-vps-profile': profile },
        body: fd,
        credentials: 'same-origin',
      });
      const out = (await r.json().catch(() => ({}))) as any;
      if (!r.ok) {
        if (r.status === 413) {
          throw Error('A foto excedeu o limite de envio. Tente tirar outra foto ou escolher uma imagem menor.');
        }
        throw Error(out.error || `Não foi possível salvar a foto (erro ${r.status}).`);
      }
      await onUploaded(target.id, out.photoUpdatedAt);
      onToast(`Foto de ${target.name} salva no perfil!`);
      if (captured.previewUrl) URL.revokeObjectURL(captured.previewUrl);
      setCaptured(null);
      setTarget(null);
    } catch (e: any) {
      setErr(e?.message || 'Erro ao enviar foto. Verifique sua conexão e tente novamente.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <PhotoCaptureContext.Provider value={open}>
      {children}
      {target && (
        <div className="scrim photo-capture-scrim" onClick={close}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label={`Foto de ${target.name}`}
            className="dialog photo-capture-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <div>
                <small>FOTO DO PARTICIPANTE</small>
                <h2>{target.name}</h2>
              </div>
              <button type="button" className="icon-btn" aria-label="Fechar" onClick={close}>
                <X size={20} />
              </button>
            </header>

            <p className="muted" style={{ marginBottom: 14 }}>
              {[target.codeBr, target.codeVps].filter(Boolean).join(' · ') || 'Participante'} · A foto salva aparece imediatamente para toda a equipe em todos os módulos.
            </p>

            {processing ? (
              <div className="photo-confirm-box" style={{ padding: '24px 0' }}>
                <Loader2 size={32} className="spin" />
                <p style={{ fontWeight: 600, marginTop: 8 }}>Preparando foto…</p>
                <small className="muted">Otimizando a imagem para envio rápido no celular.</small>
              </div>
            ) : !captured ? (
              <div className="photo-pick-actions">
                <label className="button primary wide photo-pick-btn">
                  <Camera size={20} /> Tirar foto com a câmera
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="file-input"
                    onChange={(e) => onPickFile(e.currentTarget)}
                  />
                </label>
                <label className="button wide photo-pick-btn">
                  <ImageIcon size={18} /> Escolher foto da galeria / arquivo
                  <input
                    type="file"
                    accept="image/*"
                    className="file-input"
                    onChange={(e) => onPickFile(e.currentTarget)}
                  />
                </label>
              </div>
            ) : (
              <div className="photo-confirm-box">
                <div className="photo-preview-circle">
                  <img src={captured.previewUrl} alt={`Prévia da foto de ${target.name}`} />
                </div>
                <p style={{ fontWeight: 600, margin: '8px 0 2px' }}>A foto ficou boa?</p>
                <small className="muted">
                  Otimizada ({Math.max(1, Math.round(captured.blob.size / 1024))} KB) · Ao confirmar, já entra automaticamente no perfil.
                </small>
                <div className="photo-confirm-actions">
                  <button
                    type="button"
                    className="button primary wide"
                    style={{ minHeight: 48 }}
                    disabled={uploading}
                    onClick={confirmSave}
                  >
                    {uploading ? <Loader2 size={17} className="spin" /> : <Check size={17} />}
                    {uploading ? 'Salvando foto…' : 'A foto está boa · Salvar'}
                  </button>
                  <label className="button" style={{ cursor: uploading ? 'wait' : 'pointer', minHeight: 44 }}>
                    <RotateCcw size={16} /> Tirar outra
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={uploading}
                      className="file-input"
                      onChange={(e) => onPickFile(e.currentTarget)}
                    />
                  </label>
                  <label className="button" style={{ cursor: uploading ? 'wait' : 'pointer', minHeight: 44 }}>
                    <Upload size={16} /> Outro arquivo
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploading}
                      className="file-input"
                      onChange={(e) => onPickFile(e.currentTarget)}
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
