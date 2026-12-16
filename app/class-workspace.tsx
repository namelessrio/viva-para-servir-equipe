'use client';
import { useState } from 'react';
import { ClipboardCheck, Phone, UserCheck } from 'lucide-react';
import ParticipantAvatar from './participant-avatar';
import CompassionPendingIcons from './compassion-pending-icons';
import { age } from '../server/policy';
import { programDisplayLabel } from '../server/br-registrations';
import { teacherColor } from '../server/schedule-view';

function fmtBirth(v?: string) {
  if (!v) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
}

export default function ClassWorkspace({
  groupId,
  state,
  profile,
  busy,
  act,
  openPerson,
  edit,
  onAssignTeachers,
  openAttendance,
  changeEnrollment,
  contactsUrl,
}: {
  groupId: string;
  state: any;
  profile: string;
  busy: boolean;
  act: (b: any, m?: string) => Promise<any>;
  openPerson: (p: any) => void;
  edit: (c: any) => void;
  onAssignTeachers?: (c: any) => void;
  openAttendance: () => void;
  changeEnrollment: (p: any, id: string) => void;
  contactsUrl: string;
}) {
  const c = (state.classes || []).find((x: any) => x.id === groupId);
  const [search, setSearch] = useState('');
  const [candidate, setCandidate] = useState('');
  if (!c) return null;

  const dir = state.actor.role === 'diretor' && state.actor.id === 'daniel';
  const activeMembers = (state.people || [])
    .filter((p: any) => p.status !== 'inativo' && p.classIds?.includes(c.id))
    .sort((a: any, b: any) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));

  const members = activeMembers.filter(
    (p: any) =>
      !search ||
      `${p.name || ''} ${p.codeBr || ''} ${p.codeVps || ''} ${p.guardian || ''} ${p.phone || ''}`
        .toLowerCase()
        .includes(search.toLowerCase())
  );

  const color = teacherColor(c.teacher || '', c.name || '');

  return (
    <>
      <section className="card" style={{ borderTop: `4px solid ${color}` }}>
        <div className="section-head">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2>{c.name}</h2>
              <span className="badge" style={{ backgroundColor: color, color: '#fff' }}>
                {c.teacher}
              </span>
              <span className="badge gray">{activeMembers.length} ativo(s)</span>
            </div>
            <p>{c.schedule || 'Horário não informado'}</p>
          </div>
          <div className="enrollment-actions">
            <button className="button primary" onClick={openAttendance}>
              <ClipboardCheck size={16} /> Abrir chamada
            </button>
            {state.canAssignTeachers && onAssignTeachers && (
              <button className="button" onClick={() => onAssignTeachers(c)}>
                <UserCheck size={16} /> Mudar professores
              </button>
            )}
            {state.permissions.classes?.save && (
              <button className="button" onClick={() => edit(c)}>
                Editar turma
              </button>
            )}
            <a className="button" href={contactsUrl} target="_blank" rel="noopener noreferrer">
              Contatos / Excel
            </a>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <h2>Participantes da turma · {members.length}</h2>
            <p>Toque em qualquer participante para ver todos os dados e editar o cadastro.</p>
          </div>
          <input
            aria-label="Buscar participante da turma"
            placeholder="Buscar nome, código ou telefone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {dir && (
          <form
            className="filters"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await act(
                  {
                    action: 'workshopChange',
                    personId: candidate,
                    fromId: '',
                    toId: c.id,
                    reason: 'Matrícula adicionada pela direção.',
                  },
                  'Participante incluído na turma.'
                )
              )
                setCandidate('');
            }}
          >
            <select
              aria-label="Adicionar participante à turma"
              required
              value={candidate}
              onChange={(e) => setCandidate(e.target.value)}
            >
              <option value="">Adicionar participante existente…</option>
              {(state.people || [])
                .filter((p: any) => p.status !== 'inativo' && !p.classIds?.includes(c.id))
                .sort((a: any, b: any) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'))
                .map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.codeBr || p.codeVps || 'sem código'})
                  </option>
                ))}
            </select>
            <button className="button" disabled={busy || !candidate}>
              Adicionar à turma
            </button>
          </form>
        )}

        <div className="class-member-list">
          {members.map((p: any) => {
            const years = age(p.birth, state.today);
            const codeText = [p.codeBr, p.codeVps].filter(Boolean).join(' · ') || 'Sem código';
            const cleanTel = String(p.phone || '').split(/[\/;,|]/)[0].replace(/[^+0-9]/g, '');
            return (
              <article key={p.id} className="class-member-card">
                <div className="person-cell-row class-member-main">
                  <ParticipantAvatar person={p} profile={profile} allowUpload onClickAvatar={() => openPerson(p)} />
                  <button type="button" className="person-cell class-member-main" onClick={() => openPerson(p)}>
                    <span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                      <strong>{p.name}<CompassionPendingIcons personId={p.id} summary={state.participantPendingSummary} /></strong>
                      {(p.programs || []).map((pr: string) => (
                        <span key={pr} className={'badge ' + (pr === 'VPS' ? 'blue' : pr === 'Sobrevivência' ? 'green' : 'purple')}>
                          {programDisplayLabel(pr)}
                        </span>
                      ))}
                    </div>
                    <small>
                      <strong>{codeText}</strong> · {years !== null ? `${years} anos` : 'Idade n/i'} · Nasc.: {fmtBirth(p.birth)}
                    </small>
                    <small>
                      Resp.: {p.guardian || p.mother || p.father || 'Não informado'}
                      {p.phone ? ` · ${p.phone}` : ' · Sem telefone'}
                    </small>
                  </span>
                </button>
                </div>
                <div className="class-member-actions">
                  {cleanTel && (
                    <a className="button" href={`tel:${cleanTel}`} title={`Ligar para ${p.phone}`}>
                      <Phone size={14} /> {p.phone.split(/[\/;,|]/)[0].trim()}
                    </a>
                  )}
                  <button type="button" className="button primary" onClick={() => openPerson(p)}>
                    Ver / Editar
                  </button>
                  {(dir || (state.actor.role === 'professor' && ['oficina', 'regular_jiu'].includes(c.type))) && (
                    <button type="button" className="button" onClick={() => changeEnrollment(p, c.id)}>
                      {dir ? 'Mover / remover' : 'Solicitar mudança'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          {!members.length && <p className="empty">Nenhum participante ativo encontrado nesta turma.</p>}
        </div>
      </section>
    </>
  );
}
