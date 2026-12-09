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
    external: ['pdfjs-dist'],
  });
  try {
    return await import(pathToFileURL(out).href);
  } finally {
    await unlink(out).catch(() => {});
  }
}

test('parseCompassionLetterFile extracts BR code, letterCode and type from Daniel sample filename', async () => {
  const mod = await loadTs('app/letter-pdf-batch.ts');
  const parsed = mod.parseCompassionLetterFile('B-BR-D-1S11-9-BR0665-5-00026-C0101519282.pdf');
  assert.equal(parsed.codeBr, 'BR066500026');
  assert.equal(parsed.letterCode, 'C0101519282');
  assert.equal(parsed.program, 'BR');
  assert.equal(parsed.type, 'Carta Recíproca');
  assert.equal(parsed.templateCode, 'BR-D-1S11-9');

  const welcome = mod.parseCompassionLetterFile('B-BR-A-1S11-1-BR0665-1-00268-C0102754302.pdf');
  assert.equal(welcome.codeBr, 'BR066500268');
  assert.equal(welcome.letterCode, 'C0102754302');
  assert.equal(welcome.type, 'Carta de Novo Padrinho');

  const fromText = mod.parseCompassionLetterFile(
    'carta-escaneada.pdf',
    'BR066500026 - Julia - Female - 5\n10277828-09329831-C0101519282-C'
  );
  assert.equal(fromText.codeBr, 'BR066500026');
  assert.equal(fromText.letterCode, 'C0101519282');
  assert.equal(fromText.participantNameHint, 'Julia');
});

test('matchLetterPdfToRecords links existing letter, creates new letter, or reports unmatched', async () => {
  const mod = await loadTs('app/letter-pdf-batch.ts');
  const people = [
    { id: 'BR066500026', codeBr: 'BR066500026', name: 'Ana Julia Lopes de Oliveira', programs: ['BR'], status: 'ativo' },
    { id: 'BR066500099', codeBr: 'BR066500099', name: 'Lucas Pereira', programs: ['BR'], status: 'ativo' },
  ];
  const letters = [
    { id: 'compassion:C0101519282', personId: 'BR066500026', letterCode: 'C0101519282', program: 'BR', status: 'pendente' },
  ];

  const m1 = mod.matchLetterPdfToRecords(
    mod.parseCompassionLetterFile('B-BR-D-1S11-9-BR0665-5-00026-C0101519282.pdf'),
    people,
    letters
  );
  assert.equal(m1.status, 'matched_letter');
  assert.equal(m1.letter.id, 'compassion:C0101519282');

  const m2 = mod.matchLetterPdfToRecords(
    mod.parseCompassionLetterFile('B-BR-D-1S11-12-BR0665-7-00099-C0109999999.pdf'),
    people,
    letters
  );
  assert.equal(m2.status, 'create_letter');
  assert.equal(m2.draftLetter.personId, 'BR066500099');
  assert.equal(m2.draftLetter.letterCode, 'C0109999999');

  const m3 = mod.matchLetterPdfToRecords(
    mod.parseCompassionLetterFile('documento-aleatorio.pdf'),
    people,
    letters
  );
  assert.equal(m3.status, 'unmatched');

  const foundPdf = mod.findLetterPdf(letters[0], [
    { id: 'f1', kind: 'letters', record_id: 'compassion:C0101519282', name: 'B-BR-D-1S11-9-BR0665-5-00026-C0101519282.pdf', mime: 'application/pdf' },
  ]);
  assert.equal(foundPdf?.id, 'f1');
});

test('letter permissions grant Bia full 4-stage access and restrict teachers to Pendente <-> Entregue until confirmed', async () => {
  const policy = await loadTs('server/policy.ts');
  const bia = { id: 'bia', username: 'bia', name: 'Bia', role: 'acompanhamento', groups: [], identity: 'bia', owner: false };
  const teacher = { id: 'elinalva', username: 'elinalva', name: 'Elinalva', role: 'professor', groups: ['A'], identity: 'elinalva', owner: false };

  assert.equal(policy.can(bia, 'view', 'letters'), true);
  assert.equal(policy.can(bia, 'save', 'letters'), true);
  assert.equal(policy.can(bia, 'import', 'letters'), true);
  assert.equal(policy.canTransition(bia, 'pendente', 'entrega_conferir'), true);
  assert.equal(policy.canTransition(bia, 'entrega_conferir', 'conferida'), true);
  assert.equal(policy.canTransition(bia, 'conferida', 'enviada'), true);

  // Teacher can toggle pendente <-> entrega_conferir while open
  assert.equal(policy.canTransition(teacher, 'pendente', 'entrega_conferir'), true);
  assert.equal(policy.canTransition(teacher, 'entrega_conferir', 'pendente'), true);
  // Teacher cannot approve/send
  assert.equal(policy.canTransition(teacher, 'entrega_conferir', 'conferida'), false);
  assert.equal(policy.canTransition(teacher, 'entrega_conferir', 'enviada'), false);
  // Teacher cannot reopen once conferida or enviada
  assert.equal(policy.canTransition(teacher, 'conferida', 'pendente'), false);
  assert.equal(policy.canTransition(teacher, 'enviada', 'entrega_conferir'), false);
});
