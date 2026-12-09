'use client';
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Save, Users } from 'lucide-react';
import ParticipantAvatar from './participant-avatar';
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

export default function AttendancePanel({
  state,
  profile,
  busy,
  canSave,
  group,
  setGroup,
  day,
  setDay,
  day2,
  setDay2,
  slot,
  setSlot,
  attendanceType,
  setAttendanceType,
  marks,
  setMarks,
  savingMarks,
  contactsUrl,
  onOpenPerson,
  onInstantMark,
  onSaveJf,
}: {
  state: Row;
  profile: string;
  busy: boolean;
  canSave: boolean;
  group: string;
  setGroup: (v: string) => void;
  day: string;
  setDay: (v: string) => void;
  day2: string;
  setDay2: (v: string) => void;
  slot: number;
  setSlot: (v: number) => void;
  attendanceType: string;
  setAttendanceType: (v: string) => void;
  marks: Row;
  setMarks: React.Dispatch<React.SetStateAction<Row>>;
  savingMarks: Row;
  contactsUrl: (classId?: string) => string;
  onOpenPerson: (p: Row) => void;
  onInstantMark: (p: Row, current: Row | undefined, classId: string, markDay: string, markSlot: number, status: string, reason?: string) => void;
  onSaveJf: () => Promise<void>;
}) {
  const [month, setMonth] = useState(() => (day || state.today).slice(0, 7));

  const classes: Row[] = state.classes || [];
  const activePeople: Row[] = useMemo(
    () => (state.people || []).filter((p: Row) => p.status !== 'inativo'),
    [state.people]
  );
  const attendance: Row[] = state.attendance || [];
  const visibleClasses = useMemo(
    () =>
      classes
        .filter(
          (c) =>
            !attendanceType ||
            (attendanceType === 'regular' ? c.type === 'regular' : ['oficina', 'regular_jiu'].includes(c.type))
        )
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true })),
    [classes, attendanceType]
  );

  const selectedClass = classes.find((c) => c.id === group) || null;
  const activeDay = slot === 1 ? day : day2;

  // Scheduled meeting dates of the selected class in the active month
  const selectedClassMeetings = useMemo(() => {
    if (!selectedClass) return [];
    return getClassMeetingDays(selectedClass, month, classes, state.monthlyPlans || [], state.noProject || []);
  }, [selectedClass, month, classes, state.monthlyPlans, state.noProject]);

  // When switching class or month, snap active day to the most recent non-cancelled meeting day <= today (if available)
  useEffect(() => {
    if (!selectedClass || !selectedClassMeetings.length) return;
    const valid = selectedClassMeetings.filter((d) => !d.cancelled);
    if (!valid.length) return;
    if (valid.some((d) => d.day === activeDay)) return;
    const pastOrToday = valid.filter((d) => d.day <= state.today);
    const best = (pastOrToday.length ? pastOrToday[pastOrToday.length - 1] : valid[0]).day;
    if (slot === 1) setDay(best);
    else setDay2(best);
    setMarks({});
  }, [group, month]);

  // Monthly attendance summary (same calculation as Relatórios) so each row shows monthly % right next to the day toggle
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
      selectedClass?.type === 'regular' ? selectedClass.id : ''
    );
    for (const r of rows) {
      map.set(`${r.groupId}:${r.personId}`, { present: r.present, expected: r.expected, percentage: r.percentage });
    }
    return map;
  }, [activePeople, classes, attendance, state.monthlyPlans, state.noProject, month, state.today, selectedClass]);

  const classesToRender = selectedClass ? [selectedClass] : visibleClasses;
  const hasPendingJf = selectedClass && canSave && Object.values(marks).some((m: any) => m?.status === 'JF');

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
              setMarks({});
              setSlot(1);
            }}
          >
            <option value="">Todas as atividades</option>
            <option value="regular">Turmas regulares · A a H</option>
            <option value="oficina">Oficinas</option>
          </select>
        </label>
        <label className="field">
          <span>Turma</span>
          <select
            value={group}
            onChange={(e) => {
              setGroup(e.target.value);
              setSlot(1);
              setMarks({});
            }}
          >
            <option value="">Todas as turmas</option>
            {visibleClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Mês</span>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value || state.today.slice(0, 7))}
          />
        </label>
        <label className="field">
          <span>{slot === 1 ? 'Data da chamada' : 'Data do 2º atendimento'}</span>
          <input
            type="date"
            max={state.today}
            value={activeDay}
            onChange={(e) => {
              const v = e.target.value;
              if (slot === 1) setDay(v);
              else setDay2(v);
              if (v) setMonth(v.slice(0, 7));
              setMarks({});
            }}
          />
        </label>
        {selectedClass?.type === 'lar' && (
          <label className="field">
            <span>Lançar em</span>
            <select
              value={slot}
              onChange={(e) => {
                setSlot(+e.target.value);
                setMarks({});
              }}
            >
              <option value={1}>1º atendimento</option>
              <option value={2}>2º atendimento</option>
            </select>
          </label>
        )}
        <a className="button" href={contactsUrl(group)} target="_blank" rel="noopener noreferrer">
          <Users size={16} /> Contatos
        </a>
      </div>

      {/* Specific meeting days of the selected class */}
      {selectedClass && selectedClassMeetings.length > 0 && (
        <div className="class-days-bar">
          <small className="class-days-label">
            <CalendarDays size={14} /> Dias de encontro de <strong>{selectedClass.name}</strong> em {month.split('-').reverse().join('/')}:
          </small>
          <div className="day-pills">
            {selectedClassMeetings.map((d) => {
              const isSelected = d.day === activeDay;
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
                        ? 'Encontro futuro (previsto)'
                        : `Abrir chamada de ${fmtShort(d.day)}`
                  }
                  className={
                    'day-pill' +
                    (isSelected ? ' active' : '') +
                    (d.cancelled ? ' cancelled' : '') +
                    (isFuture ? ' future' : '')
                  }
                  onClick={() => {
                    if (slot === 1) setDay(d.day);
                    else setDay2(d.day);
                    setMarks({});
                  }}
                >
                  <strong>{fmtShort(d.day)}</strong>
                  <span>{d.cancelled ? 'Feriado' : wd}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <p className="table-note" style={{ marginTop: 4, marginBottom: 14 }}>
        Mesmo modelo de <strong>Relatórios</strong>: toque na célula da data para alternar <strong>P ↔ F</strong> imediatamente (salva na hora).
      </p>

      {classesToRender.map((c) => {
        const members = activePeople
          .filter((p) => (p.classIds || []).includes(c.id))
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        if (!members.length) return null;

        const cMeetings = getClassMeetingDays(c, month, classes, state.monthlyPlans || [], state.noProject || []);
        const validMeetings = cMeetings.filter((d) => !d.cancelled);
        // For "all classes" view, pick the class's own matching meeting day if activeDay isn't one of its days, else activeDay
        const classDay =
          selectedClass
            ? activeDay
            : validMeetings.some((d) => d.day === activeDay)
              ? activeDay
              : (validMeetings.filter((d) => d.day <= state.today).slice(-1)[0]?.day || activeDay);
        const isCancelled = cancelledDay(classDay, c.id, state.noProject || []);
        const color = teacherColor(c.teacher || '', c.name || '');

        let countP = 0;
        let countF = 0;
        let countJF = 0;
        let countOpen = 0;
        const rows = members.map((p) => {
          const current = attendance.find(
            (a) => a.personId === p.id && a.classId === c.id && a.day === classDay && Number(a.slot || 1) === slot
          );
          const localMark = c.id === group && marks[p.id] ? marks[p.id] : current || { status: '', reason: '' };
          const st = localMark.status || '';
          if (st === 'P') countP++;
          else if (st === 'F') countF++;
          else if (st === 'JF') countJF++;
          else countOpen++;
          return { p, current, localMark, st };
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
                  {countJF > 0 && <span className="badge amber">{countJF} JF</span>}
                  {countOpen > 0 && <span className="badge gray">{countOpen} em aberto</span>}
                </div>
              </div>
              {!selectedClass && (
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    setGroup(c.id);
                    setDay(classDay);
                    setMarks({});
                  }}
                >
                  Abrir só esta turma
                </button>
              )}
            </div>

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
                      <th scope="col" style={{ textAlign: 'center', width: 120 }}>
                        <time dateTime={classDay}>{fmtShort(classDay)}</time>
                        <small style={{ display: 'block', fontWeight: 400 }}>{SHORT_DAYS[weekdayIdx(classDay)]}</small>
                      </th>
                      <th scope="col" style={{ textAlign: 'center', width: 92 }}>
                        Mês
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ p, current, localMark, st }) => {
                      const key = `${p.id}:${c.id}:${classDay}:${slot}`;
                      const nextStatus: 'P' | 'F' = st === 'P' ? 'F' : 'P';
                      const cellClass =
                        st === 'P'
                          ? 'pf-cell is-p'
                          : st === 'F'
                            ? 'pf-cell is-f'
                            : st === 'JF'
                              ? 'pf-cell is-jf'
                              : 'pf-cell is-open';
                      const summary = monthlySummaryByKey.get(`${c.id}:${p.id}`);
                      const isSaving = savingMarks[key] === 'saving';

                      return (
                        <tr key={p.id}>
                          <td>
                            <button type="button" className="person-cell att-person-btn" onClick={() => onOpenPerson(p)}>
                              <ParticipantAvatar person={p} profile={profile} />
                              <span>
                                <strong>{p.name}</strong>
                                <small>{personCode(p)}</small>
                              </span>
                            </button>
                            {st === 'JF' && c.id === group && (
                              <input
                                className="reason"
                                style={{ marginTop: 6 }}
                                placeholder="Justificativa obrigatória para JF"
                                value={localMark.reason || ''}
                                disabled={!canSave}
                                onChange={(e) =>
                                  setMarks((m) => ({
                                    ...m,
                                    [p.id]: { ...localMark, status: 'JF', reason: e.target.value },
                                  }))
                                }
                              />
                            )}
                            {savingMarks[key] && (
                              <span className="save-status" role="status">
                                {isSaving ? 'Salvando…' : savingMarks[key] === 'saved' ? 'Salvo' : 'Não salvo'}
                              </span>
                            )}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <button
                                type="button"
                                disabled={!canSave || isSaving}
                                className={cellClass}
                                style={{ minWidth: 44, height: 38, fontSize: '0.92rem' }}
                                title={`Toque para marcar ${nextStatus}`}
                                aria-label={`${p.name}: ${st || 'em aberto'} (mudar para ${nextStatus})`}
                                onClick={() => {
                                  setMarks((prev) => {
                                    const next = { ...prev };
                                    delete next[p.id];
                                    return next;
                                  });
                                  onInstantMark(p, current, c.id, classDay, slot, nextStatus, localMark.reason || '');
                                }}
                              >
                                {st || '—'}
                              </button>
                              {canSave && (
                                <button
                                  type="button"
                                  className={'att-jf-btn ' + (st === 'JF' ? 'selected' : '')}
                                  style={{ height: 38, padding: '0 8px' }}
                                  title="Falta justificada (JF)"
                                  onClick={() => {
                                    if (group !== c.id) {
                                      setGroup(c.id);
                                      setDay(classDay);
                                      setMarks({ [p.id]: { ...current, status: 'JF', reason: current?.reason || '' } });
                                    } else {
                                      setMarks((m) => ({
                                        ...m,
                                        [p.id]: {
                                          ...localMark,
                                          status: st === 'JF' ? 'F' : 'JF',
                                        },
                                      }));
                                    }
                                  }}
                                >
                                  JF
                                </button>
                              )}
                            </div>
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

      {hasPendingJf && (
        <div className="sticky-save">
          <span>P e F salvam na hora. Clique ao lado para gravar justificativas de JF.</span>
          <button disabled={busy} className="button primary" onClick={onSaveJf}>
            <Save size={16} /> {busy ? 'Salvando…' : 'Salvar justificativas JF'}
          </button>
        </div>
      )}
    </section>
  );
}
