export const VPS_LETTER_TYPES = [
  'Carta de Primeiro Contato',
  'Carta Programada',
  'Carta de Relacionamento',
  'Carta de Agradecimento',
] as const;

export const BR_LETTER_TYPES = [
  'Carta Programada',
  'Carta Recíproca',
  'Carta de Novo Padrinho',
  'Outros',
] as const;

export type VpsLetterType = (typeof VPS_LETTER_TYPES)[number];

export function vpsLetterTypeCode(type: string): 'PC' | 'PR' | 'RL' | 'AG' {
  const norm = String(type || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (norm.includes('primeiro') || norm.includes('contato') || norm === 'pc') return 'PC';
  if (norm.includes('agradec') || norm.includes('presente') || norm === 'ag') return 'AG';
  if (norm.includes('programad') || norm === 'pr') return 'PR';
  return 'RL';
}

export function normalizeVpsLetterType(type: string): VpsLetterType {
  const code = vpsLetterTypeCode(type);
  if (code === 'PC') return 'Carta de Primeiro Contato';
  if (code === 'PR') return 'Carta Programada';
  if (code === 'AG') return 'Carta de Agradecimento';
  return 'Carta de Relacionamento';
}

export function vpsLetterTypeFromCode(code: string): VpsLetterType {
  const c = String(code || '').trim().toUpperCase();
  if (c === 'PC') return 'Carta de Primeiro Contato';
  if (c === 'PR') return 'Carta Programada';
  if (c === 'AG') return 'Carta de Agradecimento';
  return 'Carta de Relacionamento';
}

/**
 * Generates the next automatic VPS letter code for a participant and letter type:
 * Format: `VPS0665XXX-TIPO-NN` (e.g. `VPS0665039-PC-01`, `VPS0665039-RL-01`, `VPS0665039-RL-02`, `VPS0665039-AG-01`).
 */
export function nextVpsLetterCode(
  person: { id?: string; codeVps?: string } | null | undefined,
  type: string,
  existingLetters: Array<{ id?: string; personId?: string; letterCode?: string; program?: string; type?: string }> = [],
  ignoreLetterId?: string
): string {
  const baseCode = String(person?.codeVps || '').trim().toUpperCase() || 'VPS0665000';
  const typeCode = vpsLetterTypeCode(type);
  const prefix = `${baseCode}-${typeCode}-`;
  const rx = new RegExp(`^${baseCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-${typeCode}-(\\d+)$`, 'i');

  let maxNum = 0;
  let samePersonSameTypeCount = 0;

  for (const l of existingLetters) {
    if (!l || (ignoreLetterId && l.id === ignoreLetterId)) continue;
    const code = String(l.letterCode || '').trim().toUpperCase();
    const m = rx.exec(code);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
    if (person?.id && l.personId === person.id && String(l.program || '').toUpperCase() === 'VPS') {
      if (vpsLetterTypeCode(l.type || '') === typeCode) {
        samePersonSameTypeCount++;
      }
    }
  }

  const next = Math.max(maxNum, samePersonSameTypeCount) + 1;
  return `${prefix}${String(next).padStart(2, '0')}`;
}

export type HealthStage = 'pendente' | 'atrasado' | 'realizado';

export function isHealthCompletedStatus(status: unknown): boolean {
  const v = String(status || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  return v.startsWith('realiz') || v.startsWith('conclu') || v === 'ok';
}

export function normalizeHealthStatus(raw: unknown): 'realizado' | 'atrasado' | 'pendente' | 'agendado' | 'em acompanhamento' {
  const v = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (!v) return 'pendente';
  if (v === 'ok' || v.startsWith('realiz') || v.startsWith('conclu')) return 'realizado';
  if (v.includes('atras')) return 'atrasado';
  if (v.startsWith('agend')) return 'agendado';
  if (v.includes('acomp')) return 'em acompanhamento';
  return 'pendente';
}

export function resolveHealthStage(
  record: { status?: unknown; nextDay?: unknown; due?: unknown } | null | undefined,
  today = new Date().toISOString().slice(0, 10)
): HealthStage {
  if (!record) return 'pendente';
  if (isHealthCompletedStatus(record.status)) return 'realizado';
  const v = String(record.status || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (v.includes('atras')) return 'atrasado';
  const deadline = String(record.nextDay || record.due || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(deadline) && deadline < today) return 'atrasado';
  return 'pendente';
}

export function healthStageLabel(stage: HealthStage): string {
  if (stage === 'realizado') return 'Realizado';
  if (stage === 'atrasado') return 'Atrasado';
  return 'Pendente';
}
