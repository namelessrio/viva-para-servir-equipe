'use client';
import { useState } from 'react';
import { contactRows } from '../server/contacts';
import { download, xlsx } from './spreadsheets';
import ParticipantAvatar from './participant-avatar';

const fields = {
  name: 'Participante',
  code: 'Código',
  guardian: 'Responsável',
  mother: 'Mãe',
  father: 'Pai',
  phone: 'Telefone',
  classes: 'Turmas e oficinas',
  status: 'Situação',
};

export default function ContactsPage({
  state,
  profile,
  initialGroup = '',
  request,
}: {
  state: any;
  profile: string;
  initialGroup?: string;
  request: (b?: any, url?: string) => Promise<any>;
}) {
  const [group, setGroup] = useState(initialGroup);
  const [search, setSearch] = useState('');
  const [program, setProgram] = useState('');
  const [status, setStatus] = useState('');
  const [phoneFilter, setPhoneFilter] = useState('valid');
  const [unique, setUnique] = useState(true);
  const [columns, setColumns] = useState(['name', 'guardian', 'phone', 'classes']);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const personById = new Map<string, any>(
    (state.people || []).map((p: any) => [p.id, p])
  );

  const rows = contactRows(state.people, state.classes, group).filter(
    (r) =>
      (!search || (r.name + ' ' + r.code + ' ' + r.guardian + ' ' + r.rawPhone).toLowerCase().includes(search.toLowerCase())) &&
      (!program || r.programs.includes(program)) &&
      (!status || r.status === status) &&
      (phoneFilter === 'all' || (phoneFilter === 'valid' && r.valid) || (phoneFilter === 'missing' && !r.valid))
  );

  const output = unique
    ? Array.from(
        rows
          .reduce((map: Map<string, any>, r: any) => {
            const key = r.phone || r.personId + ':' + r.rawPhone;
            const old = map.get(key);
            if (old) {
              map.set(key, {
                ...old,
                personIds: [...new Set([...(old.personIds || [old.personId]), r.personId])],
                name: [...new Set([...old.name.split(' | '), r.name])].join(' | '),
                code: [...new Set([...old.code.split(' | '), r.code])].join(' | '),
                classes: [...new Set([...old.classes.split(' | '), ...r.classes.split(' | ')])].join(' | '),
              });
            } else {
              map.set(key, { ...r, personIds: [r.personId] });
            }
            return map;
          }, new Map())
          .values()
      )
    : rows.map((r: any) => ({ ...r, personIds: [r.personId] }));

  return (
    <section className="card">
      <div className="section-head">
        <div>
          <h2>Contatos dos responsáveis</h2>
          <p>A lista acompanha os vínculos atuais de cada turma e oficina.</p>
        </div>
        <span>{output.length} contato(s)</span>
      </div>
      <div className="filters">
        <input
          aria-label="Buscar contato"
          placeholder="Participante, responsável, código ou telefone"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select aria-label="Turma ou oficina dos contatos" value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">Todas as turmas e oficinas</option>
          {state.classes.map((c: any) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select aria-label="Programa dos contatos" value={program} onChange={(e) => setProgram(e.target.value)}>
          <option value="">Todos os programas</option>
          {['BR', 'VPS', 'Sobrevivência'].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select aria-label="Situação do participante" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todas as situações</option>
          {['ativo', 'inativo', 'em acompanhamento'].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select aria-label="Conferência dos telefones" value={phoneFilter} onChange={(e) => setPhoneFilter(e.target.value)}>
          <option value="valid">Com telefone válido</option>
          <option value="missing">Sem telefone / conferir</option>
          <option value="all">Todos os registros</option>
        </select>
      </div>
      <div className="checks">
        <label>
          <input type="checkbox" checked={unique} onChange={(e) => setUnique(e.target.checked)} />
          Um contato por telefone · reunir irmãos
        </label>
      </div>
      <details className="contact-columns">
        <summary>Escolher as colunas do Excel</summary>
        <div className="checks">
          {Object.entries(fields).map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={columns.includes(key)}
                onChange={(e) => setColumns((v) => (e.target.checked ? [...v, key] : v.filter((c) => c !== key)))}
              />
              {label}
            </label>
          ))}
        </div>
        <button className="button" onClick={() => setColumns(['phone'])}>
          Somente números de telefone
        </button>
      </details>
      <div className="section-head">
        <p className="muted">
          Novas matrículas entram nesta lista automaticamente. A integração com o WhatsApp será feita em uma etapa futura.
        </p>
        {state.permissions.contacts?.export && (
          <button
            className="button primary"
            disabled={busy || !output.length || !columns.length}
            onClick={async () => {
              setBusy(true);
              try {
                await request(undefined, '/api/vps2?action=export&kind=contacts&format=json&group=' + encodeURIComponent(group));
                const data = output.map((r: any) =>
                  Object.fromEntries(
                    columns.map((c) => {
                      if (c === 'phone') return [(fields as any)[c], r.phone || r.rawPhone || ''];
                      if (c === 'mother' && r.mother && r.mother.trim().toLowerCase() === (r.guardian || '').trim().toLowerCase()) {
                        return [(fields as any)[c], ''];
                      }
                      if (c === 'father' && r.father && r.father.trim().toLowerCase() === (r.guardian || '').trim().toLowerCase()) {
                        return [(fields as any)[c], ''];
                      }
                      return [(fields as any)[c], r[c] || ''];
                    })
                  )
                );
                download(xlsx(data), 'Contatos-' + (group || 'geral') + '-' + state.today + '.xlsx');
                setMessage('Excel baixado com ' + data.length + ' contato(s).');
              } catch (e: any) {
                setMessage(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Baixar contatos · Excel
          </button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Participante</th>
              <th>Responsável</th>
              <th>Telefone</th>
              <th>Turmas / oficinas</th>
            </tr>
          </thead>
          <tbody>
            {output.map((r: any, i: number) => {
              const firstPerson = personById.get(r.personIds?.[0] || r.personId) || { id: r.personId, name: r.name };
              const extras = [
                r.mother && r.mother !== r.guardian ? 'Mãe: ' + r.mother : '',
                r.father && r.father !== r.guardian ? 'Pai: ' + r.father : '',
              ].filter(Boolean);
              return (
                <tr key={r.personId + ':' + i}>
                  <td>
                    <div className="person-cell">
                      <ParticipantAvatar person={firstPerson} profile={profile} />
                      <span>
                        <strong>{r.name}</strong>
                        <small>{r.code}</small>
                      </span>
                    </div>
                  </td>
                  <td>
                    {r.guardian || 'Não informado'}
                    {extras.length > 0 && <small>{extras.join(' · ')}</small>}
                  </td>
                  <td>
                    {r.phone || r.rawPhone || 'Não informado'}
                    {!r.valid && <small>Conferir cadastro</small>}
                  </td>
                  <td>{r.classes}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
