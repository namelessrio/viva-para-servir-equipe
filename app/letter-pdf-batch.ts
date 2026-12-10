// Helpers for finding real attached letter PDFs and batch-importing multiple Compassion/VPS letter PDFs.

import { vpsLetterTypeFromCode } from '../server/vps-letters';

type Row = Record<string, any>;

function norm(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function findLetterPdf(letter: Row | null | undefined, files: Row[] = []): Row | null {
  if (!letter || !Array.isArray(files) || !files.length) return null;
  const letterFiles = files.filter((f) => f.kind === 'letters');
  if (!letterFiles.length) return null;

  const isPdf = (f: Row) =>
    String(f.mime || '').toLowerCase() === 'application/pdf' || /\.pdf$/i.test(String(f.name || ''));

  const direct = letterFiles.filter((f) => f.record_id === letter.id);
  if (direct.length) {
    if (letter.templateFileId) {
      const exactTemplate = direct.find((f) => f.id === letter.templateFileId);
      if (exactTemplate) return exactTemplate;
    }
    return direct.find(isPdf) || direct[0];
  }

  const code = String(letter.letterCode || '').trim().toUpperCase();
  if (code.length >= 6) {
    const byCode = letterFiles.find((f) => isPdf(f) && String(f.name || '').toUpperCase().includes(code));
    if (byCode) return byCode;
  }

  return null;
}

export interface ParsedLetterPdf {
  fileName: string;
  codeBr: string;
  codeVps: string;
  letterCode: string;
  program: 'BR' | 'VPS';
  type: string;
  templateCode: string;
  participantNameHint: string;
  due: string;
}

function toIsoDate(raw: string): string {
  const m1 = /(\d{2})[/.-](\d{2})[/.-](\d{4})/.exec(raw);
  if (m1) return `${m1[3]}-${m1[2]}-${m1[1]}`;
  const m2 = /(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (m2) return `${m2[1]}-${m2[2]}-${m2[3]}`;
  return '';
}

export function parseCompassionLetterFile(fileName: string, pageText = ''): ParsedLetterPdf {
  const name = String(fileName || '').trim();
  const combined = `${name}\n${pageText || ''}`;

  // Extract BR code: handles both BR0665-5-00026 (Compassion check-digit format) and BR066500026
  let codeBr = '';
  const brDash = /\bBR0665-\d-(\d{5})\b/i.exec(combined);
  if (brDash) {
    codeBr = `BR0665${brDash[1]}`;
  } else {
    const brFlat = /\bBR\s*0665\s*(\d{5})\b/i.exec(combined);
    if (brFlat) codeBr = `BR0665${brFlat[1]}`;
  }

  // Extract VPS code: VPS0665001, etc.
  let codeVps = '';
  const vpsMatch = /\bVPS\s*0665\s*(\d{3,6})\b/i.exec(combined);
  if (vpsMatch) codeVps = `VPS0665${vpsMatch[1]}`;

  // Extract letter code: Compassion C0101519282, new VPS0665039-RL-01, or legacy VPS-PC-SAI-2026-VPS0665054
  let letterCode = '';
  let vpsTypeCodeMatch = '';
  const compassionCode = /\b(C0\d{7,12})\b/i.exec(combined);
  const newVpsCode = /\b(VPS0665\d{3,6}-(PC|PR|RL|AG)-\d{2,4})\b/i.exec(combined);
  if (compassionCode) {
    letterCode = compassionCode[1].toUpperCase();
  } else if (newVpsCode) {
    letterCode = newVpsCode[1].toUpperCase();
    vpsTypeCodeMatch = newVpsCode[2].toUpperCase();
  } else {
    const vpsLetterCode = /\b(VPS-[A-Z0-9-]{6,32})\b/i.exec(combined);
    if (vpsLetterCode) letterCode = vpsLetterCode[1].toUpperCase();
  }

  // Template code like BR-D-1S11-9 or BR-A-1S11-1 or BR-B-1S11-1
  const tmplMatch = /\b(BR-[A-Z]-[A-Z0-9-]+?)(?=-BR0665|\s|$)/i.exec(name);
  const templateCode = tmplMatch ? tmplMatch[1].toUpperCase() : '';

  const program: 'BR' | 'VPS' = codeVps && !codeBr ? 'VPS' : letterCode.startsWith('VPS') ? 'VPS' : 'BR';

  // Infer letter type
  const textNorm = norm(combined);
  let type = program === 'VPS' ? 'Carta de Relacionamento' : 'Carta Programada';
  if (vpsTypeCodeMatch) {
    type = vpsLetterTypeFromCode(vpsTypeCodeMatch);
  } else if (/^BR-A-/i.test(templateCode) || /novo padrinho|welcome|primeiro contato/.test(textNorm)) {
    type = program === 'VPS' ? 'Carta de Primeiro Contato' : 'Carta de Novo Padrinho';
  } else if (/^BR-B-/i.test(templateCode) || /agradec|thank|presente|gift/.test(textNorm)) {
    type = program === 'VPS' ? 'Carta de Agradecimento' : 'Agradecimento';
  } else if (/^BR-D-/i.test(templateCode) || /reciproc|sponsor letter/.test(textNorm)) {
    type = program === 'VPS' ? 'Carta de Relacionamento' : 'Carta Recíproca';
  } else if (program === 'VPS' && /programad/.test(textNorm)) {
    type = 'Carta Programada';
  }

  // Extract participant name hint from Compassion PDF header: "BR066500026 - Julia - Female - 5"
  let participantNameHint = '';
  const headerName = /BR0665\d{5}\s*[-–]\s*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s]{1,60}?)\s*[-–]\s*(?:Male|Female|Masculino|Feminino)/i.exec(
    pageText || ''
  );
  if (headerName) participantNameHint = headerName[1].trim();

  // Extract due date if mentioned near prazo/due
  let due = '';
  const dueMatch = /(?:prazo|due(?:\s*date)?|entrega)[^\d]{0,18}(\d{2}[/.-]\d{2}[/.-]\d{4}|\d{4}-\d{2}-\d{2})/i.exec(
    pageText || ''
  );
  if (dueMatch) due = toIsoDate(dueMatch[1]);

  return {
    fileName: name,
    codeBr,
    codeVps,
    letterCode,
    program,
    type,
    templateCode,
    participantNameHint,
    due,
  };
}

