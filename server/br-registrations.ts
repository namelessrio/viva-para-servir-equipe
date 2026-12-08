import { age } from './policy';

export const PPI_WEIGHTS: Record<string, Record<string, number>> = {
  '1': { A: 0, B: 6, C: 11, D: 18, E: 29 },
  '2': { A: 0, B: 5, C: 9 },
  '3': { A: 0, B: 2, C: 5, D: 9 },
  '4': { A: 0, B: 4, C: 8, D: 12 },
  '5': { A: 0, B: 4, C: 8 },
  '6': { A: 0, B: 2, C: 6 },
  '7': { A: 0, B: 2, C: 3, D: 7 },
  '8': { A: 0, B: 5, C: 9 },
  '9': { A: 0, B: 4, C: 8 },
  '10': { A: 0, B: 5, C: 10 },
};

export const PPI_QUESTIONS: Array<{
  num: string;
  label: string;
  options: Array<{ code: string; label: string; points: number }>;
}> = [
  {
    num: '1',
    label: '1. Quantos moradores vivem na residência?',
    options: [
      { code: 'A', label: 'A — 5 ou mais moradores', points: 0 },
      { code: 'B', label: 'B — 4 moradores', points: 6 },
      { code: 'C', label: 'C — 3 moradores', points: 11 },
      { code: 'D', label: 'D — 2 moradores', points: 18 },
      { code: 'E', label: 'E — 1 morador', points: 29 },
    ],
  },
  {
    num: '2',
    label: '2. Material predominante das paredes / moradia',
    options: [
      { code: 'A', label: 'A — Alvenaria simples / madeira / taipa', points: 0 },
      { code: 'B', label: 'B — Alvenaria revestida padrão', points: 5 },
      { code: 'C', label: 'C — Acabamento completo superior', points: 9 },
    ],
  },
  {
    num: '3',
    label: '3. Quantos banheiros existem na residência?',
    options: [
      { code: 'A', label: 'A — Nenhum ou compartilhado', points: 0 },
      { code: 'B', label: 'B — 1 banheiro exclusivo', points: 2 },
      { code: 'C', label: 'C — 2 banheiros', points: 5 },
      { code: 'D', label: 'D — 3 ou mais banheiros', points: 9 },
    ],
  },
  {
    num: '4',
    label: '4. Escoamento sanitário / esgoto',
    options: [
      { code: 'A', label: 'A — Fossa rudimentar / vala / sem rede', points: 0 },
      { code: 'B', label: 'B — Fossa séptica', points: 4 },
      { code: 'C', label: 'C — Rede coletora de esgoto', points: 8 },
      { code: 'D', label: 'D — Rede coletora completa + drenagem', points: 12 },
    ],
  },
  {
    num: '5',
    label: '5. A família possui geladeira / freezer?',
    options: [
      { code: 'A', label: 'A — Não possui ou apenas geladeira simples', points: 0 },
      { code: 'B', label: 'B — Geladeira duplex', points: 4 },
      { code: 'C', label: 'C — Geladeira + freezer', points: 8 },
    ],
  },
  {
    num: '6',
    label: '6. A família possui máquina de lavar roupa?',
    options: [
      { code: 'A', label: 'A — Não possui', points: 0 },
      { code: 'B', label: 'B — Tanquinho / semiautomática', points: 2 },
      { code: 'C', label: 'C — Máquina automática', points: 6 },
    ],
  },
  {
    num: '7',
    label: '7. Quantas televisões há na residência?',
    options: [
      { code: 'A', label: 'A — Nenhuma', points: 0 },
      { code: 'B', label: 'B — 1 TV', points: 2 },
      { code: 'C', label: 'C — 2 TVs', points: 3 },
      { code: 'D', label: 'D — 3 ou mais TVs', points: 7 },
    ],
  },
  {
    num: '8',
    label: '8. A família possui telefone celular / internet?',
    options: [
      { code: 'A', label: 'A — Sem celular / acesso limitado', points: 0 },
      { code: 'B', label: 'B — Celular pré-pago / básico', points: 5 },
      { code: 'C', label: 'C — Smartphone + internet fixa', points: 9 },
    ],
  },
  {
    num: '9',
    label: '9. A família possui computador / notebook?',
    options: [
      { code: 'A', label: 'A — Não possui', points: 0 },
      { code: 'B', label: 'B — 1 computador', points: 4 },
      { code: 'C', label: 'C — 2 ou mais computadores', points: 8 },
    ],
  },
  {
    num: '10',
    label: '10. A família possui veículo (moto ou carro)?',
    options: [
      { code: 'A', label: 'A — Não possui', points: 0 },
      { code: 'B', label: 'B — Possui motocicleta', points: 5 },
      { code: 'C', label: 'C — Possui automóvel', points: 10 },
    ],
  },
];

