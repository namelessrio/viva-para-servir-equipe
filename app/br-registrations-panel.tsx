'use client';
import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  ArrowRightLeft,
  Archive,
  X,
  Save,
  Lock,
} from 'lucide-react';
import {
  PPI_QUESTIONS,
  brAddressLine,
  brToExcelRow,
  computeBrDerived,
} from '../server/br-registrations';
import { download, documentHTML, escapeHTML, xlsx } from './spreadsheets';
import { downloadAuthorization, textPdf } from './participant-documents';

type Row = Record<string, any>;

const TABS = [
  { id: 'id', label: 'Identificação' },
  { id: 'address', label: 'Endereço' },
  { id: 'family', label: 'Família' },
  { id: 'household', label: 'Moradores' },
  { id: 'school', label: 'Escola e fé' },
  { id: 'health', label: 'Saúde' },
  { id: 'ppi', label: 'PPI (1–10)' },
  { id: 'terms', label: 'Renda e termos' },
  { id: 'homecare', label: 'Atendimento no lar' },
];

const STATUS_BADGE: Record<string, { label: string; color: string }> = {
  'pré-cadastro': { label: 'Pré-cadastro', color: 'amber' },
  ativo: { label: 'Ativo no BR', color: 'green' },
  migrado_vps: { label: 'Migrado para VPS', color: 'blue' },
  arquivado: { label: 'Arquivado / Não aceito', color: 'gray' },
};

function fmtDate(v?: string) {
  if (!v) return 'Não informada';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
}

