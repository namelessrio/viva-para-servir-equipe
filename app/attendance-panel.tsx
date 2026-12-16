'use client';
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, Users } from 'lucide-react';
import ParticipantAvatar from './participant-avatar';
import CompassionPendingIcons from './compassion-pending-icons';
import { cancelledDay, monthMeetings, monthlyAttendance } from '../server/monthly-attendance';
import { teacherColor } from '../server/schedule-view';

type Row = Record<string, any>;

const SHORT_DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const FULL_DAYS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

function getClassMeetingDays(
  cls: Row,
  month: string,
  allClasses: Row[],
  monthlyPlans: Row[],
  noProject: Row[]
): Array<{ day: string; cancelled: any }> {
  if (cls.type === 'regular') {
    return monthMeetings(cls, month, allClasses, monthlyPlans, noProject);
  }
  if (cls.type === 'lar') return [];
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return [];
  const weekdays = new Set<number>(
    (cls.sessions || [])
      .map((s: Row) => Number(s.day))
      .filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6)
  );
  if (!weekdays.size) {
    const sched = String(cls.schedule || '').toLowerCase();
    if (sched.includes('dom')) weekdays.add(0);
    if (sched.includes('seg')) weekdays.add(1);
    if (sched.includes('ter')) weekdays.add(2);
    if (sched.includes('qua')) weekdays.add(3);
    if (sched.includes('qui')) weekdays.add(4);
    if (sched.includes('sex')) weekdays.add(5);
    if (sched.includes('sáb') || sched.includes('sab')) weekdays.add(6);
  }
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const list: Array<{ day: string; cancelled: any }> = [];
  for (let d = 1; d <= lastDay; d++) {
    const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (!weekdays.has(wd)) continue;
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    list.push({ day: iso, cancelled: cancelledDay(iso, cls.id, noProject) });
  }
  return list;
}

function fmtShort(iso: string) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

function weekdayIdx(iso: string) {
  return new Date(iso + 'T12:00:00Z').getUTCDay();
}

function personCode(p: Row) {
  return [p?.codeBr, p?.codeVps].filter(Boolean).join(' · ');
}

function classSortOrder(c: Row): number {
  if (c.type === 'regular') return 0;
  if (c.type === 'lar') return 1;
  return 2;
}