export const DEFAULT_MINIMUM_WAGE = 1621;

export const BR_DEFAULTS = {
  churchName: 'Primeira Igreja Batista em Canapi',
  projectName: 'Viva para Servir',
  fcpCode: '0665',
  informationType: 'Registro Inicial',
  fundingType: 'Apadrinhamento',
  serviceType: 'Atendimento no Projeto',
  completedOn: '',
  completedBy: '',
  name: '',
  nonLatinName: '',
  preferredName: '',
  sex: '',
  birth: '',
  birthEstimated: '',
  hvc: '',
  nationality: 'BR',
  language: 'PT',
  sus: '',
  generalComments: '',
  country: 'Brasil',
  street: '',
  city: 'Canapi',
  state: 'Alagoas',
  zip: '57530-000',
  latitude: '',
  longitude: '',
  alternateSame: 'Sim',
  alternateCountry: '',
  alternateStreet: '',
  alternateCity: '',
  alternateState: '',
  alternateZip: '',
  alternateLatitude: '',
  alternateLongitude: '',
  contactEmail: '',
  motherName: '',
  motherBirth: '',
  motherPhone: '',
  motherCpf: '',
  guardianIsMother: 'Sim',
  guardianName: '',
  guardianBirth: '',
  guardianPhone: '',
  guardianCpf: '',
  guardianRelationship: 'Mãe',
  fatherName: '',
  fatherBirth: '',
  fatherPhone: '',
  parentsTogether: '',
  parentsMarital: '',
  fatherAlive: '',
  fatherLives: '',
  motherAlive: '',
  motherLives: '',
  maleEmployment: '',
  maleOccupation: '',
  maleOccupationCode: '',
  femaleEmployment: '',
  femaleOccupation: '',
  femaleOccupationCode: '',
  householdName: '',
  likesYoung: [] as string[],
  likesOlder: [] as string[],
  projectActivities: [] as string[],
  householdDuties: [] as string[],
  favoriteSubjects: [] as string[],
  formalEducation: '',
  collegeYear: '',
  notEnrolledReason: '',
  grade: '',
  schoolName: '',
  performance: '',
  vocational: '',
  major: '',
  childReligion: '',
  christianActivities: [] as string[],
  confession: '',
  confessionDate: '',
  familyReligion: '',
  weight: '',
  height: '',
  regularTreatment: '',
  disabilities: [] as string[],
  chronicIllnesses: [] as string[],
  mentalConditions: [] as string[],
  ppiDate: '',
  ppiInterviewer: '',
  householdConfirmed: '',
  observations: '',
  governmentBenefitName: '',
  governmentBenefitAmount: '',
  householdNetIncome: '',
  housingPayment: '',
  minimumWage: '1621',
  unborn: false,
  addressNumber: '',
  guardianRg: '',
  guardianRgIssuer: '',
  termsDate: '',
  addressTime: '',
  previousAddressTime: '',
  walkMinutes: '',
  otherProjectChildren: '',
  otherSponsorship: '',
  childWorks: '',
  childWorkDescription: '',
  childStudies: '',
  schoolShift: '',
  canReadWrite: '',
  mealsPerDay: '',
  usualFood: '',
  vaccinesUpToDate: '',
  vaccineReason: '',
  bedwetting: '',
  familyIllnesses: '',
  housingDescription: '',
  medicalComments: '',
  noteVisibility: '',
  noteType: '',
  noteTitle: '',
  beneficiaryNote: '',
  homeCareApplicable: '',
  caregiverFormerCode: '',
  caregiverFormerSurname: '',
  caregiverLiteracy: '',
  caregiverEducation: '',
  caregiverPregnant: '',
  caregiverPregnancyIssues: '',
  caregiverHealth: '',
  caregiverTreatment: '',
  caregiverBreastfeeding: '',
  caregiverChronic: [] as string[],
  caregiverDisabilities: [] as string[],
  lastPregnancyEnd: '',
  expectedDelivery: '',
  prenatal1: '',
  prenatal2: '',
  prenatal3: '',
  prenatal4: '',
  postpartum: '',
  tetanus1: '',
  tetanus2: '',
  previousPregnancies: '',
  liveBirths: '',
  prematureBirths: '',
  miscarriages: '',
  household: [] as Array<Record<string, any>>,
  ppiAnswers: {} as Record<string, string>,
};

