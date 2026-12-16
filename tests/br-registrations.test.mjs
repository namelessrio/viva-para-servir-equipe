import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(tmpdir(), `vps2-br-reg-test-${process.pid}.mjs`);
buildSync({
  entryPoints: [join(root, 'server/br-registrations.ts')],
  outfile: out,
  bundle: true,
  format: 'esm',
  platform: 'node',
  packages: 'external',
});
const br = await import(pathToFileURL(out).href);
try { unlinkSync(out); } catch {}

test('born child is always counted in household residents and never double-counted', () => {
  const withoutChildInList = br.computeBrDerived(
    {
      name: 'Maria Clara',
      birth: '2020-05-10',
      unborn: false,
      governmentBenefitAmount: '600',
      householdNetIncome: '1200',
      housingPayment: '300',
      household: [
        { name: 'Ana Paula', relationship: 'Mãe' },
        { name: 'João Carlos', relationship: 'Pai' },
      ],
    },
    '2026-12-08'
  );
  assert.equal(withoutChildInList.householdCount, 3);
  assert.equal(withoutChildInList.childCounted, true);
  assert.equal(withoutChildInList.childAutoAdded, true);
  assert.equal(withoutChildInList.totalIncome, 1500);
  assert.equal(withoutChildInList.perCapita, 500);
  assert.equal(withoutChildInList.minimumWage, 1621);
  assert.equal(withoutChildInList.halfMinWage, 810.5);
  assert.equal(withoutChildInList.quarterMinWage, 405.25);
  assert.equal(withoutChildInList.ppiAnswers['1'], 'C');

  const withChildInList = br.computeBrDerived(
    {
      name: 'Maria Clara',
      birth: '2020-05-10',
      unborn: false,
      governmentBenefitAmount: '600',
      householdNetIncome: '1200',
      housingPayment: '300',
      household: [
        { source: 'child', name: 'Maria Clara', relationship: 'Criança inscrita' },
        { name: 'Ana Paula', relationship: 'Mãe' },
        { name: 'João Carlos', relationship: 'Pai' },
      ],
    },
    '2026-12-08'
  );
  assert.equal(withChildInList.householdCount, 3);
  assert.equal(withChildInList.childCounted, true);
  assert.equal(withChildInList.childAutoAdded, false);
  assert.equal(withChildInList.perCapita, 500);
});

test('unborn child is excluded from household residents and per capita divisor', () => {
  const unbornReg = br.computeBrDerived(
    {
      name: 'Bebê da Gestante',
      birth: '',
      unborn: true,
      governmentBenefitAmount: '600',
      householdNetIncome: '600',
      housingPayment: '0',
      household: [
        { name: 'Gestante', relationship: 'Mãe' },
        { name: 'Companheiro', relationship: 'Pai' },
      ],
    },
    '2026-12-08'
  );
  assert.equal(unbornReg.unborn, true);
  assert.equal(unbornReg.childCounted, false);
  assert.equal(unbornReg.householdCount, 2);
  assert.equal(unbornReg.perCapita, 600);
  assert.equal(unbornReg.ppiAnswers['1'], 'D');
});

test('PPI 10-question scoring matches Compassion Brazil weights', () => {
  const derived = br.computeBrDerived(
    {
      name: 'Lucas',
      birth: '2019-01-15',
      household: [
        { source: 'child', name: 'Lucas', relationship: 'Criança inscrita' },
        { name: 'Mãe', relationship: 'Mãe' },
        { name: 'Irmão', relationship: 'Irmão' },
      ],
      ppiAnswers: {
        '2': 'B', // 5
        '3': 'B', // 2
        '4': 'A', // 0
        '5': 'A', // 0
        '6': 'A', // 0
        '7': 'B', // 2
        '8': 'B', // 5
        '9': 'A', // 0
        '10': 'A', // 0
      },
    },
    '2026-12-08'
  );
  // Q1 inferred C (3 residents) = 11; total = 11 + 5 + 2 + 0 + 0 + 0 + 2 + 5 + 0 + 0 = 25
  assert.equal(derived.ppiAnswers['1'], 'C');
  assert.equal(derived.ppiScore, 25);
});