export type LetterPdfMatchResult =
  | {
      status: 'matched_letter';
      letter: Row;
      person: Row | null;
      parsed: ParsedLetterPdf;
    }
  | {
      status: 'create_letter';
      person: Row;
      parsed: ParsedLetterPdf;
      draftLetter: {
        personId: string;
        program: 'BR' | 'VPS';
        letterCode: string;
        type: string;
        status: string;
        due: string;
        body: string;
        sponsorId: string;
      };
    }
  | {
      status: 'unmatched';
      reason: string;
      parsed: ParsedLetterPdf;
    };

export function matchLetterPdfToRecords(
  parsed: ParsedLetterPdf,
  people: Row[],
  letters: Row[]
): LetterPdfMatchResult {
  const peopleById = new Map<string, Row>(people.map((p) => [p.id, p]));

  // 1. Exact letterCode match
  if (parsed.letterCode) {
    const codeUpper = parsed.letterCode.toUpperCase();
    const existing = letters.find((l) => String(l.letterCode || '').trim().toUpperCase() === codeUpper);
    if (existing) {
      return {
        status: 'matched_letter',
        letter: existing,
        person: peopleById.get(existing.personId) || null,
        parsed,
      };
    }
  }

  // 2. Match participant by BR/VPS code
  let person: Row | undefined;
  if (parsed.codeBr) {
    person = people.find((p) => String(p.codeBr || '').trim().toUpperCase() === parsed.codeBr.toUpperCase());
  }
  if (!person && parsed.codeVps) {
    person = people.find((p) => String(p.codeVps || '').trim().toUpperCase() === parsed.codeVps.toUpperCase());
  }

  // 3. Fallback: unique participant name match (only when exact full name or unambiguous first-name match within active participants)
  if (!person && parsed.participantNameHint && parsed.participantNameHint.length >= 3) {
    const hint = norm(parsed.participantNameHint);
    const active = people.filter((p) => p.status !== 'inativo');
    const exact = active.filter((p) => norm(p.name) === hint);
    if (exact.length === 1) {
      person = exact[0];
    } else if (hint.includes(' ')) {
      const partial = active.filter((p) => norm(p.name).includes(hint));
      if (partial.length === 1) person = partial[0];
    }
  }

  if (!person) {
    return {
      status: 'unmatched',
      reason: parsed.codeBr || parsed.codeVps
        ? `Participante ${parsed.codeBr || parsed.codeVps} não encontrado no cadastro.`
        : 'Não foi possível identificar código BR/VPS ou código da carta neste PDF.',
      parsed,
    };
  }

  // If no explicit letterCode was found in the PDF, try linking to an open letter for this participant
  if (!parsed.letterCode) {
    const personLetters = letters.filter((l) => l.personId === person!.id);
    const open = personLetters.find((l) => !['enviada', 'enviado', 'conferida', 'finalizada'].includes(String(l.status || '').toLowerCase()));
    if (open) {
      return { status: 'matched_letter', letter: open, person, parsed };
    }
  }

  const effectiveProgram: 'BR' | 'VPS' =
    parsed.program === 'VPS' || (!person.programs?.includes('BR') && !person.programs?.includes('Sobrevivência') && person.programs?.includes('VPS'))
      ? 'VPS'
      : 'BR';

  const generatedCode =
    parsed.letterCode ||
    `${effectiveProgram}-${(person.codeBr || person.codeVps || person.id).toUpperCase()}-${Date.now().toString().slice(-5)}`;

  return {
    status: 'create_letter',
    person,
    parsed,
    draftLetter: {
      personId: person.id,
      program: effectiveProgram,
      letterCode: generatedCode,
      type: parsed.type,
      status: 'pendente',
      due: parsed.due || '',
      body: '',
      sponsorId: '',
    },
  };
}

export async function extractPdfFirstPageText(file: File): Promise<string> {
  try {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    try {
      const pdf = await task.promise;
      const page = await pdf.getPage(1);
      const text = await page.getTextContent();
      return text.items
        .map((it: any) => ('str' in it ? String(it.str || '').trim() : ''))
        .filter(Boolean)
        .join(' ');
    } finally {
      await task.destroy();
    }
  } catch {
    return '';
  }
}
