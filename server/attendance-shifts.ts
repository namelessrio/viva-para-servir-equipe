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

/**
 * Regular project class attendance windows for family updates:
 * - Quarta-feira (3): Tarde (14h30 às 16h00)
 * - Quinta-feira (4): Tarde (14h30 às 16h00)
 * - Sexta-feira (5): Manhã (08h30 às 10h30) e Tarde (14h30 às 16h00)
 * - Sábado (6): Manhã (08h30 às 10h30) e Tarde (14h30 às 16h00)
 */
const REGULAR_CLASS_WINDOWS: Record<number, { morning: boolean; afternoon: boolean }> = {
  0: { morning: false, afternoon: false },
  1: { morning: false, afternoon: false },
  2: { morning: false, afternoon: false },
  3: { morning: false, afternoon: true },
  4: { morning: false, afternoon: true },
  5: { morning: true, afternoon: true },
  6: { morning: true, afternoon: true },
};

function operatingPeriodsByWeekday(sessionsList?: Array<{ day: number; time: string; activity?: string }>) {
  if (!sessionsList) {
    return REGULAR_CLASS_WINDOWS;
  }
  const map: Record<number, { morning: boolean; afternoon: boolean }> = {};
  for (let d = 0; d <= 6; d++) map[d] = { morning: false, afternoon: false };
  for (const s of sessionsList) {
    if (!s.time) continue;
    const [hh, mm] = String(s.time).split(':').map(Number);
    if (!Number.isFinite(hh)) continue;
    const totalMin = hh * 60 + (Number.isFinite(mm) ? mm : 0);
    if (totalMin < 12 * 60) map[s.day].morning = true;
    if (totalMin >= 12 * 60 && totalMin < 17 * 60 + 30) map[s.day].afternoon = true;
  }
  return map;
}

/**
 * Returns the next 2 available daytime project attendance shifts — ALWAYS 1 morning (08h30 às 10h30)
 * and 1 afternoon (14h30 às 16h00), in chronological order — based on:
 * - Regular class operating windows (Quarta tarde, Quinta tarde, Sexta manhã/tarde, Sábado manhã/tarde)
 * - Current Brasília/Canapi local date and hour
 * - Global closures in `noProject`
 *
 * Rules:
 * - If sent in the morning (< 12:00): offers today's afternoon shift (14h30 às 16h00) if available today,
 *   plus the next available morning shift (08h30 às 10h30).
 * - If sent in the afternoon/evening (>= 12:00): starts from the next operating day and picks the
 *   next available morning shift and the next available afternoon shift, ordered chronologically.
 */
export function getNextAttendanceShifts(
  now: Date = new Date(),
  noProject: Array<{ day?: string; groupId?: string }> = [],
  sessionsList?: Array<{ day: number; time: string; activity?: string }>
): AttendanceShiftOption[] {
  const { isoDate: todayIso, hour } = saoPauloDateTime(now);
  const periodsByDay = operatingPeriodsByWeekday(sessionsList);
  const closedAll = new Set(
    (noProject || [])
      .filter((n) => n && n.day && (!n.groupId || n.groupId === 'all'))
      .map((n) => String(n.day).slice(0, 10))
  );

  const options: AttendanceShiftOption[] = [];
  let hasMorning = false;
  let hasAfternoon = false;

  for (let offset = 0; offset <= 21 && (!hasMorning || !hasAfternoon); offset++) {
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
      // Sent in the morning -> offer today's afternoon shift if regular classes run this afternoon
      if (hour < 12 && avail.afternoon && !hasAfternoon) {
        options.push({
          isoDate,
          weekday,
          period: 'tarde',
          hours: '14h30 às 16h00',
          label: `${dayPrefix} — Tarde, das 14h30 às 16h00`,
        });
        hasAfternoon = true;
      }
      continue;
    }

    if (avail.morning && !hasMorning) {
      options.push({
        isoDate,
        weekday,
        period: 'manhã',
        hours: '08h30 às 10h30',
        label: `${dayPrefix} — Manhã, das 08h30 às 10h30`,
      });
      hasMorning = true;
    }
    if (avail.afternoon && !hasAfternoon) {
      options.push({
        isoDate,
        weekday,
        period: 'tarde',
        hours: '14h30 às 16h00',
        label: `${dayPrefix} — Tarde, das 14h30 às 16h00`,
      });
      hasAfternoon = true;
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
