import { readSpreadsheet } from './spreadsheets';

export type PersonRoleTarget =
  | 'beneficiary'
  | 'mother_guardian'
  | 'mother'
  | 'guardian'
  | 'father'
  | 'household'
  | 'ignore';

export type ExtractedPerson = {
  id: string;
  sourceLabel: string;
  name: string;
  birth: string;
  cpf: string;
  rg: string;
  rgIssuer: string;
  phone: string;
  sus: string;
  email: string;
  sex: string;
  suggestedRole: PersonRoleTarget;
  role: PersonRoleTarget;
  relationship: string;
};

export type ExtractedAddress = {
  street: string;
  addressNumber: string;
  city: string;
  state: string;
  zip: string;
  apply: boolean;
};

export type ExtractedExtras = {
  schoolName: string;
  grade: string;
  weight: string;
  height: string;
  governmentBenefitName: string;
  governmentBenefitAmount: string;
  householdNetIncome: string;
  housingPayment: string;
  notes: string;
};

export type SmartImportBundle = {
  rawText: string;
  people: ExtractedPerson[];
  address: ExtractedAddress;
  extras: ExtractedExtras;
};

function toIsoDate(raw: string): string {
  const m1 = /(\d{2})[/.-](\d{2})[/.-](\d{4})/.exec(raw);
  if (m1) return `${m1[3]}-${m1[2]}-${m1[1]}`;
  const m2 = /(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (m2) return `${m2[1]}-${m2[2]}-${m2[3]}`;
  return '';
}

function guessAgeFromIso(iso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const now = new Date();
  const y = Number(iso.slice(0, 4));
  return now.getFullYear() - y;
}

function guessRoleFromContext(label: string, birth: string, index: number): PersonRoleTarget {
  const l = label.toLowerCase();
  if (/crian|benefic|filh|alun|particip/.test(l)) return 'beneficiary';
  if (/m[aã]e/.test(l)) return 'mother_guardian';
  if (/respons[aá]vel|cuidador/.test(l)) return 'guardian';
  if (/pai\b/.test(l)) return 'father';
  if (/irm[aã]|av[oóô]|tio|tia|morador|padrasto|madrasta/.test(l)) return 'household';
  const a = guessAgeFromIso(birth);
  if (a !== null && a <= 17) return 'beneficiary';
  if (a !== null && a >= 18) return index === 0 ? 'mother_guardian' : 'father';
  return index === 0 ? 'beneficiary' : index === 1 ? 'mother_guardian' : 'household';
}

function cleanName(s: string): string {
  return s
    .replace(/^(nome(\s+completo)?(\s+d[ao]\s+(crian[cç]a|benefici[aá]ri[ao]|m[aã]e|pai|respons[aá]vel))?|benefici[aá]ri[ao]|m[aã]e|pai|respons[aá]vel|filia[cç][aã]o)\s*[:=-]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractFromText(text: string, sourceLabel = 'Texto / Documento'): SmartImportBundle {
  const normalized = text.replace(/\r/g, '');
  const lines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);

  const people: ExtractedPerson[] = [];
  const address: ExtractedAddress = {
    street: '',
    addressNumber: '',
    city: '',
    state: '',
    zip: '',
    apply: false,
  };
  const extras: ExtractedExtras = {
    schoolName: '',
    grade: '',
    weight: '',
    height: '',
    governmentBenefitName: '',
    governmentBenefitAmount: '',
    householdNetIncome: '',
    housingPayment: '',
    notes: '',
  };

  // Detect address fields across text
  const cepMatch = /\b(\d{5}-?\d{3})\b/.exec(normalized);
  if (cepMatch) address.zip = cepMatch[1];

  const streetLine = lines.find((l) => /^(endere[cç]o|rua|av\.?|avenida|travessa|loteamento|s[ií]tio|povoado|pra[cç]a)\b/i.test(l));
  if (streetLine) {
    const cleaned = streetLine.replace(/^endere[cç]o\s*[:=-]\s*/i, '').trim();
    address.street = cleaned;
    const numMatch = /(?:n[º°o.]*\s*|,\s*)(\d+[a-zA-Z]?|s\/n)\b/i.exec(cleaned);
    if (numMatch) address.addressNumber = numMatch[1];
  }
  const cityMatch = /\b(canapi|mata grande|inhapi|delmiro gouveia|macei[oó]|arapiraca)\b/i.exec(normalized);
  if (cityMatch) address.city = cityMatch[1][0].toUpperCase() + cityMatch[1].slice(1).toLowerCase();
  if (/\b(alagoas|\bAL\b)/i.test(normalized)) address.state = 'Alagoas';
  if (address.street || address.zip || address.city) address.apply = true;

  // Detect extras
  const schoolLine = lines.find((l) => /^escola\s*[:=-]/i.test(l));
  if (schoolLine) extras.schoolName = schoolLine.replace(/^escola\s*[:=-]\s*/i, '').trim();
  const gradeLine = lines.find((l) => /^(s[eé]rie|ano\s+escolar)\s*[:=-]/i.test(l));
  if (gradeLine) extras.grade = gradeLine.replace(/^(s[eé]rie|ano\s+escolar)\s*[:=-]\s*/i, '').trim();
  const weightMatch = /peso\s*[:=-]?\s*(\d+(?:[.,]\d+)?)/i.exec(normalized);
  if (weightMatch) extras.weight = weightMatch[1].replace(',', '.');
  const heightMatch = /altura\s*[:=-]?\s*(\d+(?:[.,]\d+)?)/i.exec(normalized);
  if (heightMatch) extras.height = heightMatch[1].replace(',', '.');
  const benefitMatch = /(bolsa\s*fam[ií]lia|bpc|benef[ií]cio)\s*[:=-]?\s*(?:r\$\s*)?(\d+(?:[.,]\d+)?)/i.exec(normalized);
  if (benefitMatch) {
    extras.governmentBenefitName = benefitMatch[1];
    extras.governmentBenefitAmount = benefitMatch[2].replace(',', '.');
  }
  const incomeMatch = /renda(?:\s+mensal|\s+l[ií]quida)?\s*[:=-]?\s*(?:r\$\s*)?(\d+(?:[.,]\d+)?)/i.exec(normalized);
  if (incomeMatch) extras.householdNetIncome = incomeMatch[1].replace(',', '.');
  const rentMatch = /(?:aluguel|presta[cç][aã]o)\s*[:=-]?\s*(?:r\$\s*)?(\d+(?:[.,]\d+)?)/i.exec(normalized);
  if (rentMatch) extras.housingPayment = rentMatch[1].replace(',', '.');

  // Split into person blocks when explicit role headers appear, or extract sequentially
  const blocks = normalized.split(/\n\s*\n+/).map((b) => b.trim()).filter(Boolean);
  const extractBlock = (blockText: string, labelHint: string, idx: number) => {
    const bLines = blockText.split('\n').map((l) => l.trim()).filter(Boolean);
    const cpfs = [...blockText.matchAll(/\b(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\b/g)].map((m) => m[1]);
    const susMatches = [...blockText.matchAll(/\b(7\d{14}|\d{3}\s?\d{4}\s?\d{4}\s?\d{4})\b/g)].map((m) => m[1].replace(/\s/g, ''));
    const dates = [...blockText.matchAll(/\b(\d{2}[/.-]\d{2}[/.-]\d{4}|\d{4}-\d{2}-\d{2})\b/g)].map((m) => toIsoDate(m[1])).filter(Boolean);
    const phones = [...blockText.matchAll(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?9?\d{4}[-.\s]?\d{4}\b/g)]
      .map((m) => m[0].trim())
      .filter((p) => p.replace(/\D/g, '').length >= 10 && p.replace(/\D/g, '').length <= 13);
    const emails = [...blockText.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)].map((m) => m[0]);
    const rgMatch = /\bRG\s*[:=-]?\s*([0-9.\-A-Za-z]{5,15})(?:\s*[-/]\s*([A-Z]{2,6}(?:\/[A-Z]{2})?))?/i.exec(blockText);

    // Check if block has multiple explicit labeled people (e.g. Criança: ..., Mãe: ..., Pai: ...)
    const labeledLines = bLines.filter((l) =>
      /^(nome(\s+completo)?(\s+d[ao]\s+(crian[cç]a|benefici[aá]ri[ao]|m[aã]e|pai|respons[aá]vel))?|benefici[aá]ri[ao]|crian[cç]a|m[aã]e|pai|respons[aá]vel)\s*[:=-]/i.test(l)
    );

    if (labeledLines.length > 1) {
      labeledLines.forEach((line, li) => {
        const name = cleanName(line);
        if (!name || name.length < 3) return;
        const role = guessRoleFromContext(line, dates[li] || '', people.length);
        people.push({
          id: `imp-${Date.now()}-${people.length}`,
          sourceLabel: `${labelHint} · ${line.split(/[:=-]/)[0].trim()}`,
          name,
          birth: dates[li] || '',
          cpf: cpfs[li] || '',
          rg: li === 0 ? '' : rgMatch?.[1] || '',
          rgIssuer: li === 0 ? '' : rgMatch?.[2] || '',
          phone: phones[li] || phones[0] || '',
          sus: role === 'beneficiary' ? susMatches[0] || '' : '',
          email: emails[0] || '',
          sex: '',
          suggestedRole: role,
          role,
          relationship: role === 'mother_guardian' || role === 'mother' ? 'Mãe' : role === 'father' ? 'Pai' : role === 'beneficiary' ? 'Criança inscrita' : '',
        });
      });
      return;
    }

    // Single person block (e.g. photo of RG, CPF, birth cert, SUS card)
    let name = '';
    const explicitName = bLines.find((l) => /^(nome|benefici[aá]ri[ao]|crian[cç]a|m[aã]e|pai|respons[aá]vel)\s*[:=-]/i.test(l));
    if (explicitName) {
      name = cleanName(explicitName);
    } else {
      const candidate = bLines.find(
        (l) =>
          /^[A-Za-zÀ-ÿ\s]{6,80}$/.test(l) &&
          l.split(/\s+/).length >= 2 &&
          !/^(rep[uú]blica|estado\s+de|secretaria|cart[aã]o|minist[eé]rio|registro|certid[aã]o|documento|c[eé]dula|identidade|brasil|alagoas|canapi)/i.test(l)
      );
      if (candidate) name = candidate;
    }

    if (name || cpfs[0] || susMatches[0] || dates[0] || rgMatch) {
      const role = guessRoleFromContext(labelHint + ' ' + (explicitName || ''), dates[0] || '', idx);
      people.push({
        id: `imp-${Date.now()}-${people.length}`,
        sourceLabel: labelHint,
        name,
        birth: dates[0] || '',
        cpf: cpfs[0] || '',
        rg: rgMatch?.[1] || '',
        rgIssuer: rgMatch?.[2] || '',
        phone: phones[0] || '',
        sus: susMatches[0] || '',
        email: emails[0] || '',
        sex: /\bfeminin/i.test(blockText) ? 'Feminino' : /\bmasculin/i.test(blockText) ? 'Masculino' : '',
        suggestedRole: role,
        role,
        relationship: role === 'mother_guardian' || role === 'mother' ? 'Mãe' : role === 'father' ? 'Pai' : role === 'beneficiary' ? 'Criança inscrita' : '',
      });
    }
  };

  blocks.forEach((b, i) => extractBlock(b, sourceLabel, i));

  return { rawText: text, people, address, extras };
}

export async function extractFromImageFile(
  file: File,
  onProgress?: (pct: number) => void
): Promise<SmartImportBundle> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('por', 1, {
    logger: (m: any) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });
  try {
    const { data } = await worker.recognize(file);
    return extractFromText(data.text || '', `Imagem: ${file.name}`);
  } finally {
    await worker.terminate();
  }
}

export async function extractFromSpreadsheetFile(file: File): Promise<SmartImportBundle> {
  const rows = await readSpreadsheet(file);
  const first = rows[0] || {};
  const lines = Object.entries(first)
    .filter(([, v]) => v !== '' && v !== null && v !== undefined)
    .map(([k, v]) => `${k}: ${v}`);
  return extractFromText(lines.join('\n'), `Planilha: ${file.name}`);
}

export function applySmartImportToForm(
  current: Record<string, any>,
  bundle: SmartImportBundle
): { next: Record<string, any>; appliedFields: string[]; missingCore: string[] } {
  const next: Record<string, any> = {
    ...current,
    household: Array.isArray(current.household) ? current.household.map((m: any) => ({ ...m })) : [],
  };
  const applied: string[] = [];

  for (const p of bundle.people) {
    if (p.role === 'ignore') continue;
    if (p.role === 'beneficiary') {
      if (p.name) { next.name = p.name; applied.push('Nome do beneficiário'); }
      if (p.birth) { next.birth = p.birth; applied.push('Nascimento do beneficiário'); }
      if (p.sus) { next.sus = p.sus; applied.push('Cartão SUS'); }
      if (p.sex) { next.sex = p.sex; applied.push('Gênero'); }
      if (p.name) {
        const idx = next.household.findIndex((m: any) => m.source === 'child');
        const entry = { source: 'child', name: p.name, birth: p.birth || next.birth || '', age: '', relationship: 'Criança inscrita', role: '', codeBr: next.codeBr || '', isCaregiver: false };
        if (idx >= 0) next.household[idx] = { ...next.household[idx], ...entry };
        else next.household.unshift(entry);
      }
    } else if (p.role === 'mother_guardian' || p.role === 'mother') {
      if (p.name) { next.motherName = p.name; applied.push('Nome da mãe'); }
      if (p.birth) { next.motherBirth = p.birth; applied.push('Nascimento da mãe'); }
      if (p.cpf) { next.motherCpf = p.cpf; applied.push('CPF da mãe'); }
      if (p.phone) { next.motherPhone = p.phone; applied.push('Telefone da mãe'); }
      if (p.email) { next.contactEmail = p.email; applied.push('E-mail'); }
      if (p.role === 'mother_guardian') {
        next.guardianIsMother = 'Sim';
        if (p.name) next.guardianName = p.name;
        if (p.birth) next.guardianBirth = p.birth;
        if (p.cpf) next.guardianCpf = p.cpf;
        if (p.phone) next.guardianPhone = p.phone;
        next.guardianRelationship = 'Mãe';
        if (p.rg) { next.guardianRg = p.rg; applied.push('RG do responsável'); }
        if (p.rgIssuer) next.guardianRgIssuer = p.rgIssuer;
      }
      if (p.name) {
        const idx = next.household.findIndex((m: any) => m.source === 'guardian' || /m[aã]e/i.test(m.relationship || ''));
        const entry = { source: 'guardian', name: p.name, birth: p.birth || '', age: '', relationship: 'Mãe', role: p.role === 'mother_guardian' ? 'Responsável principal' : '', codeBr: '', isCaregiver: true };
        if (idx >= 0) next.household[idx] = { ...next.household[idx], ...entry };
        else next.household.push(entry);
      }
    } else if (p.role === 'guardian') {
      next.guardianIsMother = 'Não';
      if (p.name) { next.guardianName = p.name; applied.push('Nome do responsável'); }
      if (p.birth) { next.guardianBirth = p.birth; applied.push('Nascimento do responsável'); }
      if (p.cpf) { next.guardianCpf = p.cpf; applied.push('CPF do responsável'); }
      if (p.phone) { next.guardianPhone = p.phone; applied.push('Telefone do responsável'); }
      if (p.rg) { next.guardianRg = p.rg; applied.push('RG do responsável'); }
      if (p.rgIssuer) next.guardianRgIssuer = p.rgIssuer;
      if (p.relationship) next.guardianRelationship = p.relationship;
      if (p.name) {
        next.household.push({ source: 'guardian', name: p.name, birth: p.birth || '', age: '', relationship: p.relationship || 'Responsável', role: 'Responsável principal', codeBr: '', isCaregiver: true });
      }
    } else if (p.role === 'father') {
      if (p.name) { next.fatherName = p.name; applied.push('Nome do pai'); }
      if (p.birth) { next.fatherBirth = p.birth; applied.push('Nascimento do pai'); }
      if (p.phone) { next.fatherPhone = p.phone; applied.push('Telefone do pai'); }
      if (p.name) {
        next.household.push({ source: 'father', name: p.name, birth: p.birth || '', age: '', relationship: 'Pai', role: '', codeBr: '', isCaregiver: true });
      }
    } else if (p.role === 'household' && p.name) {
      next.household.push({ source: 'import', name: p.name, birth: p.birth || '', age: '', relationship: p.relationship || 'Morador', role: '', codeBr: '', isCaregiver: false });
      applied.push(`Morador: ${p.name}`);
    }
  }

  if (bundle.address.apply) {
    if (bundle.address.street) { next.street = bundle.address.street; applied.push('Endereço'); }
    if (bundle.address.addressNumber) { next.addressNumber = bundle.address.addressNumber; applied.push('Número'); }
    if (bundle.address.city) { next.city = bundle.address.city; applied.push('Cidade'); }
    if (bundle.address.state) { next.state = bundle.address.state; applied.push('Estado'); }
    if (bundle.address.zip) { next.zip = bundle.address.zip; applied.push('CEP'); }
  }

  const ex = bundle.extras;
  if (ex.schoolName) { next.schoolName = ex.schoolName; applied.push('Escola'); }
  if (ex.grade) { next.grade = ex.grade; applied.push('Série escolar'); }
  if (ex.weight) { next.weight = ex.weight; applied.push('Peso'); }
  if (ex.height) { next.height = ex.height; applied.push('Altura'); }
  if (ex.governmentBenefitName) { next.governmentBenefitName = ex.governmentBenefitName; applied.push('Benefício'); }
  if (ex.governmentBenefitAmount) { next.governmentBenefitAmount = ex.governmentBenefitAmount; applied.push('Valor benefício'); }
  if (ex.householdNetIncome) { next.householdNetIncome = ex.householdNetIncome; applied.push('Renda mensal'); }
  if (ex.housingPayment) { next.housingPayment = ex.housingPayment; applied.push('Aluguel/prestação'); }

  const missingCore: string[] = [];
  if (!next.name) missingCore.push('Nome do beneficiário');
  if (!next.birth && !next.unborn) missingCore.push('Data de nascimento');
  if (!next.motherName && !next.guardianName) missingCore.push('Mãe / Responsável');
  if (!next.street) missingCore.push('Endereço');
  if (!next.guardianPhone && !next.motherPhone) missingCore.push('Telefone');

  return { next, appliedFields: [...new Set(applied)], missingCore };
}
