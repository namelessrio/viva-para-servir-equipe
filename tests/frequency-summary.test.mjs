import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { unlink } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = path.resolve('.');

async function loadTs(relPath) {
  const out = path.join(root, `.tmp-${path.basename(relPath, '.ts')}-${Date.now()}-${Math.random().toString(36).slice(2)}.mjs`);
  await esbuild.build({
    entryPoints: [path.join(root, relPath)],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: out,
  });
  try {
    return await import(pathToFileURL(out).href);
  } finally {
    await unlink(out).catch(() => {});
  }
}

test('computeMonthlyFrequencyReport computes 4/8 = 50% and aggregates by modality and overall', async () => {
  const mod = await loadTs('server/frequency-summary.ts');
  const classes = [
    { id: 'A', name: 'Turma A', type: 'regular', teacher: 'Elinalva' }, // Fri(5) + Sat(6): in 2026-11 has 8 days
    { id: 'lar-dani', name: 'Atendimento no lar · Dani', type: 'lar', teacher: 'Dani' },
  ];
  const people = [
    { id: 'p1', name: 'Aluno BR', codeBr: 'BR066500001', programs: ['BR'], classIds: ['A'], status: 'ativo' },
    { id: 'p2', name: 'Aluno VPS', codeVps: 'VPS0665001', programs: ['VPS'], classIds: ['A'], status: 'ativo' },
    { id: 'p3', name: 'Bebê Lar', codeBr: 'BR066500300', programs: ['BR', 'Sobrevivência'], classIds: ['lar-dani'], status: 'ativo' },
  ];
  // 2026-11 Fridays & Saturdays: 06, 07, 13, 14, 20, 21, 27, 28 (8 scheduled meetings)
  // Mark 4 absences (F) for p1 -> 4/8 = 50%
  const attendance = [
    { personId: 'p1', classId: 'A', day: '2026-11-06', status: 'F' },
    { personId: 'p1', classId: 'A', day: '2026-11-07', status: 'F' },
    { personId: 'p1', classId: 'A', day: '2026-11-13', status: 'F' },
    { personId: 'p1', classId: 'A', day: '2026-11-14', status: 'F' },
    // p2 has 0 absences -> 8/8 = 100%
    // p3 has 1 visit in Nov -> 1/2 = 50%
    { personId: 'p3', classId: 'lar-dani', day: '2026-11-10', slot: 1, status: 'P' },
  ];

  const full = mod.computeMonthlyFrequencyReport({
    people,
    classes,
    attendance,
    monthlyPlans: [],
    noProject: [],
    month: '2026-11',
    today: '2026-11-30',
  });

  const p1Row = full.regularRows.find((r) => r.personId === 'p1');
  assert.equal(p1Row.present, 4);
  assert.equal(p1Row.expected, 8);
  assert.equal(p1Row.percentage, 50);

  assert.equal(full.byModality.BR.percentage, 50);
  assert.equal(full.byModality.VPS.percentage, 100);
  assert.equal(full.byModality['Atendimento no lar'].percentage, 50);
  // Overall: (4 + 8 + 1) / (8 + 8 + 2) = 13 / 18 = 72.2%
  assert.equal(full.overall.present, 13);
  assert.equal(full.overall.expected, 18);
  assert.equal(full.overall.percentage, 72.2);

  // Multi-modality filter: BR + Atendimento no lar only -> (4 + 1) / (8 + 2) = 50%
  const brAndLar = mod.computeMonthlyFrequencyReport({
    people,
    classes,
    attendance,
    monthlyPlans: [],
    noProject: [],
    month: '2026-11',
    today: '2026-11-30',
    selectedModalities: ['BR', 'Atendimento no lar'],
  });
  assert.equal(brAndLar.overall.present, 5);
  assert.equal(brAndLar.overall.expected, 10);
  assert.equal(brAndLar.overall.percentage, 50);
});
