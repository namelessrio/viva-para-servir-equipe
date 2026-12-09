'use client';
import { useMemo, useState } from 'react';
import {
  CalendarDays,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  RefreshCw,
  TriangleAlert,
  Users,
  X,
} from 'lucide-react';
import { download, documentHTML, escapeHTML, printDocument, xlsx } from './spreadsheets';

type Row = Record<string, any>;

const WEEK_COLUMNS = [
  { day: 2, label: 'Terça-feira', short: 'Terça' },
  { day: 3, label: 'Quarta-feira', short: 'Quarta' },
  { day: 4, label: 'Quinta-feira', short: 'Quinta' },
  { day: 5, label: 'Sexta-feira', short: 'Sexta' },
  { day: 6, label: 'Sábado', short: 'Sábado' },
  { day: 0, label: 'Domingo', short: 'Domingo' },
];

const PERIODS: Array<{ id: 'manha' | 'tarde' | 'noite'; label: string; hint: string }> = [
  { id: 'manha', label: 'Manhã', hint: '06h30 – 11h30' },
  { id: 'tarde', label: 'Tarde', hint: '13h00 – 17h30' },
  { id: 'noite', label: 'Noite', hint: '18h00+' },
];

function periodOfTime(time: string, day: number): 'manha' | 'tarde' | 'noite' {
  if (!time) return day === 0 ? 'manha' : 'tarde';
  const hh = Number(String(time).split(':')[0]);
  if (!Number.isFinite(hh)) return 'manha';
  if (hh < 12) return 'manha';
  if (hh < 17) return 'tarde';
  return 'noite';
}

function tileTone(activity: string): 'purple' | 'blue' | 'green' | 'amber' {
  const a = activity.toLowerCase();
  if (a.includes('sala normal')) return 'purple';
  if (a.includes('jiu') || a.includes('futebol')) return 'green';
  if (a.includes('ebd')) return 'amber';
  return 'blue';
}