function listFromText(v: string): string[] {
  return v
    .split(/[|;,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function textFromList(v: unknown): string {
  if (Array.isArray(v)) return v.filter(Boolean).join(' | ');
  return String(v ?? '');
}

function buildBrSheetLines(reg: Row, today: string): string[] {
  const row = brToExcelRow(reg, today);
  const lines = [`Nome do beneficiário: ${reg.name || 'Não informado'}`];
  for (const [k, val] of Object.entries(row)) {
    if (val !== '' && val !== null && val !== undefined) {
      lines.push(`${k}: ${val}`);
    }
  }
  return lines;
}

export default function BrRegistrationsPanel({
  state,
  busy,
  act,
  onOpenPerson,
  autoOpenNew,
  onAutoOpenConsumed,
}: {
  state: Row;
  busy: boolean;
  act: (body: Row, message?: string) => Promise<any>;
  onOpenPerson?: (personId: string) => void;
  autoOpenNew?: boolean;
  onAutoOpenConsumed?: () => void;
}) {
  const br = state.brRegistrations;
  const rows: Row[] = br?.rows || [];
  const classes: Row[] = state.classes || [];
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('pré-cadastro');
  const [showTest, setShowTest] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [formTab, setFormTab] = useState('id');
  const [activating, setActivating] = useState<{ mode: 'br' | 'vps'; reg: Row; classIds: string[]; reason: string } | null>(null);

  useEffect(() => {
    if (autoOpenNew && br) {
      setFormTab('id');
      setEditing({
        ...br.defaults,
        codeBr: br.nextCodeBr,
        status: 'pré-cadastro',
        household: [
          { source: 'child', name: '', birth: '', age: '', relationship: 'Criança inscrita', role: '', codeBr: br.nextCodeBr, isCaregiver: false },
          { source: 'guardian', name: '', birth: '', age: '', relationship: 'Mãe', role: 'Responsável principal', codeBr: '', isCaregiver: true },
        ],
        ppiAnswers: {},
      });
      onAutoOpenConsumed?.();
    }
  }, [autoOpenNew]);

  if (!br) {
    return (
      <section className="card">
        <p>Este perfil não tem acesso às Inscrições BR.</p>
      </section>
    );
  }

  const realRows = rows.filter((r) => showTest || !r.isTest);
  const filtered = realRows.filter((r) => {
    const st = r.status || 'pré-cadastro';
    if (statusFilter && statusFilter !== 'all' && st !== statusFilter) return false;
    if (!search.trim()) return true;
    const hay = [r.codeBr, r.name, r.motherName, r.guardianName, r.completedBy, r.migratedCodeVps]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(search.toLowerCase());
  });

  const migratedVpsCount = rows.filter((r) => !r.isTest && r.status === 'migrado_vps').length;
  const archivedCount = rows.filter((r) => !r.isTest && r.status === 'arquivado').length;

  function openNew() {
    setFormTab('id');
    setEditing({
      ...br.defaults,
      codeBr: br.nextCodeBr,
      status: 'pré-cadastro',
      household: [
        { source: 'child', name: '', birth: '', age: '', relationship: 'Criança inscrita', role: '', codeBr: br.nextCodeBr, isCaregiver: false },
        { source: 'guardian', name: '', birth: '', age: '', relationship: 'Mãe', role: 'Responsável principal', codeBr: '', isCaregiver: true },
      ],
      ppiAnswers: {},
    });
  }

  function openEdit(r: Row) {
    setFormTab('id');
    setEditing({
      ...br.defaults,
      ...r,
      household: Array.isArray(r.household) ? r.household.map((m: Row) => ({ ...m })) : [],
      ppiAnswers: { ...(r.ppiAnswers || {}) },
    });
  }

  function exportExcel(list: Row[], filename: string) {
    const data = list.map((r) => brToExcelRow(r, state.today));
    if (!data.length) return;
    download(
      xlsx(data, 'Relatório VPS'),
      filename,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  }

  async function downloadFicha(r: Row, format: 'pdf' | 'word') {
    const code = r.codeBr || r.id.slice(0, 8);
    const lines = buildBrSheetLines(r, state.today);
    if (format === 'word') {
      const html = documentHTML(
        `Ficha de Inscrição BR · ${code}`,
        `<table><tbody>${lines
          .map((line) => {
            const idx = line.indexOf(': ');
            const k = idx > 0 ? line.slice(0, idx) : '';
            const v = idx > 0 ? line.slice(idx + 2) : line;
            return `<tr><th style="text-align:left;width:38%">${escapeHTML(k)}</th><td>${escapeHTML(v)}</td></tr>`;
          })
          .join('')}</tbody></table>`
      );
      download(html, `Ficha-BR-${code}.doc`, 'application/msword');
      return;
    }
    await textPdf(`Ficha de Inscrição BR · ${code}`, lines, `Ficha-BR-${code}`);
  }

  async function downloadTermo(r: Row, format: 'pdf' | 'word') {
    const gIsMother = String(r.guardianIsMother || 'Sim').toLowerCase() === 'sim';
    const personLike = {
      id: r.id,
      name: r.name || '',
      codeBr: r.codeBr || '',
      codeVps: '',
      birth: r.birth || '',
      guardian: r.guardianName || (gIsMother ? r.motherName : '') || '',
      mother: r.motherName || '',
      father: r.fatherName || '',
      phone: r.guardianPhone || r.motherPhone || '',
      address: brAddressLine(r),
      cpf: r.guardianCpf || (gIsMother ? r.motherCpf : '') || '',
      classIds: [],
    };
    await downloadAuthorization(personLike, classes, r.termsDate || r.completedOn || state.today, format);
  }

  async function saveEditing(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const r = await act(
      { action: 'saveBrRegistration', data: editing },
      editing.id ? 'Inscrição BR atualizada.' : 'Pré-cadastro BR salvo. Ainda não entra como ativo até ser ativado.'
    );
    if (r) setEditing(null);
  }

  async function confirmActivation(e: React.FormEvent) {
    e.preventDefault();
    if (!activating) return;
    if (activating.mode === 'br') {
      const r = await act(
        { action: 'activateBrRegistration', id: activating.reg.id, classIds: activating.classIds },
        `Participante ativado no BR com código ${activating.reg.codeBr} travado permanentemente!`
      );
      if (r) setActivating(null);
    } else {
      const r = await act(
        {
          action: 'migrateBrToVps',
          id: activating.reg.id,
          classIds: activating.classIds,
          reason: activating.reason,
        },
        'Cadastro migrado para o programa próprio VPS com sucesso!'
      );
      if (r) setActivating(null);
    }
  }

  const editDerived = editing ? computeBrDerived(editing, state.today) : null;
  const setField = (k: string, v: any) => setEditing((prev) => (prev ? { ...prev, [k]: v } : prev));

  return (
    <>
      <div className="metric-grid">
        <div className="metric card">
          <div className="metric-top">
            <span>Pré-cadastros aguardando ativação</span>
            <span className="metric-icon amber">
              <FileText size={21} />
            </span>
          </div>
          <strong>{br.preregistrations}</strong>
          <small>Não entram como ativos até ativar</small>
        </div>
        <div className="metric card">
          <div className="metric-top">
            <span>Ativados no BR</span>
            <span className="metric-icon green">
              <UserCheck size={21} />
            </span>
          </div>
          <strong>
            {br.active} / {br.capacity}
          </strong>
          <small>{br.remaining} vaga(s) restante(s) no lote</small>
        </div>
        <div className="metric card">
          <div className="metric-top">
            <span>Próximo código BR automático</span>
            <span className="metric-icon purple">
              <ShieldCheck size={21} />
            </span>
          </div>
          <strong style={{ fontSize: '1.35rem' }}>{br.nextCodeBr}</strong>
          <small>Continua a sequência após o último código</small>
        </div>
        <div className="metric card">
          <div className="metric-top">
            <span>Migrados p/ VPS · Arquivados</span>
            <span className="metric-icon blue">
              <ArrowRightLeft size={21} />
            </span>
          </div>
          <strong>
            {migratedVpsCount} · {archivedCount}
          </strong>
          <small>Próximo código VPS: {br.nextCodeVps}</small>
        </div>
      </div>

      <section className="card">
        <div className="section-head">
          <div>
            <h2>Inscrições BR (Compassion · Pré-cadastro)</h2>
            <p>
              Novas inscrições ficam em pré-cadastro sem alterar o total de participantes ativos. Ao ativar, o código BR é travado definitivamente. Cadastros não aceitos/arquivados podem ser migrados para o programa próprio VPS.
            </p>
          </div>
          <div className="heading-actions">
            <button
              className="button"
              disabled={!realRows.length}
              onClick={() => exportExcel(filtered.length ? filtered : realRows, `VPS-Inscricoes-BR-${state.today}.xlsx`)}
            >
              <Download size={17} /> Baixar Excel ({filtered.length})
            </button>
            {state.permissions?.brRegistrations?.save && (
              <button className="button primary" onClick={openNew}>
                <Plus size={17} /> Nova inscrição BR
              </button>
            )}
          </div>
        </div>

        <div className="filters">
          <label className="search">
            <Search size={18} />
            <input
              placeholder="Buscar por código BR, criança, mãe, responsável ou entrevistador"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select aria-label="Situação da inscrição" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="pré-cadastro">Em pré-cadastro ({br.preregistrations})</option>
            <option value="ativo">Ativos no BR ({br.active})</option>
            <option value="migrado_vps">Migrados para VPS ({migratedVpsCount})</option>
            <option value="arquivado">Arquivados / Não aceitos ({archivedCount})</option>
            <option value="all">Todas as inscrições ({realRows.length})</option>
          </select>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input type="checkbox" checked={showTest} onChange={(e) => setShowTest(e.target.checked)} /> Mostrar teste
          </label>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Código BR</th>
                <th>Criança / Modalidade</th>
                <th>Responsável / Mãe</th>
                <th>PPI · Renda</th>
                <th>Situação</th>
                <th>Ações e arquivos</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const d = r.derived || computeBrDerived(r, state.today);
                const st = r.status || 'pré-cadastro';
                const badge = STATUS_BADGE[st] || { label: st, color: 'gray' };
                const isHomeCare = String(r.serviceType || '').toLowerCase().includes('lar') || String(r.fundingType || '').toLowerCase().includes('lar');
                const locked = !!r.codeLocked || st === 'ativo';
                return (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.codeBr || 'Sem código'}</strong>
                      {locked && (
                        <small style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <Lock size={11} /> travado
                        </small>
                      )}
                      {r.migratedCodeVps && <small>VPS: {r.migratedCodeVps}</small>}
                      <small>{fmtDate(r.completedOn)}</small>
                    </td>
                    <td>
                      <strong>{r.name || 'Sem nome preenchido'}</strong>
                      <small>
                        {d.childAge !== null ? `${d.childAge} anos` : 'Idade não informada'} ·{' '}
                        {isHomeCare ? 'Atendimento no lar' : 'Atendimento no Projeto (BR)'}
                      </small>
                      <small>Preenchido por: {r.completedBy || '—'}</small>
                    </td>
                    <td>
                      <strong>{r.guardianName || r.motherName || '—'}</strong>
                      <small>{r.guardianPhone || r.motherPhone || 'Telefone não informado'}</small>
                    </td>
                    <td>
                      <strong>PPI: {d.ppiScore !== null ? d.ppiScore : 'Incompleto'}</strong>
                      <small>
                        {d.householdCount} moradores · R$ {d.perCapita.toFixed(2)}/pessoa
                      </small>
                    </td>
                    <td>
                      <span className={'badge ' + badge.color}>{badge.label}</span>
                      {r.isTest && <span className="badge gray">Teste</span>}
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <button className="button" onClick={() => openEdit(r)}>
                          Abrir / editar
                        </button>
                        <button className="button" onClick={() => downloadFicha(r, 'pdf')}>
                          <Download size={14} /> Ficha PDF
                        </button>
                        <button className="button" onClick={() => downloadFicha(r, 'word')}>
                          <FileText size={14} /> Ficha Word
                        </button>
                        <button className="button" onClick={() => downloadTermo(r, 'pdf')}>
                          <Download size={14} /> Termo PDF
                        </button>
                        <button className="button" onClick={() => downloadTermo(r, 'word')}>
                          <FileText size={14} /> Termo Word
                        </button>
                        <button className="button" onClick={() => exportExcel([r], `Inscricao-${r.codeBr || r.id.slice(0, 8)}.xlsx`)}>
                          Excel
                        </button>
                        {br.canActivate && !r.isTest && st === 'pré-cadastro' && (
                          <button
                            className="button primary"
                            disabled={busy}
                            onClick={() => setActivating({ mode: 'br', reg: r, classIds: [], reason: '' })}
                          >
                            <CheckCircle2 size={14} /> Ativar no BR
                          </button>
                        )}
                        {br.canActivate && !r.isTest && (st === 'pré-cadastro' || st === 'arquivado') && (
                          <button
                            className="button"
                            disabled={busy}
                            onClick={() => setActivating({ mode: 'vps', reg: r, classIds: [], reason: r.archiveReason || '' })}
                          >
                            <ArrowRightLeft size={14} /> Migrar p/ VPS
                          </button>
                        )}
                        {br.canActivate && !r.isTest && st === 'pré-cadastro' && (
                          <button
                            className="button"
                            disabled={busy}
                            onClick={() =>
                              act(
                                { action: 'archiveBrRegistration', id: r.id, reason: 'Não aceito / arquivado para migração ao VPS' },
                                'Inscrição marcada como arquivada / não aceita. Você pode migrá-la para o VPS quando quiser.'
                              )
                            }
                          >
                            <Archive size={14} /> Arquivar
                          </button>
                        )}
                        {br.canActivate && st === 'arquivado' && (
                          <button
                            className="button"
                            disabled={busy}
                            onClick={() => act({ action: 'archiveBrRegistration', id: r.id, restore: true }, 'Inscrição reaberta como pré-cadastro.')}
                          >
                            Reabrir
                          </button>
                        )}
                        {r.linkedPersonId && onOpenPerson && (
                          <button className="button" onClick={() => onOpenPerson(r.linkedPersonId)}>
                            Ver cadastro ativo
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!filtered.length && <p className="muted" style={{ padding: 20 }}>Nenhuma inscrição encontrada neste filtro.</p>}
        </div>
      </section>

      {activating && (
        <div className="scrim" onClick={() => setActivating(null)}>
          <section role="dialog" aria-modal="true" className="dialog" onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <small>VIVA PARA SERVIR · INSCRIÇÕES BR</small>
                <h2>{activating.mode === 'br' ? 'Ativar participante no BR' : 'Migrar inscrição para o programa VPS'}</h2>
              </div>
              <button className="icon-btn" aria-label="Fechar" onClick={() => setActivating(null)}>
                <X size={22} />
              </button>
            </header>
            <form onSubmit={confirmActivation}>
              <p>
                <strong>{activating.reg.name || 'Sem nome'}</strong> ·{' '}
                {activating.mode === 'br'
                  ? `Código BR definitivo: ${activating.reg.codeBr || br.nextCodeBr}`
                  : `Receberá código próprio VPS: ${br.nextCodeVps}`}
              </p>
              <p className="notice">
                {activating.mode === 'br'
                  ? 'Ao ativar, a criança entra imediatamente nos Participantes ativos, o código BR é travado definitivamente (não poderá mais ser alterado) e o painel atualiza para toda a equipe.'
                  : 'Use esta opção para cadastros arquivados ou não aceitos no BR (Compassion). A criança será ativada no sistema próprio VPS da igreja (sem código BR) e aparecerá imediatamente para a equipe.'}
              </p>
              {activating.mode === 'vps' && (
                <label className="field wide">
                  <span>Motivo / observação da migração para o VPS</span>
                  <textarea
                    rows={2}
                    value={activating.reason}
                    onChange={(e) => setActivating({ ...activating, reason: e.target.value })}
                    placeholder="Ex.: Não incluído no lote Compassion; migrado para apadrinhamento próprio da igreja."
                  />
                </label>
              )}
              <div className="field wide" style={{ marginTop: 12 }}>
                <span>Turma(s) inicial(is) (opcional — pode vincular depois)</span>
                <div className="checks">
                  {classes.map((c) => (
                    <label key={c.id}>
                      <input
                        type="checkbox"
                        checked={activating.classIds.includes(c.id)}
                        onChange={(e) =>
                          setActivating({
                            ...activating,
                            classIds: e.target.checked
                              ? [...activating.classIds, c.id]
                              : activating.classIds.filter((x) => x !== c.id),
                          })
                        }
                      />
                      {c.name}
                    </label>
                  ))}
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="button" onClick={() => setActivating(null)}>
                  Cancelar
                </button>
                <button type="submit" disabled={busy} className="button primary">
                  {busy
                    ? 'Processando…'
                    : activating.mode === 'br'
                      ? 'Confirmar ativação no BR'
                      : 'Confirmar migração para o VPS'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {editing && (
        <div className="scrim" onClick={() => setEditing(null)}>
          <section role="dialog" aria-modal="true" className="dialog" style={{ maxWidth: 880 }} onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <small>INSCRIÇÃO BR · {editing.codeBr || br.nextCodeBr}</small>
                <h2>{editing.id ? editing.name || 'Editar pré-cadastro BR' : 'Nova inscrição BR (pré-cadastro)'}</h2>
              </div>
              <button className="icon-btn" aria-label="Fechar" onClick={() => setEditing(null)}>
                <X size={22} />
              </button>
            </header>

            <div className="tabs" style={{ flexWrap: 'wrap' }}>
              {TABS.map((t) => (
                <button key={t.id} type="button" className={formTab === t.id ? 'active' : ''} onClick={() => setFormTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>

            <form onSubmit={saveEditing}>
              {formTab === 'id' && (
                <div className="form-grid">
                  <label className="field">
                    <span>Código BR {editing.codeLocked || editing.status === 'ativo' ? '(travado após ativação)' : '(gerado automaticamente)'}</span>
                    <input
                      value={editing.codeBr || ''}
                      disabled={!!editing.codeLocked || editing.status === 'ativo'}
                      onChange={(e) => setField('codeBr', e.target.value)}
                      placeholder={br.nextCodeBr}
                    />
                  </label>
                  <label className="field">
                    <span>Local / modalidade de atendimento</span>
                    <select value={editing.serviceType || 'Atendimento no Projeto'} onChange={(e) => setField('serviceType', e.target.value)}>
                      <option value="Atendimento no Projeto">Atendimento no Projeto (BR · 3+ anos)</option>
                      <option value="Atendimento no Lar">Atendimento no Lar (1 a 3 anos / gestante)</option>
                    </select>
                  </label>
                  <label className="field wide">
                    <span>Nome completo da criança</span>
                    <input value={editing.name || ''} onChange={(e) => setField('name', e.target.value)} required />
                  </label>
                  <label className="field">
                    <span>Nome de preferência</span>
                    <input value={editing.preferredName || ''} onChange={(e) => setField('preferredName', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Data de nascimento</span>
                    <input type="date" value={editing.birth || ''} onChange={(e) => setField('birth', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Gênero</span>
                    <select value={editing.sex || ''} onChange={(e) => setField('sex', e.target.value)}>
                      <option value="">Selecionar</option>
                      <option value="Masculino">Masculino</option>
                      <option value="Feminino">Feminino</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Cartão SUS</span>
                    <input value={editing.sus || ''} onChange={(e) => setField('sus', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Tipo de programa</span>
                    <select value={editing.fundingType || 'Apadrinhamento'} onChange={(e) => setField('fundingType', e.target.value)}>
                      <option value="Apadrinhamento">Apadrinhamento (BR)</option>
                      <option value="Atendimento no lar">Atendimento no lar (Sobrevivência / gestante)</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Criança altamente vulnerável (HVC)?</span>
                    <select value={editing.hvc || ''} onChange={(e) => setField('hvc', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Não">Não</option>
                      <option value="Sim">Sim</option>
                      <option value="Desconhecido">Desconhecido</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Data do preenchimento</span>
                    <input type="date" value={editing.completedOn || ''} onChange={(e) => setField('completedOn', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Preenchido por</span>
                    <input value={editing.completedBy || ''} onChange={(e) => setField('completedBy', e.target.value)} />
                  </label>
                  <label className="field wide">
                    <span>Comentários gerais</span>
                    <textarea rows={2} value={editing.generalComments || ''} onChange={(e) => setField('generalComments', e.target.value)} />
                  </label>
                </div>
              )}

              {formTab === 'address' && (
                <div className="form-grid">
                  <label className="field wide">
                    <span>Rua, número, bairro e complemento</span>
                    <input value={editing.street || ''} onChange={(e) => setField('street', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Número (para o termo)</span>
                    <input value={editing.addressNumber || ''} onChange={(e) => setField('addressNumber', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>CEP</span>
                    <input value={editing.zip || ''} onChange={(e) => setField('zip', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Cidade</span>
                    <input value={editing.city || ''} onChange={(e) => setField('city', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Estado</span>
                    <input value={editing.state || ''} onChange={(e) => setField('state', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>E-mail de contato</span>
                    <input value={editing.contactEmail || ''} onChange={(e) => setField('contactEmail', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Minutos a pé até o projeto</span>
                    <input value={editing.walkMinutes || ''} onChange={(e) => setField('walkMinutes', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Tempo no endereço atual</span>
                    <input value={editing.addressTime || ''} onChange={(e) => setField('addressTime', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Tempo no endereço anterior</span>
                    <input value={editing.previousAddressTime || ''} onChange={(e) => setField('previousAddressTime', e.target.value)} />
                  </label>
                  <label className="field wide">
                    <span>Observações sobre condições da moradia</span>
                    <textarea rows={2} value={editing.housingDescription || ''} onChange={(e) => setField('housingDescription', e.target.value)} />
                  </label>
                </div>
              )}

              {formTab === 'family' && (
                <div className="form-grid">
                  <label className="field wide">
                    <span>Nome da mãe</span>
                    <input value={editing.motherName || ''} onChange={(e) => setField('motherName', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Telefone da mãe</span>
                    <input value={editing.motherPhone || ''} onChange={(e) => setField('motherPhone', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>CPF da mãe</span>
                    <input value={editing.motherCpf || ''} onChange={(e) => setField('motherCpf', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Nascimento da mãe</span>
                    <input type="date" value={editing.motherBirth || ''} onChange={(e) => setField('motherBirth', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>A mãe é a responsável principal?</span>
                    <select value={editing.guardianIsMother || 'Sim'} onChange={(e) => setField('guardianIsMother', e.target.value)}>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </label>
                  <label className="field wide">
                    <span>Nome do responsável principal</span>
                    <input value={editing.guardianName || ''} onChange={(e) => setField('guardianName', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Telefone do responsável</span>
                    <input value={editing.guardianPhone || ''} onChange={(e) => setField('guardianPhone', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>CPF do responsável</span>
                    <input value={editing.guardianCpf || ''} onChange={(e) => setField('guardianCpf', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Parentesco</span>
                    <input value={editing.guardianRelationship || ''} onChange={(e) => setField('guardianRelationship', e.target.value)} />
                  </label>
                  <label className="field wide">
                    <span>Nome do pai</span>
                    <input value={editing.fatherName || ''} onChange={(e) => setField('fatherName', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Nascimento do pai</span>
                    <input type="date" value={editing.fatherBirth || ''} onChange={(e) => setField('fatherBirth', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Telefone do pai</span>
                    <input value={editing.fatherPhone || ''} onChange={(e) => setField('fatherPhone', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Estado civil dos pais</span>
                    <input value={editing.parentsMarital || ''} onChange={(e) => setField('parentsMarital', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Sobrenome / nome da família</span>
                    <input value={editing.householdName || ''} onChange={(e) => setField('householdName', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Emprego do pai / resp. masc.</span>
                    <input value={editing.maleEmployment || ''} onChange={(e) => setField('maleEmployment', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Ocupação do pai / resp. masc.</span>
                    <input value={editing.maleOccupation || ''} onChange={(e) => setField('maleOccupation', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Emprego da mãe / resp. fem.</span>
                    <input value={editing.femaleEmployment || ''} onChange={(e) => setField('femaleEmployment', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Ocupação da mãe / resp. fem.</span>
                    <input value={editing.femaleOccupation || ''} onChange={(e) => setField('femaleOccupation', e.target.value)} />
                  </label>
                </div>
              )}

              {formTab === 'household' && (
                <div>
                  <p className="muted" style={{ marginBottom: 10 }}>
                    Quantidade de moradores confirmados: <strong>{editDerived?.householdCount || 0}</strong> (usado no cálculo da renda per capita e pergunta 1 do PPI).
                  </p>
                  {(editing.household || []).map((m: Row, idx: number) => (
                    <div key={idx} className="filters" style={{ marginBottom: 8 }}>
                      <input
                        placeholder="Nome"
                        value={m.name || ''}
                        onChange={(e) => {
                          const next = editing.household.map((x: Row, i: number) => (i === idx ? { ...x, name: e.target.value } : x));
                          setField('household', next);
                        }}
                      />
                      <input
                        placeholder="Idade"
                        style={{ maxWidth: 80 }}
                        value={m.age ?? ''}
                        onChange={(e) => {
                          const next = editing.household.map((x: Row, i: number) => (i === idx ? { ...x, age: e.target.value } : x));
                          setField('household', next);
                        }}
                      />
                      <input
                        placeholder="Parentesco"
                        value={m.relationship || ''}
                        onChange={(e) => {
                          const next = editing.household.map((x: Row, i: number) => (i === idx ? { ...x, relationship: e.target.value } : x));
                          setField('household', next);
                        }}
                      />
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={!!m.isCaregiver}
                          onChange={(e) => {
                            const next = editing.household.map((x: Row, i: number) => (i === idx ? { ...x, isCaregiver: e.target.checked } : x));
                            setField('household', next);
                          }}
                        />
                        Cuidador
                      </label>
                      <button
                        type="button"
                        className="button"
                        onClick={() => setField('household', editing.household.filter((_: Row, i: number) => i !== idx))}
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="button"
                    onClick={() =>
                      setField('household', [
                        ...(editing.household || []),
                        { source: 'manual', name: '', birth: '', age: '', relationship: '', role: '', codeBr: '', isCaregiver: false },
                      ])
                    }
                  >
                    <Plus size={15} /> Adicionar morador
                  </button>
                </div>
              )}

              {formTab === 'school' && (
                <div className="form-grid">
                  <label className="field">
                    <span>Educação formal</span>
                    <input value={editing.formalEducation || ''} onChange={(e) => setField('formalEducation', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Ano / série escolar</span>
                    <input value={editing.grade || ''} onChange={(e) => setField('grade', e.target.value)} />
                  </label>
                  <label className="field wide">
                    <span>Nome da escola</span>
                    <input value={editing.schoolName || ''} onChange={(e) => setField('schoolName', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Turno escolar</span>
                    <input value={editing.schoolShift || ''} onChange={(e) => setField('schoolShift', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Desempenho acadêmico</span>
                    <input value={editing.performance || ''} onChange={(e) => setField('performance', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Afiliação religiosa da criança</span>
                    <input value={editing.childReligion || ''} onChange={(e) => setField('childReligion', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Afiliação religiosa da família</span>
                    <input value={editing.familyReligion || ''} onChange={(e) => setField('familyReligion', e.target.value)} />
                  </label>
                  <label className="field wide">
                    <span>Coisas de que gosta (separadas por |)</span>
                    <input
                      value={textFromList(editing.likesOlder?.length ? editing.likesOlder : editing.likesYoung)}
                      onChange={(e) => setField('likesOlder', listFromText(e.target.value))}
                    />
                  </label>
                  <label className="field wide">
                    <span>Atividades favoritas no projeto</span>
                    <input value={textFromList(editing.projectActivities)} onChange={(e) => setField('projectActivities', listFromText(e.target.value))} />
                  </label>
                  <label className="field wide">
                    <span>Matérias escolares favoritas</span>
                    <input value={textFromList(editing.favoriteSubjects)} onChange={(e) => setField('favoriteSubjects', listFromText(e.target.value))} />
                  </label>
                </div>
              )}

              {formTab === 'health' && (
                <div className="form-grid">
                  <label className="field">
                    <span>Peso (kg)</span>
                    <input value={editing.weight || ''} onChange={(e) => setField('weight', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Altura (cm)</span>
                    <input value={editing.height || ''} onChange={(e) => setField('height', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Tratamento médico regular</span>
                    <input value={editing.regularTreatment || ''} onChange={(e) => setField('regularTreatment', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Vacinação atualizada?</span>
                    <input value={editing.vaccinesUpToDate || ''} onChange={(e) => setField('vaccinesUpToDate', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Refeições por dia</span>
                    <input value={editing.mealsPerDay || ''} onChange={(e) => setField('mealsPerDay', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>O que costuma comer</span>
                    <input value={editing.usualFood || ''} onChange={(e) => setField('usualFood', e.target.value)} />
                  </label>
                  <label className="field wide">
                    <span>Doenças crônicas / necessidades especiais</span>
                    <input value={textFromList(editing.chronicIllnesses)} onChange={(e) => setField('chronicIllnesses', listFromText(e.target.value))} />
                  </label>
                  <label className="field wide">
                    <span>Comentários médicos</span>
                    <textarea rows={2} value={editing.medicalComments || ''} onChange={(e) => setField('medicalComments', e.target.value)} />
                  </label>
                </div>
              )}

              {formTab === 'ppi' && (
                <div>
                  <div className="notice" style={{ marginBottom: 12 }}>
                    <strong>Pontuação PPI calculada:</strong>{' '}
                    {editDerived?.ppiScore !== null ? `${editDerived?.ppiScore} pontos` : 'Incompleto (responda todas as 10 perguntas)'}
                  </div>
                  <div className="form-grid">
                    <label className="field">
                      <span>Data da entrevista PPI</span>
                      <input type="date" value={editing.ppiDate || ''} onChange={(e) => setField('ppiDate', e.target.value)} />
                    </label>
                    <label className="field">
                      <span>Entrevistador PPI</span>
                      <input value={editing.ppiInterviewer || ''} onChange={(e) => setField('ppiInterviewer', e.target.value)} />
                    </label>
                    {PPI_QUESTIONS.map((q) => (
                      <label className="field wide" key={q.num}>
                        <span>{q.label}</span>
                        <select
                          value={editDerived?.ppiAnswers?.[q.num] || ''}
                          onChange={(e) =>
                            setField('ppiAnswers', {
                              ...(editing.ppiAnswers || {}),
                              [q.num]: e.target.value,
                            })
                          }
                        >
                          <option value="">Não respondida</option>
                          {q.options.map((opt) => (
                            <option key={opt.code} value={opt.code}>
                              {opt.label} ({opt.points} pts)
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {formTab === 'terms' && (
                <div className="form-grid">
                  <label className="field">
                    <span>Benefício do governo — qual</span>
                    <input value={editing.governmentBenefitName || ''} onChange={(e) => setField('governmentBenefitName', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Valor mensal do benefício (R$)</span>
                    <input value={editing.governmentBenefitAmount || ''} onChange={(e) => setField('governmentBenefitAmount', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Renda mensal líquida do trabalho (R$)</span>
                    <input value={editing.householdNetIncome || ''} onChange={(e) => setField('householdNetIncome', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Aluguel / prestação (R$)</span>
                    <input value={editing.housingPayment || ''} onChange={(e) => setField('housingPayment', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>RG do responsável</span>
                    <input value={editing.guardianRg || ''} onChange={(e) => setField('guardianRg', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Órgão expedidor do RG</span>
                    <input value={editing.guardianRgIssuer || ''} onChange={(e) => setField('guardianRgIssuer', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Data dos termos</span>
                    <input type="date" value={editing.termsDate || ''} onChange={(e) => setField('termsDate', e.target.value)} />
                  </label>
                  <div className="field">
                    <span>Renda calculada</span>
                    <strong>
                      Total: R$ {(editDerived?.totalIncome || 0).toFixed(2)} · Per capita: R$ {(editDerived?.perCapita || 0).toFixed(2)}
                    </strong>
                  </div>
                  <label className="field wide">
                    <span>Observações da visita / critérios adicionais</span>
                    <textarea rows={3} value={editing.observations || ''} onChange={(e) => setField('observations', e.target.value)} />
                  </label>
                </div>
              )}

              {formTab === 'homecare' && (
                <div className="form-grid">
                  <label className="field">
                    <span>Preencher complemento de atendimento no lar?</span>
                    <select value={editing.homeCareApplicable || ''} onChange={(e) => setField('homeCareApplicable', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Escolaridade da responsável</span>
                    <input value={editing.caregiverEducation || ''} onChange={(e) => setField('caregiverEducation', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Situação de gravidez (Sobrevivência)</span>
                    <input value={editing.caregiverPregnant || ''} onChange={(e) => setField('caregiverPregnant', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Data prevista do parto</span>
                    <input type="date" value={editing.expectedDelivery || ''} onChange={(e) => setField('expectedDelivery', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Saúde da responsável</span>
                    <input value={editing.caregiverHealth || ''} onChange={(e) => setField('caregiverHealth', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Amamentação</span>
                    <input value={editing.caregiverBreastfeeding || ''} onChange={(e) => setField('caregiverBreastfeeding', e.target.value)} />
                  </label>
                </div>
              )}

              <div className="modal-actions">
                <button type="button" className="button" onClick={() => setEditing(null)}>
                  Cancelar
                </button>
                <button type="submit" disabled={busy} className="button primary">
                  <Save size={16} /> {busy ? 'Salvando…' : 'Salvar pré-cadastro BR'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