export function inferQ1FromHousehold(count: number): string {
  if (count >= 5) return 'A';
  if (count === 4) return 'B';
  if (count === 3) return 'C';
  if (count === 2) return 'D';
  if (count === 1) return 'E';
  return '';
}

function isChildMarkedUnborn(reg: Record<string, any>, today: string): boolean {
  if (reg.unborn === true || String(reg.unborn || '').toLowerCase() === 'sim') return true;
  if (reg.birth && /^\d{4}-\d{2}-\d{2}$/.test(String(reg.birth)) && String(reg.birth) > today) return true;
  // When neither child name nor birth date is filled (e.g. pregnant mother pre-registration like BR066500368)
  if (!String(reg.name || '').trim() && !String(reg.birth || '').trim()) return true;
  return false;
}

function householdContainsChild(household: Array<Record<string, any>>, reg: Record<string, any>): boolean {
  const norm = (s: unknown) =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
  const childName = norm(reg.name);
  const childCode = norm(reg.codeBr);
  return household.some((m) => {
    if (!m) return false;
    if (m.source === 'child') return true;
    const rel = norm(m.relationship);
    if (rel.includes('crianca inscrita') || rel.includes('beneficiari')) return true;
    if (childCode && norm(m.codeBr) === childCode) return true;
    if (childName && norm(m.name) === childName) return true;
    return false;
  });
}

export function resolveHouseholdMembers(reg: Record<string, any>, today = new Date().toISOString().slice(0, 10)): Array<Record<string, any>> {
  const raw = Array.isArray(reg.household) ? reg.household : [];
  const unborn = isChildMarkedUnborn(reg, today);
  const gIsMother = String(reg.guardianIsMother || 'Sim').toLowerCase() === 'sim';
  const resolved: Array<Record<string, any>> = [];

  for (const m of raw) {
    if (!m) continue;
    const src = String(m.source || '').toLowerCase();
    if (src === 'child') {
      if (unborn) continue;
      const name = String(m.name || reg.name || '').trim();
      const birth = String(m.birth || reg.birth || '').trim();
      if (!name && !birth) continue;
      resolved.push({
        ...m,
        source: 'child',
        name: name || 'Criança inscrita',
        birth,
        age: m.age !== '' && m.age !== undefined && m.age !== null ? m.age : birth ? (age(birth, today) ?? '') : '',
        relationship: m.relationship || 'Criança inscrita',
        codeBr: m.codeBr || reg.codeBr || '',
      });
      continue;
    }
    if (src === 'mother') {
      const name = String(m.name || reg.motherName || '').trim();
      const birth = String(m.birth || reg.motherBirth || '').trim();
      if (!name && !String(m.relationship || '').trim()) continue;
      resolved.push({
        ...m,
        source: 'mother',
        name,
        birth,
        age: m.age !== '' && m.age !== undefined && m.age !== null ? m.age : birth ? (age(birth, today) ?? '') : '',
        relationship: m.relationship || 'Mãe',
        role: m.role || (gIsMother ? 'Responsável principal' : ''),
        isCaregiver: m.isCaregiver !== undefined ? !!m.isCaregiver : true,
      });
      continue;
    }
    if (src === 'father') {
      const name = String(m.name || reg.fatherName || '').trim();
      const birth = String(m.birth || reg.fatherBirth || '').trim();
      if (!name && !String(m.relationship || '').trim()) continue;
      resolved.push({
        ...m,
        source: 'father',
        name,
        birth,
        age: m.age !== '' && m.age !== undefined && m.age !== null ? m.age : birth ? (age(birth, today) ?? '') : '',
        relationship: m.relationship || 'Pai',
        isCaregiver: m.isCaregiver !== undefined ? !!m.isCaregiver : true,
      });
      continue;
    }
    if (src === 'guardian') {
      const name = String(m.name || reg.guardianName || (gIsMother ? reg.motherName : '') || '').trim();
      const birth = String(m.birth || reg.guardianBirth || (gIsMother ? reg.motherBirth : '') || '').trim();
      if (!name && !String(m.relationship || '').trim()) continue;
      resolved.push({
        ...m,
        source: 'guardian',
        name,
        birth,
        age: m.age !== '' && m.age !== undefined && m.age !== null ? m.age : birth ? (age(birth, today) ?? '') : '',
        relationship: m.relationship || reg.guardianRelationship || (gIsMother ? 'Mãe' : 'Responsável'),
        role: m.role || 'Responsável principal',
        isCaregiver: m.isCaregiver !== undefined ? !!m.isCaregiver : true,
      });
      continue;
    }
    const name = String(m.name || '').trim();
    const rel = String(m.relationship || '').trim();
    if (!name && !rel) continue;
    const birth = String(m.birth || '').trim();
    resolved.push({
      ...m,
      name,
      birth,
      age: m.age !== '' && m.age !== undefined && m.age !== null ? m.age : birth ? (age(birth, today) ?? '') : '',
      relationship: rel,
    });
  }
  return resolved;
}

