import { age } from './policy';

export const PPI_WEIGHTS: Record<string, Record<string, number>> = {
  '1': { A: 0, B: 6, C: 11, D: 17, E: 20 },
  '2': { A: 0, B: 5, C: 7 },
  '3': { A: 0, B: 2, C: 8, D: 8 },
  '4': { A: 0, B: 4, C: 13 },
  '5': { A: 0, B: 8 },
  '6': { A: 0, B: 2, C: 5, D: 7, E: 11 },
  '7': { A: 0, B: 2, C: 3, D: 4, E: 5 },
  '8': { A: 0, B: 5, C: 10 },
  '9': { A: 0, B: 7 },
  '10': { A: 0, B: 5, C: 6, D: 11 },
};

export const PPI_QUESTIONS: Array<{
  num: string;
  label: string;
  options: Array<{ code: string; label: string; points: number }>;
}> = [
  {
    num: '1',
    label: '1. Quantos membros a sua residência familiar tem?',
    options: [
      { code: 'A', label: 'A. Cinco ou mais', points: 0 },
      { code: 'B', label: 'B. Quatro', points: 6 },
      { code: 'C', label: 'C. Três', points: 11 },
      { code: 'D', label: 'D. Dois', points: 17 },
      { code: 'E', label: 'E. Um', points: 20 },
    ],
  },
  {
    num: '2',
    label: '2. Algum membro de sua residência familiar que tem entre 5 e 18 anos frequenta escola particular ou educação infantil particular?',
    options: [
      { code: 'A', label: 'A. Não', points: 0 },
      { code: 'B', label: 'B. Sim', points: 5 },
      { code: 'C', label: 'C. Nenhum membro de 5 a 18 anos', points: 7 },
    ],
  },
  {
    num: '3',
    label: '3. Quantos anos de estudo tem a Responsável Feminina da sua residência familiar?',
    options: [
      { code: 'A', label: 'A. Três anos ou menos', points: 0 },
      { code: 'B', label: 'B. De quatro a onze anos', points: 2 },
      { code: 'C', label: 'C. Doze anos ou mais', points: 8 },
      { code: 'D', label: 'D. Não há nenhuma Responsável Feminina', points: 8 },
    ],
  },
  {
    num: '4',
    label: '4. Quantos membros da sua residência familiar trabalham como empregados registrados, funcionários públicos ou nas forças armadas?',
    options: [
      { code: 'A', label: 'A. Nenhum', points: 0 },
      { code: 'B', label: 'B. Um', points: 4 },
      { code: 'C', label: 'C. 2 ou mais', points: 13 },
    ],
  },
  {
    num: '5',
    label: '5. Quantos membros da sua residência familiar exercem ocupação principal como: dirigentes em geral, profissionais das ciências e das artes, técnicos de nível médio, ou trabalhadores de serviços administrativos?',
    options: [
      { code: 'A', label: 'A. Nenhum', points: 0 },
      { code: 'B', label: 'B. Um ou mais', points: 8 },
    ],
  },
  {
    num: '6',
    label: '6. Quantos cômodos a sua residência familiar tem?',
    options: [
      { code: 'A', label: 'A. De um a quatro', points: 0 },
      { code: 'B', label: 'B. Cinco', points: 2 },
      { code: 'C', label: 'C. Seis', points: 5 },
      { code: 'D', label: 'D. Sete', points: 7 },
      { code: 'E', label: 'E. Oito ou mais', points: 11 },
    ],
  },
  {
    num: '7',
    label: '7. Como o esgoto da sua residência familiar é descartado?',
    options: [
      { code: 'A', label: 'A. Vala, outra forma, ou sem sanitário', points: 0 },
      { code: 'B', label: 'B. Fossa rudimentar, ou direto para rio, lago ou mar', points: 2 },
      { code: 'C', label: 'C. Fossa séptica não ligada à rede coletora de esgoto ou pluvial', points: 3 },
      { code: 'D', label: 'D. Fossa séptica ligada à rede coletora de esgoto ou pluvial', points: 4 },
      { code: 'E', label: 'E. Ligação direta à rede coletora de esgoto ou pluvial', points: 5 },
    ],
  },
  {
    num: '8',
    label: '8. A sua residência familiar possui refrigerador ou geladeira?',
    options: [
      { code: 'A', label: 'A. Não', points: 0 },
      { code: 'B', label: 'B. Sim, de uma porta', points: 5 },
      { code: 'C', label: 'C. Sim, de duas portas (geladeira com freezer)', points: 10 },
    ],
  },
  {
    num: '9',
    label: '9. A sua residência familiar possui uma máquina de lavar roupa?',
    options: [
      { code: 'A', label: 'A. Não', points: 0 },
      { code: 'B', label: 'B. Sim', points: 7 },
    ],
  },
  {
    num: '10',
    label: '10. A sua residência familiar possui linha de telefone fixo e/ou telefone celular(es)?',
    options: [
      { code: 'A', label: 'A. Nenhum', points: 0 },
      { code: 'B', label: 'B. Tem celular, mas não tem telefone fixo', points: 5 },
      { code: 'C', label: 'C. Tem telefone fixo, mas não tem celular', points: 6 },
      { code: 'D', label: 'D. Tem ambos', points: 11 },
    ],
  },
];

export const BR_LIKES_OPTIONS = [
  'Arte ou Desenho', 'Jogos com Bola', 'Beisebol', 'Basquete', 'Ciclismo', 'Bate palmas no ritmo',
  'Dançar', 'Bonecas', 'Jogos em grupo', 'Esconde-Esconde', 'Cinco-Marias', 'Pular',
  'Ouvir histórias', 'Bolas de Gude', 'Música', 'Instrumento Musical', 'Pingue-Pongue', 'Brincar de Casinha',
  'Leitura', 'Brincar de Rolar a Bola', 'Bambolê', 'Corrida', 'Pronunciar Palavras', 'Esportes',
  'Contar Histórias', 'Natação', 'Brincar de Jogar a Bola', 'Carros de brinquedo', 'Críquete', 'Pular Corda',
  'Futebol', 'Vôlei ou Handebol', 'Canto', 'Caminhar', 'Juntar as palavras de uma frase',
];

export const BR_DUTIES_OPTIONS = [
  'Não há Tarefas Domésticas - Muito Jovem', 'Cuidar dos Animais', 'Comprar e Vender no Mercado/Feira',
  'Transporte de Água', 'Cuidar de Crianças', 'Limpeza',
  'Jardinagem / Agricultura', 'Recolher Lenha', 'Ajudar na Cozinha',
  'Arrumar as camas', 'Levar Recados', 'Costurar',
  'Ensinar Outros', 'Lavar Roupas',
];

export const BR_PROJECT_ACTIVITIES_OPTIONS = [
  'Criança Frequenta as Atividades do Projeto com Seus Responsáveis', 'Dança ou Teatro',
  'Fazer Artes e Trabalhos Manuais', 'Viagem de Campo / Excursões',
  'Aprender sobre Deus', 'Aprender Novas Habilidades Vocacionais', 'Ouvir Histórias Bíblicas',
  'Participar das Atividades de Voluntariado', 'Brincadeiras de Jogos', 'Praticando Esportes',
  'Cantar Músicas', 'Lanche/Hora da Refeição', 'Passar tempo com os Amigos',
];