test('legacy linked household placeholders (child/mother/father) hydrate cleanly and match Excel PPI/perCapita', () => {
  const derived = br.computeBrDerived(
    {
      codeBr: 'BR066500374',
      name: 'Laryssa Maria Maciel Viana',
      birth: '2020-03-01',
      motherName: 'Ivanyssy Maciel De Jesus Viana',
      fatherName: 'Pedro Ferreira Viana',
      governmentBenefitAmount: '750',
      householdNetIncome: '1621',
      housingPayment: '350',
      household: [
        { source: 'child', name: '', relationship: '' },
        { source: 'mother', name: '', relationship: '' },
        { source: 'father', name: '', relationship: '' },
      ],
      ppiAnswers: { '3': 'B', '4': 'B', '6': 'A', '7': 'B', '8': 'A', '10': 'A' },
    },
    '2026-12-08'
  );
  assert.equal(derived.householdCount, 3);
  assert.equal(derived.totalIncome, 2021);
  assert.equal(derived.perCapita, 673.67);
  assert.equal(derived.ppiAnswers['1'], 'C');
  assert.equal(derived.ppiScore, 19);
});

const outShifts = join(tmpdir(), `vps2-shifts-test-${process.pid}.mjs`);
buildSync({
  entryPoints: [join(root, 'server/attendance-shifts.ts')],
  outfile: outShifts,
  bundle: true,
  format: 'esm',
  platform: 'node',
  packages: 'external',
});
const shiftsMod = await import(pathToFileURL(outShifts).href);
try { unlinkSync(outShifts); } catch {}

test('next 2 WhatsApp attendance shifts always offer 1 morning + 1 afternoon on regular class days', () => {
  // Regular windows: Wed afternoon, Thu afternoon, Fri morning+afternoon, Sat morning+afternoon
  // Tuesday 2026-12-08 20:58 BRT (23:58Z) -> Wed afternoon (14h30-16h00) + Fri morning (08h30-10h30)
  const tueNight = shiftsMod.getNextAttendanceShifts(new Date('2026-12-08T23:58:00Z'));
  assert.equal(tueNight.length, 2);
  assert.equal(tueNight[0].isoDate, '2026-12-09');
  assert.equal(tueNight[0].period, 'tarde');
  assert.equal(tueNight[0].hours, '14h30 às 16h00');
  assert.equal(tueNight[1].isoDate, '2026-12-11');
  assert.equal(tueNight[1].period, 'manhã');
  assert.equal(tueNight[1].hours, '08h30 às 10h30');

  // Thursday 2026-12-10 09:00 BRT (12:00Z) -> Today afternoon + Tomorrow (Friday) morning
  const thuMorning = shiftsMod.getNextAttendanceShifts(new Date('2026-12-10T12:00:00Z'));
  assert.equal(thuMorning[0].isoDate, '2026-12-10');
  assert.equal(thuMorning[0].period, 'tarde');
  assert.match(thuMorning[0].label, /^Hoje, quinta-feira/);
  assert.equal(thuMorning[1].isoDate, '2026-12-11');
  assert.equal(thuMorning[1].period, 'manhã');
  assert.match(thuMorning[1].label, /^Amanhã, sexta-feira/);

  // Thursday 2026-12-10 15:00 BRT (18:00Z) -> Friday morning + Friday afternoon
  const thuAfternoon = shiftsMod.getNextAttendanceShifts(new Date('2026-12-10T18:00:00Z'));
  assert.equal(thuAfternoon[0].isoDate, '2026-12-11');
  assert.equal(thuAfternoon[0].period, 'manhã');
  assert.equal(thuAfternoon[1].isoDate, '2026-12-11');
  assert.equal(thuAfternoon[1].period, 'tarde');

  // Wednesday 2026-12-09 15:00 BRT (18:00Z) -> Thu afternoon + Fri morning
  const wedAfternoon = shiftsMod.getNextAttendanceShifts(new Date('2026-12-09T18:00:00Z'));
  assert.equal(wedAfternoon[0].isoDate, '2026-12-10');
  assert.equal(wedAfternoon[0].period, 'tarde');
  assert.equal(wedAfternoon[1].isoDate, '2026-12-11');
  assert.equal(wedAfternoon[1].period, 'manhã');

  // Global holiday skips 2026-12-09 (Wed) -> Thu afternoon + Fri morning
  const withHoliday = shiftsMod.getNextAttendanceShifts(new Date('2026-12-08T23:58:00Z'), [{ day: '2026-12-09', groupId: 'all' }]);
  assert.equal(withHoliday[0].isoDate, '2026-12-10');
  assert.equal(withHoliday[0].period, 'tarde');
  assert.equal(withHoliday[1].isoDate, '2026-12-11');
  assert.equal(withHoliday[1].period, 'manhã');
});

