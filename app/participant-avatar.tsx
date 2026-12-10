'use client';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { usePhotoCapture } from './photo-capture-context';

export default function ParticipantAvatar({
  person,
  profile,
  large = false,
  allowUpload = true,
}: {
  person: any;
  profile: string;
  large?: boolean;
  allowUpload?: boolean;
}) {
  const [src, setSrc] = useState('');
  const openPhotoCapture = usePhotoCapture();

  useEffect(() => {
    let current = '';
    let cancelled = false;
    setSrc('');
    if (!person?.hasPhoto || !person?.id) return;
    const ctrl = new AbortController();
    const v = encodeURIComponent(String(person.photoUpdatedAt || person.version || ''));
    fetch(`/api/vps2/files?photo=${encodeURIComponent(person.id)}${v ? `&v=${v}` : ''}`, {
      headers: { 'x-vps-profile': profile },
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (blob && !cancelled) {
          current = URL.createObjectURL(blob);
          setSrc(current);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      ctrl.abort();
      if (current) URL.revokeObjectURL(current);
    };
  }, [person?.id, person?.hasPhoto, person?.photoUpdatedAt, person?.version, profile]);

  const initials = String(person?.name || '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join('');

  const canShowPlus = Boolean(allowUpload && openPhotoCapture && person?.id);

  return (
    <span className={'avatar-photo-wrap' + (large ? ' is-large' : '')}>
      <span className={large ? 'large-avatar' : 'person-avatar'}>
        {src ? <img src={src} alt={'Foto de ' + person.name} loading="lazy" /> : initials}
      </span>
      {canShowPlus && (
        <span
          role="button"
          tabIndex={0}
          className="avatar-add-btn"
          title={`Adicionar ou trocar foto de ${person.name}`}
          aria-label={`Adicionar foto de ${person.name}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            openPhotoCapture?.(person);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              openPhotoCapture?.(person);
            }
          }}
        >
          <Plus size={large ? 13 : 11} strokeWidth={3} />
        </span>
      )}
    </span>
  );
}
