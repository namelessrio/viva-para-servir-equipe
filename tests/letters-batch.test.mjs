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

test('VPS letter codes auto-increment per participant and type and parse cleanly from PDFs', async () => {
  const vps = await loadTs('server/vps-letters.ts');
  const batch = await loadTs('app/letter-pdf-batch.ts');

  const person = { id: 'p39', codeVps: 'VPS0665039' };
  const existing = [
    { id: 'l1', personId: 'p39', program: 'VPS', type: 'Carta de Primeiro Contato', letterCode: 'VPS0665039-PC-01' },
    { id: 'l2', personId: 'p39', program: 'VPS', type: 'Carta de Relacionamento', letterCode: 'VPS0665039-RL-01' },
    { id: 'l3', personId: 'p39', program: 'VPS', type: 'Carta de Relacionamento', letterCode: 'VPS0665039-RL-02' },
  ];

  assert.equal(vps.nextVpsLetterCode(person, 'Carta de Primeiro Contato', existing), 'VPS0665039-PC-02');
  assert.equal(vps.nextVpsLetterCode(person, 'Carta Programada', existing), 'VPS0665039-PR-01');
  assert.equal(vps.nextVpsLetterCode(person, 'Carta de Relacionamento', existing), 'VPS0665039-RL-03');
  assert.equal(vps.nextVpsLetterCode(person, 'Carta de Agradecimento', existing), 'VPS0665039-AG-01');

  const parsed = batch.parseCompassionLetterFile('VPS0665039-AG-01.pdf');
  assert.equal(parsed.program, 'VPS');
  assert.equal(parsed.codeVps, 'VPS0665039');
  assert.equal(parsed.letterCode, 'VPS0665039-AG-01');
  assert.equal(parsed.type, 'Carta de Agradecimento');

  // Health evaluation normalization & stage resolution: OK -> realizado, F. AVALIAÇÃO -> pendente, past deadline -> atrasado
  assert.equal(vps.normalizeHealthStatus('OK'), 'realizado');
  assert.equal(vps.normalizeHealthStatus('F. AVALIAÇÃO'), 'pendente');
  assert.equal(vps.isHealthCompletedStatus('realizado'), true);
  assert.equal(vps.isHealthCompletedStatus('realizada'), true);
  assert.equal(vps.isHealthCompletedStatus('concluído'), true);
  assert.equal(vps.isHealthCompletedStatus('pendente'), false);
  assert.equal(vps.isHealthCompletedStatus('atrasado'), false);
  assert.equal(vps.resolveHealthStage({ status: 'pendente', nextDay: '2026-12-01' }, '2026-12-10'), 'atrasado');
  assert.equal(vps.resolveHealthStage({ status: 'pendente', nextDay: '2026-12-20' }, '2026-12-10'), 'pendente');
  assert.equal(vps.resolveHealthStage({ status: 'realizado', nextDay: '2026-12-01' }, '2026-12-10'), 'realizado');
});

test('styled xlsx generator embeds minimalist styles.xml, frozen headers, and health/letters semantic colors', async () => {
  const sp = await loadTs('app/spreadsheets.ts');
  const healthBlob = sp.xlsx(
    [
      { 'Código BR': 'BR066500001', Participante: 'Gabriel', Situação: 'Realizado' },
      { 'Código BR': 'BR066500004', Participante: 'Thomas', Situação: 'Pendente' },
      { 'Código BR': 'BR066500005', Participante: 'Maria', Situação: 'Atrasado' },
    ],
    'Saúde BR',
    { statusTheme: 'health' }
  );
  const healthText = await healthBlob.text();
  assert.ok(healthText.includes('xl/styles.xml'));
  assert.ok(healthText.includes('FF6743A2')); // VPS purple header
  assert.ok(healthText.includes('ySplit="1"')); // frozen header row
  assert.ok(healthText.includes('autoFilter'));
  assert.ok(healthText.includes('s="4" t="inlineStr"><is><t xml:space="preserve">Realizado</t>')); // blue
  assert.ok(healthText.includes('s="5" t="inlineStr"><is><t xml:space="preserve">Pendente</t>'));  // orange
  assert.ok(healthText.includes('s="6" t="inlineStr"><is><t xml:space="preserve">Atrasado</t>'));  // red

  const lettersBlob = sp.xlsx(
    [
      { Carta: 'C010', Situação: 'Pendente' },
      { Carta: 'C011', Situação: 'Entrega a conferir' },
      { Carta: 'C012', Situação: 'Conferida' },
      { Carta: 'C013', Situação: 'Enviada à Compassion' },
    ],
    'Cartas',
    { statusTheme: 'letters' }
  );
  const lettersText = await lettersBlob.text();
  assert.ok(lettersText.includes('s="6" t="inlineStr"><is><t xml:space="preserve">Pendente</t>'));           // red
  assert.ok(lettersText.includes('s="5" t="inlineStr"><is><t xml:space="preserve">Entrega a conferir</t>')); // orange
  assert.ok(lettersText.includes('s="7" t="inlineStr"><is><t xml:space="preserve">Conferida</t>'));          // yellow
  assert.ok(lettersText.includes('s="4" t="inlineStr"><is><t xml:space="preserve">Enviada à Compassion</t>')); // blue
});

