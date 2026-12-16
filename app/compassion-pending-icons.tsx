'use client';
import { Camera, Mail } from 'lucide-react';

export type PendingSummaryEntry = {
  hasPending?: boolean;
  letters?: number;
  health?: number;
  profileUpdate?: number;
  gifts?: number;
  compassionPhoto?: boolean;
};

export default function CompassionPendingIcons({
  personId,
  summary,
}: {
  personId?: string;
  summary?: Record<string, PendingSummaryEntry> | null;
}) {
  if (!personId || !summary) return null;
  const info = summary[personId];
  if (!info) return null;
  const hasPhoto = Boolean(info.compassionPhoto);
  const letterCount = Number(info.letters || 0);
  const hasLetter = letterCount > 0;
  if (!hasPhoto && !hasLetter) return null;

  return (
    <span className="pending-icons-inline">
      {hasPhoto && (
        <span
          className="pending-icon-pill"
          title="Foto Compassion pendente"
          aria-label="Foto Compassion pendente"
        >
          <Camera size={13} strokeWidth={2.3} />
        </span>
      )}
      {hasLetter && (
        <span
          className="pending-icon-pill"
          title={letterCount === 1 ? 'Carta pendente' : `${letterCount} cartas pendentes`}
          aria-label={letterCount === 1 ? 'Carta pendente' : `${letterCount} cartas pendentes`}
        >
          <Mail size={13} strokeWidth={2.3} />
        </span>
      )}
    </span>
  );
}
