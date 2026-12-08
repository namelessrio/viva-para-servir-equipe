import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { writeFileSync, unlinkSync } from 'node:fs';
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
