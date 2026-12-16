import { monthlyAttendance } from './monthly-attendance';

type Row = Record<string, any>;

export type ModalityKey = 'BR' | 'Atendimento no lar' | 'VPS';
export const ALL_MODALITIES: ModalityKey[] = ['BR', 'Atendimento no lar', 'VPS'];

export function personModalities(person: Row | undefined, classType = 'regular'): ModalityKey[] {
  const progs: string[] = Array.isArray(person?.programs) ? person.programs : [];
  const out = new Set<ModalityKey>();
  const isLar = classType === 'lar' || progs.includes('Sobrevivência');
  if (isLar) out.add('Atendimento no lar');
  if (progs.includes('BR') && !isLar) out.add('BR');
  if (progs.includes('VPS')) out.add('VPS');
  if (!out.size) out.add(isLar ? 'Atendimento no lar' : 'BR');
  return [...out];
}

export function primaryModalityLabel(person: Row | undefined, classType = 'regular'): ModalityKey {
  const mods = personModalities(person, classType);
  if (mods.includes('Atendimento no lar')) return 'Atendimento no lar';
  if (mods.includes('BR')) return 'BR';
  return 'VPS';
}

export interface FrequencyAggregate {
  present: number;
  expected: number;
  absent: number;
  participants: number;
  percentage: number | null;
}

function makePct(present: number, expected: number): number | null {
  if (!expected || expected <= 0) return null;
  return Math.round((present / expected) * 1000) / 10;
}