test('planVpsLetterRenumbering renumbers RL-02 -> RL-01 and RL-03 -> RL-02 when RL-01 is deleted without affecting other types or participants', async () => {
  const vps = await loadTs('server/vps-letters.ts');
  const peopleById = new Map([
    ['p39', { id: 'p39', codeVps: 'VPS0665039' }],
    ['p40', { id: 'p40', codeVps: 'VPS0665040' }],
  ]);
  const letters = [
    { id: 'l-pc1', personId: 'p39', program: 'VPS', type: 'Carta de Primeiro Contato', letterCode: 'VPS0665039-PC-01' },
    { id: 'l-rl1', personId: 'p39', program: 'VPS', type: 'Carta de Relacionamento', letterCode: 'VPS0665039-RL-01' },
    { id: 'l-rl2', personId: 'p39', program: 'VPS', type: 'Carta de Relacionamento', letterCode: 'VPS0665039-RL-02' },
    { id: 'l-rl3', personId: 'p39', program: 'VPS', type: 'Carta de Relacionamento', letterCode: 'VPS0665039-RL-03' },
    { id: 'l-other', personId: 'p40', program: 'VPS', type: 'Carta de Relacionamento', letterCode: 'VPS0665040-RL-01' },
  ];

  // Delete RL-01 -> RL-02 becomes RL-01, RL-03 becomes RL-02
  const plan1 = vps.planVpsLetterRenumbering([letters[1]], letters, peopleById);
  assert.equal(plan1.length, 2);
  assert.deepEqual(
    plan1.map((c) => [c.letter.id, c.oldCode, c.newCode]),
    [
      ['l-rl2', 'VPS0665039-RL-02', 'VPS0665039-RL-01'],
      ['l-rl3', 'VPS0665039-RL-03', 'VPS0665039-RL-02'],
    ]
  );

  // Delete RL-02 -> RL-01 stays RL-01, RL-03 becomes RL-02
  const plan2 = vps.planVpsLetterRenumbering([letters[2]], letters, peopleById);
  assert.deepEqual(
    plan2.map((c) => [c.letter.id, c.oldCode, c.newCode]),
    [['l-rl3', 'VPS0665039-RL-03', 'VPS0665039-RL-02']]
  );

  // Delete RL-03 (last) -> no renumbering needed
  const plan3 = vps.planVpsLetterRenumbering([letters[3]], letters, peopleById);
  assert.equal(plan3.length, 0);

  // Filename/reference helper updates attached filenames cleanly
  assert.equal(
    vps.replaceLetterCodeText('Carta_VPS0665039-RL-02.pdf', 'VPS0665039-RL-02', 'VPS0665039-RL-01'),
    'Carta_VPS0665039-RL-01.pdf'
  );
});