export function resolveEffectiveHouseholdCount(reg: Record<string, any>, today: string) {
  const household = resolveHouseholdMembers(reg, today);
  const unborn = isChildMarkedUnborn(reg, today);
  const hasChildInList = householdContainsChild(household, reg);
  let count = household.length;
  let childCounted = false;
  let childAutoAdded = false;
  if (unborn) {
    // Unborn child is NOT counted in residents
    if (hasChildInList) {
      count = Math.max(0, count - 1);
    }
    childCounted = false;
  } else {
    // Born child ALWAYS counts in residents
    childCounted = true;
    if (!hasChildInList) {
      count += 1;
      childAutoAdded = true;
    }
  }
  return { household, count, unborn, childCounted, childAutoAdded };
}

export function resolvePpiAnswers(reg: Record<string, any>, today = new Date().toISOString().slice(0, 10)): Record<string, string> {
  const answers: Record<string, string> = {};
  for (const [k, v] of Object.entries(reg.ppiAnswers || {})) {
    const clean = String(v || '').trim().toUpperCase();
    if (clean) answers[k] = clean;
  }
  const { count } = resolveEffectiveHouseholdCount(reg, today);
  if (!answers['1'] && count > 0) {
    answers['1'] = inferQ1FromHousehold(count);
  }
  // Legacy Compassion PPI form defaults 0-point 'A' options (Q2, Q4, Q5, Q9) when the core PPI interview answers (Q3, Q6, Q7, Q8, Q10) are present
  const hasCoreInterview = ['3', '6', '7', '8', '10'].every((q) => Boolean(answers[q]));
  if (hasCoreInterview) {
    for (const q of ['2', '4', '5', '9']) {
      if (!answers[q]) answers[q] = 'A';
    }
  }
  return answers;
}

export function computePpiScore(reg: Record<string, any>, today = new Date().toISOString().slice(0, 10)): number | null {
  const answers = resolvePpiAnswers(reg, today);
  let sum = 0;
  for (let i = 1; i <= 10; i++) {
    const code = String(answers[String(i)] || '').trim().toUpperCase();
    const w = PPI_WEIGHTS[String(i)]?.[code];
    if (typeof w !== 'number') return null;
    sum += w;
  }
  return sum;
}