export default function ScheduleBoard({
  state,
  dir,
  busy,
  onReapply,
  onOpenClass,
  onOpenAttendance,
  contactsUrl,
}: {
  state: Row;
  dir: boolean;
  busy: boolean;
  onReapply: () => void;
  onOpenClass: (classId: string) => void;
  onOpenAttendance: (classId: string) => void;
  contactsUrl: (classId: string) => string;
}) {
  const [selected, setSelected] = useState<Row | null>(null);
  const sessions: Row[] = state.schedule?.sessions || [];
  const classes: Row[] = state.classes || [];
  const activePeople: Row[] = useMemo(
    () => (state.people || []).filter((p: Row) => p.status !== 'inativo'),
    [state.people]
  );

  const classById = useMemo(() => new Map<string, Row>(classes.map((c) => [c.id, c])), [classes]);

  function linkedClasses(sess: Row): Row[] {
    return (sess.classIds || []).map((id: string) => classById.get(id)).filter(Boolean) as Row[];
  }

  function activeCountForSession(sess: Row): number {
    const ids = new Set<string>(sess.classIds || []);
    if (!ids.size) return 0;
    return activePeople.filter((p) => (p.classIds || []).some((cid: string) => ids.has(cid))).length;
  }

  function exportScheduleExcel() {
    const dayNames = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
    const rows = sessions
      .slice()
      .sort((a, b) => {
        const order = [2, 3, 4, 5, 6, 0, 1];
        return order.indexOf(a.day) - order.indexOf(b.day) || String(a.time || '').localeCompare(String(b.time || ''));
      })
      .map((s) => {
        const per = periodOfTime(s.time, s.day);
        return {
          Dia: dayNames[s.day] || '',
          Turno: per === 'manha' ? 'Manhã' : per === 'tarde' ? 'Tarde' : 'Noite',
          Horário: s.time || 'A confirmar',
          Atividade: s.activity,
          Professor: s.teacher || '',
          Turmas: linkedClasses(s).map((c) => c.name).join(', '),
          Ativos: activeCountForSession(s),
          Referência: (s.cells || []).join(', '),
        };
      });
    download(
      xlsx(rows, 'Horário Semanal'),
      `Horario-Semanal-VPS-${state.today || 'atual'}.xlsx`,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  }

  function exportSchedulePdf() {
    const headerCells = WEEK_COLUMNS.map((c) => `<th>${escapeHTML(c.label)}</th>`).join('');
    const bodyRows = PERIODS.map((p) => {
      const cells = WEEK_COLUMNS.map((col) => {
        const items = sessions
          .filter((s) => s.day === col.day && periodOfTime(s.time, s.day) === p.id)
          .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
        if (!items.length) return `<td style="color:#888;text-align:center">—</td>`;
        return `<td>${items
          .map(
            (it) =>
              `<div style="margin-bottom:6px;padding:5px 7px;border:1px solid #d9d3e8;border-radius:6px;background:#faf8ff">` +
              `<div style="font-weight:700;color:#553494;font-size:11px">${escapeHTML(it.time || 'Horário flexível')} · ${escapeHTML(it.activity)}</div>` +
              `<div style="font-size:10.5px;color:#444">${escapeHTML(it.teacher || '')}</div>` +
              `</div>`
          )
          .join('')}</td>`;
      }).join('');
      return `<tr><th style="width:90px">${escapeHTML(p.label)}<div style="font-weight:400;font-size:10px;color:#666">${escapeHTML(p.hint)}</div></th>${cells}</tr>`;
    }).join('');

    const html = documentHTML(
      'Horário Semanal · Projeto Viva para Servir',
      `<style>@page{size:A4 landscape;margin:10mm}table{width:100%;border-collapse:collapse}th,td{border:1px solid #d7d2e4;padding:6px;vertical-align:top;font-size:11px}th{background:#f3effb;color:#4c2c87}</style>` +
        `<p>Fonte oficial: Horário VPS.xlsx · Atualizado em ${escapeHTML(state.today || '')}</p>` +
        `<table><thead><tr><th>Turno</th>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table>`
    );
    printDocument(html);
  }

  const receivedBr = state.schedule?.received
    ? new Date(state.schedule.received.slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR')
    : '';

  return (
    <>
      <section className="card">
        <div className="section-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="schedule-icon">
              <CalendarDays size={24} />
            </span>
            <div>
              <h2>Horário semanal interativo</h2>
              <p>
                Clique em qualquer quadradinho para abrir a turma, fazer a chamada ou ver os contatos. Fonte: Horário VPS.xlsx
                {receivedBr ? ` · ${receivedBr}` : ''}.
              </p>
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
          <table className="schedule-matrix">
            <thead>
              <tr>
                <th className="schedule-period-col">Turno</th>
                {WEEK_COLUMNS.map((col) => (
                  <th key={col.day}>{col.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERIODS.map((per) => (
                <tr key={per.id}>
                  <th className="schedule-period-col">
                    <strong>{per.label}</strong>
                    <small>{per.hint}</small>
                  </th>
                  {WEEK_COLUMNS.map((col) => {
                    const items = sessions
                      .filter((s) => s.day === col.day && periodOfTime(s.time, s.day) === per.id)
                      .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
                    return (
                      <td key={col.day}>
                        {!items.length ? (
                          <span className="schedule-empty">—</span>
                        ) : (
                          <div className="schedule-tiles">
                            {items.map((item, idx) => {
                              const tone = tileTone(item.activity || '');
                              const count = activeCountForSession(item);
                              return (
                                <button
                                  type="button"
                                  key={`${item.activity}-${idx}`}
                                  className={`schedule-tile tone-${tone}`}
                                  onClick={() => setSelected({ ...item, dayLabel: col.label, periodLabel: per.label })}
                                >
                                  <div className="schedule-tile-top">
                                    <span className="schedule-time">{item.time || 'EBD'}</span>
                                    {count > 0 && <span className="schedule-count">{count} ativos</span>}
                                  </div>
                                  <strong>{item.activity}</strong>
                                  <small>{item.teacher || 'Equipe'}</small>
                                </button>
                              );
                            })}
                          </div>
                        )}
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
            <TriangleAlert size={20} /> Observações do horário oficial
          </h2>
          {state.schedule.notes.map((n: string) => (
            <p key={n}>{n}</p>
          ))}
        </section>
      )}

      {state.schedule?.staff?.length > 0 && (
        <section className="card">
          <div className="section-head">
            <h2>Pessoal do dia</h2>
            <span className="badge gray">Conforme a planilha</span>
          </div>
          <div className="staff-grid">
            {['D', 'E', 'F', 'G'].map((col, i) => (
              <div key={col}>
                <h3>{['Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][i]}</h3>
                {state.schedule.staff
                  .filter((c: Row) => c.cell.startsWith(col))
                  .map((c: Row) => (
                    <p key={c.cell}>{c.text}</p>
                  ))}
              </div>
            ))}
          </div>
        </section>
      )}

      {selected && (
        <div className="scrim" onClick={() => setSelected(null)}>
          <section className="dialog" role="dialog" aria-modal="true" aria-label={selected.activity} onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <small>
                  {selected.dayLabel} · {selected.periodLabel} · {selected.time || 'Horário da igreja'}
                </small>
                <h2>{selected.activity}</h2>
              </div>
              <button className="icon-btn" aria-label="Fechar" onClick={() => setSelected(null)}>
                <X size={20} />
              </button>
            </header>
            <p style={{ marginBottom: 12 }}>
              <strong>Responsável:</strong> {selected.teacher || 'Não informado'} · <strong>Referência:</strong>{' '}
              {(selected.cells || []).join(', ') || '—'}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {linkedClasses(selected).length ? (
                linkedClasses(selected).map((c) => {
                  const count = activePeople.filter((p) => (p.classIds || []).includes(c.id)).length;
                  return (
                    <div
                      key={c.id}
                      style={{
                        border: '1px solid var(--line)',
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
                          {c.teacher} · {count} participante(s) ativo(s)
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
                          <ClipboardCheck size={15} /> Fazer chamada
                        </button>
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
                <p className="muted">Esta atividade não possui turma vinculada diretamente ao seu perfil.</p>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