test('Ana (login "ana") and Ramon permissions grant participant edits, BR registrations, and Ana letters management', async () => {
  const policy = await loadTs('server/policy.ts');
  const ana = { id: 'anna', username: 'ana', name: 'Anna Marcelly', role: 'estagiario', groups: [], identity: 'anna', owner: false };
  const ramon = { id: 'ramon', username: 'ramon', name: 'José Ramon', role: 'estagiario', groups: [], identity: 'ramon', owner: false };

  // Ana: people edit/create, BR registrations, letters view/save/import/export + all transitions
  assert.equal(policy.can(ana, 'view', 'people'), true);
  assert.equal(policy.can(ana, 'save', 'people'), true);
  assert.equal(policy.can(ana, 'view', 'brRegistrations'), true);
  assert.equal(policy.can(ana, 'save', 'brRegistrations'), true);
  assert.equal(policy.can(ana, 'export', 'brRegistrations'), true);
  assert.equal(policy.can(ana, 'view', 'letters'), true);
  assert.equal(policy.can(ana, 'save', 'letters'), true);
  assert.equal(policy.can(ana, 'import', 'letters'), true);
  assert.equal(policy.can(ana, 'export', 'letters'), true);
  assert.equal(policy.canTransition(ana, 'pendente', 'entrega_conferir'), true);
  assert.equal(policy.canTransition(ana, 'entrega_conferir', 'conferida'), true);
  assert.equal(policy.canTransition(ana, 'conferida', 'enviada'), true);
  assert.equal(policy.can(ana, 'users', 'staff'), false);

  // Ramon: people edit/create + BR registrations, no letters
  assert.equal(policy.can(ramon, 'view', 'people'), true);
  assert.equal(policy.can(ramon, 'save', 'people'), true);
  assert.equal(policy.can(ramon, 'view', 'brRegistrations'), true);
  assert.equal(policy.can(ramon, 'save', 'brRegistrations'), true);
  assert.equal(policy.can(ramon, 'export', 'brRegistrations'), true);
  assert.equal(policy.can(ramon, 'view', 'letters'), false);
  assert.equal(policy.can(ramon, 'save', 'letters'), false);
});

test('canAssignClassTeachers grants access to Daniel, Valéria, Bia and Doje and live schedule reflects changed class teachers', async () => {
  const policy = await loadTs('server/policy.ts');
  const sched = await loadTs('server/schedule-view.ts');

  const actors = [
    { id: 'daniel', username: 'daniel', role: 'diretor', expected: true },
    { id: 'valeria', username: 'valeria', role: 'consulta', expected: true },
    { id: 'bia', username: 'bia', role: 'acompanhamento', expected: true },
    { id: 'doge', username: 'doje', role: 'gestao', expected: true },
    { id: 'anna', username: 'ana', role: 'estagiario', expected: false },
    { id: 'ramon', username: 'ramon', role: 'estagiario', expected: false },
    { id: 'elinalva', username: 'elinalva', role: 'professor', expected: false },
  ];
  for (const a of actors) {
    assert.equal(
      policy.canAssignClassTeachers({ ...a, name: a.username, groups: [], identity: a.id, owner: a.id === 'daniel' }),
      a.expected,
      `canAssignClassTeachers failed for ${a.username}`
    );
  }

  // Changing Turma A teachers via login selection updates the live weekly schedule label and color
  const entries = sched.buildLiveScheduleEntries([
    {
      id: 'A',
      name: 'Turma A',
      type: 'regular',
      teacher: 'Janini e Celiane',
      teacherId: 'janini',
      teacherIds: ['janini', 'celiane'],
      schedule: 'Sexta 08:00 / Sábado 08:00',
    },
  ]);
  const fri = entries.find((e) => e.classIds.includes('A') && e.day === 5);
  assert.equal(fri?.teacher, 'Janini e Celiane');
  assert.equal(fri?.color, '#3B5F13');
});

test('VPS letter email templates include project WhatsApp (82) 98786-4817, follow-up notice, site and PIX CNPJ', async () => {
  const tpl = await loadTs('server/vps-email-templates.ts');
  for (const letterType of [
    'Carta de Primeiro Contato',
    'Carta Programada',
    'Carta de Relacionamento',
    'Carta de Agradecimento',
  ]) {
    const out = tpl.buildVpsLetterEmail({
      letterType,
      letterCode: 'VPS0665039-RL-01',
      participantName: 'Maria Clara Santos',
      participantCode: 'VPS0665039',
      participantSex: 'feminino',
      sponsorName: 'Marcelo Tenório',
    });
    assert.ok(out.text.includes('(82) 98786-4817'), `Missing WhatsApp display in ${letterType}`);
    assert.ok(out.text.includes('https://wa.me/5582987864817'), `Missing WhatsApp URL in ${letterType}`);
    assert.ok(out.text.includes('51.329.490/0001-05'), `Missing PIX CNPJ in ${letterType}`);
    assert.ok(out.text.includes('https://vivaparaservir.com'), `Missing site URL in ${letterType}`);
    assert.ok(out.html.includes('https://wa.me/5582987864817'), `Missing HTML WhatsApp link in ${letterType}`);
    if (letterType === 'Carta de Relacionamento') {
      assert.ok(out.text.includes('o que ela tem vivido'));
    }
  }
});