function parseMoney(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = String(v ?? '').trim().replace(/[R$\s]/g, '');
  if (!s) return 0;
  const normalized = s.includes(',') && s.includes('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(',', '.');
  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
}

export function computeBrDerived(reg: Record<string, any>, today: string) {
  const { count: householdCount, unborn, childCounted, childAutoAdded } = resolveEffectiveHouseholdCount(reg, today);
  const benefit = parseMoney(reg.governmentBenefitAmount);
  const net = parseMoney(reg.householdNetIncome);
  const housing = parseMoney(reg.housingPayment);
  const minWage = parseMoney(reg.minimumWage) || DEFAULT_MINIMUM_WAGE;
  const grossIncome = Math.round((benefit + net) * 100) / 100;
  const totalIncome = Math.max(0, Math.round((grossIncome - housing) * 100) / 100);
  const perCapita = householdCount > 0 ? Math.round((totalIncome / householdCount) * 100) / 100 : 0;
  const minWageRatio = minWage > 0 ? Math.round((perCapita / minWage) * 1000) / 1000 : 0;
  const minWagePercent = Math.round(minWageRatio * 1000) / 10;
  const halfMinWage = Math.round((minWage / 2) * 100) / 100;
  const quarterMinWage = Math.round((minWage / 4) * 100) / 100;
  const incomeBand =
    householdCount === 0
      ? 'Moradores não informados'
      : perCapita <= quarterMinWage
        ? 'Até 1/4 do salário mínimo (alta vulnerabilidade)'
        : perCapita <= halfMinWage
          ? 'Até 1/2 salário mínimo (dentro do critério PPI)'
          : 'Acima de 1/2 salário mínimo (conferir critérios adicionais)';
  const ppiAnswers = resolvePpiAnswers(reg, today);
  const ppiScore = computePpiScore(reg, today);
  const childAge = reg.birth ? age(reg.birth, today) : null;
  return {
    childAge,
    householdCount,
    unborn,
    childCounted,
    childAutoAdded,
    benefit,
    netIncome: net,
    housing,
    grossIncome,
    totalIncome,
    perCapita,
    minimumWage: minWage,
    minWageRatio,
    minWagePercent,
    halfMinWage,
    quarterMinWage,
    incomeBand,
    ppiAnswers,
    ppiScore,
  };
}

export function nextBrCode(people: Array<Record<string, any>>, regs: Array<Record<string, any>>): string {
  let max = 0;
  const scan = (val: unknown) => {
    const m = /^BR0665(\d+)$/.exec(String(val || '').trim());
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > max) max = n;
    }
  };
  for (const p of people || []) scan(p.codeBr);
  for (const r of regs || []) {
    if (!r.isTest) scan(r.codeBr);
  }
  return `BR0665${String(max + 1).padStart(5, '0')}`;
}