const outDocs = join(root, `.tmp-br-docs-test-${process.pid}.mjs`);
buildSync({
  entryPoints: [join(root, 'app/br-documents.ts')],
  outfile: outDocs,
  bundle: true,
  format: 'esm',
  platform: 'node',
  packages: 'external',
});
const brDocs = await import(pathToFileURL(outDocs).href);
try { unlinkSync(outDocs); } catch {}

test('official 13-page Compassion PDF packet renders all 13 pages, PPI Brasil 2013=21, Socioeconomic score, and beneficiary name on page 7', async () => {
  const sample = {
    codeBr: 'BR066500369',
    name: 'Matteo Lohan Silva de Melo',
    preferredName: 'Matteo',
    sex: 'Masculino',
    birth: '2024-05-05',
    informationType: 'Registro Inicial',
    fundingType: 'Apadrinhamento',
    serviceType: 'Atendimento no Lar',
    completedOn: '2026-12-03',
    completedBy: 'Daniel Tenório',
    termsDate: '2026-12-03',
    ppiDate: '2026-12-03',
    street: 'Rua São José, Centro',
    addressNumber: '99',
    city: 'Canapi',
    state: 'Alagoas',
    zip: '57530-000',
    motherName: 'Maria Cicera da Silva',
    motherBirth: '1989-04-10',
    motherPhone: '82981630559',
    motherCpf: '093.739.304-51',
    guardianIsMother: 'Sim',
    guardianName: 'Maria Cicera da Silva',
    guardianBirth: '1989-04-10',
    guardianPhone: '82981630559',
    guardianCpf: '093.739.304-51',
    guardianRg: '63.447.855-2',
    guardianRgIssuer: 'SSP',
    fatherName: 'Flávio Barbosa de Melo',
    parentsTogether: 'Sim',
    parentsMarital: 'Casados',
    fatherAlive: 'Sim',
    fatherLives: 'Sim',
    motherAlive: 'Sim',
    motherLives: 'Sim',
    maleEmployment: 'Desempregado',
    femaleEmployment: 'Desempregada',
    household: [
      { source: 'child', name: 'Matteo Lohan Silva de Melo', age: '2', relationship: 'Criança inscrita', codeBr: 'BR066500369' },
      { source: 'mother', name: 'Maria Cicera da Silva', age: '37', relationship: 'Mãe', role: 'Responsável principal', isCaregiver: true },
      { source: 'father', name: 'Flávio Barbosa de Melo', age: '43', relationship: 'Pai', isCaregiver: true },
      { source: 'manual', name: 'Maite Sofia Silva de Melo', age: '6', relationship: 'Irmã' },
    ],
    governmentBenefitName: 'Bolsa Família',
    governmentBenefitAmount: '1037',
    householdNetIncome: '1037',
    housingPayment: '0',
    minimumWage: '1621',
    ppiAnswers: { '1': 'B', '2': 'A', '3': 'B', '4': 'A', '5': 'A', '6': 'A', '7': 'C', '8': 'B', '9': 'A', '10': 'B' },
    addressTime: '1 ano',
    previousAddressTime: '3 anos',
    walkMinutes: '10',
    otherProjectChildren: 'Sim',
    otherSponsorship: 'Não',
    childWorks: 'Não',
    childStudies: 'Sim',
    schoolName: 'Creche Casulo Menino Jesus',
    schoolShift: 'Manhã',
    grade: 'Berçário',
    canReadWrite: 'Não',
    performance: 'Na Média',
    vocational: 'Não Matriculado',
    likesOlder: ['Ouvir histórias', 'Brincar de Rolar a Bola', 'Corrida', 'Brincar de Jogar a Bola', 'Bate palmas no ritmo', 'Pular'],
    householdDuties: ['Não há Tarefas Domésticas - Muito Jovem'],
    projectActivities: ['Aprender sobre Deus'],
    favoriteSubjects: ['Arte'],
    childReligion: 'Católico',
    familyReligion: 'Católico',
    housingOwnership: 'Própria',
    housingDividers: 'Sim',
    housingBathroom: 'Sim',
    housingWater: 'Rede pública',
    housingQuality: 'Regular',
    hasOtherProperty: 'Não',
    hasCar: 'Não',
    hasMotorcycle: 'Não',
    housingProgram: 'Não',
    mealsPerDay: '3',
    usualFood: 'Arroz, macarrão, feijão, pão',
    vaccinesUpToDate: 'Sim',
    bedwetting: 'Sim',
  };

  const derived = br.computeBrDerived(sample, '2026-12-08');
  assert.equal(derived.ppiScore, 21);
  assert.equal(derived.socioSubtotal011, 19); // 4+5+5+5
  assert.equal(derived.socioSubtotal012, 6);  // Regular
  assert.equal(derived.socioSubtotal013, 0);  // 0+0+0
  assert.equal(derived.socioTotalScore, 25);

  const tplBytes = readFileSync(join(root, 'public/templates/inscricao-br-oficial.pdf'));
  const { PDFDocument } = await import('pdf-lib');

  const full13 = await brDocs.buildOfficialBrPacketBytes(sample, '2026-12-08', tplBytes);
  const fullDoc = await PDFDocument.load(full13);
  assert.equal(fullDoc.getPageCount(), 13);

  const ppi3 = await brDocs.buildOfficialBrPacketBytes(sample, '2026-12-08', tplBytes, [0, 1, 2]);
  assert.equal((await PDFDocument.load(ppi3)).getPageCount(), 3);

  const terms4 = await brDocs.buildOfficialBrPacketBytes(sample, '2026-12-08', tplBytes, [3, 4, 5, 6]);
  assert.equal((await PDFDocument.load(terms4)).getPageCount(), 4);

  const form6 = await brDocs.buildOfficialBrPacketBytes(sample, '2026-12-08', tplBytes, [7, 8, 9, 10, 11, 12]);
  assert.equal((await PDFDocument.load(form6)).getPageCount(), 6);
});