export const BR_SUBJECTS_OPTIONS = [
  'Arte', 'Negócios', 'Tecnologia / Computação',
  'Saúde', 'História', 'Língua Estrangeira',
  'Matemática', 'Música', 'Educação física',
  'Rimas / Poesia', 'Ciências', 'Estudos sociais',
  'Economia', 'Literatura', 'Leitura',
];

export const BR_NOT_ENROLLED_REASONS = [
  'Menor', 'Criança está Trabalhando', 'Finanças Necessárias não Disponíveis',
  'Completou o Ensino Planejado', 'Aguardando Vaga na Escola', 'Desistiu mas Frequentando Atividades do Projeto',
  'Problemas de Saúde', 'Sem Opção Apropriada Disponível', 'Aguardando Resultados de Testes/Exames de Admissão',
  'Outro',
];

export const BR_VOCATIONAL_OPTIONS = [
  'Não Matriculado', 'Agricultura', 'Arquitetura/Projeto', 'Arte / Design',
  'Mecânico/Automotivo', 'Negócios/Administração', 'Culinária / Serviços de Alimentação', 'Negócios têxteis',
  'Estudos de Comunicação', 'Tecnologia da computação', 'Construção / Comerciante', 'Cosméticos',
  'Elétrica/Eletrônica', 'Hospitalidade/Hotel/Turismo', 'Programa de Geração de Renda no Projeto', 'Industrial/Produção/Fabricação',
  'Paramédicos/Medicina/Serviços de Saúde', 'Telecomunicação', 'Transporte / Motorista', 'Outro',
];

export const BR_MAJOR_OPTIONS = [
  'Não Matriculado', 'Contabilidade / Finanças', 'Agricultura', 'Arquitetura', 'Arte / Design', 'Biologia', 'Empresas / Gestão / Comércio', 'Estudos de Comunicação',
  'Desenvolvimento de Comunidade', 'Criminologia / Aplicação da Lei', 'Economia', 'Educação', 'Engenharia', 'Meio Ambiente', 'Artes Plásticas', 'Governo / Ciência Política',
  'História', 'Tecnologia da Informação', 'Língua Estrangeira', 'Direito', 'Matemática', 'Medicina / Serviços de Saúde', 'Enfermagem', 'Hospitalidade/Gestão de Hotel/Artes Culinárias',
  'Psicologia', 'Vendas e marketing', 'Ciências', 'Sociologia / Ciências Sociais', 'Teologia / Estudos Cristãos', 'Turismo', 'Transporte', 'Outro',
];

export const BR_RELIGION_OPTIONS = [
  'Animista/Tribal/Ancestral', 'Budista', 'Católico', 'Cristão', 'Hindu', 'Judeu', 'Mórmon', 'Muçulmano', 'Protestante', 'Nenhum', 'Outro',
];

export const BR_FAMILY_RELIGION_OPTIONS = [
  'Animista / Tribal / Ancestral', 'Budista', 'Católico', 'Cristão', 'Hindu', 'Judeu', 'Mórmon', 'Muçulmano', 'Protestante', 'Tribal', 'Nenhum', 'Outro',
];

export const BR_CHRISTIAN_ACTIVITIES_OPTIONS = [
  'Igreja/Escola Dominical', 'Grupo de Jovens', 'Escola Bíblica', 'Acampamento', 'Escola Bíblica de Férias', 'Coral', 'Só frequenta o Projeto',
];

export const BR_DISABILITIES_OPTIONS = [
  'Braço Esquerdo Deficiente', 'Mão Esquerda Deficiente', 'Perna Esquerda Deficiente', 'Pé Esquerdo Deficiente',
  'Braço Direito Deficiente', 'Mão Direita Deficiente', 'Perna Direita Deficiente', 'Pé Direito Deficiente',
  'Deficiência na Coluna', 'Deficiência Auditiva', 'Surdo',
  'Deficiência Visual', 'Cego', 'Deficiência na Fala', 'Mudo',
];

export const BR_CHRONIC_OPTIONS = [
  'Asma', 'Câncer', 'Fibrose Cística', 'Paralisia Cerebral', 'Diabetes', 'Epilepsia',
  'Cardiopatia', 'Espinha Bífida', 'Escoliose', 'Poliomielite (Paralisia Infantil)', 'Outro',
];

export const BR_MENTAL_OPTIONS = [
  'Déficit de Atenção/Hiperatividade (TDAH)', 'Autismo', 'Depressão', 'Síndrome de Down',
  'Distúrbios Emocionais/Comportamentais', 'Distúrbio Alcoólico Fetal', 'Dificuldades de Aprendizagem', 'Atraso Mental',
  'Lesão Cerebral Traumática', 'Transtorno Bipolar',
];

export const BR_MARITAL_OPTIONS = [
  'Casados',
  'Foram casados e agora estão separados por falecimento',
  'Nunca Foram Casados',
  'Eram Casados, Agora Divorciados ou Permanentemente Separados',
  'Desconhecido',
];

export const BR_EMPLOYMENT_MALE_OPTIONS = ['Regularmente Empregado', 'Esporadicamente Empregado', 'Desempregado'];
export const BR_EMPLOYMENT_FEMALE_OPTIONS = ['Regularmente Empregada', 'Esporadicamente Empregada', 'Desempregada'];
export const BR_LITERACY_OPTIONS = ['Analfabeto', 'Nível I', 'Nível II', 'Nível III'];
export const BR_CAREGIVER_EDU_OPTIONS = ['Ensino Fundamental', 'Ensino Médio', 'Universitário'];
export const BR_CAREGIVER_HEALTH_OPTIONS = ['Saúde Extremamente Precária', 'Saúde Precária', 'Saúde Regular', 'Boa Saúde'];
export const BR_BREASTFEEDING_OPTIONS = ['Com Complemento', 'Exclusivo', 'Não está Amamentando'];
export const BR_NOTE_VISIBILITY_OPTIONS = ['ICP', 'ICP / Escritório de Campo', 'Todos (Parceiros Globais)'];
export const BR_NOTE_TYPE_OPTIONS = ['Explicação da Foto', 'Explicação da Educação', 'Evento Mais Importante da Vida', 'Revisão de Perfil (Idade, Nome, Aniversário, Gênero)', 'Explicação de Saúde', 'Outro'];

export const DEFAULT_MINIMUM_WAGE = 1621;

export const BR_BIA_REPLACEMENT_NAME = 'Daniel Tenório';

export function isBiaStaffName(value: unknown): boolean {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return false;
  return /^(bia|beatriz)(\b|\s|$)/i.test(trimmed);
}

export function normalizeBrStaffName(value: unknown, fallback = ''): string {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return fallback;
  if (isBiaStaffName(trimmed)) return BR_BIA_REPLACEMENT_NAME;
  return trimmed;
}

