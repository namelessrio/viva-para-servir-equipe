'use client';
import { useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Plus,
  RotateCcw,
  Search,
  Send,
  TriangleAlert,
  X,
  Save,
} from 'lucide-react';
import ParticipantAvatar from './participant-avatar';
import { download, xlsx } from './spreadsheets';

type Row = Record<string, any>;

const STANDARD_NEEDS = [
  'Fotos Compassion',
  'Foto atualizada',
  'Peso e altura / avaliação de saúde',
  'Informações escolares',
  'Favoritos do participante',
  'Nomes do núcleo familiar',
  'Atualização periódica do perfil (19–23 meses)',
  'Carta pendente',
];

function fmtDate(v?: string) {
  if (!v) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
}

export default function ProfileUpdatesPanel({
  state,
  busy,
  act,
  profile,
  onOpenPerson,
}: {
  state: Row;
  busy: boolean;
  act: (body: Row, message?: string) => Promise<any>;
  profile: string;
  onOpenPerson: (person: Row) => void;
}) {
  const pu = state.profileUpdates || { rows: [], counts: { total: 0, pending: 0, reported: 0, completed: 0 }, canManage: false };
  const rows: Row[] = pu.rows || [];
  const activePeople: Row[] = (state.people || []).filter((p: Row) => p.status !== 'inativo');
  const classes: Row[] = state.classes || [];
  const canManage = !!pu.canManage;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('open');
  const [reviewFilter, setReviewFilter] = useState('');
  const [needFilter, setNeedFilter] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [editing, setEditing] = useState<Row | null>(null);
  const [creating, setCreating] = useState<{ personId: string; needs: string[]; reviewStatus: string; comments: string } | null>(null);

  const personById = (id: string) => state.people.find((p: Row) => p.id === id) || { id, name: 'Participante' };

  const filtered = rows.filter((r) => {
    const hasSearch = Boolean(search.trim());
    // When searching by name/BR or right after toggling an item (for 1-tap undo), keep completed items visible
    if (statusFilter === 'open' && !hasSearch && !recentlyToggledIds.includes(r.id) && r.status === 'completed') return false;
    if (statusFilter !== 'open' && statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (reviewFilter && r.reviewStatus !== reviewFilter) return false;
    if (needFilter === 'fotos_compassion' && !(r.needs || []).some((n: string) => /foto/i.test(n))) return false;
    if (groupFilter && !(r.assignedClassIds || []).includes(groupFilter)) return false;
    if (!hasSearch) return true;
    const hay = [
      r.name,
      r.code,
      ...(r.assignedClassNames || []),
      ...(r.assignedTeacherNames || []),
      ...(r.needs || []),
      r.returnReasons,
      r.comments,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(search.toLowerCase());
  });

  function exportList() {
    const out = filtered.map((u) => {
      const person = personById(u.personId);
      return {
        Código: u.code,
        Participante: u.name,
        Turmas: (u.assignedClassNames || []).join(', '),
        Professores: (u.assignedTeacherNames || []).join(', '),
        'Peso (kg)': u.weight || person.weight || '',
        Altura: u.height || person.height || '',
        Escola: u.schoolName || person.schoolName || '',
        'Série / Ano': u.grade || person.grade || '',
        Escolaridade: u.education || person.education || '',
        Situação: u.status === 'completed' ? 'Sem pendências (Concluído)' : u.status === 'reported' ? 'Informado pela equipe' : 'Pendente',
        Revisão: u.reviewStatus || '',
        Itens_pendentes: (u.needs || []).join(' | '),
        Itens_realizados: (u.doneItems || []).join(' | '),
        Motivos_retorno: u.returnReasons || '',
        Última_foto: u.lastPhotoDate || '',
        Observação: [u.completionMethod, u.comments].filter(Boolean).join(' · '),
        Concluído_em: u.completedAt || '',
      };
    });
    if (!out.length) return;
    download(
      xlsx(out, 'Pendências'),
      `VPS-Atualizacao-Pendencias-${state.today}.xlsx`,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  }

  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [recentlyToggledIds, setRecentlyToggledIds] = useState<string[]>([]);

  async function toggleNeedItem(item: Row, need: string) {
    const isTeacher = state.actor?.role === 'professor';
    const canToggleThis = canManage || (isTeacher && (item.assignedClassIds || []).some((cid: string) => (state.actor?.groups || []).includes(cid)));
    if (!canToggleThis || busy || togglingKey) return;
    const allNeeds: string[] = item.needs || [];
    const currentDone = new Set<string>(item.status === 'completed' ? allNeeds : (item.doneItems || []));
    const wasDone = currentDone.has(need);
    if (wasDone) {
      currentDone.delete(need);
    } else {
      currentDone.add(need);
    }
    const nextDone = [...currentDone];
    const allDoneNow = allNeeds.length > 0 && allNeeds.every((n) => currentDone.has(n));
    const nextStatus = allDoneNow ? (canManage ? 'completed' : 'reported') : 'pending';
    setTogglingKey(`${item.id}:${need}`);
    setRecentlyToggledIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
    try {
      await act(
        {
          action: 'saveProfileUpdate',
          id: item.id,
          version: item.version,
          status: nextStatus,
          needs: allNeeds,
          doneItems: nextDone,
          completionMethod: allDoneNow
            ? (canManage ? 'conferência e atualização realizada' : 'atualização informada pelo professor')
            : item.completionMethod || '',
        },
        wasDone
          ? `"${need}" reaberto para ${item.name} (pendente).`
          : `"${need}" marcado como concluído para ${item.name}!`
      );
    } finally {
      setTogglingKey(null);
    }
  }

  async function quickComplete(item: Row) {
    await act(
      {
        action: 'saveProfileUpdate',
        id: item.id,
        version: item.version,
        status: canManage ? 'completed' : 'reported',
        doneItems: item.needs || [],
        completionMethod: canManage ? 'conferência e atualização realizada' : 'atualização informada pelo professor',
      },
      canManage
        ? `${item.name} marcado como sem pendências!`
        : `Atualização de ${item.name} informada para a direção.`
    );
  }

  async function quickReopen(item: Row) {
    await act(
      {
        action: 'saveProfileUpdate',
        id: item.id,
        version: item.version,
        status: 'pending',
        doneItems: [],
      },
      `Pendência de ${item.name} reaberta.`
    );
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const r = await act(
      {
        action: 'saveProfileUpdate',
        id: editing.id,
        version: editing.version,
        status: editing.status,
        needs: editing.needs,
        doneItems: editing.doneItems || [],
        comments: editing.comments || '',
        completionMethod: editing.completionMethod || '',
      },
      'Pendência atualizada para toda a equipe.'
    );
    if (r) setEditing(null);
  }

  async function saveNew(e: React.FormEvent) {
    e.preventDefault();
    if (!creating) return;
    const r = await act(
      {
        action: 'createProfileUpdate',
        personId: creating.personId,
        needs: creating.needs,
        reviewStatus: creating.reviewStatus,
        comments: creating.comments,
      },
      'Nova pendência registrada.'
    );
    if (r) setCreating(null);
  }

  return (
    <>
      <div className="metric-grid">
        <button className="metric card" onClick={() => setStatusFilter('pending')}>
          <div className="metric-top">
            <span>Com pendências abertas</span>
            <span className="metric-icon amber">
              <TriangleAlert size={21} />
            </span>
          </div>
          <strong>{pu.counts?.pending ?? 0}</strong>
          <small>Fotos, peso/altura, escola e perfil</small>
        </button>
        <button className="metric card" onClick={() => setStatusFilter('reported')}>
          <div className="metric-top">
            <span>Informadas pela equipe</span>
            <span className="metric-icon blue">
              <Clock size={21} />
            </span>
          </div>
          <strong>{pu.counts?.reported ?? 0}</strong>
          <small>Aguardando conferência da direção</small>
        </button>
        <button className="metric card" onClick={() => setStatusFilter('completed')}>
          <div className="metric-top">
            <span>Sem pendências (concluídas)</span>
            <span className="metric-icon green">
              <CheckCircle2 size={21} />
            </span>
          </div>
          <strong>{pu.counts?.completed ?? 0}</strong>
          <small>Já atualizadas e conferidas</small>
        </button>
        <button className="metric card" onClick={() => setStatusFilter('all')}>
          <div className="metric-top">
            <span>Total acompanhado</span>
            <span className="metric-icon purple">
              <CheckCircle2 size={21} />
            </span>
          </div>
          <strong>{pu.counts?.total ?? rows.length}</strong>
          <small>Referência: {fmtDate(pu.sourceDate)}</small>
        </button>
      </div>

      <section className="card">
        <div className="section-head">
          <div>
            <h2>Atualização de pendências (participantes ativos)</h2>
            <p>
              Acompanhe fotos, peso/altura, escolaridade, favoritos e núcleo familiar. Tudo que for marcado como realizado reflete na hora para toda a equipe e no Visão geral.
            </p>
          </div>
          <div className="heading-actions">
            <button className="button" disabled={!filtered.length} onClick={exportList}>
              <Download size={17} /> Baixar Excel ({filtered.length})
            </button>
            {canManage && (
              <button
                className="button primary"
                onClick={() =>
                  setCreating({
                    personId: activePeople[0]?.id || '',
                    needs: ['Foto atualizada'],
                    reviewStatus: 'Returned to FCP',
                    comments: '',
                  })
                }
              >
                <Plus size={17} /> Nova pendência
              </button>
            )}
          </div>
        </div>

        <div className="filters">
          <label className="search">
            <Search size={18} />
            <input
              placeholder="Buscar por nome, código, turma, professor ou item pendente"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select aria-label="Situação das pendências" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="open">Em aberto · Pendentes + Informadas ({(pu.counts?.pending ?? 0) + (pu.counts?.reported ?? 0)})</option>
            <option value="pending">Somente Pendentes ({pu.counts?.pending ?? 0})</option>
            <option value="reported">Informadas pela equipe ({pu.counts?.reported ?? 0})</option>
            <option value="completed">Sem pendências · Concluídas ({pu.counts?.completed ?? 0})</option>
            <option value="all">Todas ({rows.length})</option>
          </select>
          <select aria-label="Tipo de pendência" value={needFilter} onChange={(e) => setNeedFilter(e.target.value)}>
            <option value="">Todos os itens</option>
            <option value="fotos_compassion">Fotos Compassion</option>
          </select>
          <select aria-label="Status de revisão" value={reviewFilter} onChange={(e) => setReviewFilter(e.target.value)}>
            <option value="">Todas as revisões</option>
            <option value="Returned to FCP">Returned to FCP (devolvido)</option>
            <option value="Approved">Approved (periódica)</option>
            <option value="Not Submitted">Not Submitted</option>
            <option value="Submitted">Submitted</option>
          </select>
          <select aria-label="Turma" value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
            <option value="">Todas as turmas</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Participante</th>
                <th>Turma / Professor</th>
                <th>Itens pendentes</th>
                <th>Situação</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const person = personById(item.personId);
                const doneSet = new Set(item.doneItems || []);
                const stBadge =
                  item.status === 'completed'
                    ? { label: 'Sem pendências', color: 'green' }
                    : item.status === 'reported'
                      ? { label: 'Informado · conferir', color: 'blue' }
                      : { label: 'Pendente', color: 'amber' };
                return (
                  <tr key={item.id}>
                    <td>
                      <button className="person-cell" onClick={() => onOpenPerson(person)}>
                        <ParticipantAvatar person={person} profile={profile} />
                        <span>
                          <strong>{item.name}</strong>
                          <small>
                            {item.code} · foto: {fmtDate(item.lastPhotoDate)}
                          </small>
                        </span>
                      </button>
                    </td>
                    <td>
                      <strong>{(item.assignedClassNames || []).join(', ') || 'Sem turma'}</strong>
                      <small>{(item.assignedTeacherNames || []).join(', ') || '—'}</small>
                    </td>
                    <td style={{ whiteSpace: 'normal', minWidth: 240 }}>
                      {(item.weight || person.weight || item.height || person.height || item.schoolName || person.schoolName || item.grade || person.grade) && (
                        <small style={{ display: 'block', marginBottom: 6, color: 'var(--ink)' }}>
                          {[
                            (item.weight || person.weight) ? `Peso: ${item.weight || person.weight} kg` : '',
                            (item.height || person.height) ? `Altura: ${item.height || person.height}` : '',
                            [item.schoolName || person.schoolName, item.grade || person.grade, item.education || person.education].filter(Boolean).join(' · '),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      )}
                      <div className="badges" style={{ flexWrap: 'wrap', gap: 6 }}>
                        {(item.needs || []).map((n: string) => {
                          const isDone = item.status === 'completed' || doneSet.has(n);
                          const isPhotoNeed = /foto/i.test(n);
                          const isSavingThis = togglingKey === `${item.id}:${n}`;
                          const isTeacher = state.actor?.role === 'professor';
                          const canToggleThis = canManage || (isTeacher && (item.assignedClassIds || []).some((cid: string) => (state.actor?.groups || []).includes(cid)));
                          return canToggleThis ? (
                            <button
                              key={n}
                              type="button"
                              disabled={busy || isSavingThis}
                              className={'pending-item-chip ' + (isDone ? 'is-done' : 'is-pending')}
                              title={isDone ? 'Concluído · toque novamente para desfazer e voltar a pendente' : 'Pendente · toque para marcar como concluído'}
                              onClick={() => toggleNeedItem(item, n)}
                            >
                              {isDone ? <Check size={13} strokeWidth={2.6} /> : isPhotoNeed ? <Camera size={13} strokeWidth={2.2} /> : null}
                              <span>{n}</span>
                            </button>
                          ) : (
                            <span
                              key={n}
                              className={'pending-item-chip is-readonly ' + (isDone ? 'is-done' : 'is-pending')}
                            >
                              {isDone ? <Check size={13} strokeWidth={2.6} /> : isPhotoNeed ? <Camera size={13} strokeWidth={2.2} /> : null}
                              <span>{n}</span>
                            </span>
                          );
                        })}
                      </div>
                      {item.returnReasons && <small style={{ display: 'block', marginTop: 4 }}>Retorno: {item.returnReasons}</small>}
                      {item.comments && <small style={{ display: 'block', marginTop: 2 }}>{item.comments}</small>}
                    </td>
                    <td>
                      <span className={'badge ' + stBadge.color}>{stBadge.label}</span>
                      {item.reviewStatus && <small style={{ display: 'block', marginTop: 4 }}>{item.reviewStatus}</small>}
                      {item.completedAt && <small style={{ display: 'block' }}>Em {fmtDate(item.completedAt)}</small>}
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {item.status !== 'completed' && (
                          <button className="button primary" disabled={busy} onClick={() => quickComplete(item)}>
                            {canManage ? (
                              <>
                                <CheckCircle2 size={14} /> Sem pendências
                              </>
                            ) : (
                              <>
                                <Send size={14} /> Informar feito
                              </>
                            )}
                          </button>
                        )}
                        {canManage && item.status === 'completed' && (
                          <button className="button" disabled={busy} onClick={() => quickReopen(item)}>
                            <RotateCcw size={14} /> Reabrir
                          </button>
                        )}
                        <button
                          className="button"
                          onClick={() =>
                            setEditing({
                              ...item,
                              needs: [...(item.needs || [])],
                              doneItems: [...(item.doneItems || [])],
                            })
                          }
                        >
                          Atualizar itens
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!filtered.length && <p className="muted" style={{ padding: 20 }}>Nenhuma pendência neste filtro.</p>}
        </div>
      </section>

      {editing && (
        <div className="scrim" onClick={() => setEditing(null)}>
          <section role="dialog" aria-modal="true" className="dialog" onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <small>ATUALIZAÇÃO DE PENDÊNCIAS · {editing.code}</small>
                <h2>{editing.name}</h2>
              </div>
              <button className="icon-btn" aria-label="Fechar" onClick={() => setEditing(null)}>
                <X size={22} />
              </button>
            </header>
            <form onSubmit={saveEdit}>
              <div className="form-grid">
                <label className="field wide">
                  <span>Situação geral</span>
                  <select value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })}>
                    <option value="pending">Pendente (ainda faltam itens)</option>
                    <option value="reported">Informado pela equipe (aguardando conferência)</option>
                    {canManage && <option value="completed">Sem pendências (concluído)</option>}
                  </select>
                </label>
                <div className="field wide">
                  <span>Marque os itens já realizados (ex.: foto, peso/altura, escola feitos no sábado)</span>
                  <div className="checks">
                    {[...new Set([...(editing.needs || []), ...STANDARD_NEEDS])].map((item) => {
                      const isNeed = (editing.needs || []).includes(item);
                      const isDone = (editing.doneItems || []).includes(item);
                      return (
                        <label key={item} style={{ opacity: isNeed ? 1 : 0.7 }}>
                          <input
                            type="checkbox"
                            checked={isDone}
                            onChange={(e) => {
                              const nextDone = e.target.checked
                                ? [...new Set([...(editing.doneItems || []), item])]
                                : (editing.doneItems || []).filter((x: string) => x !== item);
                              const nextNeeds = isNeed ? editing.needs : [...(editing.needs || []), item];
                              setEditing({ ...editing, needs: nextNeeds, doneItems: nextDone });
                            }}
                          />
                          {item} {isNeed ? '' : '(extra)'}
                        </label>
                      );
                    })}
                  </div>
                </div>
                <label className="field wide">
                  <span>Como foi atualizado / método</span>
                  <input
                    value={editing.completionMethod || ''}
                    onChange={(e) => setEditing({ ...editing, completionMethod: e.target.value })}
                    placeholder="Ex.: Atualizado no sábado (foto + peso/altura + escola)"
                  />
                </label>
                <label className="field wide">
                  <span>Observações</span>
                  <textarea rows={3} value={editing.comments || ''} onChange={(e) => setEditing({ ...editing, comments: e.target.value })} />
                </label>
              </div>
              <div className="modal-actions">
                <button type="button" className="button" onClick={() => setEditing(null)}>
                  Cancelar
                </button>
                <button type="submit" disabled={busy} className="button primary">
                  <Save size={16} /> {busy ? 'Salvando…' : 'Salvar atualização'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {creating && (
        <div className="scrim" onClick={() => setCreating(null)}>
          <section role="dialog" aria-modal="true" className="dialog" onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <small>ATUALIZAÇÃO DE PENDÊNCIAS</small>
                <h2>Registrar nova pendência</h2>
              </div>
              <button className="icon-btn" aria-label="Fechar" onClick={() => setCreating(null)}>
                <X size={22} />
              </button>
            </header>
            <form onSubmit={saveNew}>
              <div className="form-grid">
                <label className="field wide">
                  <span>Participante ativo</span>
                  <select value={creating.personId} onChange={(e) => setCreating({ ...creating, personId: e.target.value })}>
                    {activePeople.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.codeBr || p.codeVps})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field wide">
                  <span>Status de revisão</span>
                  <select value={creating.reviewStatus} onChange={(e) => setCreating({ ...creating, reviewStatus: e.target.value })}>
                    <option value="Returned to FCP">Returned to FCP (devolvido)</option>
                    <option value="Approved">Approved (atualização periódica)</option>
                    <option value="Not Submitted">Not Submitted</option>
                  </select>
                </label>
                <div className="field wide">
                  <span>Itens pendentes</span>
                  <div className="checks">
                    {STANDARD_NEEDS.map((n) => (
                      <label key={n}>
                        <input
                          type="checkbox"
                          checked={creating.needs.includes(n)}
                          onChange={(e) =>
                            setCreating({
                              ...creating,
                              needs: e.target.checked ? [...creating.needs, n] : creating.needs.filter((x) => x !== n),
                            })
                          }
                        />
                        {n}
                      </label>
                    ))}
                  </div>
                </div>
                <label className="field wide">
                  <span>Observação</span>
                  <textarea rows={2} value={creating.comments} onChange={(e) => setCreating({ ...creating, comments: e.target.value })} />
                </label>
              </div>
              <div className="modal-actions">
                <button type="button" className="button" onClick={() => setCreating(null)}>
                  Cancelar
                </button>
                <button type="submit" disabled={busy || !creating.needs.length} className="button primary">
                  <Save size={16} /> {busy ? 'Salvando…' : 'Registrar pendência'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