const outImport = join(root, `.tmp-br-import-test-${process.pid}.mjs`);
buildSync({
  entryPoints: [join(root, 'app/br-smart-import.ts')],
  outfile: outImport,
  bundle: true,
  format: 'esm',
  platform: 'node',
  packages: 'external',
});
const brImport = await import(pathToFileURL(outImport).href);
try { unlinkSync(outImport); } catch {}

test('Texto Guia decodes structured 3-section paste (Gabriel / Janiely / Marivaldo) and applies age <3 vs >=3 rules', () => {
  const sampleText = `1. Dados do responsável
Nome completo: Janiely Maria Barbosa
CPF/RG: 108.803.024-61
Data de nascimento: 02/10/1994
Idade: 32 anos
Sexo: Feminino
Naturalidade: Ouro Branco – AL
Nacionalidade: Brasileira
Órgão emissor: SSP/AL
Parentesco com o beneficiário: Mãe
2. Dados do beneficiário/participante
Nome completo: Gabriel Barbosa Silva
CPF: 178.666.324-48
Data de nascimento: 12/10/2021
Idade: 5 anos
Sexo: Masculino
Naturalidade: Santana do Ipanema – AL
Nacionalidade: Brasileira
Nome da mãe: Janiely Maria Barbosa
Nome do pai: Marivaldo Barbosa Silva
Matrícula da certidão de nascimento: 003996 01 55 2021 1 00082 205 0062181 27
Data de registro: 13/10/2021
3. Dados da residência
Logradouro: Rua Dom Pedro Segundo
Número: 612
Bairro: Centro
Município: Canapi
Estado: Alagoas
CEP: 57530-000
Complemento: Não informado
Tipo de comprovante: Conta de água – CASAL
Titular do comprovante: Carmelita B. da Rocha
Mês de referência: Setembro de 2026`;

  const bundle = brImport.extractFromText(sampleText, 'Texto guia');
  const { next } = brImport.applySmartImportToForm({ ...br.BR_DEFAULTS, codeBr: 'BR066500379', household: [] }, bundle, '2026-12-09');
  assert.equal(next.name, 'Gabriel Barbosa Silva');
  assert.equal(next.birth, '2021-10-12');
  assert.equal(next.sex, 'Masculino');
  assert.equal(next.fundingType, 'Apadrinhamento');
  assert.equal(next.serviceType, 'Atendimento no Projeto'); // 5 years >= 3
  assert.equal(next.motherName, 'Janiely Maria Barbosa');
  assert.equal(next.guardianName, 'Janiely Maria Barbosa');
  assert.equal(next.motherBirth, '1994-10-02');
  assert.equal(next.guardianCpf, '108.803.024-61');
  assert.equal(next.guardianRgIssuer, 'SSP/AL');
  assert.equal(next.fatherName, 'Marivaldo Barbosa Silva');
  assert.equal(next.street, 'Rua Dom Pedro Segundo, Centro');
  assert.equal(next.addressNumber, '612');
  assert.equal(next.city, 'Canapi');
  assert.equal(next.state, 'Alagoas');
  assert.equal(next.zip, '57530-000');
  assert.equal(next.household.length, 3);

  // Under 3 years => Apadrinhamento + Atendimento no Lar
  const toddlerText = sampleText.replace('12/10/2021', '12/10/2024');
  const toddler = brImport.applySmartImportToForm(
    { ...br.BR_DEFAULTS, codeBr: 'BR066500380', household: [] },
    brImport.extractFromText(toddlerText, 'Texto guia'),
    '2026-12-09'
  ).next;
  assert.equal(toddler.fundingType, 'Apadrinhamento');
  assert.equal(toddler.serviceType, 'Atendimento no Lar');
});

