'use client';
import { useState } from 'react';
import ParticipantAvatar from './participant-avatar';

export default function ClassWorkspace({
  groupId,
  state,
  profile,
  busy,
  act,
  openPerson,
  edit,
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
  openAttendance: () => void;
  changeEnrollment: (p: any, id: string) => void;
  contactsUrl: string;
}) {
  const c = (state.classes || []).find((x: any) => x.id === groupId);
  if (!c) return null;
  const [search, setSearch] = useState('');
  const [candidate, setCandidate] = useState('');
  const dir = state.actor.role === 'diretor' && state.actor.id === 'daniel';
  const members = state.people.filter(
    (p: any) =>
      p.classIds?.includes(c.id) &&
      (!search || (p.name + ' ' + (p.codeBr || '') + ' ' + (p.codeVps || '')).toLowerCase().includes(search.toLowerCase()))
  );
  
  return (
    <>
      <section className="card">
        <div className="section-head">
          <div>
            <h2>{c.name}</h2>
            <p>
              {c.teacher} · {c.program}
            </p>
          </div>
          <div className="enrollment-actions">
            <button className="button primary" onClick={openAttendance}>
              Abrir frequência
            </button>
            {state.permissions.classes?.save && (
              <button className="button" onClick={() => edit(c)}>
                Editar dados da turma
              </button>
            )}
            <a className="button" href={contactsUrl} target="_blank" rel="noopener noreferrer">
              Contatos / exportar Excel
            </a>
          </div>
        </div>
        <dl className="details-grid">
          {[
            ['Horário', c.schedule],
            ['Local', c.location],
            ['Capacidade', c.capacity || 'Não informada'],
            ['Observações', c.notes],
          ].map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{value || 'Não informado'}</dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="class-workspace-grid">
        <section className="card">
          <div className="section-head">
            <h2>Participantes · {members.length}</h2>
            <input
              aria-label="Buscar participante da turma"
              placeholder="Nome ou código"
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
                {state.people
                  .filter((p: any) => !p.classIds?.includes(c.id))
                  .map((p: any) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
              <button className="button" disabled={busy || !candidate}>
                Adicionar à turma
              </button>
            </form>
          )}
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Participante</th>
                  <th>Responsável / telefone</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {members.map((p: any) => (
                  <tr key={p.id}>
                    <td>
                      <button className="person-cell" onClick={() => openPerson(p)}>
                        <ParticipantAvatar person={p} profile={profile} />
                        <span>
                          <strong>{p.name}</strong>
                          <small>{p.codeVps || p.codeBr}</small>
                        </span>
                      </button>
                    </td>
                    <td>
                      {p.guardian || p.mother || p.father || 'Não informado'}
                      <small>{p.phone || 'Telefone não informado'}</small>
                    </td>
                    <td>
                      {(dir || (state.actor.role === 'professor' && ['oficina', 'regular_jiu'].includes(c.type))) && (
                        <button className="button" onClick={() => changeEnrollment(p, c.id)}>
                          {dir ? 'Mover / remover' : 'Solicitar alteração'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <aside className="card class-contacts">
          <h2>Responsáveis</h2>
          <a className="text-button" href={contactsUrl} target="_blank" rel="noopener noreferrer">
            Abrir contatos em nova aba
          </a>
          {members.map((p: any) => (
            <article className="contact-person" key={p.id}>
              <div className="person-cell">
                <ParticipantAvatar person={p} profile={profile} />
                <strong>{p.name}</strong>
              </div>
              <span>{p.guardian || 'Responsável não informado'}</span>
              {p.mother && p.mother !== p.guardian && <span>Mãe: {p.mother}</span>}
              {p.father && p.father !== p.guardian && <span>Pai: {p.father}</span>}
              <span>{p.phone || 'Telefone não informado'}</span>
            </article>
          ))}
        </aside>
      </div>
    </>
  );
}
