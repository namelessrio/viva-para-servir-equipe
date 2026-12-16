'use client';
import { useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { monthMeetings, teachingDays } from '../server/monthly-attendance';
import { ALL_MODALITIES, computeMonthlyFrequencyReport, type ModalityKey } from '../server/frequency-summary';
import { download, xlsx, readSpreadsheet } from './spreadsheets';
import { matrixRows, matrixChanges } from './monthly-matrix';
import ParticipantAvatar from './participant-avatar';
import CompassionPendingIcons from './compassion-pending-icons';
import { teacherColor } from '../server/schedule-view';

const names = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

function fmtBrDate(iso?: string) {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

function fmtPct(v: number | null) {
  return v === null ? '—' : `${String(v).replace('.', ',')}%`;
}

export default function MonthlyCalendar({
  state,
  profile = 'daniel',
  act,
  busy,
  toggleAttendance,
  onSaveLarVisit,
  onOpenPerson,
  onMonthChange,
  review,
}: {
  state: any;
  profile?: string;
  act: (b: any, m?: string) => Promise<any>;
  busy: boolean;
  toggleAttendance?: (personId: string, classId: string, day: string, currentMark: any, nextStatus: 'P' | 'F') => void;
  onSaveLarVisit?: (personId: string, classId: string, month: string, slot: 1 | 2, visitDay: string) => Promise<void>;
  onOpenPerson?: (p: any) => void;
  onMonthChange?: (month: string) => void;
  review: (rows: any[], name: string) => void;
}) {
  const [month, setMonth] = useState(state.today.slice(0, 7));
  useEffect(() => {
    if (month && /^\d{4}-\d{2}$/.test(month)) onMonthChange?.(month);
  }, [month, onMonthChange]);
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

  // Multi-select classes (starts with ALL: A-H + Atendimento no Lar)
  const [selectedIds, setSelectedIds] = useState<string[]>(() => allSelectableIds);
  // Multi-select modalities (starts with ALL: BR, Atendimento no lar, VPS)
  const [selectedModalities, setSelectedModalities] = useState<ModalityKey[]>(() => [...ALL_MODALITIES]);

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

  const report = useMemo(
    () =>
      computeMonthlyFrequencyReport({
        people: activePeople,
        classes: state.classes || [],
        attendance: state.attendance || [],
        monthlyPlans: state.monthlyPlans || [],
        noProject: state.noProject || [],
        month,
        today: state.today,
        selectedClassIds: selectedIds,
        selectedModalities: selectedModalities.length ? selectedModalities : ALL_MODALITIES,
      }),
    [activePeople, state.classes, state.attendance, state.monthlyPlans, state.noProject, month, state.today, selectedIds, selectedModalities]
  );

  const data = report.regularRows;
  const larReports = report.larReports.filter((lr) => lr.rows.length > 0);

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
  const calendars = selectedRegular
    .map((c: any) => ({
      c,
      days: monthMeetings(c, month, state.classes, state.monthlyPlans, state.noProject),
      rows: data.filter((r: any) => r.groupId === c.id),
    }))
    .filter((entry: any) => entry.rows.length > 0);

  function toggleClassChip(cid: string) {
    setSelectedIds((prev) => (prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid]));
  }

  function toggleModalityChip(mod: ModalityKey) {
    setSelectedModalities((prev) => (prev.includes(mod) ? prev.filter((x) => x !== mod) : [...prev, mod]));
  }

  function exportAllSelectedExcel() {
    const regRows = data.length
      ? matrixRows(data).map((r: any, idx: number) => ({
          Modalidade: data[idx]?.modality || '',
          ...r,
        }))
      : [];
    const larExcelRows = larReports.flatMap(({ rows }: any) =>
      rows.map((r: any) => ({
        Modalidade: r.modality || 'Atendimento no lar',
        Turma: r.className,
        turma_id: r.groupId,
        codigo: r.code,
        Participante: r.name,
        Previstos: r.expected,
        'Atendimento 1': r.visit1 ? fmtBrDate(r.visit1) : '',
        'Atendimento 2': r.visit2 ? fmtBrDate(r.visit2) : '',
        Presenças: r.present,
        Faltas: r.absent,
        'Frequência (%)': r.percentage,
      }))
    );
    const combined: any[] = [...regRows, ...larExcelRows];
    if (!combined.length) return;

    // Append overall frequency summary row (plus per-modality rows) reflecting the exact active filter
    combined.push({
      Modalidade: selectedModalities.length === ALL_MODALITIES.length ? 'TODAS' : selectedModalities.join(' + '),
      Turma: 'RESUMO GERAL DO FILTRO',
      turma_id: '',
      codigo: '',
      Participante: `${report.overall.participants} participante(s)`,
      Previstos: report.overall.expected,
      Presenças: report.overall.present,
      Faltas: report.overall.absent,
      'Frequência (%)': report.overall.percentage ?? '',
    });
    for (const mod of selectedModalities) {
      const agg = report.byModality[mod];
      if (!agg.participants) continue;
      combined.push({
        Modalidade: mod,
        Turma: `RESUMO · ${mod}`,
        turma_id: '',
        codigo: '',
        Participante: `${agg.participants} participante(s)`,
        Previstos: agg.expected,
        Presenças: agg.present,
        Faltas: agg.absent,
        'Frequência (%)': agg.percentage ?? '',
      });
    }

    const modSlug =
      selectedModalities.length === ALL_MODALITIES.length
        ? 'todas-modalidades'
        : selectedModalities.map((m) => m.toLowerCase().replace(/\s+/g, '-')).join('_');
    download(xlsx(combined), `frequencia-mensal-${month}-${modSlug}.xlsx`);
  }

  const allSelected = allSelectableIds.length > 0 && allSelectableIds.every((id: string) => selectedIds.includes(id));
  const onlyRegSelected =
    regularIds.length > 0 && selectedIds.length === regularIds.length && regularIds.every((id: string) => selectedIds.includes(id));
  const onlyLarSelected =
    larIds.length > 0 && selectedIds.length === larIds.length && larIds.every((id: string) => selectedIds.includes(id));
  const allModsSelected = ALL_MODALITIES.every((m) => selectedModalities.includes(m));

  return (
    <section className="card monthly-calendar">
      <div className="section-head">
        <div>
          <h2>Calendário e frequência mensal</h2>
          <p>
            Cada dia previsto de atividade vale seu percentual no mês (ex.: 4 presenças de 8 previstas = 50%). Filtre por quantas turmas e modalidades quiser.
          </p>
        </div>
        {canEdit && (
          <button className="button" onClick={() => setEdit(!edit)}>
            {edit ? 'Fechar ajustes' : 'Ajustar calendário / dias sem atividade'}
          </button>
        )}
      </div>

      {/* Live Overall & Per-Modality Frequency Summary Banner */}
      <div className="freq-summary-banner">
        <div className="freq-overall-box">
          <small>FREQUÊNCIA GERAL DO FILTRO ({month.split('-').reverse().join('/')})</small>
          <strong>{fmtPct(report.overall.percentage)}</strong>
          <span>
            {report.overall.present} de {report.overall.expected} presenças previstas · {report.overall.participants} participante(s)
          </span>
        </div>
        <div className="freq-mod-pills">
          {ALL_MODALITIES.map((mod) => {
            const agg = report.byModality[mod];
            const isSelected = selectedModalities.includes(mod);
            return (
              <button
                key={mod}
                type="button"
                className={'freq-mod-pill' + (isSelected ? ' active' : '')}
                onClick={() => toggleModalityChip(mod)}
                title={`Clique para ${isSelected ? 'ocultar' : 'incluir'} ${mod}`}
              >
                <small>{mod}</small>
                <strong>{fmtPct(agg.percentage)}</strong>
                <span>
                  {agg.present}/{agg.expected} · {agg.participants} part.
                </span>
              </button>
            );
          })}
        </div>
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
            className="button primary"
            disabled={!data.length && !larReports.length}
            onClick={exportAllSelectedExcel}
          >
            Baixar relatório mensal · Excel ({fmtPct(report.overall.percentage)})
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

      {/* Multi-select Modalities filter */}
      <div className="class-multi-picker" style={{ marginBottom: 10 }}>
        <div className="class-multi-presets">
          <small className="muted" style={{ fontWeight: 600 }}>
            Modalidades ({selectedModalities.length} selecionada(s)):
          </small>
          <button
            type="button"
            className={'chip-preset' + (allModsSelected ? ' active' : '')}
            onClick={() => setSelectedModalities([...ALL_MODALITIES])}
          >
            Todas as modalidades
          </button>
          {ALL_MODALITIES.map((mod) => {
            const active = selectedModalities.includes(mod);
            const agg = report.byModality[mod];
            return (
              <button
                key={mod}
                type="button"
                className={'class-chip' + (active ? ' active' : '')}
                onClick={() => toggleModalityChip(mod)}
              >
                <span>
                  {mod} ({fmtPct(agg.percentage)})
                </span>
                {active && <Check size={13} />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Multi-select class filter (A-H + Atendimento no Lar Dani & Marilene) */}
      <div className="class-multi-picker">
        <div className="class-multi-presets">
          <small className="muted" style={{ fontWeight: 600 }}>
            Turmas no relatório ({selectedIds.length} selecionada(s)):
          </small>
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

      {selectedIds.length === 0 || selectedModalities.length === 0 || (!calendars.length && !larReports.length) ? (
        <p className="empty">Nenhum participante encontrado para as turmas e modalidades selecionadas.</p>
      ) : null}

      {/* Regular classes (A-H) */}
      {calendars.map(({ c, days, rows: classRows }: any) => {
        const dates = days.filter((day: any) => !day.cancelled);
        const classPresent = classRows.reduce((a: number, r: any) => a + r.present, 0);
        const classExpected = classRows.reduce((a: number, r: any) => a + r.expected, 0);
        const classPct = classExpected ? Math.round((classPresent / classExpected) * 1000) / 10 : null;
        const elapsedCount = dates.filter((d: any) => d.day <= state.today).length;

        return (
          <section key={c.id} className="monthly-group">
            <h3>
              {c.name} · {dates.length} encontros previstos · {elapsedCount} realizado(s) · Frequência da turma: {fmtPct(classPct)}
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
                  {classRows.map((row: any) => {
                    const personObj = row.person || { id: row.personId, name: row.name };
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
                              <strong>{row.name}<CompassionPendingIcons personId={row.personId} summary={state.participantPendingSummary} /></strong>
                              <small>
                                {row.code} · {row.modality}
                              </small>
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
                              {!isPastOrToday && d.status !== 'P' ? (
                                'Previsto'
                              ) : !isPastOrToday && d.status === 'P' ? (
                                <span
                                  className="pf-cell is-p"
                                  style={{ display: 'inline-grid', placeItems: 'center' }}
                                  title="Presença contabilizada por assinatura de presente na semana"
                                >
                                  P
                                </span>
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
                          <strong>{fmtPct(row.percentage)}</strong>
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

      {/* Atendimento no Lar classes (Dani & Marilene) */}
      {larReports.map(({ c, rows, avgPct }: any) => (
        <section key={c.id} className="monthly-group">
          <h3>
            {c.name} · {c.teacher || 'Atendimento no lar'} · 2 atendimentos previstos no mês · Frequência da turma: {fmtPct(avgPct)}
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
                          <strong>{r.name}<CompassionPendingIcons personId={r.person?.id} summary={state.participantPendingSummary} /></strong>
                          <small>
                            {r.code} · {r.modality}
                          </small>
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
                      <strong>{fmtPct(r.percentage)}</strong>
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
