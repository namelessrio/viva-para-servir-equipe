'use client';
import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { usePhotoCapture } from './photo-capture-context';

const photoUrlCache = new Map<string, string>();
const photoInFlight = new Map<string, Promise<string | null>>();

function fetchCachedPhoto(personId: string, versionKey: string, profile: string): Promise<string | null> {
  const cacheKey = `${personId}:${versionKey}`;
  const cached = photoUrlCache.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const pending = photoInFlight.get(cacheKey);
  if (pending) return pending;

  const v = encodeURIComponent(versionKey);
  const req = fetch(`/api/vps2/files?photo=${encodeURIComponent(personId)}&v=${v}`, {
    headers: { 'x-vps-profile': profile },
    cache: 'force-cache',
  })
    .then((r) => (r.ok ? r.blob() : null))
    .then((blob) => {
      if (!blob || blob.size === 0) return null;
      const objUrl = URL.createObjectURL(blob);
      photoUrlCache.set(cacheKey, objUrl);
      return objUrl;
    })
    .catch(() => null)
    .finally(() => {
      photoInFlight.delete(cacheKey);
    });

  photoInFlight.set(cacheKey, req);
  return req;
}

export default function ParticipantAvatar({
  person,
  profile,
  large = false,
  allowUpload = false,
  onClickAvatar,
}: {
  person: any;
  profile: string;
  large?: boolean;
  allowUpload?: boolean;
  onClickAvatar?: () => void;
}) {
  const versionKey = String(person?.photoUpdatedAt || 'v1');
  const cacheKey = person?.hasPhoto && person?.id ? `${person.id}:${versionKey}` : '';
  const [src, setSrc] = useState(() => (cacheKey ? photoUrlCache.get(cacheKey) || '' : ''));
  const [visible, setVisible] = useState(large);
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const openPhotoCapture = usePhotoCapture();

  useEffect(() => {
    if (!cacheKey) {
      setSrc('');
      return;
    }
    const existing = photoUrlCache.get(cacheKey);
    if (existing) {
      setSrc(existing);
      return;
    }
    if (visible) return;
    const node = wrapRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { rootMargin: '160px' }
    );
    obs.observe(node);
    return () => obs.disconnect();
  }, [cacheKey, visible]);

  useEffect(() => {
    if (!cacheKey || !visible) return;
    const existing = photoUrlCache.get(cacheKey);
    if (existing) {
      setSrc(existing);
      return;
    }
    let cancelled = false;
    fetchCachedPhoto(person.id, versionKey, profile).then((url) => {
      if (!cancelled && url) setSrc(url);
    });
    return () => {
      cancelled = true;
    };
  }, [cacheKey, visible, person?.id, versionKey, profile]);

  const initials = String(person?.name || '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join('');

  const canShowPlus = Boolean(allowUpload && openPhotoCapture && person?.id);

  return (
    <span ref={wrapRef} className={'avatar-photo-wrap' + (large ? ' is-large' : '')}>
      <span
        className={large ? 'large-avatar' : 'person-avatar'}
        onClick={onClickAvatar}
        style={onClickAvatar ? { cursor: 'pointer' } : undefined}
      >
        {src ? <img src={src} alt={'Foto de ' + person.name} loading="lazy" /> : initials}
      </span>
      {canShowPlus && (
        <button
          type="button"
          className="avatar-add-btn"
          title={`Adicionar ou trocar foto de ${person.name}`}
          aria-label={`Adicionar foto de ${person.name}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            openPhotoCapture?.(person);
          }}
        >
          <Plus size={large ? 15 : 12} strokeWidth={3} />
        </button>
      )}
    </span>
  );
}
