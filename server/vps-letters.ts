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

export function parseVpsLetterCode(code: string): {
  baseCode: string;
  typeCode: 'PC' | 'PR' | 'RL' | 'AG';
  seq: number;
} | null {
  const clean = String(code || '').trim().toUpperCase();
  const m = /^([A-Z0-9]+)-(PC|PR|RL|AG)-?(\d+)$/i.exec(clean);
  if (!m) return null;
  const seq = Number(m[3]);
  if (!Number.isFinite(seq)) return null;
  return {
    baseCode: m[1].toUpperCase(),
    typeCode: m[2].toUpperCase() as 'PC' | 'PR' | 'RL' | 'AG',
    seq,
  };
}

export function replaceLetterCodeText(value: string, oldCode: string, newCode: string): string {
  const s = String(value || '');
  const o = String(oldCode || '').trim();
  const n = String(newCode || '').trim();
  if (!s || !o || !n || o.toLowerCase() === n.toLowerCase()) return s;
  const rx = new RegExp(o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  return s.replace(rx, n);
}

export interface VpsRenumberChange<T extends Record<string, any> = Record<string, any>> {
  letter: T;
  oldCode: string;
  newCode: string;
}

/**
 * Given one or more deleted VPS letters and all active letters + people,
 * computes sequential renumbering (01, 02, 03...) for every remaining active VPS letter
 * belonging to the same participant + letter type.
 * Example: deleting VPS0665039-RL-01 renumbers VPS0665039-RL-02 -> VPS0665039-RL-01 and RL-03 -> RL-02.
 */
export function planVpsLetterRenumbering<T extends Record<string, any>>(
  deletedLetters: T[],
  allActiveLetters: T[],
  peopleById: Map<string, { id?: string; codeVps?: string }> = new Map()
): Array<VpsRenumberChange<T>> {
  const deletedIds = new Set(deletedLetters.map((l) => l.id).filter(Boolean));
  const affectedGroups = new Map<string, { personId: string; typeCode: 'PC' | 'PR' | 'RL' | 'AG'; baseCode: string }>();

  for (const del of deletedLetters) {
    if (!del || String(del.program || '').toUpperCase() !== 'VPS') continue;
    const parsed = parseVpsLetterCode(del.letterCode || del.code || '');
    const typeCode = parsed?.typeCode || vpsLetterTypeCode(del.type || '');
    const person = peopleById.get(del.personId);
    const baseCode =
      String(person?.codeVps || parsed?.baseCode || '')
        .trim()
        .toUpperCase() || 'VPS0665000';
    const key = `${del.personId}::${typeCode}`;
    if (!affectedGroups.has(key)) {
      affectedGroups.set(key, { personId: del.personId, typeCode, baseCode });
    }
  }

  const changes: Array<VpsRenumberChange<T>> = [];

  for (const { personId, typeCode, baseCode } of affectedGroups.values()) {
    const siblings = allActiveLetters
      .filter((l) => {
        if (!l || deletedIds.has(l.id)) return false;
        if (l.personId !== personId) return false;
        if (String(l.program || '').toUpperCase() !== 'VPS') return false;
        const parsed = parseVpsLetterCode(l.letterCode || l.code || '');
        const tc = parsed?.typeCode || vpsLetterTypeCode(l.type || '');
        return tc === typeCode;
      })
      .sort((a, b) => {
        const pa = parseVpsLetterCode(a.letterCode || a.code || '');
        const pb = parseVpsLetterCode(b.letterCode || b.code || '');
        const sa = pa ? pa.seq : Number.MAX_SAFE_INTEGER;
        const sb = pb ? pb.seq : Number.MAX_SAFE_INTEGER;
        if (sa !== sb) return sa - sb;
        return (
          String(a.createdAt || a.due || '').localeCompare(String(b.createdAt || b.due || '')) ||
          String(a.id || '').localeCompare(String(b.id || ''))
        );
      });

    siblings.forEach((letter, idx) => {
      const oldCode = String(letter.letterCode || letter.code || '').trim();
      const newCode = `${baseCode}-${typeCode}-${String(idx + 1).padStart(2, '0')}`;
      if (oldCode.toUpperCase() !== newCode.toUpperCase()) {
        changes.push({ letter, oldCode, newCode });
      }
    });
  }

  return changes;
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
