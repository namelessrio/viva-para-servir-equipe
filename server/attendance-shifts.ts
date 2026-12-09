import { sessions as officialSessions } from './schedule';

export type AttendanceShiftOption = {
  isoDate: string;
  weekday: number;
  period: 'manhã' | 'tarde';
  hours: string;
  label: string;
};

const WEEKDAYS_LOWER = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];

const WEEKDAYS_TITLE = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

function saoPauloDateTime(now: Date): { isoDate: string; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const h = Number(get('hour'));
  return {
    isoDate: `${get('year')}-${get('month')}-${get('day')}`,
    hour: h === 24 ? 0 : h,
    minute: Number(get('minute')),
  };
}

function addDaysIso(isoDate: string, days: number): { isoDate: string; weekday: number; brDate: string } {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  const nextIso = d.toISOString().slice(0, 10);
  const brDate = `${nextIso.slice(8, 10)}/${nextIso.slice(5, 7)}`;
  return { isoDate: nextIso, weekday: d.getUTCDay(), brDate };
}

function operatingPeriodsByWeekday(sessionsList: Array<{ day: number; time: string; activity?: string }> = officialSessions) {
  const map: Record<number, { morning: boolean; afternoon: boolean }> = {};
  for (let d = 0; d <= 6; d++) map[d] = { morning: false, afternoon: false };
  for (const s of sessionsList) {
    if (!s.time) continue; // Ignore Sunday EBD without fixed daytime office slot
    const [hh, mm] = String(s.time).split(':').map(Number);
    if (!Number.isFinite(hh)) continue;
    const totalMin = hh * 60 + (Number.isFinite(mm) ? mm : 0);
    // Morning project sessions (< 12:00)
    if (totalMin < 12 * 60) {
      map[s.day].morning = true;
    }
    // Afternoon project sessions (12:00 to 17:30; excludes 18:00 evening teen workshops)
    if (totalMin >= 12 * 60 && totalMin < 17 * 60 + 30) {
      map[s.day].afternoon = true;
    }
  }
  return map;
}

/**
 * Returns the next 2 available daytime project attendance shifts based on:
 * - Official weekly schedule (Horário VPS.xlsx)
 * - Current Brasília/Canapi local date and hour
 * - Global closures in `noProject`
 *
 * Rules:
 * - If sent in the morning (< 12:00): offers today's afternoon shift (14h30 às 16h00) if the project
 *   operates in the afternoon today, plus the next shift after that.
 * - If sent in the afternoon/evening (>= 12:00): starts from the next operating day and picks the
 *   next 2 shifts (morning 08h30 às 10h30 and/or afternoon 14h30 às 16h00).
 */
export function getNextAttendanceShifts(
  now: Date = new Date(),
  noProject: Array<{ day?: string; groupId?: string }> = [],
  sessionsList: Array<{ day: number; time: string; activity?: string }> = officialSessions
): AttendanceShiftOption[] {
  const { isoDate: todayIso, hour } = saoPauloDateTime(now);
  const periodsByDay = operatingPeriodsByWeekday(sessionsList);
  const closedAll = new Set(
    (noProject || [])
      .filter((n) => n && n.day && (!n.groupId || n.groupId === 'all'))
      .map((n) => String(n.day).slice(0, 10))
  );

  const options: AttendanceShiftOption[] = [];

  for (let offset = 0; offset <= 14 && options.length < 2; offset++) {
    const { isoDate, weekday, brDate } = addDaysIso(todayIso, offset);
    if (closedAll.has(isoDate)) continue;
    const avail = periodsByDay[weekday];
    if (!avail || (!avail.morning && !avail.afternoon)) continue;

    const dayPrefix =
      offset === 0
        ? `Hoje, ${WEEKDAYS_LOWER[weekday]} (${brDate})`
        : offset === 1
          ? `Amanhã, ${WEEKDAYS_LOWER[weekday]} (${brDate})`
          : `${WEEKDAYS_TITLE[weekday]} (${brDate})`;

    if (offset === 0) {
      // Sent in the morning -> offer today's afternoon shift if the project operates this afternoon
      if (hour < 12 && avail.afternoon) {
        options.push({
          isoDate,
          weekday,
          period: 'tarde',
          hours: '08h30 às 10h30', // overwritten below
          label: `${dayPrefix} — Tarde, das 14h30 às 16h00`,
        });
        options[options.length - 1].hours = '14h30 às 16h00';
      }
      continue;
    }

    if (avail.morning && options.length < 2) {
      options.push({
        isoDate,
        weekday,
        period: 'manhã',
        hours: '08h30 às 10h30',
        label: `${dayPrefix} — Manhã, das 08h30 às 10h30`,
      });
    }
    if (avail.afternoon && options.length < 2) {
      options.push({
        isoDate,
        weekday,
        period: 'tarde',
        hours: '14h30 às 16h00',
        label: `${dayPrefix} — Tarde, das 14h30 às 16h00`,
      });
    }
  }

  return options;
}

export function formatAttendanceShiftsBlock(shifts: AttendanceShiftOption[]): string {
  if (!shifts.length) return '';
  return (
    `\n\n*Próximos horários de atendimento no projeto:*\n` +
    shifts.map((s) => `• ${s.label}`).join('\n')
  );
}
