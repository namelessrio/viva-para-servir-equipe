import { readSpreadsheet } from './spreadsheets';
import { age } from '../server/policy';

export type DocSlot =
  | 'beneficiary'
  | 'mother_guardian'
  | 'residence'
  | 'father'
  | 'household'
  | 'generic';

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
  neighborhood?: string;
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

export type StructuredDocExtraction = {
  engine: 'ai-vision' | 'local-ocr';
  model?: string;
  documentType: string;
  previewUrl: string;
  beneficiary: { name: string; birth: string; sex: string; sus: string };
  mother: { name: string; birth: string; cpf: string; rg: string; rgIssuer: string; phone: string; email: string };
  father: { name: string; birth: string; cpf: string; phone: string };
  guardian: { name: string; birth: string; cpf: string; rg: string; rgIssuer: string; phone: string; relationship: string };
  address: { street: string; addressNumber: string; neighborhood: string; city: string; state: string; zip: string };
  extras: {
    schoolName: string;
    grade: string;
    weight: string;
    height: string;
    governmentBenefitName: string;
    governmentBenefitAmount: string;
    householdNetIncome: string;
    housingPayment: string;
  };
  otherPeople: Array<{ name: string; birth: string; relationship: string }>;
  rawText: string;
};

const PT_MONTHS: Record<string, string> = {
  janeiro: '01',
  fevereiro: '02',
  marco: '03',
  abril: '04',
  maio: '05',
  junho: '06',
  julho: '07',
  agosto: '08',
  setembro: '09',
  outubro: '10',
  novembro: '11',
  dezembro: '12',
};

const PT_NUMS: Record<string, number> = {
  um: 1, primeiro: 1, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16,
  dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50,
  sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
};