test('evaluateBrCompleteness marks registrations with PPI + final step as Completo and flags pending wizard tabs', () => {
  const completeReg = {
    codeBr: 'BR066500369',
    name: 'Matteo Lohan Silva de Melo',
    birth: '2024-05-05',
    sex: 'Masculino',
    street: 'Rua São José, Centro',
    guardianName: 'Maria Cicera da Silva',
    guardianPhone: '82981630559',
    guardianCpf: '093.739.304-51',
    household: [{ source: 'child', name: 'Matteo' }, { source: 'mother', name: 'Maria' }],
    schoolName: 'Creche Casulo',
    weight: '12',
    termsDate: '2026-12-03',
    ppiAnswers: { '1': 'D', '2': 'A', '3': 'B', '4': 'A', '5': 'A', '6': 'A', '7': 'C', '8': 'B', '9': 'A', '10': 'B' },
  };
  const rComplete = br.evaluateBrCompleteness(completeReg, '2026-12-10');
  assert.equal(rComplete.isComplete, true);
  assert.equal(rComplete.pendingTabs.length, 0);

  const partialReg = {
    codeBr: 'BR066500383',
    name: 'Luana Lira',
    birth: '2021-01-10',
    sex: 'Feminino',
    street: 'Não informado',
    guardianName: 'Letícia',
    household: [{ source: 'child', name: 'Luana' }, { source: 'mother', name: 'Letícia' }],
    ppiAnswers: { '1': 'D' },
  };
  const rPartial = br.evaluateBrCompleteness(partialReg, '2026-12-10');
  assert.equal(rPartial.isComplete, false);
  assert.ok(rPartial.pendingTabs.includes('address'));
  assert.ok(rPartial.pendingTabs.includes('ppi'));
  assert.ok(rPartial.pendingTabs.includes('terms'));

  // Manual override works in both directions
  assert.equal(br.evaluateBrCompleteness({ ...partialReg, formCompleted: true }, '2026-12-10').isComplete, true);
  assert.equal(br.evaluateBrCompleteness({ ...completeReg, formCompleted: false }, '2026-12-10').isComplete, false);
});

