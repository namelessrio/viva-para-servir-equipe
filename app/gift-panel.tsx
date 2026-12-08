'use client';
import { useState } from 'react';
import ParticipantAvatar from './participant-avatar';

export default function GiftPanel({
  state,
  busy,
  act,
  profile,
  importFile,
}: {
  state: any;
  busy: boolean;
  act: (b: any, m?: string) => Promise<any>;
  profile: string;
  importFile: () => void;
}) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<any>(null);
  const person = (id: string) => state.people.find((p: any) => p.id === id) || { id, name: 'Cadastro arquivado' };

  return (
    <section className="card">
      <div className="section-head">
        <div>
          <h2>Presentes dos padrinhos</h2>
          <p>Acompanhe a entrega, os prazos e as pendências de cada presente.</p>
        </div>
        <button className="button primary" onClick={importFile}>
          Importar Excel
        </button>
      </div>
      <div className="filters">
        <input
          aria-label="Buscar presente"
          placeholder="Código do presente ou participante"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Participante</th>
              <th>Presente</th>
              <th>Situação</th>
              <th>Pendência / prazo</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {state.gifts
              .filter((g: any) =>
                (g.giftCode + ' ' + person(g.personId)?.name)
                  .toLowerCase()
                  .includes(query.toLowerCase())
              )
              .map((g: any) => {
                const p = person(g.personId);
                return (
                  <tr key={g.id}>
                    <td>
                      <div className="person-cell">
                        <ParticipantAvatar person={p} profile={profile} />
                        <span>
                          <strong>{p.name}</strong>
                          <small>{p.codeVps || p.codeBr}</small>
                        </span>
                      </div>
                    </td>
                    <td>
                      <strong>{g.giftCode}</strong>
                      <small>{g.description}</small>
                    </td>
                    <td>{g.status}</td>
                    <td>
                      {g.pending || 'Sem pendência informada'}
                      <small>{g.due || 'Sem prazo informado'}</small>
                    </td>
                    <td>
                      <button className="button" onClick={() => setEditing({ ...g })}>
                        Ver / atualizar
                      </button>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
        {!state.gifts.length && (
          <p className="empty">Importe uma planilha para começar o controle de presentes.</p>
        )}
      </div>
      {editing && (
        <div className="scrim">
          <section className="dialog" role="dialog" aria-modal="true" aria-label="Presente do padrinho">
            <div className="section-head">
              <h2>{editing.giftCode}</h2>
              <button className="button" onClick={() => setEditing(null)}>
                Fechar
              </button>
            </div>
            <div className="person-cell" style={{ marginBottom: 12 }}>
              <ParticipantAvatar person={person(editing.personId)} profile={profile} />
              <strong>{person(editing.personId)?.name}</strong>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (await act({ action: 'save', kind: 'gifts', data: editing }, 'Presente atualizado.'))
                  setEditing(null);
              }}
            >
              <div className="form-grid">
                {[
                  ['description', 'Descrição'],
                  ['status', 'Situação'],
                  ['pending', 'Pendências'],
                  ['due', 'Prazo'],
                ].map(([key, label]) => (
                  <label className="field wide" key={key}>
                    <span>{label}</span>
                    <input
                      required={key === 'status'}
                      type={key === 'due' ? 'date' : 'text'}
                      value={editing[key] || ''}
                      onChange={(e) => setEditing({ ...editing, [key]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              <details>
                <summary>Campos da planilha importada</summary>
                <dl className="details-grid">
                  {Object.entries(editing.legacyFields || {}).map(([key, value]) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>{String(value ?? '')}</dd>
                    </div>
                  ))}
                </dl>
              </details>
              <div className="modal-actions">
                <button className="button primary" disabled={busy}>
                  Salvar
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