export function computeMonthlyFrequencyReport(params: {
  people: Row[];
  classes: Row[];
  attendance: Row[];
  monthlyPlans: Row[];
  noProject: Row[];
  month: string;
  today: string;
  selectedClassIds?: string[];
  selectedModalities?: ModalityKey[];
}) {
  const activePeople = (params.people || []).filter((p) => p.status !== 'inativo');
  const peopleById = new Map<string, Row>(activePeople.map((p) => [p.id, p]));
  const classes = params.classes || [];
  const regularClasses = classes
    .filter((c) => c.type === 'regular')
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
  const larClasses = classes
    .filter((c) => c.type === 'lar')
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));

  const classFilterSet =
    Array.isArray(params.selectedClassIds) ? new Set(params.selectedClassIds) : null;
  const modFilterSet =
    Array.isArray(params.selectedModalities) && params.selectedModalities.length
      ? new Set<ModalityKey>(params.selectedModalities)
      : null;

  const matchesClass = (cid: string) => (classFilterSet ? classFilterSet.has(cid) : true);
  const matchesModality = (mods: ModalityKey[]) =>
    modFilterSet ? mods.some((m) => modFilterSet.has(m)) : true;

  // 1. Regular classes (A-H)
  const rawRegular = monthlyAttendance(
    activePeople,
    classes,
    params.attendance || [],
    params.monthlyPlans || [],
    params.noProject || [],
    params.month,
    params.today,
    ''
  );

  const regularRows = rawRegular
    .filter((row: Row) => matchesClass(row.groupId))
    .map((row: Row) => {
      const person = peopleById.get(row.personId);
      const modalities = personModalities(person, 'regular');
      const days = (row.days || []).map((d: Row) => {
        if (d.day > params.today) return d.mark?.status === 'P' ? { ...d, status: 'P' } : { ...d, status: 'previsto' };
        return { ...d, status: d.status === 'F' ? 'F' : 'P' };
      });
      const present = days.filter((d: Row) => d.status === 'P').length;
      const absent = days.filter((d: Row) => d.status === 'F').length;
      const percentage = makePct(present, row.expected);
      return {
        ...row,
        person,
        classType: 'regular',
        modalities,
        modality: primaryModalityLabel(person, 'regular'),
        days,
        present,
        absent,
        justified: 0,
        unmarked: 0,
        percentage,
      };
    })
    .filter((row: Row) => matchesModality(row.modalities))
    .sort(
      (a: Row, b: Row) =>
        a.className.localeCompare(b.className, 'pt-BR', { numeric: true }) ||
        a.name.localeCompare(b.name, 'pt-BR')
    );

  // 2. Atendimento no Lar classes (2 visits per month = 100%)
  const att = params.attendance || [];
  const larReports = larClasses
    .filter((c) => matchesClass(c.id))
    .map((c) => {
      const members = activePeople
        .filter((p) => (p.classIds || []).includes(c.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      const rows = members
        .map((p) => {
          const modalities = personModalities(p, 'lar');
          const v1 = att.find(
            (a) =>
              a.personId === p.id &&
              a.classId === c.id &&
              String(a.day || '').startsWith(params.month) &&
              Number(a.slot || 1) === 1
          );
          const v2 = att.find(
            (a) =>
              a.personId === p.id &&
              a.classId === c.id &&
              String(a.day || '').startsWith(params.month) &&
              Number(a.slot || 1) === 2
          );
          const present = (v1?.day ? 1 : 0) + (v2?.day ? 1 : 0);
          const expected = 2;
          const absent = expected - present;
          const percentage = makePct(present, expected) ?? 0;
          return {
            person: p,
            personId: p.id,
            groupId: c.id,
            className: c.name,
            classType: 'lar',
            name: p.name,
            code: p.codeBr || p.codeVps || '',
            modalities,
            modality: primaryModalityLabel(p, 'lar'),
            visit1: v1?.day || '',
            visit2: v2?.day || '',
            present,
            expected,
            absent,
            percentage,
          };
        })
        .filter((r) => matchesModality(r.modalities));

      const classPresent = rows.reduce((acc, r) => acc + r.present, 0);
      const classExpected = rows.reduce((acc, r) => acc + r.expected, 0);
      return {
        c,
        rows,
        present: classPresent,
        expected: classExpected,
        avgPct: makePct(classPresent, classExpected),
      };
    });

  // 3. Unified totals: overall, byModality, byClass
  const allFlatRows: Row[] = [...regularRows, ...larReports.flatMap((lr) => lr.rows)];

  const overallPresent = allFlatRows.reduce((acc, r) => acc + (r.present || 0), 0);
  const overallExpected = allFlatRows.reduce((acc, r) => acc + (r.expected || 0), 0);
  const overallAbsent = allFlatRows.reduce((acc, r) => acc + (r.absent || 0), 0);
  const overall: FrequencyAggregate = {
    present: overallPresent,
    expected: overallExpected,
    absent: overallAbsent,
    participants: allFlatRows.length,
    percentage: makePct(overallPresent, overallExpected),
  };

  const byModality: Record<ModalityKey, FrequencyAggregate> = {
    BR: { present: 0, expected: 0, absent: 0, participants: 0, percentage: null },
    'Atendimento no lar': { present: 0, expected: 0, absent: 0, participants: 0, percentage: null },
    VPS: { present: 0, expected: 0, absent: 0, participants: 0, percentage: null },
  };
  for (const r of allFlatRows) {
    const key: ModalityKey = r.modality;
    byModality[key].present += r.present || 0;
    byModality[key].expected += r.expected || 0;
    byModality[key].absent += r.absent || 0;
    byModality[key].participants += 1;
  }
  for (const k of ALL_MODALITIES) {
    byModality[k].percentage = makePct(byModality[k].present, byModality[k].expected);
  }

  const byClass: Array<{
    classId: string;
    className: string;
    classType: string;
    teacher: string;
    present: number;
    expected: number;
    participants: number;
    percentage: number | null;
  }> = [];

  for (const c of regularClasses) {
    if (!matchesClass(c.id)) continue;
    const rows = regularRows.filter((r: Row) => r.groupId === c.id);
    if (!rows.length) continue;
    const pSum = rows.reduce((a: number, r: Row) => a + r.present, 0);
    const eSum = rows.reduce((a: number, r: Row) => a + r.expected, 0);
    byClass.push({
      classId: c.id,
      className: c.name,
      classType: 'regular',
      teacher: c.teacher || '',
      present: pSum,
      expected: eSum,
      participants: rows.length,
      percentage: makePct(pSum, eSum),
    });
  }
  for (const lr of larReports) {
    if (!lr.rows.length) continue;
    byClass.push({
      classId: lr.c.id,
      className: lr.c.name,
      classType: 'lar',
      teacher: lr.c.teacher || '',
      present: lr.present,
      expected: lr.expected,
      participants: lr.rows.length,
      percentage: lr.avgPct,
    });
  }

  return {
    regularRows,
    larReports,
    overall,
    byModality,
    byClass,
  };
}
