'use client';
import { useMemo, useState } from 'react';
import { Check, MailPlus, Search, Sparkles, X } from 'lucide-react';
import ParticipantAvatar from './participant-avatar';
import { VPS_LETTER_TYPES, nextVpsLetterCode, type VpsLetterType } from '../server/vps-letters';

type Row = Record<string, any>;

const TYPE_META: Record<VpsLetterType, { code: string; desc: string }> = {
  'Carta de Primeiro Contato': {
    code: 'PC',
    desc: 'Primeira correspondência de apresentação ao padrinho ou madrinha.',
  },
  'Carta Programada': {
    code: 'PR',
    desc: 'Carta periódica do projeto sobre estudos, oficinas e rotina.',
  },
  'Carta de Relacionamento': {
    code: 'RL',
    desc: 'Correspondência livre de acompanhamento e vínculo.',
  },
  'Carta de Agradecimento': {
    code: 'AG',
    desc: 'Agradecimento por presente, oferta ou gesto especial.',
  },
};

export default function VpsNewLetterModal({
  initialPerson,
  vpsPeople,
  sponsors,
  letters,
  today,
  profile,
  busy,
  onCreate,
  onClose,
}: {
  initialPerson?: Row | null;
  vpsPeople: Row[];
  sponsors: Row[];
  letters: Row[];
  today: string;
  profile: string;
  busy: boolean;
  onCreate: (draft: Row) => Promise<any>;
  onClose: () => void;
}) {
  const locked = Boolean(initialPerson?.id);
  const sortedVpsPeople = useMemo(
    () => [...vpsPeople].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR')),
    [vpsPeople]
  );

  const [personSearch, setPersonSearch] = useState('');
  const [personId, setPersonId] = useState(initialPerson?.id || '');
  const [letterType, setLetterType] = useState<VpsLetterType>('Carta de Relacionamento');
  const [due, setDue] = useState(today);
  const [saving, setSaving] = useState(false);

  const filteredPeople = useMemo(() => {
    const q = personSearch.trim().toLowerCase();
    if (!q) return sortedVpsPeople;
    return sortedVpsPeople.filter((p) => `${p.name || ''} ${p.codeVps || ''} ${p.codeBr || ''}`.toLowerCase().includes(q));
  }, [sortedVpsPeople, personSearch]);

  const selectedPerson = useMemo(
    () => (locked ? initialPerson : sortedVpsPeople.find((p) => p.id === personId) || null),
    [locked, initialPerson, sortedVpsPeople, personId]
  );

  const linkedSponsors = useMemo(() => {
    if (!selectedPerson?.id) return [];
    return sponsors.filter((sp) => (sp.personIds || []).includes(selectedPerson.id));
  }, [sponsors, selectedPerson?.id]);

  const [sponsorId, setSponsorId] = useState(linkedSponsors[0]?.id || '');
  const effectiveSponsorId = sponsorId || linkedSponsors[0]?.id || '';

  const generatedCode = useMemo(
    () => (selectedPerson ? nextVpsLetterCode(selectedPerson, letterType, letters) : ''),
    [selectedPerson, letterType, letters]
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPerson?.id || saving) return;
    setSaving(true);
    try {
      const res = await onCreate({
        personId: selectedPerson.id,
        program: 'VPS',
        type: letterType,
        letterCode: generatedCode,
        status: 'pendente',
        due: due || today,
        body: '',
        sponsorId: effectiveSponsorId,
      });
      if (res) onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="scrim photo-capture-scrim" onClick={() => !saving && onClose()}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Nova carta VPS"
        className="dialog"
        style={{ maxWidth: 590 }}
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <small>CORRESPONDÊNCIA VPS · NOVA CARTA</small>
            <h2>Nova carta VPS</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Fechar" onClick={() => !saving && onClose()}>
            <X size={20} />
          </button>
        </header>

        <form onSubmit={handleSubmit}>
          {locked && selectedPerson ? (
            <div className="notice" style={{ marginBottom: 14, justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div className="person-cell">
                <ParticipantAvatar person={selectedPerson} profile={profile} />
                <span>
                  <strong>{selectedPerson.name}</strong>
                  <small>{selectedPerson.codeVps || selectedPerson.codeBr || 'VPS'}</small>
                </span>
              </div>
              <span className="badge purple">{generatedCode}</span>
            </div>
          ) : (
            <div className="field wide" style={{ marginBottom: 14 }}>
              <span>1. Digite o nome e escolha o participante VPS *</span>
              <label className="search" style={{ width: '100%', marginTop: 4 }}>
                <Search size={16} />
                <input
                  type="text"
                  autoFocus
                  placeholder="Digite o nome ou código VPS do participante..."
                  value={personSearch}
                  onChange={(e) => setPersonSearch(e.target.value)}
                />
              </label>
              <div className="vps-person-picker" role="listbox" aria-label="Participantes VPS">
                {filteredPeople.slice(0, 30).map((p) => {
                  const isSel = selectedPerson?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="option"
                      aria-selected={isSel}
                      className={'vps-person-option' + (isSel ? ' active' : '')}
                      onClick={() => {
                        setPersonId(p.id);
                        const sp = sponsors.find((s) => (s.personIds || []).includes(p.id));
                        setSponsorId(sp?.id || '');
                      }}
                    >
                      <ParticipantAvatar person={p} profile={profile} />
                      <span className="vps-person-info">
                        <strong>{p.name}</strong>
                        <small>{p.codeVps || p.codeBr || 'VPS'}</small>
                      </span>
                      {isSel && <Check size={16} />}
                    </button>
                  );
                })}
                {!filteredPeople.length && (
                  <p className="muted" style={{ padding: '12px 14px', fontSize: 13 }}>
                    Nenhum participante VPS encontrado para &ldquo;{personSearch}&rdquo;.
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="field wide" style={{ marginBottom: 14 }}>
            <span>{locked ? '1. Escolha o tipo de carta VPS *' : '2. Escolha o tipo de carta VPS *'}</span>
            <div className="vps-type-grid">
              {VPS_LETTER_TYPES.map((t) => {
                const meta = TYPE_META[t];
                const active = letterType === t;
                return (
                  <button
                    key={t}
                    type="button"
                    className={'vps-type-card' + (active ? ' active' : '')}
                    onClick={() => setLetterType(t)}
                  >
                    <span className={'badge ' + (active ? 'purple' : 'gray')}>{meta.code}</span>
                    <strong>{t}</strong>
                    <small>{meta.desc}</small>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-grid">
            <label className="field">
              <span>Código gerado automaticamente</span>
              <input type="text" value={generatedCode || 'Selecione o participante'} readOnly style={{ fontWeight: 700 }} />
            </label>
            <label className="field">
              <span>Prazo</span>
              <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </label>
            <label className="field wide">
              <span>Padrinho / Madrinha (opcional)</span>
              <select value={effectiveSponsorId} onChange={(e) => setSponsorId(e.target.value)}>
                <option value="">Selecionar depois na carta</option>
                {(linkedSponsors.length ? linkedSponsors : sponsors).map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.name} {sp.email ? `(${sp.email})` : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <p className="muted" style={{ marginTop: 12, fontSize: 13 }}>
            <Sparkles size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 5 }} />
            Ao criar, a carta entra em <strong>Correspondências → VPS</strong> e já abre para você digitar o texto, anexar foto/PDF ou baixar o modelo em branco para imprimir.
          </p>

          <div className="modal-actions" style={{ marginTop: 14 }}>
            <button type="button" className="button" disabled={saving || busy} onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="button primary" disabled={saving || busy || !selectedPerson?.id}>
              <MailPlus size={16} /> {saving ? 'Criando carta…' : 'Criar e abrir carta'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