function normText(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function parsePtWordNumber(raw: string): number | null {
  const clean = normText(raw).replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  if (/^\d+$/.test(raw.trim())) return Number(raw.trim());
  const parts = clean.split(' ').filter((w) => w && w !== 'e' && w !== 'de');
  let sum = 0;
  let matched = false;
  for (const w of parts) {
    if (PT_NUMS[w] !== undefined) {
      sum += PT_NUMS[w];
      matched = true;
    }
  }
  return matched ? sum : null;
}

function parsePtWrittenDate(text: string): string {
  const n = normText(text);
  // Matches e.g. "16 de julho de 2020" or "dezesseis dias do mes de julho de dois mil e vinte"
  const m1 = /\b(\d{1,2})\s+(?:dias?\s+do\s+mes\s+de\s+|de\s+)(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+(\d{4})\b/.exec(n);
  if (m1) {
    return `${m1[3]}-${PT_MONTHS[m1[2]]}-${m1[1].padStart(2, '0')}`;
  }
  const m2 = /\b([a-z\s]{2,28}?)\s+dias?\s+do\s+mes\s+de\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+(dois\s+mil(?:\s+e\s+[a-z\s]{2,28})?|mil\s+novecentos(?:\s+e\s+[a-z\s]{2,32})?|\d{4})\b/.exec(n);
  if (m2) {
    const day = parsePtWordNumber(m2[1]);
    const month = PT_MONTHS[m2[2]];
    let year: number | null = null;
    if (/^\d{4}$/.test(m2[3].trim())) {
      year = Number(m2[3].trim());
    } else if (m2[3].startsWith('dois mil')) {
      const rest = m2[3].replace(/^dois\s+mil\s*(?:e\s*)?/, '').trim();
      year = 2000 + (rest ? parsePtWordNumber(rest) || 0 : 0);
    } else if (m2[3].startsWith('mil novecentos')) {
      const rest = m2[3].replace(/^mil\s+novecentos\s*(?:e\s*)?/, '').trim();
      year = 1900 + (rest ? parsePtWordNumber(rest) || 0 : 0);
    }
    if (day && day >= 1 && day <= 31 && month && year && year >= 1920 && year <= 2035) {
      return `${year}-${month}-${String(day).padStart(2, '0')}`;
    }
  }
  return '';
}

function toIsoDate(raw: string): string {
  const s = String(raw || '').trim();
  const m1 = /(\d{2})[/.-](\d{2})[/.-](\d{4})/.exec(s);
  if (m1) {
    const y = Number(m1[3]);
    const mo = Number(m1[2]);
    const d = Number(m1[1]);
    if (y >= 1920 && y <= 2035 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${m1[3]}-${m1[2]}-${m1[1]}`;
    }
  }
  const m2 = /(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m2) return `${m2[1]}-${m2[2]}-${m2[3]}`;
  return parsePtWrittenDate(s);
}

function formatCpf(raw: string): string {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length !== 11) return String(raw || '').trim();
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

function formatCep(raw: string): string {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length !== 8) return String(raw || '').trim();
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

function guessAgeFromIso(iso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const now = new Date();
  return now.getFullYear() - Number(iso.slice(0, 4));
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
  return String(s || '')
    .replace(/^(nome(\s+completo)?(\s+d[ao]\s+(crian[cç]a|benefici[aá]ri[ao]|m[aã]e|pai|respons[aá]vel))?|benefici[aá]ri[ao]|m[aã]e|pai|respons[aá]vel|filia[cç][aã]o)\s*[:=-]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const UF_NAMES: Record<string, string> = {
  AL: 'Alagoas',
  PE: 'Pernambuco',
  BA: 'Bahia',
  SE: 'Sergipe',
  PB: 'Paraíba',
  RN: 'Rio Grande do Norte',
  CE: 'Ceará',
  PI: 'Piauí',
  MA: 'Maranhão',
  SP: 'São Paulo',
  RJ: 'Rio de Janeiro',
  MG: 'Minas Gerais',
};

function isLikelyHeaderNoise(line: string): boolean {
  return /^(rep[uú]blica|federativa|estado\s+d[eoa]|secretaria|cart[aã]o|minist[eé]rio|registro|certid[aã]o|documento|c[eé]dula|identidade|brasil|alagoas|canapi|v[aá]lida\s+em|territ[oó]rio|nacional|assinatura|titular|polegar|direito|filia[cç][aã]o|naturalidade|data\s+de|expedi[cç][aã]o|origem|carteira|habilita[cç][aã]o|sistema\s+[uú]nico|sa[uú]de|sus|equatorial|energia|casal|fatura|conta\s+de|vencimento|total\s+a\s+pagar)/i.test(
    line.trim()
  );
}

function looksLikePersonName(line: string): boolean {
  const s = line.trim();
  if (s.length < 6 || s.length > 75) return false;
  if (!/^[A-Za-zÀ-ÿ\s'.-]+$/.test(s)) return false;
  const words = s.split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;
  if (isLikelyHeaderNoise(s)) return false;
  return true;
}

/**
 * Resize/compress image file or render PDF page 1 to a clean JPEG data URL.
 */
export async function prepareDocumentDataUrl(file: File): Promise<string> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    const bytes = new Uint8Array(await file.arrayBuffer());
    const doc = await pdfjs.getDocument({ data: bytes }).promise;
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(2000, Math.round(viewport.width));
    canvas.height = Math.min(2600, Math.round((viewport.height * canvas.width) / viewport.width));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const scale = canvas.width / viewport.width;
    await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale: 2.0 * scale }), canvas } as any).promise;
    return canvas.toDataURL('image/jpeg', 0.9);
  }

  return new Promise<string>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1600;
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      } catch (e) {
        URL.revokeObjectURL(url);
        reject(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Não foi possível abrir a imagem selecionada.'));
    };
    img.src = url;
  });
}

/**
 * Canvas preprocessing for local Tesseract fallback:
 * - 'grayscale': contrast-stretched grayscale (best for colored IDs/RG/CNH/SUS)
 * - 'otsu': adaptive binary threshold (best for white-paper Certidão / Equatorial bills with shadows)
 */
async function preprocessForLocalOcr(dataUrl: string, mode: 'grayscale' | 'otsu' = 'grayscale'): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = img.width < 1300 ? Math.min(2.2, 1800 / Math.max(1, img.width)) : 1;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        let min = 255;
        let max = 0;
        const grays = new Uint8Array(w * h);
        const hist = new Uint32Array(256);
        for (let i = 0, p = 0; i < d.length; i += 4, p++) {
          const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
          grays[p] = g;
          hist[g]++;
          if (g < min) min = g;
          if (g > max) max = g;
        }
        if (mode === 'otsu') {
          const total = w * h;
          let sum = 0;
          for (let t = 0; t < 256; t++) sum += t * hist[t];
          let sumB = 0;
          let wB = 0;
          let maxVar = 0;
          let threshold = 128;
          for (let t = 0; t < 256; t++) {
            wB += hist[t];
            if (wB === 0) continue;
            const wF = total - wB;
            if (wF === 0) break;
            sumB += t * hist[t];
            const mB = sumB / wB;
            const mF = (sum - sumB) / wF;
            const between = wB * wF * (mB - mF) * (mB - mF);
            if (between > maxVar) {
              maxVar = between;
              threshold = t;
            }
          }
          for (let i = 0, p = 0; i < d.length; i += 4, p++) {
            const v = grays[p] > threshold ? 255 : 0;
            d[i] = d[i + 1] = d[i + 2] = v;
          }
        } else {
          const range = Math.max(1, max - min);
          for (let i = 0, p = 0; i < d.length; i += 4, p++) {
            let v = Math.round(((grays[p] - min) * 255) / range);
            v = v < 128 ? Math.max(0, Math.round(v * 0.85)) : Math.min(255, Math.round(128 + (v - 128) * 1.25));
            d[i] = d[i + 1] = d[i + 2] = v;
          }
        }
        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function scoreExtraction(e: StructuredDocExtraction): number {
  let score = 0;
  const fields = [
    e.beneficiary.name, e.beneficiary.birth, e.beneficiary.sus, e.beneficiary.sex,
    e.mother.name, e.mother.birth, e.mother.cpf, e.mother.rg, e.mother.rgIssuer, e.mother.phone,
    e.father.name, e.father.birth,
    e.address.street, e.address.addressNumber, e.address.city, e.address.zip,
  ];
  for (const f of fields) if (f) score += 2;
  if (e.otherPeople.length) score += 2;
  return score;
}

function emptyStructured(previewUrl: string, engine: 'ai-vision' | 'local-ocr', model?: string): StructuredDocExtraction {
  return {
    engine,
    model,
    documentType: '',
    previewUrl,
    beneficiary: { name: '', birth: '', sex: '', sus: '' },
    mother: { name: '', birth: '', cpf: '', rg: '', rgIssuer: '', phone: '', email: '' },
    father: { name: '', birth: '', cpf: '', phone: '' },
    guardian: { name: '', birth: '', cpf: '', rg: '', rgIssuer: '', phone: '', relationship: '' },
    address: { street: '', addressNumber: '', neighborhood: '', city: '', state: '', zip: '' },
    extras: {
      schoolName: '',
      grade: '',
      weight: '',
      height: '',
      governmentBenefitName: '',
      governmentBenefitAmount: '',
      householdNetIncome: '',
      housingPayment: '',
    },
    otherPeople: [],
    rawText: '',
  };
}

function normalizeAiStructured(raw: Record<string, any>, previewUrl: string, model?: string): StructuredDocExtraction {
  const base = emptyStructured(previewUrl, 'ai-vision', model);
  const s = (v: unknown) => String(v ?? '').trim();
  base.documentType = s(raw.documentType);
  base.rawText = s(raw.rawText);

  if (raw.beneficiary && typeof raw.beneficiary === 'object') {
    base.beneficiary.name = s(raw.beneficiary.name);
    base.beneficiary.birth = toIsoDate(s(raw.beneficiary.birth));
    const sx = s(raw.beneficiary.sex).toLowerCase();
    base.beneficiary.sex = sx.startsWith('f') ? 'Feminino' : sx.startsWith('m') ? 'Masculino' : '';
    base.beneficiary.sus = s(raw.beneficiary.sus).replace(/\D/g, '').slice(0, 15);
  }
  if (raw.mother && typeof raw.mother === 'object') {
    base.mother.name = s(raw.mother.name);
    base.mother.birth = toIsoDate(s(raw.mother.birth));
    base.mother.cpf = formatCpf(s(raw.mother.cpf));
    base.mother.rg = s(raw.mother.rg);
    base.mother.rgIssuer = s(raw.mother.rgIssuer);
    base.mother.phone = s(raw.mother.phone);
    base.mother.email = s(raw.mother.email);
  }
  if (raw.father && typeof raw.father === 'object') {
    base.father.name = s(raw.father.name);
    base.father.birth = toIsoDate(s(raw.father.birth));
    base.father.cpf = formatCpf(s(raw.father.cpf));
    base.father.phone = s(raw.father.phone);
  }
  if (raw.guardian && typeof raw.guardian === 'object') {
    base.guardian.name = s(raw.guardian.name);
    base.guardian.birth = toIsoDate(s(raw.guardian.birth));
    base.guardian.cpf = formatCpf(s(raw.guardian.cpf));
    base.guardian.rg = s(raw.guardian.rg);
    base.guardian.rgIssuer = s(raw.guardian.rgIssuer);
    base.guardian.phone = s(raw.guardian.phone);
    base.guardian.relationship = s(raw.guardian.relationship);
  }
  if (raw.address && typeof raw.address === 'object') {
    const st = s(raw.address.street);
    const nb = s(raw.address.neighborhood);
    base.address.street = nb && st && !normText(st).includes(normText(nb)) ? `${st}, ${nb}` : st || nb;
    base.address.addressNumber = s(raw.address.addressNumber);
    base.address.neighborhood = nb;
    base.address.city = s(raw.address.city);
    const rawState = s(raw.address.state);
    base.address.state = UF_NAMES[rawState.toUpperCase()] || rawState;
    base.address.zip = formatCep(s(raw.address.zip));
  }
  if (raw.extras && typeof raw.extras === 'object') {
    base.extras.schoolName = s(raw.extras.schoolName);
    base.extras.grade = s(raw.extras.grade);
    base.extras.weight = s(raw.extras.weight);
    base.extras.height = s(raw.extras.height);
    base.extras.governmentBenefitName = s(raw.extras.governmentBenefitName);
    base.extras.governmentBenefitAmount = s(raw.extras.governmentBenefitAmount);
    base.extras.householdNetIncome = s(raw.extras.householdNetIncome);
    base.extras.housingPayment = s(raw.extras.housingPayment);
  }
  if (Array.isArray(raw.otherPeople)) {
    base.otherPeople = raw.otherPeople
      .filter((p: any) => p && s(p.name))
      .map((p: any) => ({
        name: s(p.name),
        birth: toIsoDate(s(p.birth)),
        relationship: s(p.relationship),
      }));
  }
  return base;
}

/**
 * Slot-aware Brazilian document parser for local OCR fallback.
 */
export function parseBrazilianTextForSlot(text: string, slot: DocSlot, previewUrl = ''): StructuredDocExtraction {
  const out = emptyStructured(previewUrl, 'local-ocr');
  out.rawText = text;
  const normalized = text.replace(/\r/g, '');
  const lines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);

  const cpfs = [...normalized.matchAll(/\b(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\b/g)].map((m) => formatCpf(m[1]));
  const susMatch = /\b([789]\d{2}\s?\d{4}\s?\d{4}\s?\d{4})\b/.exec(normalized);
  const sus = susMatch ? susMatch[1].replace(/\D/g, '') : '';
  const allDates = [
    ...normalized.matchAll(/\b(\d{2}[/.-]\d{2}[/.-]\d{4}|\d{4}-\d{2}-\d{2})\b/g),
  ]
    .map((m) => toIsoDate(m[1]))
    .filter(Boolean);
  const writtenDate = parsePtWrittenDate(normalized);
  const birth = writtenDate || allDates[0] || '';

  const rgMatch =
    /(?:RG|REGISTRO\s+GERAL|DOC\.?\s*IDENTIDADE|IDENTIDADE)\s*[:=-]?\s*([0-9.\-]{5,15})/i.exec(normalized);
  const issuerMatch = /\b(SSP|PC|SDS|DETRAN|SESP|IGP|IIAL|SEDS|PM)\s*[-/]?\s*([A-Z]{2})\b/i.exec(normalized);
  const rg = rgMatch?.[1]?.trim() || '';
  const rgIssuer = issuerMatch ? `${issuerMatch[1].toUpperCase()}/${issuerMatch[2].toUpperCase()}` : '';

  const phoneMatch = /(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?9\d{4}[-.\s]?\d{4}\b/.exec(normalized);
  const phone = phoneMatch?.[0]?.trim() || '';
  const emailMatch = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.exec(normalized);
  const email = emailMatch?.[0] || '';
  const sex = /\bfeminin/i.test(normalized) ? 'Feminino' : /\bmasculin/i.test(normalized) ? 'Masculino' : '';

  // Find labeled name or first clean full name
  let holderName = '';
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^nome(\s+e\s+sobrenome|\s+completo)?\s*[:=-]?\s*$/i.test(l) && lines[i + 1] && looksLikePersonName(lines[i + 1])) {
      holderName = lines[i + 1];
      break;
    }
    if (/^nome(\s+e\s+sobrenome|\s+completo)?\s*[:=-]\s*\S/i.test(l)) {
      const c = cleanName(l);
      if (looksLikePersonName(c)) {
        holderName = c;
        break;
      }
    }
  }
  if (!holderName) {
    holderName = lines.find((l) => looksLikePersonName(l)) || '';
  }

  // Detect filiação (useful for child's birth cert / RG)
  let filiacaoMother = '';
  let filiacaoFather = '';
  const filIdx = lines.findIndex((l) => /filia[cç][aã]o/i.test(l));
  if (filIdx >= 0) {
    const nextNames = lines.slice(filIdx + 1, filIdx + 5).filter((l) => looksLikePersonName(l));
    if (nextNames.length >= 2) {
      filiacaoFather = nextNames[0];
      filiacaoMother = nextNames[1];
    } else if (nextNames.length === 1) {
      filiacaoMother = nextNames[0];
    }
  }

  // Address detection (Equatorial, Casal, Correios, or plain pasted address)
  const cepMatch = /\b(\d{5}-\d{3})\b/.exec(normalized) || /CEP\s*[:=-]?\s*(\d{5}-?\d{3})/i.exec(normalized);
  if (cepMatch) out.address.zip = formatCep(cepMatch[1]);
  const streetLine =
    lines.find((l) =>
      /^(endere[cç]o|rua|r\.|av\.?|avenida|travessa|tv\.?|loteamento|lot\.?|conj\.?|conjunto|s[ií]tio|povoado|fazenda|pra[cç]a|estrada|rodovia|alameda|bairro|centro)\b/i.test(l)
    ) ||
    (slot === 'residence'
      ? lines.find((l) => !/^cep\s*[:=-]?\s*\d/i.test(l) && !/^\d{5}-?\d{3}$/.test(l) && l.length >= 4)
      : undefined);
  if (streetLine) {
    const cleaned = streetLine
      .replace(/^endere[cç]o\s*[:=-]\s*/i, '')
      .replace(/\bCEP\s*[:=-]?\s*\d{5}-?\d{3}\b/i, '')
      .replace(/\s*,\s*$/, '')
      .trim();
    out.address.street = cleaned;
    const numMatch = /(?:n[º°o.]*\s*|,\s*)(\d+[a-zA-Z]?|s\/n)\b/i.exec(cleaned);
    if (numMatch) out.address.addressNumber = numMatch[1];
  }
  const cityUfMatch = /\b([A-Za-zÀ-ÿ\s]{3,30})\s*[-/]\s*(AL|PE|BA|SE|PB|RN|CE|SP|RJ|MG)\b/.exec(normalized);
  if (cityUfMatch) {
    out.address.city = cityUfMatch[1].trim();
    out.address.state = UF_NAMES[cityUfMatch[2].toUpperCase()] || cityUfMatch[2].toUpperCase();
  } else {
    const knownCity = /\b(canapi|mata grande|inhapi|delmiro gouveia|macei[oó]|arapiraca|santana do ipanema|paulo afonso)\b/i.exec(normalized);
    if (knownCity) {
      out.address.city = knownCity[1].replace(/\b\w/g, (c) => c.toUpperCase());
      if (!out.address.state) out.address.state = 'Alagoas';
    }
  }
  if (!out.address.state && /\balagoas\b/i.test(normalized)) out.address.state = 'Alagoas';

  if (slot === 'beneficiary') {
    out.documentType = sus ? 'Cartão SUS' : /certid[aã]o/i.test(normalized) ? 'Certidão de Nascimento' : 'Beneficiário';
    out.beneficiary = { name: holderName, birth, sex, sus };
    if (filiacaoMother) out.mother.name = filiacaoMother;
    if (filiacaoFather) out.father.name = filiacaoFather;
  } else if (slot === 'mother_guardian') {
    out.documentType = /habilita[cç][aã]o|cnh/i.test(normalized) ? 'CNH' : 'Mãe / Responsável';
    out.mother = { name: holderName, birth, cpf: cpfs[0] || '', rg, rgIssuer, phone, email };
  } else if (slot === 'residence') {
    out.documentType = 'Endereço';
  } else if (slot === 'father') {
    out.documentType = 'Pai';
    out.father = { name: holderName, birth, cpf: cpfs[0] || '', phone };
  } else if (slot === 'household') {
    out.documentType = 'Moradores';
    for (const ln of lines) {
      const lDate = toIsoDate(ln);
      const relMatch = /\b(pai|m[aã]e|irm[aã]o|irm[aã]|av[oóô]|tio|tia|primo|prima|padrasto|madrasta|cunhad[ao]|sobrinh[ao])\b/i.exec(ln);
      const cleanedLine = ln
        .replace(/\b\d{2}[/.-]\d{2}[/.-]\d{4}\b/g, '')
        .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '')
        .replace(/\b\d{1,2}\s*anos?\b/gi, '')
        .replace(/\b(pai|m[aã]e|irm[aã]o|irm[aã]|av[oóô]|tio|tia|primo|prima|padrasto|madrasta|cunhad[ao]|sobrinh[ao])\b/gi, '')
        .replace(/[,;:\-|/]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanedLine.length >= 3) {
        out.otherPeople.push({
          name: cleanedLine,
          birth: lDate,
          relationship: relMatch ? relMatch[1][0].toUpperCase() + relMatch[1].slice(1).toLowerCase() : 'Morador',
        });
      }
    }
    if (!out.otherPeople.length && holderName) {
      out.otherPeople.push({ name: holderName, birth, relationship: 'Morador' });
    }
  } else {
    out.documentType = 'Documento';
    out.beneficiary = { name: holderName, birth, sex, sus };
    if (cpfs[0]) out.mother.cpf = cpfs[0];
  }

  return out;
}

/**
 * Primary high-accuracy document reader for a specific slot:
 * 1) Prepares crisp image (handles both images & PDFs)
 * 2) Calls server Vision AI (/api/vps2/ocr via Vercel AI Gateway)
 * 3) Falls back automatically to Canvas-preprocessed Tesseract.js if Vision AI is unavailable
 */
export async function extractDocumentForSlot(
  file: File,
  slot: DocSlot,
  onProgress?: (status: string) => void
): Promise<StructuredDocExtraction> {
  onProgress?.('Preparando documento…');
  const dataUrl = await prepareDocumentDataUrl(file);

  onProgress?.('Lendo documento com visão inteligente…');
  try {
    const res = await fetch('/api/vps2/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot, imageDataUrl: dataUrl, fileName: file.name }),
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.ok && json?.data) {
        return normalizeAiStructured(json.data, dataUrl, json.model);
      }
    }
  } catch {
    // Fall through to local OCR
  }

  onProgress?.('Melhorando contraste da imagem para leitura local…');
  const enhancedGray = await preprocessForLocalOcr(dataUrl, 'grayscale');
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('por', 1, {
    logger: (m: any) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(`Lendo texto (OCR local)… ${Math.round(m.progress * 100)}%`);
      }
    },
  });
  try {
    const pass1 = await worker.recognize(enhancedGray);
    const parsed1 = parseBrazilianTextForSlot(pass1.data.text || '', slot, dataUrl);
    const score1 = scoreExtraction(parsed1);
    if (score1 >= 4 && (pass1.data.confidence || 0) >= 65) {
      return parsed1;
    }
    onProgress?.('Fazendo 2ª leitura em alto contraste…');
    const enhancedOtsu = await preprocessForLocalOcr(dataUrl, 'otsu');
    const pass2 = await worker.recognize(enhancedOtsu);
    const parsed2 = parseBrazilianTextForSlot(pass2.data.text || '', slot, dataUrl);
    const score2 = scoreExtraction(parsed2);
    if (score2 > score1 || (score2 === score1 && (pass2.data.confidence || 0) > (pass1.data.confidence || 0))) {
      return parsed2;
    }
    return parsed1;
  } finally {
    await worker.terminate();
  }
}

/**
 * Directly applies a slot extraction to the BR registration form state.
 */
export function applySlotExtractionToForm(
  current: Record<string, any>,
  slot: DocSlot,
  res: StructuredDocExtraction,
  options?: { guardianIsMother?: boolean }
): { next: Record<string, any>; appliedFields: string[]; missingCore: string[] } {
  const next: Record<string, any> = {
    ...current,
    household: Array.isArray(current.household) ? current.household.map((m: any) => ({ ...m })) : [],
  };
  const applied: string[] = [];
  const guardianIsMother = options?.guardianIsMother ?? String(current.guardianIsMother || 'Sim').toLowerCase() !== 'não';

  const upsertHousehold = (
    matcher: (m: any) => boolean,
    entry: Record<string, any>,
    prepend = false
  ) => {
    const idx = next.household.findIndex(matcher);
    if (idx >= 0) {
      next.household[idx] = {
        ...next.household[idx],
        ...Object.fromEntries(Object.entries(entry).filter(([, v]) => v !== '' && v !== undefined)),
      };
    } else if (prepend) {
      next.household.unshift(entry);
    } else {
      next.household.push(entry);
    }
  };

  if (slot === 'beneficiary' || slot === 'generic') {
    const b = res.beneficiary;
    if (b.name) { next.name = b.name; applied.push('Nome do beneficiário'); }
    if (b.birth) { next.birth = b.birth; next.unborn = false; applied.push('Nascimento do beneficiário'); }
    if (b.sex) { next.sex = b.sex; applied.push('Gênero'); }
    if (b.sus) { next.sus = b.sus; applied.push('Cartão SUS'); }
    if (b.name) {
      upsertHousehold(
        (m) => m.source === 'child' || /crian[cç]a inscrita|benefici/i.test(m.relationship || ''),
        { source: 'child', name: b.name, birth: b.birth || next.birth || '', age: '', relationship: 'Criança inscrita', role: '', codeBr: next.codeBr || '', isCaregiver: false },
        true
      );
    }
    // Filiação detected on child's birth cert / RG fills mother & father if not already set
    if (res.mother.name && !next.motherName) {
      next.motherName = res.mother.name;
      applied.push('Nome da mãe (filiação)');
      if (guardianIsMother && !next.guardianName) {
        next.guardianIsMother = 'Sim';
        next.guardianName = res.mother.name;
        next.guardianRelationship = 'Mãe';
      }
      upsertHousehold(
        (m) => m.source === 'mother' || m.source === 'guardian' || /^m[aã]e$/i.test(m.relationship || ''),
        { source: 'mother', name: res.mother.name, birth: next.motherBirth || '', age: '', relationship: 'Mãe', role: guardianIsMother ? 'Responsável principal' : '', codeBr: '', isCaregiver: true }
      );
    }
    if (res.father.name && !next.fatherName) {
      next.fatherName = res.father.name;
      applied.push('Nome do pai (filiação)');
    }
  }

  if (slot === 'mother_guardian' || slot === 'generic') {
    const m = res.mother.name || res.mother.cpf || res.mother.rg || res.mother.birth ? res.mother : res.guardian;
    if (guardianIsMother) {
      next.guardianIsMother = 'Sim';
      next.guardianRelationship = 'Mãe';
      if (m.name) { next.motherName = m.name; next.guardianName = m.name; applied.push('Nome da mãe / responsável'); }
      if (m.birth) { next.motherBirth = m.birth; next.guardianBirth = m.birth; applied.push('Nascimento da mãe'); }
      if (m.cpf) { next.motherCpf = m.cpf; next.guardianCpf = m.cpf; applied.push('CPF da mãe'); }
      if (m.rg) { next.guardianRg = m.rg; applied.push('RG da responsável'); }
      if (m.rgIssuer) { next.guardianRgIssuer = m.rgIssuer; applied.push('Órgão expedidor'); }
      if (m.phone) { next.motherPhone = m.phone; next.guardianPhone = m.phone; applied.push('Telefone'); }
      if ('email' in m && m.email) { next.contactEmail = m.email; applied.push('E-mail'); }
      if (m.name) {
        upsertHousehold(
          (h) => h.source === 'mother' || h.source === 'guardian' || /^m[aã]e$/i.test(h.relationship || ''),
          { source: 'mother', name: m.name, birth: m.birth || next.motherBirth || '', age: '', relationship: 'Mãe', role: 'Responsável principal', codeBr: '', isCaregiver: true }
        );
      }
    } else {
      next.guardianIsMother = 'Não';
      if (m.name) { next.guardianName = m.name; applied.push('Nome do responsável'); }
      if (m.birth) { next.guardianBirth = m.birth; applied.push('Nascimento do responsável'); }
      if (m.cpf) { next.guardianCpf = m.cpf; applied.push('CPF do responsável'); }
      if (m.rg) { next.guardianRg = m.rg; applied.push('RG do responsável'); }
      if (m.rgIssuer) { next.guardianRgIssuer = m.rgIssuer; applied.push('Órgão expedidor'); }
      if (m.phone) { next.guardianPhone = m.phone; applied.push('Telefone do responsável'); }
      if (m.name) {
        upsertHousehold(
          (h) => h.source === 'guardian',
          { source: 'guardian', name: m.name, birth: m.birth || '', age: '', relationship: next.guardianRelationship || 'Responsável', role: 'Responsável principal', codeBr: '', isCaregiver: true }
        );
      }
    }
  }

  if (slot === 'residence' || slot === 'generic') {
    const a = res.address;
    if (a.street) { next.street = a.street; applied.push('Endereço / Rua'); }
    if (a.addressNumber) { next.addressNumber = a.addressNumber; applied.push('Número'); }
    if (a.city) { next.city = a.city; applied.push('Cidade'); }
    if (a.state) { next.state = a.state; applied.push('Estado'); }
    if (a.zip) { next.zip = a.zip; applied.push('CEP'); }
  }

  if (slot === 'father') {
    const f = res.father.name || res.father.birth || res.father.phone ? res.father : res.mother;
    if (f.name) { next.fatherName = f.name; applied.push('Nome do pai'); }
    if (f.birth) { next.fatherBirth = f.birth; applied.push('Nascimento do pai'); }
    if (f.phone) { next.fatherPhone = f.phone; applied.push('Telefone do pai'); }
    if (f.name) {
      upsertHousehold(
        (h) => h.source === 'father' || /^pai$/i.test(h.relationship || ''),
        { source: 'father', name: f.name, birth: f.birth || '', age: '', relationship: 'Pai', role: '', codeBr: '', isCaregiver: true }
      );
    }
  }

  if (slot === 'household') {
    const list = res.otherPeople.length
      ? res.otherPeople
      : res.beneficiary.name
        ? [{ name: res.beneficiary.name, birth: res.beneficiary.birth, relationship: 'Morador' }]
        : res.mother.name
          ? [{ name: res.mother.name, birth: res.mother.birth, relationship: 'Morador' }]
          : [];
    for (const p of list) {
      if (!p.name) continue;
      upsertHousehold(
        (h) => normText(h.name || '') === normText(p.name),
        { source: 'other', name: p.name, birth: p.birth || '', age: '', relationship: p.relationship || 'Morador', role: '', codeBr: '', isCaregiver: false }
      );
      applied.push(`Morador: ${p.name}`);
    }
  }

  const missingCore: string[] = [];
  if (!next.name) missingCore.push('Nome do beneficiário');
  if (!next.birth && !next.unborn) missingCore.push('Data de nascimento');
  if (!next.motherName && !next.guardianName) missingCore.push('Mãe / Responsável');
  if (!next.street) missingCore.push('Endereço');
  if (!next.guardianPhone && !next.motherPhone) missingCore.push('Telefone');

  return { next, appliedFields: [...new Set(applied)], missingCore };
}

function cleanFieldVal(raw: string): string {
  const v = String(raw || '').trim();
  if (/^(n[aã]o\s+informad[oa]|n\/a|nenhum[a]?|-|—)$/i.test(v)) return '';
  return v;
}

function parseSexVal(raw: string): string {
  const v = normText(raw);
  if (v.startsWith('m')) return 'Masculino';
  if (v.startsWith('f')) return 'Feminino';
  if (v.includes('gestac')) return 'Em gestação';
  return '';
}

function detectSectionType(line: string): 'guardian' | 'beneficiary' | 'address' | 'father' | 'mother' | 'income' | 'household' | null {
  const n = normText(line).replace(/^\d+\s*[.)\-:]\s*/, '').trim();
  if (/^(dados\s+d[ao]\s+)?(beneficiari[oa]|participante|crianca)/.test(n) && !line.includes(':')) return 'beneficiary';
  if (/^(dados\s+d[ao]\s+)?responsavel/.test(n) && !line.includes(':')) return 'guardian';
  if (/^(dados\s+d[ao]\s+)?mae\b/.test(n) && !line.includes(':')) return 'mother';
  if (/^(dados\s+d[ao]\s+)?pai\b/.test(n) && !line.includes(':')) return 'father';
  if (/^(dados\s+d[ao]\s+)?(residencia|endereco|domicilio|moradia)/.test(n) && !line.includes(':')) return 'address';
  if (/^(dados\s+de\s+)?(renda|financeiro|beneficio)/.test(n) && !line.includes(':')) return 'income';
  if (/^(moradores|membros\s+da\s+(familia|residencia))/.test(n) && !line.includes(':')) return 'household';
  return null;
}

export function extractFromText(text: string, sourceLabel = 'Texto / Documento'): SmartImportBundle {
  const normalized = text.replace(/\r/g, '');
  const lines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);

  const people: ExtractedPerson[] = [];
  const address: ExtractedAddress = {
    street: '',
    addressNumber: '',
    neighborhood: '',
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

  const upsertPerson = (incoming: Partial<ExtractedPerson> & { role: PersonRoleTarget; name?: string }) => {
    const cleanN = cleanFieldVal(incoming.name || '');
    const existing = people.find(
      (p) =>
        (cleanN && normText(p.name) === normText(cleanN)) ||
        (p.role === incoming.role && incoming.role !== 'household')
    );
    if (existing) {
      if (cleanN && !existing.name) existing.name = cleanN;
      if (incoming.birth && !existing.birth) existing.birth = incoming.birth;
      if (incoming.cpf && !existing.cpf) existing.cpf = incoming.cpf;
      if (incoming.rg && !existing.rg) existing.rg = incoming.rg;
      if (incoming.rgIssuer && !existing.rgIssuer) existing.rgIssuer = incoming.rgIssuer;
      if (incoming.phone && !existing.phone) existing.phone = incoming.phone;
      if (incoming.sus && !existing.sus) existing.sus = incoming.sus;
      if (incoming.email && !existing.email) existing.email = incoming.email;
      if (incoming.sex && !existing.sex) existing.sex = incoming.sex;
      if (incoming.relationship && !existing.relationship) existing.relationship = incoming.relationship;
      if (incoming.role === 'mother_guardian' && (existing.role === 'mother' || existing.role === 'guardian')) {
        existing.role = 'mother_guardian';
        existing.suggestedRole = 'mother_guardian';
      }
      return existing;
    }
    const created: ExtractedPerson = {
      id: `imp-${Date.now()}-${people.length}`,
      sourceLabel: incoming.sourceLabel || sourceLabel,
      name: cleanN,
      birth: incoming.birth || '',
      cpf: incoming.cpf || '',
      rg: incoming.rg || '',
      rgIssuer: incoming.rgIssuer || '',
      phone: incoming.phone || '',
      sus: incoming.sus || '',
      email: incoming.email || '',
      sex: incoming.sex || '',
      suggestedRole: incoming.role,
      role: incoming.role,
      relationship:
        incoming.relationship ||
        (incoming.role === 'mother_guardian' || incoming.role === 'mother'
          ? 'Mãe'
          : incoming.role === 'father'
            ? 'Pai'
            : incoming.role === 'beneficiary'
              ? 'Criança inscrita'
              : ''),
    };
    people.push(created);
    return created;
  };

  // First pass: check if the text uses structured section headings (e.g., "1. Dados do responsável", "2. Dados do beneficiário/participante", "3. Dados da residência")
  const hasSectionHeaders = lines.some((l) => detectSectionType(l) !== null);
  const noteParts: string[] = [];

  if (hasSectionHeaders) {
    type SectionKind = 'guardian' | 'beneficiary' | 'address' | 'father' | 'mother' | 'income' | 'household' | 'generic';
    const sections: Array<{ kind: SectionKind; title: string; lines: string[] }> = [];
    let current: { kind: SectionKind; title: string; lines: string[] } = { kind: 'generic', title: sourceLabel, lines: [] };

    for (const line of lines) {
      const sec = detectSectionType(line);
      if (sec) {
        if (current.lines.length) sections.push(current);
        current = { kind: sec, title: line, lines: [] };
      } else {
        current.lines.push(line);
      }
    }
    if (current.lines.length) sections.push(current);

    let streetPart = '';
    let bairroPart = '';
    let compPart = '';

    for (const sec of sections) {
      const kvPairs: Array<[string, string]> = [];
      for (const l of sec.lines) {
        const m = /^([^:]{2,60}):\s*(.*)$/.exec(l);
        if (m) kvPairs.push([normText(m[1]).trim(), m[2].trim()]);
      }

      if (sec.kind === 'address') {
        for (const [k, rawV] of kvPairs) {
          const v = cleanFieldVal(rawV);
          if (!v) continue;
          if (/^(logradouro|rua|endereco|avenida)$/.test(k)) streetPart = v;
          else if (/^(numero|n|nº|nro)$/.test(k)) address.addressNumber = v;
          else if (/^bairro$/.test(k)) bairroPart = v;
          else if (/^complemento$/.test(k)) compPart = v;
          else if (/^(municipio|cidade)$/.test(k)) address.city = v;
          else if (/^(estado|uf)$/.test(k)) address.state = UF_NAMES[v.toUpperCase()] || v;
          else if (/^cep$/.test(k)) address.zip = formatCep(v);
          else if (/comprovante|titular|referencia/.test(k)) noteParts.push(`${k}: ${v}`);
        }
        continue;
      }

      if (sec.kind === 'guardian' || sec.kind === 'mother' || sec.kind === 'father' || sec.kind === 'beneficiary') {
        const personData: Partial<ExtractedPerson> & { role: PersonRoleTarget } = {
          sourceLabel: sec.title,
          role:
            sec.kind === 'beneficiary'
              ? 'beneficiary'
              : sec.kind === 'father'
                ? 'father'
                : sec.kind === 'mother'
                  ? 'mother_guardian'
                  : 'guardian',
        };
        let secMotherName = '';
        let secFatherName = '';
        for (const [k, rawV] of kvPairs) {
          const v = cleanFieldVal(rawV);
          if (!v) continue;
          if (/^(nome|nome completo)$/.test(k)) personData.name = v;
          else if (/^nome da mae$/.test(k)) secMotherName = v;
          else if (/^nome do pai$/.test(k)) secFatherName = v;
          else if (/^(data de nascimento|nascimento)$/.test(k)) {
            const iso = toIsoDate(v);
            if (iso) personData.birth = iso;
          }
          else if (/^(sexo|genero)$/.test(k)) personData.sex = parseSexVal(v);
          else if (/^(cpf\/rg|cpf|rg)$/.test(k)) {
            const digits = v.replace(/\D/g, '');
            if (k === 'cpf' || (k === 'cpf/rg' && digits.length === 11)) {
              personData.cpf = formatCpf(v);
            } else if (k === 'rg') {
              personData.rg = v;
            } else if (digits.length === 11) {
              personData.cpf = formatCpf(v);
            } else {
              personData.rg = v;
            }
          } else if (/^(orgao emissor|orgao expedidor|expedid)/.test(k)) personData.rgIssuer = v;
          else if (/^(telefone|celular|whatsapp|contato)$/.test(k)) personData.phone = v;
          else if (/^(e-?mail)$/.test(k)) personData.email = v;
          else if (/^(sus|cartao sus|cns)$/.test(k)) personData.sus = v.replace(/\D/g, '');
          else if (/^parentesco/.test(k)) {
            personData.relationship = v;
            if (sec.kind === 'guardian' && normText(v).includes('mae')) {
              personData.role = 'mother_guardian';
            }
          } else if (/certidao|matricula|naturalidade|data de registro/.test(k)) {
            noteParts.push(`${sec.kind === 'beneficiary' ? 'Beneficiário' : 'Responsável'} · ${k}: ${v}`);
          }
        }
        // If beneficiary had CPF, preserve in notes too since Compassion form has no beneficiary CPF box
        if (sec.kind === 'beneficiary' && personData.cpf) {
          noteParts.push(`CPF do beneficiário: ${personData.cpf}`);
        }
        if (personData.name || personData.birth || personData.cpf || personData.rg) {
          upsertPerson(personData);
        }
        if (secMotherName) {
          upsertPerson({ sourceLabel: 'Filiação (Mãe)', role: 'mother_guardian', name: secMotherName, relationship: 'Mãe' });
        }
        if (secFatherName) {
          upsertPerson({ sourceLabel: 'Filiação (Pai)', role: 'father', name: secFatherName, relationship: 'Pai' });
        }
      }
    }

    const fullStreet = [streetPart, bairroPart, compPart].filter(Boolean).join(', ');
    if (fullStreet) address.street = fullStreet;
    if (bairroPart) address.neighborhood = bairroPart;
    if (address.street || address.zip || address.city || address.addressNumber) address.apply = true;
    if (noteParts.length) extras.notes = noteParts.join(' | ');
  }

  // Global address & extras extraction (works for both structured and free-form text)
  if (!address.zip) {
    const cepMatch = /\b(\d{5}-?\d{3})\b/.exec(normalized);
    if (cepMatch) address.zip = formatCep(cepMatch[1]);
  }
  if (!address.street) {
    const streetLine = lines.find((l) => /^(logradouro|endere[cç]o|rua|av\.?|avenida|travessa|loteamento|s[ií]tio|povoado|pra[cç]a)\b/i.test(l));
    if (streetLine) {
      const cleaned = streetLine.replace(/^(logradouro|endere[cç]o)\s*[:=-]\s*/i, '').trim();
      address.street = cleaned;
      const numMatch = /(?:n[º°o.]*\s*|,\s*)(\d+[a-zA-Z]?|s\/n)\b/i.exec(cleaned);
      if (numMatch && !address.addressNumber) address.addressNumber = numMatch[1];
    }
  }
  if (!address.city) {
    const cityMatch = /\b(canapi|mata grande|inhapi|delmiro gouveia|macei[oó]|arapiraca)\b/i.exec(normalized);
    if (cityMatch) address.city = cityMatch[1][0].toUpperCase() + cityMatch[1].slice(1).toLowerCase();
  }
  if (!address.state && /\b(alagoas|\bAL\b)/i.test(normalized)) address.state = 'Alagoas';
  if (address.street || address.zip || address.city) address.apply = true;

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

  if (hasSectionHeaders && people.length > 0) {
    return { rawText: text, people, address, extras };
  }

  // Fallback for free-form / unstructured pasted text (WhatsApp / notes)
  const blocks = normalized.split(/\n\s*\n+/).map((b) => b.trim()).filter(Boolean);
  const extractBlock = (blockText: string, labelHint: string, idx: number) => {
    const bLines = blockText.split('\n').map((l) => l.trim()).filter(Boolean);
    const cpfs = [...blockText.matchAll(/\b(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\b/g)].map((m) => formatCpf(m[1]));
    const susMatches = [...blockText.matchAll(/\b([789]\d{2}\s?\d{4}\s?\d{4}\s?\d{4})\b/g)].map((m) => m[1].replace(/\D/g, ''));
    const dates = [...blockText.matchAll(/\b(\d{2}[/.-]\d{2}[/.-]\d{4}|\d{4}-\d{2}-\d{2})\b/g)].map((m) => toIsoDate(m[1])).filter(Boolean);
    const phones = [...blockText.matchAll(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?9?\d{4}[-.\s]?\d{4}\b/g)]
      .map((m) => m[0].trim())
      .filter((p) => p.replace(/\D/g, '').length >= 10 && p.replace(/\D/g, '').length <= 13);
    const emails = [...blockText.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)].map((m) => m[0]);
    const rgMatch = /\bRG\s*[:=-]?\s*([0-9.\-A-Za-z]{5,15})(?:\s*[-/]\s*([A-Z]{2,6}(?:\/[A-Z]{2})?))?/i.exec(blockText);

    const labeledLines = bLines.filter((l) =>
      /^(nome(\s+completo)?(\s+d[ao]\s+(crian[cç]a|benefici[aá]ri[ao]|m[aã]e|pai|respons[aá]vel))?|benefici[aá]ri[ao]|crian[cç]a|m[aã]e|pai|respons[aá]vel)\s*[:=-]/i.test(l)
    );

    if (labeledLines.length > 1) {
      labeledLines.forEach((line, li) => {
        const name = cleanName(line);
        if (!name || name.length < 3) return;
        const lineDate = /(\d{2}[/.-]\d{2}[/.-]\d{4}|\d{4}-\d{2}-\d{2})/.exec(line);
        const lineCpf = /\b(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\b/.exec(line);
        const lineSus = /\b([789]\d{2}\s?\d{4}\s?\d{4}\s?\d{4})\b/.exec(line);
        const linePhone = /(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?9?\d{4}[-.\s]?\d{4}\b/.exec(line);
        const lineRg = /\bRG\s*[:=-]?\s*([0-9.\-A-Za-z]{5,15})(?:\s*[-/\s]+([A-Z]{2,6}(?:\/[A-Z]{2})?))?/i.exec(line);
        const birth = lineDate ? toIsoDate(lineDate[1]) : dates[li] || '';
        const role = guessRoleFromContext(line, birth, people.length);
        upsertPerson({
          sourceLabel: `${labelHint} · ${line.split(/[:=-]/)[0].trim()}`,
          name: name.split(',')[0].trim(),
          birth,
          cpf: lineCpf ? formatCpf(lineCpf[1]) : cpfs[li] || '',
          rg: lineRg ? lineRg[1] : '',
          rgIssuer: lineRg ? lineRg[2] || '' : '',
          phone: linePhone ? linePhone[0].trim() : phones[li] || phones[0] || '',
          sus: lineSus ? lineSus[1].replace(/\D/g, '') : role === 'beneficiary' ? susMatches[0] || '' : '',
          email: emails[0] || '',
          sex: /\bfeminin/i.test(line) ? 'Feminino' : /\bmasculin/i.test(line) ? 'Masculino' : '',
          role,
        });
      });
      return;
    }

    let name = '';
    const explicitName = bLines.find((l) => /^(nome|benefici[aá]ri[ao]|crian[cç]a|m[aã]e|pai|respons[aá]vel)\s*[:=-]/i.test(l));
    if (explicitName) {
      name = cleanName(explicitName);
    } else {
      const candidate = bLines.find((l) => looksLikePersonName(l));
      if (candidate) name = candidate;
    }

    if (name || cpfs[0] || susMatches[0] || dates[0] || rgMatch) {
      const role = guessRoleFromContext(labelHint + ' ' + (explicitName || ''), dates[0] || '', idx);
      upsertPerson({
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
        role,
      });
    }
  };

  blocks.forEach((b, i) => extractBlock(b, sourceLabel, i));
  return { rawText: text, people, address, extras };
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
  bundle: SmartImportBundle,
  today = new Date().toISOString().slice(0, 10)
): { next: Record<string, any>; appliedFields: string[]; missingCore: string[] } {
  const next: Record<string, any> = {
    ...current,
    household: Array.isArray(current.household) ? current.household.map((m: any) => ({ ...m })) : [],
  };
  const applied: string[] = [];

  for (const p of bundle.people) {
    if (p.role === 'ignore') continue;
    if (p.role === 'beneficiary') {
      if (p.name) {
        next.name = p.name;
        if (!next.preferredName) next.preferredName = p.name.split(/\s+/)[0];
        applied.push('Nome do beneficiário');
      }
      if (p.birth) {
        next.birth = p.birth;
        next.unborn = false;
        const a = age(p.birth, today);
        if (a !== null) {
          next.fundingType = 'Apadrinhamento';
          next.serviceType = a < 3 ? 'Atendimento no Lar' : 'Atendimento no Projeto';
        }
        applied.push('Nascimento do beneficiário');
      }
      if (p.sus) { next.sus = p.sus; applied.push('Cartão SUS'); }
      if (p.sex) { next.sex = p.sex; applied.push('Gênero'); }
      if (p.name) {
        const idx = next.household.findIndex((m: any) => m.source === 'child');
        const entry = { source: 'child', name: p.name, birth: p.birth || next.birth || '', age: p.birth ? String(age(p.birth, today) ?? '') : '', relationship: 'Criança inscrita', role: '', codeBr: next.codeBr || '', isCaregiver: false };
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
        if (p.rgIssuer) { next.guardianRgIssuer = p.rgIssuer; applied.push('Órgão expedidor'); }
      }
      if (p.name) {
        const idx = next.household.findIndex((m: any) => m.source === 'mother' || m.source === 'guardian' || /m[aã]e/i.test(m.relationship || ''));
        const entry = { source: 'mother', name: p.name, birth: p.birth || '', age: p.birth ? String(age(p.birth, today) ?? '') : '', relationship: 'Mãe', role: p.role === 'mother_guardian' ? 'Responsável principal' : '', codeBr: '', isCaregiver: true };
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
      if (p.rgIssuer) { next.guardianRgIssuer = p.rgIssuer; applied.push('Órgão expedidor'); }
      if (p.relationship) next.guardianRelationship = p.relationship;
      if (p.name) {
        const idx = next.household.findIndex((m: any) => m.source === 'guardian');
        const entry = { source: 'guardian', name: p.name, birth: p.birth || '', age: p.birth ? String(age(p.birth, today) ?? '') : '', relationship: p.relationship || 'Responsável', role: 'Responsável principal', codeBr: '', isCaregiver: true };
        if (idx >= 0) next.household[idx] = { ...next.household[idx], ...entry };
        else next.household.push(entry);
      }
    } else if (p.role === 'father') {
      if (p.name) { next.fatherName = p.name; applied.push('Nome do pai'); }
      if (p.birth) { next.fatherBirth = p.birth; applied.push('Nascimento do pai'); }
      if (p.phone) { next.fatherPhone = p.phone; applied.push('Telefone do pai'); }
      if (p.name) {
        const idx = next.household.findIndex((m: any) => m.source === 'father' || /^pai$/i.test(m.relationship || ''));
        const entry = { source: 'father', name: p.name, birth: p.birth || '', age: p.birth ? String(age(p.birth, today) ?? '') : '', relationship: 'Pai', role: '', codeBr: '', isCaregiver: true };
        if (idx >= 0) next.household[idx] = { ...next.household[idx], ...entry };
        else next.household.push(entry);
      }
    } else if (p.role === 'household' && p.name) {
      next.household.push({ source: 'other', name: p.name, birth: p.birth || '', age: p.birth ? String(age(p.birth, today) ?? '') : '', relationship: p.relationship || 'Morador', role: '', codeBr: '', isCaregiver: false });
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
  if (ex.notes && !next.generalComments) { next.generalComments = ex.notes; applied.push('Observações dos documentos'); }

  const missingCore: string[] = [];
  if (!next.name) missingCore.push('Nome do beneficiário');
  if (!next.birth && !next.unborn) missingCore.push('Data de nascimento');
  if (!next.motherName && !next.guardianName) missingCore.push('Mãe / Responsável');
  if (!next.street) missingCore.push('Endereço');
  if (!next.guardianPhone && !next.motherPhone) missingCore.push('Telefone');

  return { next, appliedFields: [...new Set(applied)], missingCore };
}
