'use client';
import { useEffect, useMemo, useState } from 'react';
import { monthMeetings, teachingDays, monthlyAttendance } from '../server/monthly-attendance';
import { download, xlsx, readSpreadsheet } from './spreadsheets';
import { matrixRows, matrixChanges } from './monthly-matrix';
import ParticipantAvatar from './participant-avatar';

const names = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export default function MonthlyCalendar({
  state,
  profile = 'daniel',
  act,
  busy,
  toggleAttendance,
  onOpenPerson,
  review,
}: {
  state: any;
  profile?: string;
  act: (b: any, m?: string) => Promise<any>;
  busy: boolean;
  toggleAttendance?: (personId: string, classId: string, day: string, currentMark: any, nextStatus: 'P' | 'F') => void;
  onOpenPerson?: (p: any) => void;
  review: (rows: any[], name: string) => void;
}) {
  const [month, setMonth] = useState(state.today.slice(0, 7));
  const [group, setGroup] = useState('');
  const [error, setError] = useState('');
  const [edit, setEdit] = useState(false);
  const [weekdays, setWeekdays] = useState<number[]>([3, 6]);
  const [cancelDate, setCancelDate] = useState('');
  const [reason, setReason] = useState('');
  const [scope, setScope] = useState('all');

  const classes = state.classes.filter((c: any) => c.type === 'regular');
  const chosen = classes.find((c: any) => c.id === group);
  const canEdit = state.permissions.calendar?.save;
  const canToggle = Boolean(toggleAttendance && state.permissions.attendance?.save);

  const activePeople = useMemo(
    () => (state.people || []).filter((p: any) => p.status !== 'inativo'),
    [state.people]
  );

  const data = useMemo(
    () =>
      monthlyAttendance(
        activePeople,
        state.classes,
        state.attendance,
        state.monthlyPlans,
        state.noProject,
        month,
        state.today,
        group
      ).sort(
        (a, b) =>
          a.className.localeCompare(b.className, 'pt-BR', { numeric: true }) ||
          a.name.localeCompare(b.name, 'pt-BR')
      ),
    [activePeople, state.classes, state.attendance, state.monthlyPlans, state.noProject, month, state.today, group]
  );

  useEffect(() => {
    if (chosen) {
      setWeekdays(
        teachingDays(chosen, month, state.monthlyPlans).length === 2
          ? teachingDays(chosen, month, state.monthlyPlans)
          : [3, 6]
      );
    }
  }, [group, month, state.revision]);

  const exceptions = state.noProject.filter((e: any) => (e.day || e.date || '').startsWith(month));
  const calendars = (chosen ? [chosen] : classes).map((c: any) => ({
    c,
    days: monthMeetings(c, month, state.classes, state.monthlyPlans, state.noProject),
  }));

  return (
    <section className="card monthly-calendar">
      <div className="section-head">
        <div>
          <h2>Calendário e frequência mensal</h2>
          <p>
            Toque em qualquer célula (P, F ou —) até hoje para alternar <strong>P ↔ F</strong> imediatamente em todo o sistema.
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
        <label className="field">
          <span>Turma regular</span>
          <select aria-label="Turma regular do calendário" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">Todas · A a H</option>
            {classes.map((c: any) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {state.permissions.attendance?.export && (
          <button
            className="button"
            disabled={!data.length}
            onClick={() => download(xlsx(matrixRows(data)), 'frequencia-mensal-' + month + '.xlsx')}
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

      {error && <p role="alert">{error}</p>}

      {edit && canEdit && (
        <div className="calendar-edit">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const old = state.monthlyPlans.find(
                (p: any) => p.groupId === group && p.month === month && p.id.startsWith('calendar:')
              );
              await act(
                { action: 'calendarPlan', groupId: group, month, weekdays, version: old?.version },
                'Dois encontros semanais atualizados para este mês.'
              );
            }}
          >
            <h3>Dias da turma no mês</h3>
            <p>Selecione uma turma acima. O domingo continua sendo EBD complementar.</p>
            <div className="filters">
              {[0, 1].map((i) => (
                <label className="field" key={i}>
                  <span>{i + 1}º encontro semanal</span>
                  <select
                    disabled={!chosen}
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
              <button className="button primary" disabled={busy || !chosen || new Set(weekdays).size !== 2}>
                Salvar dias de {chosen?.name || 'uma turma'}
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
                  {classes.map((c: any) => (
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
              {e.groupId === 'all' ? 'Projeto inteiro' : classes.find((c: any) => c.id === e.groupId)?.name || e.groupId} ·{' '}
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
        <strong>P</strong> = presença · <strong>F</strong> = falta · <strong>JF</strong> = falta justificada · <strong>—</strong> = em aberto. Clique para alternar <strong>P ↔ F</strong>.
      </p>

      {calendars
        .sort((a: any, b: any) => a.c.name.localeCompare(b.c.name, 'pt-BR', { numeric: true }))
        .map(({ c, days }: any) => {
          const dates = days.filter((day: any) => !day.cancelled);
          return (
            <section key={c.id} className="monthly-group">
              <h3>
                {c.name} · {dates.length} encontros previstos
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
                      <th>Frequência</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data
                      .filter((r) => r.groupId === c.id)
                      .map((row) => {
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
                            const nextStatus: 'P' | 'F' = d.status === 'P' ? 'F' : 'P';
                            const cellClass =
                              d.status === 'P'
                                ? 'pf-cell is-p'
                                : d.status === 'F'
                                  ? 'pf-cell is-f'
                                  : d.status === 'JF'
                                    ? 'pf-cell is-jf'
                                    : 'pf-cell is-open';
                            return (
                              <td key={d.day}>
                                {canToggle && isPastOrToday ? (
                                  <button
                                    type="button"
                                    className={cellClass}
                                    title={`Clique para mudar para ${nextStatus}`}
                                    aria-label={`Alternar frequência de ${row.name} em ${d.day} para ${nextStatus}`}
                                    onClick={() => toggleAttendance?.(row.personId, c.id, d.day, d.mark, nextStatus)}
                                  >
                                    {d.status === 'não lançada' ? '—' : d.status}
                                  </button>
                                ) : d.status === 'não lançada' ? (
                                  '—'
                                ) : d.status === 'previsto' ? (
                                  'Previsto'
                                ) : (
                                  d.status
                                )}
                              </td>
                            );
                          })}
                          <td>
                            {row.present}/{row.expected}
                          </td>
                          <td>{row.percentage === null ? '—' : row.percentage + '%'}</td>
                        </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
    </section>
  );
}