export const BR_DEFAULTS = {
  churchName: 'Primeira Igreja Batista em Canapi',
  projectName: 'Viva para Servir',
  fcpCode: '0665',
  informationType: 'Registro Inicial',
  nbrNumber: '',
  fundingType: 'Apadrinhamento',
  serviceType: 'Atendimento no Projeto',
  cdprGroup: '',
  witnessName: '',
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
  housingOwnership: '',
  housingDividers: '',
  housingBathroom: '',
  housingWater: '',
  housingQuality: '',
  hasOtherProperty: '',
  otherPropertyValue: '',
  hasCar: '',
  carBrand: '',
  carYear: '',
  hasMotorcycle: '',
  motorcycleBrand: '',
  motorcycleYear: '',
  housingProgram: '',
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
  formCompleted: null as boolean | null,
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
    if (rel.includes('crianca inscrita') || rel.includes('beneficiari') || rel === 'candidato' || rel === 'candidata') return true;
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
      const rawRel = String(m.relationship || '').trim();
      const relNorm = rawRel.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const childRel = !rawRel || relNorm.includes('crianca inscrita') || relNorm === 'beneficiario' || relNorm === 'beneficiaria'
        ? 'Candidato'
        : rawRel;
      resolved.push({
        ...m,
        source: 'child',
        name: name || 'Candidato',
        birth,
        age: m.age !== '' && m.age !== undefined && m.age !== null ? m.age : birth ? (age(birth, today) ?? '') : '',
        relationship: childRel,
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
  const ppiRows = buildPpiHouseholdRows(reg, today);
  let count = ppiRows.length;
  let childCounted = false;
  let childAutoAdded = false;
  if (unborn) {
    childCounted = false;
  } else {
    // Born child ALWAYS counts in residents (and is Row 1 in ppiRows)
    childCounted = true;
    if (!hasChildInList) {
      childAutoAdded = true;
      // If child wasn't synthesized into ppiRows (e.g. neither name nor birth filled yet, though unborn=false)
      if (!householdContainsChild(ppiRows, reg)) {
        count += 1;
      }
    }
  }
  return { household, count, unborn, childCounted, childAutoAdded };
}

export function inferPpiFromForm(reg: Record<string, any>, today = new Date().toISOString().slice(0, 10)): Record<string, string> {
  const inferred: Record<string, string> = {};
  const { household, count } = resolveEffectiveHouseholdCount(reg, today);

  // Q1: Quantos membros a residência familiar tem
  if (count > 0) inferred['1'] = inferQ1FromHousehold(count);

  // Q2: Algum membro de 5 a 18 anos frequenta escola particular?
  const childAge = reg.birth ? age(reg.birth, today) : null;
  const knownAges: number[] = [];
  let allAgesKnown = household.length > 0;
  for (const m of household) {
    const a = m.age !== '' && m.age !== undefined && m.age !== null && !Number.isNaN(Number(m.age))
      ? Number(m.age)
      : m.birth
        ? age(m.birth, today)
        : null;
    if (a === null) allAgesKnown = false;
    else knownAges.push(a);
  }
  if (childAge !== null && !knownAges.includes(childAge) && !isChildMarkedUnborn(reg, today)) {
    knownAges.push(childAge);
  }
  const hasSchoolAge = knownAges.some((a) => a >= 5 && a <= 18);
  const schoolLower = String(reg.schoolName || '').toLowerCase();
  const isPrivateSchool = /particular|privad|col[eé]gio\s+particular/.test(schoolLower);
  if (allAgesKnown && knownAges.length > 0 && !hasSchoolAge) {
    inferred['2'] = 'C'; // Nenhum membro de 5 a 18 anos
  } else if (hasSchoolAge && isPrivateSchool) {
    inferred['2'] = 'B'; // Sim
  } else if (hasSchoolAge && (reg.schoolName || String(reg.childStudies || '').toLowerCase() === 'sim')) {
    inferred['2'] = 'A'; // Não (escola pública)
  }

  // Q3: Anos de estudo da Responsável Feminina
  const fEdu = String(reg.caregiverEducation || '').toLowerCase();
  const fLit = String(reg.caregiverLiteracy || '').toLowerCase();
  const noFemale =
    String(reg.motherLives || '').toLowerCase() === 'não' &&
    String(reg.guardianIsMother || '').toLowerCase() === 'não' &&
    /pai|av[oô]|tio/.test(String(reg.guardianRelationship || '').toLowerCase());
  if (noFemale) inferred['3'] = 'D';
  else if (fEdu.includes('universit') || fEdu.includes('superior')) inferred['3'] = 'C';
  else if (fEdu.includes('médio') || fEdu.includes('medio') || fEdu.includes('fundamental')) inferred['3'] = 'B';
  else if (fLit.includes('analfabet')) inferred['3'] = 'A';

  // Q4 & Q5: Empregados registrados / ocupação principal (a partir da situação de emprego do pai/mãe)
  const mEmp = String(reg.maleEmployment || '').toLowerCase();
  const fEmp = String(reg.femaleEmployment || '').toLowerCase();
  if (mEmp || fEmp) {
    const regCount = (mEmp.includes('regularmente') ? 1 : 0) + (fEmp.includes('regularmente') ? 1 : 0);
    if (regCount >= 2) inferred['4'] = 'C';
    else if (regCount === 1) inferred['4'] = 'B';
    else if ((mEmp.includes('desempregad') || mEmp.includes('esporadic')) && (!fEmp || fEmp.includes('desempregad') || fEmp.includes('esporadic'))) {
      inferred['4'] = 'A';
    } else if ((fEmp.includes('desempregad') || fEmp.includes('esporadic')) && !mEmp) {
      inferred['4'] = 'A';
    }
    if (mEmp.includes('desempregad') && fEmp.includes('desempregad')) {
      inferred['5'] = 'A';
    }
  }

  // Q10: Telefone celular / fixo (a partir do telefone cadastrado)
  const phoneDigits = String(reg.guardianPhone || reg.motherPhone || reg.fatherPhone || '').replace(/\D/g, '');
  if (phoneDigits.length >= 10) {
    inferred['10'] = 'B'; // Tem celular, mas não tem telefone fixo
  }

  return inferred;
}

export function resolvePpiAnswers(reg: Record<string, any>, today = new Date().toISOString().slice(0, 10)): Record<string, string> {
  const answers: Record<string, string> = {};
  for (const [k, v] of Object.entries(reg.ppiAnswers || {})) {
    const clean = String(v || '').trim().toUpperCase();
    if (clean) answers[k] = clean;
  }
  const inferred = inferPpiFromForm(reg, today);
  for (const [k, v] of Object.entries(inferred)) {
    if (!answers[k]) answers[k] = v;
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

export const BR_BENEFIT_OPTIONS = [
  'Não recebe',
  'Bolsa Família',
  'BPC / LOAS',
  'Auxílio Gás',
  'Bolsa Família + Auxílio Gás',
  'Outro benefício',
];

export function normalizeBenefitName(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const stripped = s.replace(/^sim\b[\s,:\-–—]*/i, '').trim();
  if (!stripped) return '';
  const lower = stripped.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (lower === 'nao' || lower === 'nao recebe' || lower === 'nenhum') return '';
  if (lower === 'bolsa familia') return 'Bolsa Família';
  if (lower === 'bpc' || lower === 'loas' || lower === 'bpc loas' || lower === 'bpc/loas') return 'BPC / LOAS';
  if (lower === 'auxilio gas') return 'Auxílio Gás';
  return stripped;
}

export function computeBrDerived(reg: Record<string, any>, today: string) {
  const { count: householdCount, unborn, childCounted, childAutoAdded } = resolveEffectiveHouseholdCount(reg, today);
  const benefitLabel = normalizeBenefitName(reg.governmentBenefitName);
  const benefit = parseMoney(reg.governmentBenefitAmount);
  const net = parseMoney(reg.householdNetIncome);
  const housing = parseMoney(reg.housingPayment);
  const minWage = parseMoney(reg.minimumWage) || DEFAULT_MINIMUM_WAGE;
  const bothUnemployed =
    String(reg.maleEmployment || '').toLowerCase().includes('desempregad') &&
    String(reg.femaleEmployment || '').toLowerCase().includes('desempregad');
  const possibleDuplicateBenefit = benefit > 0 && net > 0 && Math.abs(benefit - net) < 0.01 && bothUnemployed;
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

  // Ficha Socioeconômica official scoring (011 Moradia, 012 Características, 013 Bens)
  const ownMap: Record<string, number> = { própria: 4, propria: 4, cedida: 3, invadida: 2, alugada: 1 };
  const bathMap: Record<string, number> = { sim: 5, externo: 3, 'não. tem banheiro externo': 3, 'nao tem': 0, 'não tem': 0 };
  const waterMap: Record<string, number> = { 'rede pública': 5, 'rede publica': 5, 'água disponível em rede pública': 5, poço: 3, poco: 3, 'não há': 0, 'nao ha': 0 };
  const qualMap: Record<string, number> = { boa: 8, regular: 6, deficiente: 3, péssima: 0, pessima: 0 };
  const normKey = (v: unknown) => String(v || '').trim().toLowerCase();

  let has011 = false;
  let sub011 = 0;
  if (normKey(reg.housingOwnership) in ownMap) { sub011 += ownMap[normKey(reg.housingOwnership)]; has011 = true; }
  if (normKey(reg.housingDividers) === 'sim' || normKey(reg.housingDividers) === 'não' || normKey(reg.housingDividers) === 'nao') {
    sub011 += normKey(reg.housingDividers) === 'sim' ? 5 : 0; has011 = true;
  }
  if (normKey(reg.housingBathroom) in bathMap) { sub011 += bathMap[normKey(reg.housingBathroom)]; has011 = true; }
  if (normKey(reg.housingWater) in waterMap) { sub011 += waterMap[normKey(reg.housingWater)]; has011 = true; }

  let has012 = false;
  let sub012 = 0;
  if (normKey(reg.housingQuality) in qualMap) { sub012 += qualMap[normKey(reg.housingQuality)]; has012 = true; }

  let has013 = false;
  let sub013 = 0;
  if (['sim', 'não', 'nao'].includes(normKey(reg.hasOtherProperty))) { sub013 += normKey(reg.hasOtherProperty) === 'sim' ? 4 : 0; has013 = true; }
  if (['sim', 'não', 'nao'].includes(normKey(reg.hasCar))) { sub013 += normKey(reg.hasCar) === 'sim' ? 4 : 0; has013 = true; }
  if (['sim', 'não', 'nao'].includes(normKey(reg.hasMotorcycle))) { sub013 += normKey(reg.hasMotorcycle) === 'sim' ? 3 : 0; has013 = true; }

  const socioSubtotal011 = has011 ? sub011 : null;
  const socioSubtotal012 = has012 ? sub012 : null;
  const socioSubtotal013 = has013 ? sub013 : null;
  const socioTotalScore = has011 || has012 || has013 ? sub011 + sub012 + sub013 : null;

  return {
    childAge,
    householdCount,
    unborn,
    childCounted,
    childAutoAdded,
    benefitLabel,
    possibleDuplicateBenefit,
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
    socioSubtotal011,
    socioSubtotal012,
    socioSubtotal013,
    socioTotalScore,
  };
}

export function normalizeBrCodeInput(raw: unknown): string {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!s) return '';
  if (/^\d{3,5}$/.test(s)) {
    return `BR0665${s.padStart(5, '0')}`;
  }
  const m = /^BR0665(\d+)$/.exec(s);
  if (m) {
    const suffix = m[1].length <= 5 ? m[1].padStart(5, '0') : m[1];
    return `BR0665${suffix}`;
  }
  return s;
}

function collectBrCodeStats(people: Array<Record<string, any>>, regs: Array<Record<string, any>>) {
  const used = new Set<number>();
  let maxAll = 0;
  let minReg = 0;
  let maxReg = 0;
  const parseNum = (val: unknown): number | null => {
    const m = /^BR0665(\d+)$/i.exec(String(val || '').trim());
    if (!m) return null;
    const n = Number(m[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  for (const p of people || []) {
    if (p?.archived) continue;
    const n = parseNum(p?.codeBr);
    if (n !== null) {
      used.add(n);
      if (n > maxAll) maxAll = n;
    }
  }
  for (const r of regs || []) {
    if (!r || r.isTest || r.archived) continue;
    const n = parseNum(r.codeBr);
    if (n !== null) {
      used.add(n);
      if (n > maxAll) maxAll = n;
      if (n > maxReg) maxReg = n;
      if (minReg === 0 || n < minReg) minReg = n;
    }
  }
  return { used, maxAll, minReg, maxReg };
}

/**
 * Returns free BR codes (gaps) within the active registration batch in ascending order,
 * e.g. ['BR066500382', 'BR066500383', 'BR066500388', 'BR066500389', 'BR066500390'].
 */
export function availableBrGapCodes(people: Array<Record<string, any>>, regs: Array<Record<string, any>>): string[] {
  const { used, minReg, maxAll } = collectBrCodeStats(people, regs);
  if (minReg <= 0 || minReg > maxAll) return [];
  const gaps: string[] = [];
  for (let n = minReg; n <= maxAll; n++) {
    if (!used.has(n)) {
      gaps.push(`BR0665${String(n).padStart(5, '0')}`);
    }
  }
  return gaps;
}

/**
 * Picks the next available BR code in strict ascending order:
 * fills any free gap inside the current registration batch first (e.g. 382, 383, 388, 389, 390),
 * then continues right after the highest existing BR code (e.g. 394, 395, 396...).
 */
export function nextBrCode(people: Array<Record<string, any>>, regs: Array<Record<string, any>>): string {
  const gaps = availableBrGapCodes(people, regs);
  if (gaps.length > 0) return gaps[0];
  const { maxAll } = collectBrCodeStats(people, regs);
  return `BR0665${String(maxAll + 1).padStart(5, '0')}`;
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
    'Preenchido por': normalizeBrStaffName(reg.completedBy),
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
    'Entrevistador PPI': normalizeBrStaffName(reg.ppiInterviewer),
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

export type BrCompletenessReport = {
  isComplete: boolean;
  autoComplete: boolean;
  manualOverride: boolean | null;
  pendingTabs: string[];
  completedTabs: string[];
  tabIssues: Record<string, string[]>;
  ppiAnsweredCount: number;
};

const BR_CHECKED_TABS = ['id', 'address', 'family', 'household', 'school', 'health', 'ppi', 'terms'] as const;

export function evaluateBrCompleteness(
  reg: Record<string, any>,
  today = new Date().toISOString().slice(0, 10)
): BrCompletenessReport {
  const derived = computeBrDerived(reg, today);
  const tabIssues: Record<string, string[]> = {};
  const addIssue = (tab: string, msg: string) => {
    if (!tabIssues[tab]) tabIssues[tab] = [];
    tabIssues[tab].push(msg);
  };

  // 1. Identificação
  if (!derived.unborn) {
    if (!String(reg.name || '').trim()) addIssue('id', 'Nome do beneficiário');
    if (!String(reg.birth || '').trim()) addIssue('id', 'Data de nascimento');
    if (!String(reg.sex || '').trim()) addIssue('id', 'Gênero');
  }

  // 2. Endereço e contato
  const streetClean = String(reg.street || '').trim();
  if (!streetClean || /^n[aã]o\s+informado$/i.test(streetClean)) {
    addIssue('address', 'Endereço residencial');
  }
  const phoneDigits = String(reg.guardianPhone || reg.motherPhone || reg.fatherPhone || '').replace(/\D/g, '');
  if (phoneDigits.length < 8) {
    addIssue('address', 'Telefone de contato');
  }

  // 3. Família
  if (!String(reg.guardianName || reg.motherName || '').trim()) {
    addIssue('family', 'Nome da mãe ou responsável');
  }
  if (!String(reg.guardianCpf || reg.motherCpf || reg.guardianRg || '').trim()) {
    addIssue('family', 'CPF ou RG do responsável');
  }

  // 4. Moradores
  if (derived.householdCount === 0) {
    addIssue('household', 'Lista de moradores');
  }

  // 5. Passatempos, escola e fé
  if (
    !derived.unborn &&
    !String(reg.schoolName || reg.childStudies || reg.formalEducation || reg.grade || reg.notEnrolledReason || '').trim()
  ) {
    addIssue('school', 'Informações escolares');
  }

  // 6. Saúde e hábitos
  if (
    !derived.unborn &&
    !String(
      reg.weight || reg.height || reg.mealsPerDay || reg.vaccinesUpToDate || reg.regularTreatment || reg.medicalComments || ''
    ).trim()
  ) {
    addIssue('health', 'Peso, altura ou dados de saúde');
  }

  // 7. PPI (1–10)
  const missingPpi: string[] = [];
  for (let i = 1; i <= 10; i++) {
    if (!derived.ppiAnswers[String(i)]) missingPpi.push(String(i));
  }
  const ppiAnsweredCount = 10 - missingPpi.length;
  if (missingPpi.length > 0) {
    addIssue('ppi', `Pergunta(s) PPI sem resposta: ${missingPpi.join(', ')}`);
  }

  // 8. Renda, moradia e termos
  const hasTermsOrIncome = Boolean(
    String(reg.termsDate || '').trim() ||
      String(reg.housingOwnership || '').trim() ||
      String(reg.governmentBenefitAmount || '').trim() ||
      String(reg.householdNetIncome || '').trim() ||
      String(reg.housingPayment || '').trim() ||
      String(reg.housingQuality || '').trim()
  );
  if (!hasTermsOrIncome) {
    addIssue('terms', 'Renda, moradia ou data dos termos');
  }

  const pendingTabs = BR_CHECKED_TABS.filter((t) => (tabIssues[t]?.length || 0) > 0);
  const completedTabs = BR_CHECKED_TABS.filter((t) => !(tabIssues[t]?.length || 0));

  // Complete automatically when registration reached the final step and has all 10 PPI questions answered
  const autoComplete = derived.ppiScore !== null && !pendingTabs.includes('terms');
  const manualOverride = typeof reg.formCompleted === 'boolean' ? reg.formCompleted : null;
  const isComplete = manualOverride !== null ? manualOverride : autoComplete;

  return {
    isComplete,
    autoComplete,
    manualOverride,
    pendingTabs,
    completedTabs,
    tabIssues,
    ppiAnsweredCount,
  };
}

function normKey(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeCpfDigits(s: unknown): string {
  return String(s ?? '').replace(/\D/g, '');
}

/**
 * Builds the deterministic family table for the PPI PDF Page 1:
 *  1) Candidate child (when born): Name, Age, "Candidato"
 *  2) Mother (when listed or living with the child): Name, Age, "Mãe"
 *  3) All remaining household members added in the registration (father, siblings, etc.)
 * Deduplicates entries so neither candidate nor mother ever appears twice.
 */
export function buildPpiHouseholdRows(
  reg: Record<string, any>,
  today = new Date().toISOString().slice(0, 10)
): Array<Record<string, any>> {
  const members = resolveHouseholdMembers(reg, today);
  const unborn = isChildMarkedUnborn(reg, today);
  const childNameNorm = normKey(reg.name);
  const childCodeNorm = normKey(reg.codeBr);
  const motherName = String(reg.motherName || '').trim();
  const motherNameNorm = normKey(motherName);
  const motherBirth = String(reg.motherBirth || '').trim();
  const gIsMother = String(reg.guardianIsMother || 'Sim').toLowerCase() !== 'não';
  const motherLivesNo = String(reg.motherLives || '').toLowerCase() === 'não' || String(reg.motherAlive || '').toLowerCase() === 'não';

  const isChildRow = (m: Record<string, any>) => {
    if (!m) return false;
    if (String(m.source || '').toLowerCase() === 'child') return true;
    const rel = normKey(m.relationship);
    if (rel === 'candidato' || rel === 'candidata' || rel.includes('crianca inscrita') || rel === 'beneficiario' || rel === 'beneficiaria') return true;
    if (childCodeNorm && normKey(m.codeBr) === childCodeNorm) return true;
    if (childNameNorm && normKey(m.name) === childNameNorm) return true;
    return false;
  };

  const isMotherRow = (m: Record<string, any>) => {
    if (!m || isChildRow(m)) return false;
    const src = String(m.source || '').toLowerCase();
    const rel = normKey(m.relationship);
    if (src === 'mother') return true;
    if (rel === 'mae' || rel === 'mae biologica') return true;
    if (src === 'guardian' && gIsMother) return true;
    if (motherNameNorm && normKey(m.name) === motherNameNorm) return true;
    return false;
  };

  const ordered: Array<Record<string, any>> = [];
  const seenNames = new Set<string>();

  // 1. Candidate child FIRST (if born)
  if (!unborn) {
    const existingChild = members.find(isChildRow);
    const cName = String(existingChild?.name || reg.name || '').trim();
    const cBirth = String(existingChild?.birth || reg.birth || '').trim();
    const cAge =
      existingChild?.age !== '' && existingChild?.age !== undefined && existingChild?.age !== null
        ? existingChild.age
        : cBirth
          ? (age(cBirth, today) ?? '')
          : '';
    if (cName || cBirth) {
      ordered.push({
        ...(existingChild || {}),
        source: 'child',
        name: cName,
        birth: cBirth,
        age: cAge,
        relationship: 'Candidato',
        codeBr: existingChild?.codeBr || reg.codeBr || '',
      });
      if (normKey(cName)) seenNames.add(normKey(cName));
    }
  }

  // 2. Mother SECOND (if in household or registered and living with the family)
  const existingMother = members.find(isMotherRow);
  if (existingMother || (motherName && !motherLivesNo)) {
    const mName = String(existingMother?.name || motherName || '').trim();
    const mBirth = String(existingMother?.birth || motherBirth || (gIsMother ? reg.guardianBirth || '' : '')).trim();
    const mAge =
      existingMother?.age !== '' && existingMother?.age !== undefined && existingMother?.age !== null
        ? existingMother.age
        : mBirth
          ? (age(mBirth, today) ?? '')
          : '';
    if (mName) {
      ordered.push({
        ...(existingMother || {}),
        source: 'mother',
        name: mName,
        birth: mBirth,
        age: mAge,
        relationship: 'Mãe',
        role: existingMother?.role || (gIsMother ? 'Responsável principal' : ''),
        isCaregiver: existingMother?.isCaregiver !== undefined ? !!existingMother.isCaregiver : true,
      });
      seenNames.add(normKey(mName));
    }
  }

  // 3. Remaining members (father, siblings, grandparents, etc.) in registration order
  for (const m of members) {
    if (!m || isChildRow(m) || isMotherRow(m)) continue;
    const mName = String(m.name || '').trim();
    const mRel = String(m.relationship || '').trim();
    if (!mName && !mRel) continue;
    const key = normKey(mName);
    if (key && seenNames.has(key)) continue;
    if (key) seenNames.add(key);
    ordered.push(m);
  }

  return ordered;
}

/**
 * Shared family/household fields that belong to the household nucleus (same guardian Name + CPF)
 * and are safely copied across sibling registrations WITHOUT ever touching child-specific fields.
 */
export const BR_SHARED_FAMILY_FIELDS = [
  // Address & commute
  'country',
  'street',
  'addressNumber',
  'city',
  'state',
  'zip',
  'latitude',
  'longitude',
  'alternateSame',
  'alternateCountry',
  'alternateStreet',
  'alternateCity',
  'alternateState',
  'alternateZip',
  'alternateLatitude',
  'alternateLongitude',
  'addressTime',
  'previousAddressTime',
  'walkMinutes',
  // Contact & parents / guardian
  'contactEmail',
  'motherName',
  'motherBirth',
  'motherPhone',
  'motherCpf',
  'guardianIsMother',
  'guardianName',
  'guardianBirth',
  'guardianPhone',
  'guardianCpf',
  'guardianRg',
  'guardianRgIssuer',
  'guardianRelationship',
  'fatherName',
  'fatherBirth',
  'fatherPhone',
  'parentsTogether',
  'parentsMarital',
  'fatherAlive',
  'fatherLives',
  'motherAlive',
  'motherLives',
  'maleEmployment',
  'maleOccupation',
  'maleOccupationCode',
  'femaleEmployment',
  'femaleOccupation',
  'femaleOccupationCode',
  'householdName',
  'familyReligion',
  // Caregiver (mother/guardian) literacy, schooling & chronic profile
  'caregiverFormerCode',
  'caregiverFormerSurname',
  'caregiverLiteracy',
  'caregiverEducation',
  'caregiverHealth',
  'caregiverTreatment',
  'caregiverChronic',
  'caregiverDisabilities',
  // Income, housing & socioeconomic family profile
  'governmentBenefitName',
  'governmentBenefitAmount',
  'householdNetIncome',
  'housingPayment',
  'minimumWage',
  'otherSponsorship',
  'mealsPerDay',
  'usualFood',
  'familyIllnesses',
  'housingDescription',
  'housingOwnership',
  'housingDividers',
  'housingBathroom',
  'housingWater',
  'housingQuality',
  'hasOtherProperty',
  'otherPropertyValue',
  'hasCar',
  'carBrand',
  'carYear',
  'hasMotorcycle',
  'motorcycleBrand',
  'motorcycleYear',
  'housingProgram',
] as const;

function isBlankOrPlaceholder(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (Array.isArray(v)) return v.length === 0;
  const s = String(v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.\s]+$/g, '')
    .trim()
    .toLowerCase();
  if (!s) return true;
  return /^(nao\s+informado|a\s+confirmar|a\s+definir|sem\s+informacao|pendente|desconhecido|n\/a|-|—)$/.test(s);
}

export function extractGuardianIdentity(rec: Record<string, any>): {
  nameNorm: string;
  cpfDigits: string;
  rawName: string;
  rawCpf: string;
} {
  const gIsMother = String(rec?.guardianIsMother ?? 'Sim').toLowerCase() !== 'não';
  const rawName = String(
    rec?.guardianName ||
      rec?.guardian ||
      (gIsMother ? rec?.motherName || rec?.mother || '' : '') ||
      ''
  ).trim();
  const rawCpf = String(
    rec?.guardianCpf ||
      (gIsMother ? rec?.motherCpf || '' : '') ||
      ''
  ).trim();
  return {
    nameNorm: normKey(rawName),
    cpfDigits: normalizeCpfDigits(rawCpf),
    rawName,
    rawCpf,
  };
}

function siblingRelationshipLabel(sex: unknown): string {
  const s = normKey(sex);
  if (s.startsWith('f')) return 'Irmã';
  if (s.startsWith('m')) return 'Irmão';
  return 'Irmão(ã)';
}

function richnessScore(rec: Record<string, any>): number {
  let score = 0;
  for (const k of BR_SHARED_FAMILY_FIELDS) {
    if (!isBlankOrPlaceholder(rec[k])) score++;
  }
  if (rec.ppiAnswers && typeof rec.ppiAnswers === 'object') {
    score += Object.values(rec.ppiAnswers).filter((v) => String(v || '').trim()).length * 2;
  }
  if (Array.isArray(rec.household)) score += rec.household.length;
  return score;
}

export interface FamilyMatchCandidate {
  sourceKind: 'br' | 'person';
  id: string;
  code: string;
  name: string;
  record: Record<string, any>;
}

function guardianIdentitiesMatch(
  a: { nameNorm: string; cpfDigits: string },
  b: { nameNorm: string; cpfDigits: string }
): boolean {
  const aHasCpf = a.cpfDigits.length === 11;
  const bHasCpf = b.cpfDigits.length === 11;
  // Never match two records with DIFFERENT valid 11-digit CPFs
  if (aHasCpf && bHasCpf && a.cpfDigits !== b.cpfDigits) return false;
  // Names must match (never match two completely different guardian names)
  if (!a.nameNorm || !b.nameNorm || a.nameNorm !== b.nameNorm) return false;
  // If both have matching 11-digit CPF, any name >= 3 chars matches
  if (aHasCpf && bHasCpf && a.cpfDigits === b.cpfDigits) return a.nameNorm.length >= 3;
  // If one or both lack CPF (e.g. sibling still pending CPF like "Não informado."), require full name (>= 2 words)
  const words = a.nameNorm.split(' ').filter(Boolean);
  return words.length >= 2 && a.nameNorm.length >= 7;
}

/**
 * Finds other BR registrations (preferred) or active participants sharing the same
 * family nucleus (same guardian Name with matching or non-conflicting CPF).
 */
export function findMatchingFamilyRecords(
  draft: Record<string, any>,
  brRows: Array<Record<string, any>> = [],
  peopleRows: Array<Record<string, any>> = []
): FamilyMatchCandidate[] {
  const ident = extractGuardianIdentity(draft);
  const hasFullName = ident.nameNorm.split(' ').filter(Boolean).length >= 2 && ident.nameNorm.length >= 7;
  if (ident.cpfDigits.length !== 11 && !hasFullName) return [];
  if (ident.nameNorm.length < 3) return [];

  const matches: FamilyMatchCandidate[] = [];
  const seenCodes = new Set<string>();
  const draftId = String(draft.id || '').trim();
  const draftCode = String(draft.codeBr || '').trim().toUpperCase();
  const draftLinkedId = String(draft.linkedPersonId || '').trim();

  const brMatches = (brRows || [])
    .filter((r) => {
      if (!r || r.isTest || r.archived) return false;
      if (draftId && r.id === draftId) return false;
      if (draftCode && String(r.codeBr || '').trim().toUpperCase() === draftCode) return false;
      const rId = extractGuardianIdentity(r);
      return guardianIdentitiesMatch(ident, rId);
    })
    .sort((a, b) => richnessScore(b) - richnessScore(a) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

  for (const r of brMatches) {
    const code = String(r.codeBr || r.migratedCodeVps || '').trim().toUpperCase();
    if (code) seenCodes.add(code);
    matches.push({
      sourceKind: 'br',
      id: r.id,
      code: code || 'Pré-cadastro',
      name: String(r.name || 'Irmão(ã) cadastrado(a)').trim(),
      record: r,
    });
  }

  for (const p of peopleRows || []) {
    if (!p || p.archived || p.status === 'inativo') continue;
    if (draftLinkedId && p.id === draftLinkedId) continue;
    const pCode = String(p.codeBr || p.codeVps || '').trim().toUpperCase();
    if (draftCode && pCode === draftCode) continue;
    if (pCode && seenCodes.has(pCode)) continue;
    const pId = extractGuardianIdentity(p);
    if (guardianIdentitiesMatch(ident, pId)) {
      matches.push({
        sourceKind: 'person',
        id: p.id,
        code: pCode || p.id,
        name: String(p.name || 'Participante').trim(),
        record: p,
      });
    }
  }

  return matches;
}

/**
 * Lists distinct registered family nuclei (richest/most up-to-date record per guardian)
 * so the registration form can offer an upfront 1-click family/address reuse picker.
 */
export function listKnownFamilySources(
  brRows: Array<Record<string, any>> = [],
  excludeId = ''
): Array<FamilyMatchCandidate & { guardianName: string; addressSummary: string; siblingNames: string[] }> {
  const valid = (brRows || [])
    .filter((r) => r && !r.isTest && !r.archived && r.id !== excludeId)
    .sort((a, b) => richnessScore(b) - richnessScore(a) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

  const groups = new Map<
    string,
    FamilyMatchCandidate & { guardianName: string; addressSummary: string; siblingNames: string[] }
  >();

  for (const r of valid) {
    const ident = extractGuardianIdentity(r);
    if (!ident.nameNorm || ident.nameNorm.split(' ').filter(Boolean).length < 2) continue;
    const key = ident.nameNorm;
    const existing = groups.get(key);
    if (existing) {
      const sName = String(r.name || '').trim();
      if (sName && !existing.siblingNames.includes(sName)) existing.siblingNames.push(sName);
      continue;
    }
    const addrParts = [
      !isBlankOrPlaceholder(r.street) ? String(r.street).trim() : '',
      !isBlankOrPlaceholder(r.addressNumber) ? `nº ${String(r.addressNumber).trim()}` : '',
      !isBlankOrPlaceholder(r.city) ? String(r.city).trim() : '',
    ].filter(Boolean);
    if (!addrParts.length && !ident.cpfDigits) continue;
    groups.set(key, {
      sourceKind: 'br',
      id: r.id,
      code: String(r.codeBr || 'Pré-cadastro').trim(),
      name: String(r.name || 'Irmão(ã)').trim(),
      record: r,
      guardianName: ident.rawName,
      addressSummary: addrParts.join(', ') || 'Sem endereço completo',
      siblingNames: r.name ? [String(r.name).trim()] : [],
    });
  }

  return [...groups.values()].sort((a, b) => a.guardianName.localeCompare(b.guardianName, 'pt-BR'));
}

/**
 * Merges shared family/household fields from a matched sibling/family record into `draft`
 * WITHOUT overwriting child-specific fields (name, birth, sex, sus, codeBr, school, health, etc.).
 */
export function applySharedFamilyData(
  draft: Record<string, any>,
  match: FamilyMatchCandidate,
  today = new Date().toISOString().slice(0, 10),
  options: { overwrite?: boolean } = {}
): { next: Record<string, any>; appliedFields: string[]; matchedName: string; matchedCode: string } {
  const overwrite = Boolean(options.overwrite);
  const next: Record<string, any> = {
    ...draft,
    ppiAnswers: { ...(draft.ppiAnswers || {}) },
    household: Array.isArray(draft.household) ? draft.household.map((m: any) => ({ ...m })) : [],
  };
  const appliedFields: string[] = [];
  const src = match.record || {};

  const setShared = (field: string, value: any, label?: string) => {
    if (isBlankOrPlaceholder(value)) return;
    if (!overwrite && !isBlankOrPlaceholder(next[field])) return;
    if (JSON.stringify(next[field]) === JSON.stringify(value)) return;
    next[field] = Array.isArray(value) ? [...value] : value;
    appliedFields.push(label || field);
  };

  if (match.sourceKind === 'br') {
    for (const k of BR_SHARED_FAMILY_FIELDS) {
      setShared(k, src[k]);
    }
    // Keep motherPhone <-> guardianPhone synced cleanly when mother is the guardian
    const gIsMotherNow = String(next.guardianIsMother || 'Sim').toLowerCase() !== 'não';
    if (gIsMotherNow) {
      if (!isBlankOrPlaceholder(next.guardianPhone) && isBlankOrPlaceholder(next.motherPhone)) {
        next.motherPhone = next.guardianPhone;
      } else if (!isBlankOrPlaceholder(next.motherPhone) && isBlankOrPlaceholder(next.guardianPhone)) {
        next.guardianPhone = next.motherPhone;
      }
      if (!isBlankOrPlaceholder(next.guardianCpf) && isBlankOrPlaceholder(next.motherCpf)) {
        next.motherCpf = next.guardianCpf;
      } else if (!isBlankOrPlaceholder(next.motherCpf) && isBlankOrPlaceholder(next.guardianCpf)) {
        next.guardianCpf = next.motherCpf;
      }
    }
    // Share interview/terms date if blank on target
    setShared('termsDate', src.termsDate);
    // Always mark otherProjectChildren = 'Sim' when there is a sibling registered in the project
    if (overwrite || isBlankOrPlaceholder(next.otherProjectChildren) || next.otherProjectChildren === 'Não') {
      if (next.otherProjectChildren !== 'Sim') {
        next.otherProjectChildren = 'Sim';
        appliedFields.push('otherProjectChildren');
      }
    }
    // Copy shared PPI interview answers (Q2..Q10; Q1 auto-recalculates from household count)
    if (src.ppiAnswers && typeof src.ppiAnswers === 'object') {
      let copiedPpi = 0;
      for (const q of ['2', '3', '4', '5', '6', '7', '8', '9', '10']) {
        const ans = String(src.ppiAnswers[q] || '').trim().toUpperCase();
        if (!ans) continue;
        if (overwrite || !String(next.ppiAnswers[q] || '').trim()) {
          if (next.ppiAnswers[q] !== ans) {
            next.ppiAnswers[q] = ans;
            copiedPpi++;
          }
        }
      }
      if (copiedPpi > 0) appliedFields.push('ppiAnswers');
    }

    // Merge household members: preserve current candidate child as Row 1, inherit mother/father/siblings, and add matched sibling
    const draftChildNorm = normKey(next.name);
    const draftCodeNorm = normKey(next.codeBr);
    const srcMembers = resolveHouseholdMembers(src, today);
    const currentMembers = resolveHouseholdMembers(next, today);
    const existingByName = new Map<string, Record<string, any>>();
    for (const cm of currentMembers) {
      const k = normKey(cm.name);
      if (k) existingByName.set(k, cm);
    }

    // When overwrite=true and source has an explicit household list, mirror the source household composition
    // (removing stale rows that no longer live in the home, e.g. absent parent) while keeping current child as Row 1.
    const existingNames = new Set<string>();
    const merged: Array<Record<string, any>> = [];
    if (overwrite && srcMembers.length > 0) {
      if (!isChildMarkedUnborn(next, today) && (next.name || next.birth)) {
        merged.push({
          source: 'child',
          name: next.name || '',
          birth: next.birth || '',
          age: next.birth ? String(age(next.birth, today) ?? '') : '',
          relationship: 'Candidato',
          role: '',
          codeBr: next.codeBr || '',
          isCaregiver: false,
        });
        if (draftChildNorm) existingNames.add(draftChildNorm);
      }
    } else {
      for (const cm of currentMembers) {
        merged.push({ ...cm });
        const k = normKey(cm.name);
        if (k) existingNames.add(k);
      }
      // Ensure candidate child row exists first if born
      const hasChild = merged.some((m) => m.source === 'child');
      if (!hasChild && !isChildMarkedUnborn(next, today) && (next.name || next.birth)) {
        merged.unshift({
          source: 'child',
          name: next.name || '',
          birth: next.birth || '',
          age: next.birth ? String(age(next.birth, today) ?? '') : '',
          relationship: 'Candidato',
          role: '',
          codeBr: next.codeBr || '',
          isCaregiver: false,
        });
        if (draftChildNorm) existingNames.add(draftChildNorm);
      }
    }

    let addedMembers = 0;
    for (const m of srcMembers) {
      const mName = String(m.name || '').trim();
      const mNameNorm = normKey(mName);
      if (!mName) continue;
      // Skip if this row is the current candidate child itself
      if ((draftChildNorm && mNameNorm === draftChildNorm) || (draftCodeNorm && normKey(m.codeBr) === draftCodeNorm)) {
        continue;
      }
      // If this row was the source's candidate child, add them as Sibling (Irmão/Irmã)!
      if (m.source === 'child') {
        if (existingNames.has(mNameNorm)) continue;
        merged.push({
          source: 'manual',
          name: mName,
          birth: m.birth || src.birth || '',
          age: m.age !== '' && m.age !== undefined && m.age !== null ? m.age : src.birth ? String(age(src.birth, today) ?? '') : '',
          relationship: siblingRelationshipLabel(src.sex),
          role: '',
          codeBr: m.codeBr || src.codeBr || '',
          isCaregiver: false,
        });
        existingNames.add(mNameNorm);
        addedMembers++;
        continue;
      }
      // Mother/father/other members
      if (m.source === 'mother' || m.source === 'guardian') {
        const existingIdx = merged.findIndex((x) => x.source === 'mother' || x.source === 'guardian' || normKey(x.relationship) === 'mae');
        if (existingIdx >= 0) {
          if (overwrite || isBlankOrPlaceholder(merged[existingIdx].name)) {
            merged[existingIdx] = { ...merged[existingIdx], ...m, source: 'mother', relationship: m.relationship || 'Mãe' };
            addedMembers++;
          }
          existingNames.add(mNameNorm);
          continue;
        }
      }
      if (existingNames.has(mNameNorm)) continue;
      const prevRow = existingByName.get(mNameNorm);
      merged.push({
        ...m,
        birth: m.birth || prevRow?.birth || '',
        codeBr: m.codeBr || prevRow?.codeBr || '',
      });
      existingNames.add(mNameNorm);
      addedMembers++;
    }

    // Also make sure the matched sibling itself is listed if not already in srcMembers
    const srcNameNorm = normKey(src.name);
    if (srcNameNorm && srcNameNorm !== draftChildNorm && !existingNames.has(srcNameNorm) && !isChildMarkedUnborn(src, today)) {
      merged.push({
        source: 'manual',
        name: String(src.name).trim(),
        birth: src.birth || '',
        age: src.birth ? String(age(src.birth, today) ?? '') : '',
        relationship: siblingRelationshipLabel(src.sex),
        role: '',
        codeBr: src.codeBr || '',
        isCaregiver: false,
      });
      addedMembers++;
    }

    const householdChanged = JSON.stringify(merged) !== JSON.stringify(currentMembers);
    if (addedMembers > 0 || (overwrite && householdChanged)) {
      next.household = merged;
      appliedFields.push('household');
    }
  } else {
    // Fallback source from active `people` record
    setShared('street', src.address);
    setShared('guardianName', src.guardian);
    setShared('guardianCpf', src.guardianCpf);
    setShared('guardianPhone', src.phone);
    setShared('motherName', src.mother || (normKey(src.guardian) ? src.guardian : ''));
    setShared('motherPhone', src.motherPhone || src.phone);
    setShared('fatherName', src.father);
    setShared('fatherPhone', src.fatherPhone);
    setShared('contactEmail', src.email);
    if (next.otherProjectChildren !== 'Sim') {
      next.otherProjectChildren = 'Sim';
      appliedFields.push('otherProjectChildren');
    }
    const srcName = String(src.name || '').trim();
    const srcNameNorm = normKey(srcName);
    const currentMembers = resolveHouseholdMembers(next, today);
    if (srcName && srcNameNorm !== normKey(next.name) && !currentMembers.some((m) => normKey(m.name) === srcNameNorm)) {
      next.household = [
        ...currentMembers,
        {
          source: 'manual',
          name: srcName,
          birth: src.birth || '',
          age: src.birth ? String(age(src.birth, today) ?? '') : '',
          relationship: siblingRelationshipLabel(src.sex),
          role: '',
          codeBr: src.codeBr || '',
          isCaregiver: false,
        },
      ];
      appliedFields.push('household');
    }
  }

  // Keep Q1 synced with updated household count
  const { count } = resolveEffectiveHouseholdCount(next, today);
  if (count > 0) {
    next.ppiAnswers['1'] = inferQ1FromHousehold(count);
  }

  return {
    next,
    appliedFields,
    matchedName: match.name,
    matchedCode: match.code,
  };
}