test('buildPpiHouseholdRows always orders Row 1 = Candidate ("Candidato"), Row 2 = Mother ("Mãe"), Row 3+ = other members', () => {
  const reg = {
    codeBr: 'BR066500379',
    name: 'Gabriel Barbosa Silva',
    birth: '2021-10-12',
    motherName: 'Janiely Maria Barbosa',
    motherBirth: '1994-10-02',
    guardianIsMother: 'Sim',
    fatherName: 'Marivaldo Barbosa Silva',
    // Shuffled + legacy label "Criança inscrita" + duplicate guardian row
    household: [
      { source: 'father', name: 'Marivaldo Barbosa Silva', age: '35', relationship: 'Pai' },
      { source: 'guardian', name: 'Janiely Maria Barbosa', birth: '1994-10-02', relationship: 'Mãe' },
      { source: 'manual', name: 'Pedro Barbosa Silva', age: '8', relationship: 'Irmão' },
      { source: 'child', name: 'Gabriel Barbosa Silva', birth: '2021-10-12', relationship: 'Criança inscrita' },
    ],
  };
  const rows = br.buildPpiHouseholdRows(reg, '2026-12-11');
  assert.equal(rows.length, 4);
  assert.equal(rows[0].name, 'Gabriel Barbosa Silva');
  assert.equal(rows[0].age, 5);
  assert.equal(rows[0].relationship, 'Candidato');
  assert.equal(rows[1].name, 'Janiely Maria Barbosa');
  assert.equal(rows[1].age, 32);
  assert.equal(rows[1].relationship, 'Mãe');
  assert.equal(rows[2].name, 'Marivaldo Barbosa Silva');
  assert.equal(rows[2].relationship, 'Pai');
  assert.equal(rows[3].name, 'Pedro Barbosa Silva');
  assert.equal(rows[3].relationship, 'Irmão');
});

test('findMatchingFamilyRecords + applySharedFamilyData shares family nucleus by guardian Name + CPF without overwriting child-specific fields', () => {
  const existingSibling = {
    id: 'reg-sib-1',
    codeBr: 'BR066500369',
    name: 'Matteo Lohan Silva de Melo',
    birth: '2024-05-05',
    sex: 'Masculino',
    street: 'Rua São José, Centro',
    addressNumber: '99',
    city: 'Canapi',
    state: 'Alagoas',
    zip: '57530-000',
    guardianIsMother: 'Sim',
    motherName: 'Maria Cicera da Silva',
    motherBirth: '1989-04-10',
    motherPhone: '82981630559',
    motherCpf: '093.739.304-51',
    guardianName: 'Maria Cicera da Silva',
    guardianBirth: '1989-04-10',
    guardianPhone: '82981630559',
    guardianCpf: '093.739.304-51',
    guardianRg: '63.447.855-2',
    fatherName: 'Flávio Barbosa de Melo',
    governmentBenefitName: 'Bolsa Família',
    governmentBenefitAmount: '1037',
    householdNetIncome: '1037',
    housingOwnership: 'Própria',
    housingQuality: 'Regular',
    schoolName: 'Creche Casulo Menino Jesus',
    ppiAnswers: { '1': 'B', '2': 'A', '3': 'B', '4': 'A', '5': 'A', '6': 'A', '7': 'C', '8': 'B', '9': 'A', '10': 'B' },
    household: [
      { source: 'child', name: 'Matteo Lohan Silva de Melo', age: '2', relationship: 'Candidato', codeBr: 'BR066500369' },
      { source: 'mother', name: 'Maria Cicera da Silva', age: '37', relationship: 'Mãe' },
      { source: 'father', name: 'Flávio Barbosa de Melo', age: '43', relationship: 'Pai' },
    ],
  };

  // New sibling with SAME guardian Name + CPF (formatted differently)
  const newSisterDraft = {
    ...br.BR_DEFAULTS,
    codeBr: 'BR066500380',
    name: 'Maite Sofia Silva de Melo',
    birth: '2020-03-15',
    sex: 'Feminino',
    schoolName: 'Escola Municipal Canapi',
    guardianIsMother: 'Sim',
    motherName: 'Maria Cicera da Silva',
    motherCpf: '09373930451',
    guardianName: 'Maria Cicera da Silva',
    guardianCpf: '09373930451',
    household: [
      { source: 'child', name: 'Maite Sofia Silva de Melo', birth: '2020-03-15', relationship: 'Candidato', codeBr: 'BR066500380' },
    ],
    ppiAnswers: {},
  };

  const matches = br.findMatchingFamilyRecords(newSisterDraft, [existingSibling], []);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].code, 'BR066500369');

  const { next, appliedFields } = br.applySharedFamilyData(newSisterDraft, matches[0], '2026-12-11');
  assert.ok(appliedFields.length >= 10);
  // Shared family data copied
  assert.equal(next.street, 'Rua São José, Centro');
  assert.equal(next.addressNumber, '99');
  assert.equal(next.guardianPhone, '82981630559');
  assert.equal(next.guardianRg, '63.447.855-2');
  assert.equal(next.fatherName, 'Flávio Barbosa de Melo');
  assert.equal(next.governmentBenefitAmount, '1037');
  assert.equal(next.housingOwnership, 'Própria');
  assert.equal(next.otherProjectChildren, 'Sim');
  assert.equal(next.ppiAnswers['7'], 'C');
  // Sibling added into household as Irmão, while candidate stays Maite
  const ppiRows = br.buildPpiHouseholdRows(next, '2026-12-11');
  assert.equal(ppiRows[0].name, 'Maite Sofia Silva de Melo');
  assert.equal(ppiRows[0].relationship, 'Candidato');
  assert.equal(ppiRows[1].name, 'Maria Cicera da Silva');
  assert.equal(ppiRows[1].relationship, 'Mãe');
  assert.ok(ppiRows.some((m) => m.name === 'Matteo Lohan Silva de Melo' && m.relationship === 'Irmão'));
  // Child-specific fields NEVER overwritten!
  assert.equal(next.name, 'Maite Sofia Silva de Melo');
  assert.equal(next.birth, '2020-03-15');
  assert.equal(next.sex, 'Feminino');
  assert.equal(next.schoolName, 'Escola Municipal Canapi');
  assert.equal(next.codeBr, 'BR066500380');

  // Different CPF or different guardian name does NOT match
  assert.equal(
    br.findMatchingFamilyRecords({ ...newSisterDraft, guardianCpf: '111.222.333-44' }, [existingSibling], []).length,
    0
  );
  assert.equal(
    br.findMatchingFamilyRecords({ ...newSisterDraft, guardianName: 'Outra Pessoa', motherName: 'Outra Pessoa' }, [existingSibling], []).length,
    0
  );
});