export function nextVpsCode(people: Array<Record<string, any>>): string {
  let max = 0;
  for (const p of people || []) {
    const m = /^VPS0665(\d+)$/.exec(String(p.codeVps || '').trim());
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return `VPS0665${String(max + 1).padStart(5, '0')}`;
}

function joinList(v: unknown): string {
  if (Array.isArray(v)) return v.filter(Boolean).join(' | ');
  return String(v ?? '');
}

function formatHouseholdText(reg: Record<string, any>, today = new Date().toISOString().slice(0, 10)): string {
  const list = resolveHouseholdMembers(reg, today);
  return list
    .map((m) => {
      const role = m.role || (m.source === 'guardian' ? 'Responsável principal' : '');
      const caregiver = m.isCaregiver ? 'Cuidador' : '';
      return [m.name || '', m.age ?? '', m.relationship || '', m.birth || '', m.codeBr || '', caregiver, role].join(' / ');
    })
    .join('\n');
}

export function brToExcelRow(reg: Record<string, any>, today: string): Record<string, any> {
  const d = computeBrDerived(reg, today);
  const ppiAns = (n: number) => d.ppiAnswers[String(n)] || 'Não respondida';
  const gIsMother = String(reg.guardianIsMother || 'Sim').toLowerCase() === 'sim';
  const guardianName = reg.guardianName || (gIsMother ? reg.motherName : '') || '';
  const guardianPhone = reg.guardianPhone || (gIsMother ? reg.motherPhone : '') || '';
  const guardianCpf = reg.guardianCpf || (gIsMother ? reg.motherCpf : '') || '';
  const guardianBirth = reg.guardianBirth || (gIsMother ? reg.motherBirth : '') || '';
  const guardianRel = reg.guardianRelationship || (gIsMother ? 'Mãe' : '') || '';

  return {
    'Código BR': reg.codeBr || '',
    'Nome da criança': reg.name || '',
    'Data de nascimento': reg.birth || '',
    'Idade calculada': d.childAge !== null ? d.childAge : 'Não informada',
    'Pontuação PPI': d.ppiScore !== null ? d.ppiScore : 'Incompleto',
    'Nome da mãe': reg.motherName || '',
    'Telefone da mãe': reg.motherPhone || '',
    'CPF da mãe': reg.motherCpf || '',
    'Nascimento da mãe': reg.motherBirth || '',
    'Nome do responsável': guardianName,
    'Telefone do responsável': guardianPhone,
    'CPF do responsável': guardianCpf,
    'Nascimento do responsável': guardianBirth,
    'Parentesco do responsável': guardianRel,
    'Cartão SUS': reg.sus || '',
    'Situação': reg.status || 'pré-cadastro',
    'Participante vinculado': reg.linkedPersonId || '',
    'Código BR de origem': reg.sourceCodeBr || '',
    'Igreja parceira': reg.churchName || '',
    'Projeto': reg.projectName || '',
    'Código da FCP': reg.fcpCode || '',
    'Tipo de informação': reg.informationType || '',
    'Tipo de programa': reg.fundingType || '',
    'Local de atendimento': reg.serviceType || '',
    'Data do preenchimento': reg.completedOn || '',
    'Preenchido por': reg.completedBy || '',
    'Nome em caracteres não latinos / não se aplica': reg.nonLatinName || '',
    'Nome de preferência': reg.preferredName || '',
    'Gênero': reg.sex || '',
    'Data de nascimento estimada': reg.birthEstimated || '',
    'É criança altamente vulnerável (HVC)?': reg.hvc || '',
    'Nacionalidade (código)': reg.nationality || '',
    'Idioma de correspondência (código)': reg.language || '',
    'Comentários gerais': reg.generalComments || '',
    'País': reg.country || '',
    'Rua, número, bairro e complemento': reg.street || '',
    'Cidade': reg.city || '',
    'Estado': reg.state || '',
    'CEP': reg.zip || '',
    'Latitude / não informado': reg.latitude || '',
    'Longitude / não informado': reg.longitude || '',
    'O endereço alternativo é o mesmo?': reg.alternateSame || '',
    'País alternativo': reg.alternateCountry || '',
    'Endereço alternativo': reg.alternateStreet || '',
    'Cidade alternativa': reg.alternateCity || '',
    'Estado alternativo': reg.alternateState || '',
    'CEP alternativo': reg.alternateZip || '',
    'Latitude alternativa': reg.alternateLatitude || '',
    'Longitude alternativa': reg.alternateLongitude || '',
    'E-mail / não possui': reg.contactEmail || '',
    'A mãe é a responsável principal?': reg.guardianIsMother || '',
    'Nome completo do pai / desconhecido': reg.fatherName || '',
    'Nascimento do pai': reg.fatherBirth || '',
    'Telefone do pai / não informado': reg.fatherPhone || '',
    'Pais biológicos juntos atualmente?': reg.parentsTogether || '',
    'Estado civil dos pais biológicos': reg.parentsMarital || '',
    'Pai biológico está vivo?': reg.fatherAlive || '',
    'Pai mora com a criança?': reg.fatherLives || '',
    'Mãe biológica está viva?': reg.motherAlive || '',
    'Mãe mora com a criança?': reg.motherLives || '',
    'Emprego do pai / responsável masculino': reg.maleEmployment || '',
    'Ocupação do pai / responsável masculino': reg.maleOccupation || '',
    'Código da ocupação masculina (se aplicável)': reg.maleOccupationCode || '',
    'Emprego da mãe / responsável feminina': reg.femaleEmployment || '',
    'Ocupação da mãe / responsável feminina': reg.femaleOccupation || '',
    'Código da ocupação feminina (se aplicável)': reg.femaleOccupationCode || '',
    'Nome da família': reg.householdName || '',
    'Coisas de que gosta — 1 a 2 anos': joinList(reg.likesYoung),
    'Coisas de que gosta — a partir de 3 anos': joinList(reg.likesOlder),
    'Atividades favoritas no projeto': joinList(reg.projectActivities),
    'Tarefas domésticas': joinList(reg.householdDuties),
    'Matérias escolares favoritas': joinList(reg.favoriteSubjects),
    'Educação formal': reg.formalEducation || '',
    'Ano na faculdade / universidade': reg.collegeYear || '',
    'Motivo de não estar matriculado': reg.notEnrolledReason || '',
    'Ano / série escolar local ou não se aplica': reg.grade || '',
    'Nome da escola / não se aplica': reg.schoolName || '',
    'Desempenho acadêmico': reg.performance || '',
    'Treinamento técnico / vocacional': reg.vocational || '',
    'Especialização / curso': reg.major || '',
    'Afiliação religiosa da criança': reg.childReligion || '',
    'Atividades cristãs': joinList(reg.christianActivities),
    'Confessa Jesus como Salvador?': reg.confession || '',
    'Data da confissão de fé': reg.confessionDate || '',
    'Afiliação religiosa da família': reg.familyReligion || '',
    'Peso (kg)': reg.weight || '',
    'Altura (cm)': reg.height || '',
    'Tratamento médico regular / não recebe': reg.regularTreatment || '',
    'Necessidades especiais': joinList(reg.disabilities),
    'Doenças crônicas': joinList(reg.chronicIllnesses),
    'Condições de desenvolvimento mental': joinList(reg.mentalConditions),
    'Data da entrevista PPI': reg.ppiDate || '',
    'Entrevistador PPI': reg.ppiInterviewer || '',
    'Confirmei todos os moradores da residência': reg.householdConfirmed || '',
    'Observações da visita, situações especiais e critérios adicionais': reg.observations || '',
    'Benefício do governo — qual': reg.governmentBenefitName || '',
    'Valor mensal do benefício (R$)': reg.governmentBenefitAmount || '',
    'Renda mensal líquida de todos que trabalham (R$)': reg.householdNetIncome || '',
    'Aluguel ou prestação da casa própria (R$)': reg.housingPayment || '',
    'Salário mínimo no mês do preenchimento (R$)': reg.minimumWage || '',
    'Número da residência (para o termo)': reg.addressNumber || '',
    'RG do responsável': reg.guardianRg || '',
    'Órgão expedidor do RG': reg.guardianRgIssuer || '',
    'Data dos termos': reg.termsDate || '',
    'Tempo no endereço atual': reg.addressTime || '',
    'Tempo no endereço anterior': reg.previousAddressTime || '',
    'Minutos a pé até o projeto': reg.walkMinutes || '',
    'Outras crianças da residência matriculadas no projeto': reg.otherProjectChildren || '',
    'Participa de outro programa de apadrinhamento': reg.otherSponsorship || '',
    'A criança trabalha?': reg.childWorks || '',
    'Em que a criança trabalha': reg.childWorkDescription || '',
    'A criança estuda?': reg.childStudies || '',
    'Turno escolar': reg.schoolShift || '',
    'Sabe ler e escrever': reg.canReadWrite || '',
    'Refeições por dia': reg.mealsPerDay || '',
    'O que costuma comer': reg.usualFood || '',
    'Carteira de vacinação atualizada': reg.vaccinesUpToDate || '',
    'Motivo da vacinação não estar atualizada': reg.vaccineReason || '',
    'Enurese noturna': reg.bedwetting || '',
    'Doenças dos demais membros da família': reg.familyIllnesses || '',
    'Observações sobre condições da moradia': reg.housingDescription || '',
    'Comentários médicos': reg.medicalComments || '',
    'Visibilidade da nota': reg.noteVisibility || '',
    'Tipo da nota': reg.noteType || '',
    'Título da nota': reg.noteTitle || '',
    'Nota do beneficiário': reg.beneficiaryNote || '',
    'Preencher complemento de atendimento no lar': reg.homeCareApplicable || '',
    'Código do responsável quando ex-beneficiário': reg.caregiverFormerCode || '',
    'Sobrenome do responsável quando ex-beneficiário': reg.caregiverFormerSurname || '',
    'Alfabetização do responsável': reg.caregiverLiteracy || '',
    'Escolaridade do responsável': reg.caregiverEducation || '',
    'Situação de gravidez da responsável': reg.caregiverPregnant || '',
    'Complicações da gravidez': reg.caregiverPregnancyIssues || '',
    'Saúde do responsável no registro': reg.caregiverHealth || '',
    'Tratamento regular de saúde do responsável': reg.caregiverTreatment || '',
    'Amamentação deste beneficiário': reg.caregiverBreastfeeding || '',
    'Doenças crônicas do responsável': joinList(reg.caregiverChronic),
    'Necessidades especiais do responsável': joinList(reg.caregiverDisabilities),
    'Término da última gestação': reg.lastPregnancyEnd || '',
    'Data prevista do parto': reg.expectedDelivery || '',
    'Pré-natal — avaliação 1': reg.prenatal1 || '',
    'Pré-natal — avaliação 2': reg.prenatal2 || '',
    'Pré-natal — avaliação 3': reg.prenatal3 || '',
    'Pré-natal — avaliação 4': reg.prenatal4 || '',
    'Consulta pós-parto': reg.postpartum || '',
    'Tétano — dose 1': reg.tetanus1 || '',
    'Tétano — dose 2': reg.tetanus2 || '',
    'Gestações anteriores': reg.previousPregnancies || '',
    'Crianças nascidas vivas': reg.liveBirths || '',
    'Partos prematuros anteriores': reg.prematureBirths || '',
    'Abortos anteriores': reg.miscarriages || '',
    'Quantidade de moradores': d.householdCount,
    'Total da renda familiar (R$)': d.totalIncome,
    'Renda per capita (R$)': d.perCapita,
    'Moradores da residência': formatHouseholdText(reg, today),
    'PPI — resposta 1': ppiAns(1),
    'PPI — resposta 2': ppiAns(2),
    'PPI — resposta 3': ppiAns(3),
    'PPI — resposta 4': ppiAns(4),
    'PPI — resposta 5': ppiAns(5),
    'PPI — resposta 6': ppiAns(6),
    'PPI — resposta 7': ppiAns(7),
    'PPI — resposta 8': ppiAns(8),
    'PPI — resposta 9': ppiAns(9),
    'PPI — resposta 10': ppiAns(10),
    'Criado em': reg.createdAt || reg.created || '',
    'Atualizado em': reg.updatedAt || reg.updated || '',
  };
}

export function normalizeSex(v: unknown): 'masculino' | 'feminino' | 'não informado' {
  const s = String(v ?? '').trim().toLowerCase();
  if (s.startsWith('m')) return 'masculino';
  if (s.startsWith('f')) return 'feminino';
  return 'não informado';
}

export function brAddressLine(reg: Record<string, any>): string {
  return [reg.street, reg.addressNumber && !String(reg.street || '').includes(String(reg.addressNumber)) ? `nº ${reg.addressNumber}` : '', reg.city, reg.state, reg.zip]
    .filter(Boolean)
    .join(', ');
}

export function determineBrPrograms(reg: Record<string, any>, today: string): string[] {
  const service = String(reg.serviceType || '').toLowerCase();
  const funding = String(reg.fundingType || '').toLowerCase();
  const childAge = reg.birth ? age(reg.birth, today) : null;
  const isHomeCare =
    service.includes('lar') ||
    funding.includes('lar') ||
    funding.includes('sobreviv') ||
    String(reg.homeCareApplicable || '').toLowerCase() === 'sim' ||
    (childAge !== null && childAge < 3);
  return isHomeCare ? ['BR', 'Sobrevivência'] : ['BR'];
}

export function programDisplayLabel(program: string): string {
  if (program === 'Sobrevivência') return 'Atendimento no lar';
  return program;
}
