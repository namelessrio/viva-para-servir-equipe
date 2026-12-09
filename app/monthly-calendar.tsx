'use client';
import { useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { monthMeetings, teachingDays, monthlyAttendance } from '../server/monthly-attendance';
import { download, xlsx, readSpreadsheet } from './spreadsheets';
import { matrixRows, matrixChanges } from './monthly-matrix';
import ParticipantAvatar from './participant-avatar';
import { teacherColor } from '../server/schedule-view';

const names = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

function fmtBrDate(iso?: string) {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export default function MonthlyCalendar({
  state,
  profile = 'daniel',
  act,
  busy,
  toggleAttendance,
  onSaveLarVisit,
  onOpenPerson,
  review,
}: {
  state: any;
  profile?: string;
  act: (b: any, m?: string) => Promise<any>;
  busy: boolean;
  toggleAttendance?: (personId: string, classId: string, day: string, currentMark: any, nextStatus: 'P' | 'F') => void;
  onSaveLarVisit?: (personId: string, classId: string, month: string, slot: 1 | 2, visitDay: string) => Promise<void>;
  onOpenPerson?: (p: any) => void;
  review: (rows: any[], name: string) => void;
}) {
  const [month, setMonth] = useState(state.today.slice(0, 7));
  const [error, setError] = useState('');
  const [edit, setEdit] = useState(false);
  const [editClassId, setEditClassId] = useState('');
  const [weekdays, setWeekdays] = useState<number[]>([3, 6]);
  const [cancelDate, setCancelDate] = useState('');
  const [reason, setReason] = useState('');
  const [scope, setScope] = useState('all');

  const regularClasses = useMemo(
    () =>
      (state.classes || [])
        .filter((c: any) => c.type === 'regular')
        .sort((a: any, b: any) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true })),
    [state.classes]
  );

  const larClasses = useMemo(
    () =>
      (state.classes || [])
        .filter((c: any) => c.type === 'lar')
        .sort((a: any, b: any) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true })),
    [state.classes]
  );

  const selectableClasses = useMemo(() => [...regularClasses, ...larClasses], [regularClasses, larClasses]);
  const allSelectableIds = useMemo(() => selectableClasses.map((c: any) => c.id), [selectableClasses]);
  const regularIds = useMemo(() => regularClasses.map((c: any) => c.id), [regularClasses]);
  const larIds = useMemo(() => larClasses.map((c: any) => c.id), [larClasses]);

  // Multi-select filter: starts with ALL (A-H + Atendimento no Lar)
  const [selectedIds, setSelectedIds] = useState<string[]>(() => allSelectableIds);

  // Keep selectedIds synced if profile/classes change
  useEffect(() => {
    setSelectedIds((prev) => {
      const valid = prev.filter((id) => allSelectableIds.includes(id));
      return valid.length ? valid : allSelectableIds;
    });
  }, [allSelectableIds.join(',')]);

  const canEdit = state.permissions.calendar?.save;
  const canToggle = Boolean(toggleAttendance && state.permissions.attendance?.save);
  const canEditLar = Boolean(onSaveLarVisit && state.permissions.attendance?.save);

  const activePeople = useMemo(
    () => (state.people || []).filter((p: any) => p.status !== 'inativo'),
    [state.people]
  );

  const monthMin = `${month}-01`;
  const monthMax = (() => {
    const [y, m] = month.split('-').map(Number);
    if (!y || !m) return state.today;
    const last = `${y}-${String(m).padStart(2, '0')}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
    return last < state.today ? last : state.today;
  })();

  const selectedRegular = useMemo(
    () => regularClasses.filter((c: any) => selectedIds.includes(c.id)),
    [regularClasses, selectedIds]
  );

  const selectedLar = useMemo(
    () => larClasses.filter((c: any) => selectedIds.includes(c.id)),
    [larClasses, selectedIds]
  );

  // Regular classes monthly attendance: keeps original denominator (valid scheduled meetings)
  // while treating every past-or-today date as P unless explicitly marked F (no JF, no —).
  const data = useMemo(() => {
    const raw = monthlyAttendance(
      activePeople,
      state.classes,
      state.attendance,
      state.monthlyPlans,
      state.noProject,
      month,
      state.today,
      ''
    );
    return raw
      .filter((row: any) => selectedIds.includes(row.groupId))
      .map((row: any) => {
        const days = (row.days || []).map((d: any) => {
          if (d.day > state.today) return { ...d, status: 'previsto' };
          return { ...d, status: d.status === 'F' ? 'F' : 'P' };
        });
        const present = days.filter((d: any) => d.status === 'P').length;
        const absent = days.filter((d: any) => d.status === 'F').length;
        const percentage = row.expected ? Math.round((present / row.expected) * 10000) / 100 : null;
        return {
          ...row,
          days,
          present,
          absent,
          justified: 0,
          unmarked: 0,
          percentage,
        };
      })
      .sort(
        (a, b) =>
          a.className.localeCompare(b.className, 'pt-BR', { numeric: true }) ||
          a.name.localeCompare(b.name, 'pt-BR')
      );
  }, [activePeople, state.classes, state.attendance, state.monthlyPlans, state.noProject, month, state.today, selectedIds]);

  // Atendimento no Lar monthly rows (2 dates per child -> count as presence)
  const larReports = useMemo(() => {
    const att: any[] = state.attendance || [];
    return selectedLar.map((c: any) => {
      const members = activePeople
        .filter((p: any) => (p.classIds || []).includes(c.id))
        .sort((a: any, b: any) => a.name.localeCompare(b.name, 'pt-BR'));
      const rows = members.map((p: any) => {
        const v1 = att.find(
          (a) => a.personId === p.id && a.classId === c.id && String(a.day || '').startsWith(month) && Number(a.slot || 1) === 1
        );
        const v2 = att.find(
          (a) => a.personId === p.id && a.classId === c.id && String(a.day || '').startsWith(month) && Number(a.slot || 1) === 2
        );
        const present = (v1?.day ? 1 : 0) + (v2?.day ? 1 : 0);
        const expected = 2;
        const percentage = Math.round((present / expected) * 10000) / 100;
        return {
          person: p,
          personId: p.id,
          groupId: c.id,
          className: c.name,
          name: p.name,
          code: p.codeBr || p.codeVps || '',
          visit1: v1?.day || '',
          visit2: v2?.day || '',
          present,
          expected,
          percentage,
        };
      });
      const avgPct = rows.length
        ? Math.round((rows.reduce((acc: number, r: any) => acc + r.percentage, 0) / rows.length) * 10) / 10
        : null;
      return { c, rows, avgPct };
    });
  }, [selectedLar, activePeople, state.attendance, month]);

  const chosenForEdit = regularClasses.find((c: any) => c.id === editClassId) || selectedRegular[0] || null;

  useEffect(() => {
    if (chosenForEdit) {
      setWeekdays(
        teachingDays(chosenForEdit, month, state.monthlyPlans).length === 2
          ? teachingDays(chosenForEdit, month, state.monthlyPlans)
          : [3, 6]
      );
    }
  }, [chosenForEdit?.id, month, state.revision]);

  const exceptions = state.noProject.filter((e: any) => (e.day || e.date || '').startsWith(month));
  const calendars = selectedRegular.map((c: any) => ({
    c,
    days: monthMeetings(c, month, state.classes, state.monthlyPlans, state.noProject),
  }));

  function toggleClassChip(cid: string) {
    setSelectedIds((prev) => (prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid]));
  }

  function exportAllSelectedExcel() {
    const regRows = data.length ? matrixRows(data) : [];
    const larExcelRows = larReports.flatMap(({ rows }: any) =>
      rows.map((r: any) => ({
        Turma: r.className,
        turma_id: r.groupId,
        codigo: r.code,
        Participante: r.name,
        Previstos: r.expected,
        'Atendimento 1': r.visit1 ? fmtBrDate(r.visit1) : '',
        'Atendimento 2': r.visit2 ? fmtBrDate(r.visit2) : '',
        Presenças: r.present,
        Faltas: r.expected - r.present,
        'Frequência (%)': r.percentage,
      }))
    );
    const combined = [...regRows, ...larExcelRows];
    if (!combined.length) return;
    download(xlsx(combined), 'frequencia-mensal-' + month + '.xlsx');
  }

  const allSelected = allSelectableIds.length > 0 && allSelectableIds.every((id: string) => selectedIds.includes(id));
  const onlyRegSelected =
    regularIds.length > 0 && selectedIds.length === regularIds.length && regularIds.every((id: string) => selectedIds.includes(id));
  const onlyLarSelected =
    larIds.length > 0 && selectedIds.length === larIds.length && larIds.every((id: string) => selectedIds.includes(id));

  return (
    <section className="card monthly-calendar">
      <div className="section-head">
        <div>
          <h2>Calendário e frequência mensal</h2>
          <p>
            Dois encontros por semana nas turmas regulares (todos os dias realizados iniciam como <strong>P</strong> · toque para <strong>P ↔ F</strong>) e duas datas de visita no <strong>Atendimento no lar</strong>.
          </p>
        </div>
        {canEdit && (
          <button className="button" onClick={() => setEdit(!edit)}>
            {edit ? 'Fechar ajustes' : 'Ajustar calendário / dias sem atividade'}
          </button>
        )}
      </div>

      <div className="filters">
        <label className="field">
          <span>Mês de referência</span>
          <input
            aria-label="Mês de referência"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value || state.today.slice(0, 7))}
          />
        </label>
        {state.permissions.attendance?.export && (
          <button
            className="button"
            disabled={!data.length && !larReports.some((r: any) => r.rows.length)}
            onClick={exportAllSelectedExcel}
          >
            Baixar relatório mensal · Excel
          </button>
        )}
        {state.permissions.attendance?.import && (
          <label className="button" style={{ cursor: 'pointer' }}>
            Importar relatório
            <input
              type="file"
              hidden
              accept=".xlsx,.csv"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  const rows = matrixChanges(await readSpreadsheet(file), data, state.today);
                  review(rows, file.name);
                } catch (ex: any) {
                  setError(ex.message);
                }
              }}
            />
          </label>
        )}
      </div>

      {/* Multi-select class filter (A-H + Atendimento no Lar Dani & Marilene) */}
      <div className="class-multi-picker">
        <div className="class-multi-presets">
          <small className="muted" style={{ fontWeight: 600 }}>Turmas no relatório ({selectedIds.length} selecionada(s)):</small>
          <button
            type="button"
            className={'chip-preset' + (allSelected ? ' active' : '')}
            onClick={() => setSelectedIds(allSelectableIds)}
          >
            Todas (A a H + Lar)
          </button>
          {regularIds.length > 0 && (
            <button
              type="button"
              className={'chip-preset' + (onlyRegSelected ? ' active' : '')}
              onClick={() => setSelectedIds(regularIds)}
            >
              Todas de A a H
            </button>
          )}
          {larIds.length > 0 && (
            <button
              type="button"
              className={'chip-preset' + (onlyLarSelected ? ' active' : '')}
              onClick={() => setSelectedIds(larIds)}
            >
              Atendimento no lar
            </button>
          )}
          {selectedIds.length > 0 && (
            <button type="button" className="chip-preset" onClick={() => setSelectedIds([])}>
              Limpar seleção
            </button>
          )}
        </div>
        <div className="class-multi-chips">
          {selectableClasses.map((c: any) => {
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

      {error && <p role="alert">{error}</p>}

      {edit && canEdit && (
        <div className="calendar-edit">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!chosenForEdit) return;
              const old = state.monthlyPlans.find(
                (p: any) => p.groupId === chosenForEdit.id && p.month === month && p.id.startsWith('calendar:')
              );
              await act(
                { action: 'calendarPlan', groupId: chosenForEdit.id, month, weekdays, version: old?.version },
                'Dois encontros semanais atualizados para este mês.'
              );
            }}
          >
            <h3>Dias da turma no mês</h3>
            <p>Escolha uma turma regular abaixo. O domingo continua sendo EBD complementar.</p>
            <div className="filters">
              <label className="field">
                <span>Turma</span>
                <select value={chosenForEdit?.id || ''} onChange={(e) => setEditClassId(e.target.value)}>
                  {regularClasses.map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              {[0, 1].map((i) => (
                <label className="field" key={i}>
                  <span>{i + 1}º encontro semanal</span>
                  <select
                    disabled={!chosenForEdit}
                    value={weekdays[i] ?? ''}
                    onChange={(e) => setWeekdays((v) => v.map((d, index) => (index === i ? +e.target.value : d)))}
                  >
                    {names.slice(1).map((name, index) => (
                      <option key={name} value={index + 1}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <button className="button primary" disabled={busy || !chosenForEdit || new Set(weekdays).size !== 2}>
                Salvar dias de {chosenForEdit?.name || 'uma turma'}
              </button>
            </div>
          </form>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const old = state.noProject.find((r: any) => r.id === 'calendar:' + scope + ':' + cancelDate);
              if (
                await act(
                  { action: 'calendarException', groupId: scope, day: cancelDate, reason, version: old?.version },
                  'Dia sem atividade registrado. O relatório foi recalculado.'
                )
              ) {
                setReason('');
                setCancelDate('');
              }
            }}
          >
            <h3>Feriado ou dia sem atividade</h3>
            <div className="form-grid">
              <label className="field">
                <span>Data</span>
                <input type="date" required value={cancelDate} onChange={(e) => setCancelDate(e.target.value)} />
              </label>
              <label className="field">
                <span>Aplicar a</span>
                <select value={scope} onChange={(e) => setScope(e.target.value)}>
                  <option value="all">Projeto inteiro</option>
                  {regularClasses.map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field wide">
                <span>Justificativa obrigatória</span>
                <input required minLength={3} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
            </div>
            <button className="button primary" disabled={busy}>
              Registrar dia sem atividade
            </button>
          </form>
        </div>
      )}

      {exceptions
        .filter((e: any) => e.active !== false)
        .map((e: any) => (
          <div className="notice" key={e.id}>
            <span>
              {(e.day || e.date).split('-').reverse().join('/')} ·{' '}
              {e.groupId === 'all' ? 'Projeto inteiro' : regularClasses.find((c: any) => c.id === e.groupId)?.name || e.groupId} ·{' '}
              {e.reason || e.note}
            </span>
            {canEdit && (
              <button
                disabled={busy}
                className="button"
                onClick={() => act({ action: 'calendarException', ...e, active: false }, 'Dia reativado no calendário.')}
              >
                Reativar dia
              </button>
            )}
          </div>
        ))}

      <p className="table-note">
        <strong>P</strong> = presença · <strong>F</strong> = falta. Toque em qualquer data realizada para alternar <strong>P ↔ F</strong>. No <strong>Atendimento no lar</strong>, cada data preenchida conta como presença no mês (2 atendimentos previstos).
      </p>

      {selectedIds.length === 0 && (
        <p className="empty">Selecione uma ou mais turmas acima para exibir a frequência mensal.</p>
      )}

      {/* Regular classes (A-H) */}
      {calendars.map(({ c, days }: any) => {
        const dates = days.filter((day: any) => !day.cancelled);
        const classRows = data.filter((r) => r.groupId === c.id);
        const avgPct = classRows.length
          ? Math.round((classRows.reduce((acc, r) => acc + (r.percentage || 0), 0) / classRows.length) * 10) / 10
          : null;
        const elapsedCount = dates.filter((d: any) => d.day <= state.today).length;

        return (
          <section key={c.id} className="monthly-group">
            <h3>
              {c.name} · {dates.length} encontros previstos · {elapsedCount} realizado(s)
              {avgPct !== null ? ` · Média da turma: ${avgPct}%` : ''}
            </h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Participante</th>
                    {dates.map((d: any) => (
                      <th key={d.day} scope="col">
                        <time dateTime={d.day}>
                          {d.day.slice(8)}/{d.day.slice(5, 7)}
                        </time>
                        <small>{names[new Date(d.day + 'T12:00:00Z').getUTCDay()]}</small>
                      </th>
                    ))}
                    <th>Presenças</th>
                    <th>Faltas</th>
                    <th>Frequência</th>
                  </tr>
                </thead>
                <tbody>
                  {classRows.map((row) => {
                    const personObj = activePeople.find((p: any) => p.id === row.personId) || { id: row.personId, name: row.name };
                    return (
                      <tr key={row.personId}>
                        <th scope="row">
                          <button
                            type="button"
                            className="person-cell"
                            style={{ minWidth: 185 }}
                            onClick={() => onOpenPerson?.(personObj)}
                          >
                            <ParticipantAvatar person={personObj} profile={profile} />
                            <span>
                              <strong>{row.name}</strong>
                              <small>{row.code}</small>
                            </span>
                          </button>
                        </th>
                        {row.days.map((d: any) => {
                          const isPastOrToday = d.day <= state.today;
                          const statusLabel: 'P' | 'F' = d.status === 'F' ? 'F' : 'P';
                          const nextStatus: 'P' | 'F' = statusLabel === 'P' ? 'F' : 'P';
                          const cellClass = statusLabel === 'P' ? 'pf-cell is-p' : 'pf-cell is-f';
                          return (
                            <td key={d.day}>
                              {!isPastOrToday ? (
                                'Previsto'
                              ) : canToggle ? (
                                <button
                                  type="button"
                                  className={cellClass}
                                  title={`Clique para mudar para ${nextStatus}`}
                                  aria-label={`Alternar frequência de ${row.name} em ${d.day} para ${nextStatus}`}
                                  onClick={() => toggleAttendance?.(row.personId, c.id, d.day, d.mark, nextStatus)}
                                >
                                  {statusLabel}
                                </button>
                              ) : (
                                <span className={cellClass} style={{ display: 'inline-grid', placeItems: 'center' }}>
                                  {statusLabel}
                                </span>
                              )}
                            </td>
                          );
                        })}
                        <td>
                          {row.present}/{row.expected}
                        </td>
                        <td>{row.absent}</td>
                        <td>
                          <strong>{row.percentage === null ? '—' : row.percentage + '%'}</strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      {/* Atendimento no Lar classes (Dani & Marilene) — 2 monthly visit dates counting as presence */}
      {larReports.map(({ c, rows, avgPct }: any) => (
        <section key={c.id} className="monthly-group">
          <h3>
            {c.name} · {c.teacher || 'Atendimento no lar'} · 2 atendimentos previstos no mês
            {avgPct !== null ? ` · Média da turma: ${avgPct}%` : ''}
          </h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Participante</th>
                  <th scope="col">Atendimento 1</th>
                  <th scope="col">Atendimento 2</th>
                  <th>Presenças</th>
                  <th>Frequência</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r: any) => (
                  <tr key={r.personId}>
                    <th scope="row">
                      <button
                        type="button"
                        className="person-cell"
                        style={{ minWidth: 185 }}
                        onClick={() => onOpenPerson?.(r.person)}
                      >
                        <ParticipantAvatar person={r.person} profile={profile} />
                        <span>
                          <strong>{r.name}</strong>
                          <small>{r.code}</small>
                        </span>
                      </button>
                    </th>
                    <td>
                      {canEditLar ? (
                        <input
                          type="date"
                          aria-label={`Atendimento 1 de ${r.name}`}
                          min={monthMin}
                          max={monthMax}
                          disabled={busy}
                          value={r.visit1}
                          className={r.visit1 ? 'lar-date-input filled' : 'lar-date-input'}
                          onChange={(e) => onSaveLarVisit?.(r.personId, c.id, month, 1, e.target.value)}
                        />
                      ) : r.visit1 ? (
                        <span className="badge green">{fmtBrDate(r.visit1)} · P</span>
                      ) : (
                        <span className="muted">Pendente</span>
                      )}
                    </td>
                    <td>
                      {canEditLar ? (
                        <input
                          type="date"
                          aria-label={`Atendimento 2 de ${r.name}`}
                          min={monthMin}
                          max={monthMax}
                          disabled={busy}
                          value={r.visit2}
                          className={r.visit2 ? 'lar-date-input filled' : 'lar-date-input'}
                          onChange={(e) => onSaveLarVisit?.(r.personId, c.id, month, 2, e.target.value)}
                        />
                      ) : r.visit2 ? (
                        <span className="badge green">{fmtBrDate(r.visit2)} · P</span>
                      ) : (
                        <span className="muted">Pendente</span>
                      )}
                    </td>
                    <td>
                      {r.present}/{r.expected}
                    </td>
                    <td>
                      <strong>{r.percentage}%</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </section>
  );
}
