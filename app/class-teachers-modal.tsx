'use client';
import { useMemo, useState } from 'react';
import { Check, Save, Search, UserCheck, X } from 'lucide-react';
import { formatTeachersDisplay, teacherColor } from '../server/schedule-view';

type Row = Record<string, any>;

const ROLE_LABEL: Record<string, string> = {
  professor: 'Professor(a)',
  diretor: 'Direção',
  gestao: 'Gestão',
  acompanhamento: 'Acompanhamento',
  consulta: 'Consulta',
  estagiario: 'Estagiário(a)',
};

export default function ClassTeachersModal({
  cls,
  accounts,
  busy,
  onSave,
  onClose,
}: {
  cls: Row;
  accounts: Row[];
  busy: boolean;
  onSave: (classId: string, teacherIds: string[]) => Promise<void>;
  onClose: () => void;
}) {
  const initialSelected = useMemo(() => {
    const ids = new Set<string>();
    if (Array.isArray(cls.teacherIds) && cls.teacherIds.length > 0) {
      for (const tid of cls.teacherIds) ids.add(String(tid));
    } else {
      if (cls.teacherId) ids.add(String(cls.teacherId));
      for (const acc of accounts) {
        if (acc.role === 'professor' && Array.isArray(acc.groups) && acc.groups.includes(cls.id)) {
          ids.add(String(acc.id));
        }
      }
    }
    return [...ids].filter((id) => accounts.some((a) => a.id === id));
  }, [cls, accounts]);

  const [selectedIds, setSelectedIds] = useState<string[]>(initialSelected);
  const [search, setSearch] = useState('');

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((a) =>
      `${a.username || ''} ${a.name || ''} ${a.id || ''} ${ROLE_LABEL[a.role] || a.role || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [accounts, search]);

  const selectedAccounts = useMemo(
    () => selectedIds.map((id) => accounts.find((a) => a.id === id)).filter(Boolean) as Row[],
    [selectedIds, accounts]
  );

  const previewTeacher = selectedAccounts.length
    ? formatTeachersDisplay(selectedAccounts.map((a) => a.name || a.username || a.id))
    : 'Selecione ao menos 1 login';
  const previewColor = teacherColor(previewTeacher, cls.name || '');

  function toggle(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <div className="scrim" onClick={() => !busy && onClose()}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`Professores responsáveis — ${cls.name}`}
        className="dialog"
        style={{ maxWidth: 620 }}
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <small>PROFESSORES RESPONSÁVEIS · VINCULAR POR LOGIN</small>
            <h2>{cls.name}</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Fechar" onClick={() => !busy && onClose()}>
            <X size={20} />
          </button>
        </header>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            padding: '10px 14px',
            borderRadius: 12,
            marginBottom: 12,
            backgroundColor: previewColor,
            color: '#fff',
          }}
        >
          <div>
            <small style={{ display: 'block', opacity: 0.85, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.4 }}>
              Prévia no Horário Semanal
            </small>
            <strong style={{ fontSize: 15 }}>
              {cls.name} · {previewTeacher}
            </strong>
            {selectedAccounts.length > 0 && (
              <small style={{ display: 'block', opacity: 0.9, marginTop: 2 }}>
                Logins vinculados: {selectedAccounts.map((a) => `@${a.username || a.id}`).join(', ')}
              </small>
            )}
          </div>
          <span style={{ fontSize: 12, opacity: 0.92 }}>{cls.schedule || ''}</span>
        </div>

        <label className="search" style={{ marginBottom: 10, width: '100%' }}>
          <Search size={17} />
          <input
            placeholder="Buscar professor por @login ou nome..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />
        </label>

        <div
          style={{
            maxHeight: '44vh',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            paddingRight: 2,
          }}
        >
          {filteredAccounts.map((acc) => {
            const checked = selectedIds.includes(acc.id);
            const dotColor = teacherColor(acc.name || acc.username || '', '');
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => toggle(acc.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  width: '100%',
                  textAlign: 'left',
                  padding: '9px 12px',
                  borderRadius: 10,
                  border: checked ? '1.8px solid var(--brand)' : '1px solid var(--line)',
                  background: checked ? 'var(--brand-soft, rgba(107,33,214,0.08))' : 'var(--surface, transparent)',
                  cursor: 'pointer',
                  color: 'inherit',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 6,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      backgroundColor: checked ? 'var(--brand)' : 'transparent',
                      border: checked ? 'none' : '1.5px solid var(--line)',
                      color: '#fff',
                    }}
                  >
                    {checked && <Check size={13} />}
                  </span>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      backgroundColor: dotColor,
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ minWidth: 0 }}>
                    <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span>@{acc.username || acc.id}</span>
                      <span style={{ fontWeight: 500, opacity: 0.85 }}>· {acc.name}</span>
                    </strong>
                    <small style={{ display: 'block', opacity: 0.72 }}>
                      {ROLE_LABEL[acc.role] || acc.role}
                      {Array.isArray(acc.groups) && acc.groups.length > 0 && acc.role === 'professor'
                        ? ` · Turmas: ${acc.groups.join(', ')}`
                        : ''}
                    </small>
                  </span>
                </span>
                {checked && (
                  <span className="badge purple" style={{ flexShrink: 0 }}>
                    <UserCheck size={12} /> Vinculado
                  </span>
                )}
              </button>
            );
          })}
          {!filteredAccounts.length && <p className="muted" style={{ padding: 12 }}>Nenhum login encontrado.</p>}
        </div>

        <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
          Ao salvar, os logins marcados ficam vinculados automaticamente à turma (chamada, participantes e cartas) e o{' '}
          <strong>Horário Semanal</strong> e os PDFs já atualizam com os novos responsáveis.
        </p>

        <div className="modal-actions" style={{ marginTop: 14 }}>
          <button type="button" className="button" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="button primary"
            disabled={busy || selectedIds.length === 0}
            onClick={() => onSave(cls.id, selectedIds)}
          >
            <Save size={15} /> {busy ? 'Salvando…' : `Salvar professores (${selectedIds.length})`}
          </button>
        </div>
      </section>
    </div>
  );
}
