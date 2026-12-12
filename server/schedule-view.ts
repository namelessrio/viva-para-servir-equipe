type Row = Record<string, any>;

export const WEEK_DAYS_MON_SUN = [
  { day: 1, label: 'Segunda' },
  { day: 2, label: 'Terça' },
  { day: 3, label: 'Quarta' },
  { day: 4, label: 'Quinta' },
  { day: 5, label: 'Sexta' },
  { day: 6, label: 'Sábado' },
  { day: 0, label: 'Domingo' },
];

export function teacherColor(teacher: string, activity = ''): string {
  const t = `${teacher || ''} ${activity || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (t.includes('escola biblica') || t.includes('ebd') || t.includes('todas as turmas')) return '#445163';
  if (t.includes('elinalva') || t.includes('nalvinha')) return '#A3320B';
  if (t.includes('daniel')) return '#6B21D6';
  if (t.includes('jorge')) return '#0052CC';
  if (t.includes('natalia') && !t.includes('anatalia')) return '#3B34C7';
  if (t.includes('nana') || t.includes('anatalia')) return '#B3089E';
  if (t.includes('janin')) return '#3B5F13';
  if (t.includes('vitoria')) return '#007089';
  if (t.includes('celiane')) return '#00766C';
  if (t.includes('jailson')) return '#14632E';
  if (t.includes('caue')) return '#B84B07';
  if (t.includes('albenis')) return '#9B0E32';
  return '#5B3FA0';
}

export function shortPersonLabel(rawName: string): string {
  const raw = String(rawName || '').trim();
  if (!raw) return 'Equipe';
  const n = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (n.includes('elinalva') || n.includes('nalvinha')) return 'Elinalva';
  if (n.includes('anatalia') || n.includes('nana')) return 'Nana';
  if (n.includes('natalia')) return 'Natália';
  if (n.includes('janin')) return 'Janini';
  if (n.includes('vitoria')) return 'Vitória';
  if (n.includes('celiane')) return 'Celiane';
  if (n.includes('jorge')) return 'Jorge';
  if (n.includes('jailson')) return 'Jailson';
  if (n.includes('caue')) return 'Cauê';
  if (n.includes('albenis')) return 'Albenis';
  if (n.includes('marilene')) return 'Marilene';
  if (n.includes('karla') || n.includes('daniely') || n === 'dani') return 'Dani';
  if (n.includes('doje') || n.includes('doge')) return 'Doje';
  if (n.includes('valeria')) return 'Valéria';
  if (n.includes('daniel')) return 'Daniel';
  if (n.includes('bia')) return 'Bia';
  if (n.includes('ramon')) return 'Ramon';
  if (n.includes('anna') || n === 'ana' || n.startsWith('ana ')) return 'Ana';
  return raw.split(/\s+/)[0] || 'Equipe';
}

export function formatTeachersDisplay(names: string[]): string {
  const parts = [...new Set(names.map((x) => shortPersonLabel(x)).filter(Boolean))];
  if (!parts.length) return 'Equipe';
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} e ${parts[1]}`;
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`;
}

export function shortTeacherName(teacher: string, classId = '', hasExplicitTeachers = false): string {
  const raw = String(teacher || '').trim();
  const n = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // Preserve legacy Turma A/B display ("Elinalva e Vitória") until teachers are explicitly edited via logins
  if (!hasExplicitTeachers && (classId === 'A' || classId === 'B') && (!raw || n.includes('elinalva') || n.includes('nalvinha'))) {
    return 'Elinalva e Vitória';
  }
  if (!raw) return 'Equipe';
  const chunks = raw
    .split(/\s+(?:e|&)\s+|[,/]+/i)
    .map((s) => s.trim())
    .filter(Boolean);
  if (chunks.length > 1) {
    return formatTeachersDisplay(chunks);
  }
  return shortPersonLabel(raw);
}

function parseWeekday(chunk: string): number | null {
  const c = chunk.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/\bdom/.test(c)) return 0;
  if (/\bseg/.test(c)) return 1;
  if (/\bter/.test(c)) return 2;
  if (/\bqua/.test(c)) return 3;
  if (/\bqui/.test(c)) return 4;
  if (/\bsex/.test(c)) return 5;
  if (/\bsab/.test(c)) return 6;
  return null;
}

function parseTime(chunk: string): string {
  const m = /(\d{1,2})\s*[:hH]\s*(\d{2})/.exec(chunk);
  if (m) return `${m[1].padStart(2, '0')}:${m[2]}`;
  const m2 = /(\d{1,2})\s*h\b/i.exec(chunk);
  if (m2) return `${m2[1].padStart(2, '0')}:00`;
  return '';
}

export type ScheduleSlotEntry = {
  key: string;
  day: number;
  time: string;
  activity: string;
  teacher: string;
  color: string;
  classIds: string[];
};

export function buildLiveScheduleEntries(classes: Row[]): ScheduleSlotEntry[] {
  const entries: ScheduleSlotEntry[] = [];
  const seen = new Set<string>();

  const pushEntry = (e: ScheduleSlotEntry) => {
    const k = `${e.day}|${e.time}|${e.classIds.join(',')}|${e.activity}`;
    if (seen.has(k)) return;
    seen.add(k);
    entries.push(e);
  };

  for (const c of classes || []) {
    if (!c || c.type === 'lar') continue;
    const hasExplicit = Array.isArray(c.teacherIds) && c.teacherIds.length > 0;
    const teacherLabel = shortTeacherName(c.teacher || '', c.id, hasExplicit);
    const color = teacherColor(teacherLabel, c.name);
    let parsedAny = false;

    if (c.schedule && typeof c.schedule === 'string') {
      const parts = c.schedule.split('/').map((s: string) => s.trim()).filter(Boolean);
      for (const part of parts) {
        const day = parseWeekday(part);
        const time = parseTime(part);
        if (day !== null && time) {
          parsedAny = true;
          pushEntry({
            key: `${c.id}-${day}-${time}`,
            day,
            time,
            activity: c.name,
            teacher: teacherLabel,
            color,
            classIds: [c.id],
          });
        }
      }
    }

    if (!parsedAny && Array.isArray(c.sessions) && c.sessions.length) {
      for (const sess of c.sessions) {
        if (typeof sess.day === 'number' && sess.time) {
          pushEntry({
            key: `${c.id}-${sess.day}-${sess.time}`,
            day: sess.day,
            time: sess.time,
            activity: c.name,
            teacher: teacherLabel,
            color,
            classIds: [c.id],
          });
        }
      }
    }
  }

  const regularIds = (classes || []).filter((c) => c.type === 'regular').map((c) => c.id);
  if (regularIds.length) {
    pushEntry({
      key: 'ebd-0-08:00',
      day: 0,
      time: '08:00',
      activity: 'Escola Bíblica Dominical',
      teacher: 'Todas as turmas',
      color: '#445163',
      classIds: regularIds,
    });
  }

  return entries;
}