export default function AttendancePanel({
  state,
  profile,
  busy,
  canSave,
  group,
  setGroup,
  day,
  setDay,
  attendanceType,
  setAttendanceType,
  savingMarks,
  contactsUrl,
  onOpenPerson,
  onInstantMark,
  onConfirmClassDay,
  onSaveLarVisit,
  onMonthChange,
}: {
  state: Row;
  profile: string;
  busy: boolean;
  canSave: boolean;
  group: string;
  setGroup: (v: string) => void;
  day: string;
  setDay: (v: string) => void;
  attendanceType: string;
  setAttendanceType: (v: string) => void;
  savingMarks: Row;
  contactsUrl: (classId?: string) => string;
  onOpenPerson: (p: Row) => void;
  onInstantMark: (p: Row, current: Row | undefined, classId: string, markDay: string, markSlot: number, status: 'P' | 'F') => void;
  onConfirmClassDay: (classId: string, markDay: string, markSlot: number, entries: Array<{ personId: string; status: 'P' | 'F'; version?: number }>) => Promise<void>;
  onSaveLarVisit: (personId: string, classId: string, month: string, slot: 1 | 2, visitDay: string) => Promise<void>;
  onMonthChange?: (month: string) => void;
}) {
  const [month, setMonth] = useState(() => (day || state.today).slice(0, 7));
  useEffect(() => {
    if (month && /^\d{4}-\d{2}$/.test(month)) onMonthChange?.(month);
  }, [month, onMonthChange]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => (group ? [group] : []));
  const [dayByClass, setDayByClass] = useState<Record<string, string>>({});

  // Sync external navigation into a specific class (e.g. from Horário Semanal or Turmas)
  useEffect(() => {
    if (group) {
      setSelectedIds([group]);
    }
  }, [group]);

  const classes: Row[] = useMemo(
    () =>
      [...(state.classes || [])].sort(
        (a, b) => classSortOrder(a) - classSortOrder(b) || a.name.localeCompare(b.name, 'pt-BR', { numeric: true })
      ),
    [state.classes]
  );

  const regularIds = useMemo(() => classes.filter((c) => c.type === 'regular').map((c) => c.id), [classes]);
  const larIds = useMemo(() => classes.filter((c) => c.type === 'lar').map((c) => c.id), [classes]);
  const regularAndLarIds = useMemo(() => [...regularIds, ...larIds], [regularIds, larIds]);

  const activePeople: Row[] = useMemo(
    () => (state.people || []).filter((p: Row) => p.status !== 'inativo'),
    [state.people]
  );
  const attendance: Row[] = state.attendance || [];
  const signedGiftPersonIds = useMemo(
    () => new Set<string>((state.gifts || []).filter((g: Row) => Boolean(g.guardianSigned)).map((g: Row) => String(g.personId))),
    [state.gifts]
  );

  const visibleClasses = useMemo(
    () =>
      classes.filter((c) => {
        if (!attendanceType) return true;
        if (attendanceType === 'regular') return c.type === 'regular';
        if (attendanceType === 'lar') return c.type === 'lar';
        if (attendanceType === 'regular_lar') return c.type === 'regular' || c.type === 'lar';
        return ['oficina', 'regular_jiu'].includes(c.type);
      }),
    [classes, attendanceType]
  );

  // Which classes to display right now
  const classesToRender = useMemo(() => {
    if (selectedIds.length > 0) {
      return classes.filter((c) => selectedIds.includes(c.id));
    }
    return visibleClasses;
  }, [classes, selectedIds, visibleClasses]);

  const monthMin = `${month}-01`;
  const monthMax = (() => {
    const [y, m] = month.split('-').map(Number);
    if (!y || !m) return state.today;
    const last = `${y}-${String(m).padStart(2, '0')}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
    return last < state.today ? last : state.today;
  })();

  function toggleClassChip(cid: string) {
    setGroup('');
    setSelectedIds((prev) => (prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid]));
  }

  // Monthly attendance summary (same P-by-default calculation as Relatórios)
  const monthlySummaryByKey = useMemo(() => {
    const map = new Map<string, { present: number; expected: number; percentage: number | null }>();
    const rows = monthlyAttendance(
      activePeople,
      classes,
      attendance,
      state.monthlyPlans || [],
      state.noProject || [],
      month,
      state.today,
      ''
    );
    for (const r of rows) {
      const effectivePresent = (r.days || []).filter(
        (d: Row) => (d.day <= state.today && d.status !== 'F') || (d.day > state.today && d.mark?.status === 'P')
      ).length;
      const pct = r.expected ? Math.round((effectivePresent / r.expected) * 10000) / 100 : null;
      map.set(`${r.groupId}:${r.personId}`, { present: effectivePresent, expected: r.expected, percentage: pct });
    }
    return map;
  }, [activePeople, classes, attendance, state.monthlyPlans, state.noProject, month, state.today]);

  function findLarVisit(personId: string, classId: string, slotNum: 1 | 2): Row | undefined {
    return attendance.find(
      (a) =>
        a.personId === personId &&
        a.classId === classId &&
        String(a.day || '').startsWith(month) &&
        Number(a.slot || 1) === slotNum
    );
  }

  return (
    <section className="card attendance-card">
      <div className="filters">
        <label className="field">
          <span>Atividades</span>
          <select
            value={attendanceType}
            onChange={(e) => {
              setAttendanceType(e.target.value);
              setGroup('');
              setSelectedIds([]);
            }}
          >
            <option value="">Todas as turmas</option>
            <option value="regular_lar">Turmas A a H + Atendimento no lar</option>
            <option value="regular">Somente regulares · A a H</option>
            <option value="lar">Somente Atendimento no lar</option>
            <option value="oficina">Oficinas</option>
          </select>
        </label>
        <label className="field">
          <span>Mês</span>
          <input
            type="month"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value || state.today.slice(0, 7));
              setDayByClass({});
            }}
          />
        </label>
        <label className="field">
          <span>Data de referência</span>
          <input
            type="date"
            max={state.today}
            value={day}
            onChange={(e) => {
              const v = e.target.value;
              setDay(v);
              if (v) setMonth(v.slice(0, 7));
              setDayByClass({});
            }}
          />
        </label>
        <a
          className="button"
          href={contactsUrl(selectedIds.length === 1 ? selectedIds[0] : group)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Users size={16} /> Contatos
        </a>
      </div>

      {/* Multi-select class chips (A–H + Atendimento no Lar + Oficinas) */}
      {classes.length > 1 && (
        <div className="class-multi-picker">
          <div className="class-multi-presets">
            <small className="muted" style={{ fontWeight: 600 }}>Selecionar turmas:</small>
            <button
              type="button"
              className={'chip-preset' + (selectedIds.length === 0 && !attendanceType ? ' active' : '')}
              onClick={() => {
                setGroup('');
                setAttendanceType('');
                setSelectedIds([]);
              }}
            >
              Todas ({classes.length})
            </button>
            {regularAndLarIds.length > 0 && (
              <button
                type="button"
                className={
                  'chip-preset' +
                  (selectedIds.length === regularAndLarIds.length && regularAndLarIds.every((id) => selectedIds.includes(id))
                    ? ' active'
                    : '')
                }
                onClick={() => {
                  setGroup('');
                  setAttendanceType('');
                  setSelectedIds(regularAndLarIds);
                }}
              >
                A a H + Lar ({regularAndLarIds.length})
              </button>
            )}
            {regularIds.length > 0 && (
              <button
                type="button"
                className={
                  'chip-preset' +
                  (selectedIds.length === regularIds.length && regularIds.every((id) => selectedIds.includes(id))
                    ? ' active'
                    : '')
                }
                onClick={() => {
                  setGroup('');
                  setAttendanceType('');
                  setSelectedIds(regularIds);
                }}
              >
                Somente A a H ({regularIds.length})
              </button>
            )}
            {larIds.length > 0 && (
              <button
                type="button"
                className={
                  'chip-preset' +
                  (selectedIds.length === larIds.length && larIds.every((id) => selectedIds.includes(id))
                    ? ' active'
                    : '')
                }
                onClick={() => {
                  setGroup('');
                  setAttendanceType('');
                  setSelectedIds(larIds);
                }}
              >
                Atendimento no lar ({larIds.length})
              </button>
            )}
            {selectedIds.length > 0 && (
              <button
                type="button"
                className="chip-preset"
                onClick={() => {
                  setGroup('');
                  setSelectedIds([]);
                }}
              >
                Mostrar todas
              </button>
            )}
          </div>
          <div className="class-multi-chips">
            {visibleClasses.map((c) => {
              const active = selectedIds.includes(c.id);
              const color = teacherColor(c.teacher || '', c.name || '');
              return (
                <button
                  key={c.id}
                  type="button"
                  className={'class-chip' + (active ? ' active' : '')}
                  onClick={() => toggleClassChip(c.id)}
                >
                  <i className="teacher-color-dot" style={{ backgroundColor: color }} />
                  <span>{c.name}</span>
                  {active && <Check size={13} />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <p className="table-note" style={{ marginTop: 6, marginBottom: 14 }}>
        Turmas regulares e oficinas já começam marcadas como <strong>P</strong> — toque no <strong>P</strong> de quem faltou para mudar para <strong>F</strong>. Em <strong>Atendimento no lar</strong>, informe as duas datas de atendimento do mês ao lado do nome da criança.
      </p>

      {classesToRender.map((c) => {
        const members = activePeople
          .filter((p) => (p.classIds || []).includes(c.id))
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        if (!members.length) return null;

        const color = teacherColor(c.teacher || '', c.name || '');

        // SPECIAL LAYOUT FOR ATENDIMENTO NO LAR (2 monthly dates right next to child's name)
        if (c.type === 'lar') {
          let totalVisits = 0;
          const larRows = members.map((p) => {
            const v1 = findLarVisit(p.id, c.id, 1);
            const v2 = findLarVisit(p.id, c.id, 2);
            const done = (v1 ? 1 : 0) + (v2 ? 1 : 0);
            totalVisits += done;
            return { p, v1, v2, done, pct: Math.round((done / 2) * 100) };
          });

          return (
            <section key={c.id} className="monthly-group att-class-block" style={{ marginTop: 18 }}>
              <div className="att-class-head" style={{ borderLeft: `4px solid ${color}` }}>
                <div>
                  <h3 style={{ margin: 0 }}>
                    {c.name}{' '}
                    <small style={{ fontWeight: 500, color: 'var(--muted)' }}>
                      · {c.teacher || 'Sem professora'} · {month.split('-').reverse().join('/')}
                    </small>
                  </h3>
                  <div className="att-counters">
                    <span className="badge green">{totalVisits} atendimento(s) lançado(s)</span>
                    <span className="badge purple">{members.length} criança(s)</span>
                  </div>
                </div>
              </div>

              <div className="table-wrap att-report-wrap">
                <table className="att-report-table">
                  <thead>
                    <tr>
                      <th scope="col">Participante</th>
                      <th scope="col" style={{ textAlign: 'center', minWidth: 145 }}>Atendimento 1</th>
                      <th scope="col" style={{ textAlign: 'center', minWidth: 145 }}>Atendimento 2</th>
                      <th scope="col" style={{ textAlign: 'center', width: 92 }}>Mês</th>
                    </tr>
                  </thead>
                  <tbody>
                    {larRows.map(({ p, v1, v2, done, pct }) => (
                      <tr key={p.id}>
                        <td>
                          <div className="person-cell-row">
                            <ParticipantAvatar person={p} profile={profile} allowUpload onClickAvatar={() => onOpenPerson(p)} />
                            <button type="button" className="person-cell att-person-btn" onClick={() => onOpenPerson(p)}>
                              <span>
                                <strong>{p.name}<CompassionPendingIcons personId={p.id} summary={state.participantPendingSummary} /></strong>
                                <small>{personCode(p)}</small>
                              </span>
                            </button>
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <input
                            type="date"
                            aria-label={`Atendimento 1 de ${p.name}`}
                            min={monthMin}
                            max={monthMax}
                            disabled={!canSave || busy}
                            value={v1?.day || ''}
                            className={v1?.day ? 'lar-date-input filled' : 'lar-date-input'}
                            onChange={(e) => onSaveLarVisit(p.id, c.id, month, 1, e.target.value)}
                          />
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <input
                            type="date"
                            aria-label={`Atendimento 2 de ${p.name}`}
                            min={monthMin}
                            max={monthMax}
                            disabled={!canSave || busy}
                            value={v2?.day || ''}
                            className={v2?.day ? 'lar-date-input filled' : 'lar-date-input'}
                            onChange={(e) => onSaveLarVisit(p.id, c.id, month, 2, e.target.value)}
                          />
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 600 }}>
                          <span className={done === 2 ? 'badge green' : done === 1 ? 'badge amber' : 'badge gray'}>
                            {done}/2 · {pct}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        }

        // REGULAR & OFICINA CLASSES — scheduled meeting days visible per class + P default / F toggle
        const cMeetings = getClassMeetingDays(c, month, classes, state.monthlyPlans || [], state.noProject || []);
        const validMeetings = cMeetings.filter((d) => !d.cancelled);
        const defaultDay = validMeetings.some((d) => d.day === day)
          ? day
          : (validMeetings.filter((d) => d.day <= state.today).slice(-1)[0]?.day || day);
        const classDay = dayByClass[c.id] || defaultDay;
        const isCancelled = cancelledDay(classDay, c.id, state.noProject || []);

        let countP = 0;
        let countF = 0;
        let unsavedCount = 0;
        const rows = members.map((p) => {
          const current = attendance.find(
            (a) => a.personId === p.id && a.classId === c.id && a.day === classDay && Number(a.slot || 1) === 1
          );
          if (!current) unsavedCount++;
          const effectiveStatus: 'P' | 'F' = current?.status === 'F' ? 'F' : 'P';
          if (effectiveStatus === 'F') countF++;
          else countP++;
          return { p, current, effectiveStatus };
        });

        return (
          <section key={c.id} className="monthly-group att-class-block" style={{ marginTop: 18 }}>
            <div className="att-class-head" style={{ borderLeft: `4px solid ${color}` }}>
              <div>
                <h3 style={{ margin: 0 }}>
                  {c.name}{' '}
                  <small style={{ fontWeight: 500, color: 'var(--muted)' }}>
                    · {c.teacher || 'Sem professor'} · {FULL_DAYS[weekdayIdx(classDay)]} ({fmtShort(classDay)})
                  </small>
                </h3>
                <div className="att-counters">
                  <span className="badge green">{countP} P</span>
                  <span className="badge red">{countF} F</span>
                  {cMeetings.length > 0 && (
                    <span className="badge gray">{validMeetings.length} encontros previstos no mês</span>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {canSave && !isCancelled && unsavedCount > 0 && classDay <= state.today && (
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy}
                    onClick={() =>
                      onConfirmClassDay(
                        c.id,
                        classDay,
                        1,
                        rows.map((r) => ({
                          personId: r.p.id,
                          status: r.effectiveStatus,
                          version: r.current?.version,
                        }))
                      )
                    }
                  >
                    <Check size={15} /> Confirmar chamada ({countP} P · {countF} F)
                  </button>
                )}
              </div>
            </div>

            {/* Scheduled meeting days of THIS class right inside its section */}
            {cMeetings.length > 0 && (
              <div className="class-days-bar" style={{ marginTop: 8 }}>
                <small className="class-days-label">
                  <CalendarDays size={14} /> Dias previstos de atividade ({month.split('-').reverse().join('/')}):
                </small>
                <div className="day-pills">
                  {cMeetings.map((d) => {
                    const isSelected = d.day === classDay;
                    const isFuture = d.day > state.today;
                    const wd = SHORT_DAYS[weekdayIdx(d.day)];
                    return (
                      <button
                        key={d.day}
                        type="button"
                        disabled={!!d.cancelled || isFuture}
                        title={
                          d.cancelled
                            ? `Sem atividade: ${d.cancelled.reason}`
                            : isFuture
                              ? 'Dia previsto (futuro)'
                              : `Abrir chamada de ${fmtShort(d.day)}`
                        }
                        className={
                          'day-pill' +
                          (isSelected ? ' active' : '') +
                          (d.cancelled ? ' cancelled' : '') +
                          (isFuture ? ' future' : '')
                        }
                        onClick={() => setDayByClass((prev) => ({ ...prev, [c.id]: d.day }))}
                      >
                        <strong>{fmtShort(d.day)}</strong>
                        <span>{d.cancelled ? 'Feriado' : isFuture ? `${wd} · Prev.` : wd}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {isCancelled ? (
              <p className="notice" style={{ marginTop: 8 }}>
                Sem atividade em {fmtShort(classDay)}: {isCancelled.reason}
              </p>
            ) : (
              <div className="table-wrap att-report-wrap">
                <table className="att-report-table">
                  <thead>
                    <tr>
                      <th scope="col">Participante</th>
                      <th scope="col" style={{ textAlign: 'center', width: 92 }}>
                        <time dateTime={classDay}>{fmtShort(classDay)}</time>
                        <small style={{ display: 'block', fontWeight: 400 }}>{SHORT_DAYS[weekdayIdx(classDay)]}</small>
                      </th>
                      <th scope="col" style={{ textAlign: 'center', width: 92 }}>
                        Mês
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ p, current, effectiveStatus }) => {
                      const key = `${p.id}:${c.id}:${classDay}:1`;
                      const nextStatus: 'P' | 'F' = effectiveStatus === 'P' ? 'F' : 'P';
                      const cellClass = effectiveStatus === 'P' ? 'pf-cell is-p' : 'pf-cell is-f';
                      const summary = monthlySummaryByKey.get(`${c.id}:${p.id}`);
                      const isSaving = savingMarks[key] === 'saving';

                      return (
                        <tr key={p.id}>
                          <td>
                            <div className="person-cell-row">
                              <ParticipantAvatar person={p} profile={profile} allowUpload onClickAvatar={() => onOpenPerson(p)} />
                              <button type="button" className="person-cell att-person-btn" onClick={() => onOpenPerson(p)}>
                                <span>
                                  <strong>{p.name}<CompassionPendingIcons personId={p.id} summary={state.participantPendingSummary} /></strong>
                                  <small>{personCode(p)}</small>
                                  {signedGiftPersonIds.has(p.id) && (
                                    <span className="badge green" style={{ marginTop: 3, fontSize: 11, padding: '2px 7px' }}>
                                      Presente assinado ✓
                                    </span>
                                  )}
                                </span>
                              </button>
                            </div>
                            {savingMarks[key] && (
                              <span className="save-status" role="status">
                                {isSaving ? 'Salvando…' : savingMarks[key] === 'saved' ? 'Salvo' : 'Não salvo'}
                              </span>
                            )}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <button
                              type="button"
                              disabled={!canSave || isSaving}
                              className={cellClass}
                              style={{ minWidth: 48, height: 38, fontSize: '0.95rem' }}
                              title={`Toque para mudar para ${nextStatus}`}
                              aria-label={`${p.name}: ${effectiveStatus} (mudar para ${nextStatus})`}
                              onClick={() => onInstantMark(p, current, c.id, classDay, 1, nextStatus)}
                            >
                              {effectiveStatus}
                            </button>
                          </td>
                          <td style={{ textAlign: 'center', fontWeight: 600 }}>
                            {summary ? (
                              <>
                                <span>{summary.percentage === null ? '—' : `${summary.percentage}%`}</span>
                                <small style={{ display: 'block', fontWeight: 400, color: 'var(--muted)' }}>
                                  {summary.present}/{summary.expected}
                                </small>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}
    </section>
  );
}