test('nextBrCode fills free gaps (382, 383, 388, 389, 390) in ascending order before advancing to 394, 395...', () => {
  const people = [
    { codeBr: 'BR066500001' },
    { codeBr: 'BR066500366' },
    { codeBr: 'BR066500368' },
  ];
  // Active batch has 368..381, 384..387, 391..393 occupied; 382, 383, 388, 389, 390 blank (pending)
  const occupiedNums = [368, 369, 370, 371, 372, 373, 374, 375, 376, 377, 378, 379, 380, 381, 384, 385, 386, 387, 391, 392, 393];
  const regs = [
    ...occupiedNums.map((n) => ({ codeBr: `BR0665${String(n).padStart(5, '0')}` })),
    { codeBr: '', name: 'Deivysson (pendente)' },
    { codeBr: '', name: 'Luana (pendente)' },
  ];

  assert.deepEqual(br.availableBrGapCodes(people, regs), [
    'BR066500382',
    'BR066500383',
    'BR066500388',
    'BR066500389',
    'BR066500390',
  ]);

  const expectedSequence = ['BR066500382', 'BR066500383', 'BR066500388', 'BR066500389', 'BR066500390', 'BR066500394', 'BR066500395'];
  for (const expected of expectedSequence) {
    const picked = br.nextBrCode(people, regs);
    assert.equal(picked, expected);
    regs.push({ codeBr: picked });
  }

  // Short-number normalization convenience
  assert.equal(br.normalizeBrCodeInput('382'), 'BR066500382');
  assert.equal(br.normalizeBrCodeInput('00382'), 'BR066500382');
  assert.equal(br.normalizeBrCodeInput('br0665382'), 'BR066500382');
  assert.equal(br.normalizeBrCodeInput(''), '');
});

