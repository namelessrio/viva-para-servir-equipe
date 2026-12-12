'use client';
import { useMemo, useState } from 'react';
import {
  CalendarDays,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  RefreshCw,
  TriangleAlert,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { download, xlsx } from './spreadsheets';
import { downloadProjectSchedulePdf } from './participant-documents';
import {
  WEEK_DAYS_MON_SUN,
  buildLiveScheduleEntries,
  type ScheduleSlotEntry,
} from '../server/schedule-view';

type Row = Record<string, any>;

const DEFAULT_TIME_ROWS = ['06:30', '08:00', '09:30', '14:00', '15:00', '18:00', '18:30'];

export default function ScheduleBoard({
  state,
  dir,
  busy,
  onReapply,
  onOpenClass,
  onOpenAttendance,
  onAssignTeachers,
  contactsUrl,
}: {
  state: Row;
  dir: boolean;
  busy: boolean;
  onReapply: () => void;
  onOpenClass: (classId: string) => void;
  onOpenAttendance: (classId: string) => void;
  onAssignTeachers?: (cls: Row) => void;
  contactsUrl: (classId: string) => string;
}) {
  const [selected, setSelected] = useState<ScheduleSlotEntry | null>(null);
  const classes: Row[] = state.classes || [];
  const activePeople: Row[] = useMemo(
    () => (state.people || []).filter((p: Row) => p.status !== 'inativo'),
    [state.people]
  );

  const classById = useMemo(() => new Map<string, Row>(classes.map((c) => [c.id, c])), [classes]);

  const entries = useMemo(() => buildLiveScheduleEntries(classes), [classes]);

  const timeRows = useMemo(() => {
    const set = new Set<string>(DEFAULT_TIME_ROWS);
    for (const e of entries) if (e.time) set.add(e.time);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [entries]);

  function linkedClasses(entry: ScheduleSlotEntry): Row[] {
    return entry.classIds.map((id) => classById.get(id)).filter(Boolean) as Row[];
  }

  function exportScheduleExcel() {
    const dayNames = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
    const order = [1, 2, 3, 4, 5, 6, 0];
    const rows = entries
      .slice()
      .sort((a, b) => a.time.localeCompare(b.time) || order.indexOf(a.day) - order.indexOf(b.day))
      .map((e) => {
        const ids = new Set(e.classIds);
        const count = activePeople.filter((p) => (p.classIds || []).some((cid: string) => ids.has(cid))).length;
        return {
          Horário: e.time,
          Dia: dayNames[e.day],
          Atividade: e.activity,
          Professor: e.teacher,
          Ativos: count,
        };
      });
    download(
      xlsx(rows, 'Horário Semanal'),
      `Horario-Semanal-VPS-${state.today || 'atual'}.xlsx`,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  }

  async function exportSchedulePdf() {
    await downloadProjectSchedulePdf(classes, state.today || '');
  }

  return (
    <>
      <section className="card">
        <div className="section-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="schedule-icon">
              <CalendarDays size={24} />
            </span>
            <div>
              <h2>Horário semanal do projeto</h2>
              <p>Toque em uma atividade para abrir as opções da turma (Abrir turma, Abrir chamada ou Contatos).</p>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="button primary" onClick={exportSchedulePdf}>
              <Download size={16} /> Baixar PDF
            </button>
            <button type="button" className="button" onClick={exportScheduleExcel}>
              <FileSpreadsheet size={16} /> Baixar Excel
            </button>
            {dir && (
              <button type="button" className="button" disabled={busy} onClick={onReapply}>
                <RefreshCw size={16} /> Reaplicar referência
              </button>
            )}
          </div>
        </div>

        <div className="schedule-matrix-wrap">
          <table className="schedule-matrix official-grid">
            <thead>
              <tr>
                <th className="schedule-time-col">Horário</th>
                {WEEK_DAYS_MON_SUN.map((col) => (
                  <th key={col.day}>{col.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {timeRows.map((time) => (
                <tr key={time}>
                  <td className="schedule-time-col">{time}</td>
                  {WEEK_DAYS_MON_SUN.map((col) => {
                    const items = entries
                      .filter((e) => e.day === col.day && e.time === time)
                      .sort((a, b) => a.activity.localeCompare(b.activity, 'pt-BR'));
                    return (
                      <td key={col.day}>
                        <div className="schedule-tiles">
                          {items.map((item) => (
                            <button
                              type="button"
                              key={item.key}
                              className="schedule-solid-tile"
                              style={{ backgroundColor: item.color }}
                              onClick={() => setSelected(item)}
                            >
                              <strong>{item.activity}</strong>
                              <span>{item.teacher}</span>
                            </button>
                          ))}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {state.schedule?.notes?.length > 0 && (
        <section className="card review-notes">
          <h2>
            <TriangleAlert size={20} /> Observações do horário
          </h2>
          {state.schedule.notes.map((n: string) => (
            <p key={n}>{n}</p>
          ))}
        </section>
      )}

      {selected && (
        <div className="scrim" onClick={() => setSelected(null)}>
          <section className="dialog" role="dialog" aria-modal="true" aria-label={selected.activity} onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <small>
                  {WEEK_DAYS_MON_SUN.find((d) => d.day === selected.day)?.label} · {selected.time}
                </small>
                <h2>{selected.activity}</h2>
              </div>
              <button className="icon-btn" aria-label="Fechar" onClick={() => setSelected(null)}>
                <X size={20} />
              </button>
            </header>
            <p style={{ marginBottom: 12 }}>
              <span
                className="badge"
                style={{ backgroundColor: selected.color, color: '#fff', marginRight: 8 }}
              >
                {selected.teacher}
              </span>
              Escolha o que deseja abrir:
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {linkedClasses(selected).length ? (
                linkedClasses(selected).map((c) => {
                  const count = activePeople.filter((p) => (p.classIds || []).includes(c.id)).length;
                  return (
                    <div
                      key={c.id}
                      style={{
                        border: '1.5px solid var(--line)',
                        borderRadius: 12,
                        padding: 12,
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div>
                        <strong>{c.name}</strong>
                        <small style={{ display: 'block' }}>
                          {c.teacher} · {count} ativo(s)
                        </small>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <button
                          type="button"
                          className="button"
                          onClick={() => {
                            setSelected(null);
                            onOpenClass(c.id);
                          }}
                        >
                          <Users size={15} /> Abrir turma
                        </button>
                        <button
                          type="button"
                          className="button primary"
                          onClick={() => {
                            setSelected(null);
                            onOpenAttendance(c.id);
                          }}
                        >
                          <ClipboardCheck size={15} /> Abrir chamada
                        </button>
                        {state.canAssignTeachers && onAssignTeachers && (
                          <button
                            type="button"
                            className="button"
                            onClick={() => {
                              setSelected(null);
                              onAssignTeachers(c);
                            }}
                          >
                            <UserCheck size={15} /> Mudar professores
                          </button>
                        )}
                        <a
                          className="button"
                          href={contactsUrl(c.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Contatos
                        </a>
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="muted">Esta atividade não possui turma vinculada ao seu perfil.</p>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