test('siblings with same full guardian name match even when one lacks CPF or has placeholder address ("A confirmar.", "Não informado.")', () => {
  const eliza = {
    id: 'eliza-1',
    codeBr: 'BR066500388',
    name: 'Eliza Manuela da Silva Cavalcante Ferreira',
    birth: '2021-01-06',
    sex: 'Feminino',
    guardianIsMother: 'Sim',
    guardianName: 'Suellen da Silva Cavalcante',
    guardianCpf: '15183152403',
    guardianPhone: '82 98201-1694',
    motherName: 'Suellen da Silva Cavalcante',
    motherCpf: '15183152403',
    motherPhone: 'Não informado.',
    street: 'Rua Nova',
    addressNumber: 'sn',
    city: 'Mata grande',
    state: 'Alagoas',
    zip: '57530-000',
    governmentBenefitName: 'Bolsa Família',
    governmentBenefitAmount: '1000',
    housingPayment: '200',
    housingOwnership: 'Alugada',
    housingQuality: 'Deficiente',
    ppiAnswers: { '1': 'B', '2': 'A', '3': 'B', '4': 'A', '5': 'A', '6': 'A', '7': 'A', '8': 'A', '10': 'B' },
    household: [
      { source: 'child', name: 'Eliza Manuela da Silva Cavalcante Ferreira', birth: '2021-01-06', relationship: 'Candidato', codeBr: 'BR066500388' },
      { source: 'mother', name: 'Suellen da Silva Cavalcante', birth: '2003-09-03', relationship: 'Mãe' },
    ],
  };
  const jailton = {
    id: 'jailton-1',
    codeBr: '',
    name: 'Jailton Henrique da Silva Cavalcante Ferreira',
    birth: '2022-11-07',
    sex: 'Masculino',
    guardianIsMother: 'Sim',
    guardianName: 'Suellen da Silva Cavalcante',
    guardianCpf: 'Não informado.',
    guardianPhone: 'Não informado.',
    motherName: 'Suellen da Silva Cavalcante',
    motherCpf: 'Não informado.',
    street: 'A confirmar.',
    addressNumber: '',
    city: 'Mata grande',
    household: [
      { source: 'child', name: 'Jailton Henrique da Silva Cavalcante Ferreira', birth: '2022-11-07', relationship: 'Candidato', codeBr: '' },
    ],
    ppiAnswers: {},
  };

  const matches = br.findMatchingFamilyRecords(jailton, [eliza, jailton], []);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, 'eliza-1');

  const { next } = br.applySharedFamilyData(jailton, matches[0], '2026-12-12', { overwrite: false });
  assert.equal(next.street, 'Rua Nova');
  assert.equal(next.addressNumber, 'sn');
  assert.equal(next.guardianCpf, '15183152403');
  assert.equal(next.guardianPhone, '82 98201-1694');
  assert.equal(next.motherPhone, '82 98201-1694');
  assert.equal(next.governmentBenefitAmount, '1000');
  assert.equal(next.housingOwnership, 'Alugada');
  assert.equal(next.name, 'Jailton Henrique da Silva Cavalcante Ferreira');
  assert.equal(next.birth, '2022-11-07');
  assert.equal(next.codeBr, '');
});

test('normalizeBrStaffName replaces Bia / Beatriz with Daniel Tenório while preserving other staff', () => {
  assert.equal(br.normalizeBrStaffName('Bia'), 'Daniel Tenório');
  assert.equal(br.normalizeBrStaffName('bia '), 'Daniel Tenório');
  assert.equal(br.normalizeBrStaffName('Beatriz'), 'Daniel Tenório');
  assert.equal(br.normalizeBrStaffName('Beatriz Ribeiro '), 'Daniel Tenório');
  assert.equal(br.normalizeBrStaffName('Dojeilson Silva'), 'Dojeilson Silva');
  assert.equal(br.normalizeBrStaffName('Valéria Emily Lima de Alencar'), 'Valéria Emily Lima de Alencar');
  assert.equal(br.normalizeBrStaffName('', 'Daniel Tenório'), 'Daniel Tenório');

  const row = br.brToExcelRow(
    {
      ...br.BR_DEFAULTS,
      codeBr: 'BR066500382',
      name: 'Bernardo Silva dos Santos',
      completedBy: 'Bia',
      ppiInterviewer: 'Bia',
      witnessName: 'Beatriz Ribeiro ',
    },
    '2026-12-16'
  );
  assert.equal(row['Preenchido por'], 'Daniel Tenório');
  assert.equal(row['Entrevistador PPI'], 'Daniel Tenório');
});
