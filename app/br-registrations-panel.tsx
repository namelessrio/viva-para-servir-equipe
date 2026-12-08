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
  Upload,
  Sparkles,
  Image as ImageIcon,
} from 'lucide-react';
import {
  DEFAULT_MINIMUM_WAGE,
  PPI_QUESTIONS,
  brToExcelRow,
  computeBrDerived,
  resolveHouseholdMembers,
} from '../server/br-registrations';
import { download, xlsx } from './spreadsheets';
import {
  downloadBrBeneficiaryFormPdf,
  downloadBrPpiPdf,
  downloadBrTermsPdf,
} from './br-documents';
import {
  applySlotExtractionToForm,
  applySmartImportToForm,
  extractDocumentForSlot,
  extractFromSpreadsheetFile,
  extractFromText,
  type DocSlot,
  type PersonRoleTarget,
  type SmartImportBundle,
  type StructuredDocExtraction,
} from './br-smart-import';

type Row = Record<string, any>;

type SlotStatus = {
  busy: boolean;
  progress: string;
  previewUrl: string;
  engine?: 'ai-vision' | 'local-ocr';
  documentType?: string;
  appliedFields: string[];
  rawText?: string;
  error?: string;
};

const TABS = [
  { id: 'import', label: 'Arrastar Documentos' },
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

const ROLE_OPTIONS: Array<{ id: PersonRoleTarget; label: string }> = [
  { id: 'beneficiary', label: 'Beneficiário (criança)' },
  { id: 'mother_guardian', label: 'Mãe (e responsável principal)' },
  { id: 'mother', label: 'Mãe (somente mãe)' },
  { id: 'guardian', label: 'Responsável principal (outro)' },
  { id: 'father', label: 'Pai' },
  { id: 'household', label: 'Outro morador da residência' },
  { id: 'ignore', label: 'Ignorar este bloco' },
];

function fmtDate(v?: string) {
  if (!v) return 'Não informada';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
}

function fmtMoney(n: number) {
  return `R$ ${Number(n || 0).toFixed(2).replace('.', ',')}`;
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

  // Smart import states inside modal
  const [pasteText, setPasteText] = useState('');
  const [importBundle, setImportBundle] = useState<SmartImportBundle | null>(null);
  const [importFeedback, setImportFeedback] = useState('');
  const [dragOverSlot, setDragOverSlot] = useState<DocSlot | null>(null);
  const [slotStates, setSlotStates] = useState<Partial<Record<DocSlot, SlotStatus>>>({});

  function resetImportState() {
    setPasteText('');
    setImportBundle(null);
    setImportFeedback('');
    setDragOverSlot(null);
    setSlotStates({});
  }

  function makeNewDraft() {
    return {
      ...br.defaults,
      minimumWage: String(DEFAULT_MINIMUM_WAGE),
      unborn: false,
      codeBr: br.nextCodeBr,
      status: 'pré-cadastro',
      household: [
        { source: 'child', name: '', birth: '', age: '', relationship: 'Criança inscrita', role: '', codeBr: br.nextCodeBr, isCaregiver: false },
        { source: 'guardian', name: '', birth: '', age: '', relationship: 'Mãe', role: 'Responsável principal', codeBr: '', isCaregiver: true },
      ],
      ppiAnswers: {},
    };
  }

  useEffect(() => {
    if (autoOpenNew && br) {
      resetImportState();
      setFormTab('import');
      setEditing(makeNewDraft());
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
    resetImportState();
    setFormTab('import');
    setEditing(makeNewDraft());
  }

  function openEdit(r: Row) {
    resetImportState();
    setFormTab('id');
    setEditing({
      ...br.defaults,
      minimumWage: r.minimumWage || String(DEFAULT_MINIMUM_WAGE),
      ...r,
      household: resolveHouseholdMembers(r, state.today),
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

  function mergeBundles(existing: SmartImportBundle | null, incoming: SmartImportBundle): SmartImportBundle {
    if (!existing) return incoming;
    return {
      rawText: [existing.rawText, incoming.rawText].filter(Boolean).join('\n\n'),
      people: [...existing.people, ...incoming.people],
      address: {
        street: incoming.address.street || existing.address.street,
        addressNumber: incoming.address.addressNumber || existing.address.addressNumber,
        city: incoming.address.city || existing.address.city,
        state: incoming.address.state || existing.address.state,
        zip: incoming.address.zip || existing.address.zip,
        apply: incoming.address.apply || existing.address.apply,
      },
      extras: {
        schoolName: incoming.extras.schoolName || existing.extras.schoolName,
        grade: incoming.extras.grade || existing.extras.grade,
        weight: incoming.extras.weight || existing.extras.weight,
        height: incoming.extras.height || existing.extras.height,
        governmentBenefitName: incoming.extras.governmentBenefitName || existing.extras.governmentBenefitName,
        governmentBenefitAmount: incoming.extras.governmentBenefitAmount || existing.extras.governmentBenefitAmount,
        householdNetIncome: incoming.extras.householdNetIncome || existing.extras.householdNetIncome,
        housingPayment: incoming.extras.housingPayment || existing.extras.housingPayment,
        notes: [existing.extras.notes, incoming.extras.notes].filter(Boolean).join('\n'),
      },
    };
  }

  async function handleSlotFiles(slot: DocSlot, files: FileList | File[] | null) {
    if (!files || !files.length || !editing) return;
    const list = Array.from(files);
    setImportFeedback('');
    let currentEditing = editing;
    const allApplied: string[] = [];
    let lastPreview = slotStates[slot]?.previewUrl || '';
    let lastEngine: 'ai-vision' | 'local-ocr' | undefined = slotStates[slot]?.engine;
    let lastDocType = slotStates[slot]?.documentType || '';
    let lastRaw = slotStates[slot]?.rawText || '';

    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      setSlotStates((prev) => ({
        ...prev,
        [slot]: {
          busy: true,
          progress: `Arquivo ${i + 1}/${list.length}: preparando ${f.name}…`,
          previewUrl: lastPreview,
          engine: lastEngine,
          documentType: lastDocType,
          appliedFields: prev[slot]?.appliedFields || [],
          rawText: lastRaw,
        },
      }));
      try {
        const res: StructuredDocExtraction = await extractDocumentForSlot(f, slot, (msg) => {
          setSlotStates((prev) => ({
            ...prev,
            [slot]: {
              ...(prev[slot] || { busy: true, previewUrl: lastPreview, appliedFields: [] }),
              busy: true,
              progress: list.length > 1 ? `(${i + 1}/${list.length}) ${msg}` : msg,
            },
          }));
        });
        lastPreview = res.previewUrl || lastPreview;
        lastEngine = res.engine;
        lastDocType = res.documentType || lastDocType;
        lastRaw = [lastRaw, res.rawText].filter(Boolean).join('\n---\n');

        const applied = applySlotExtractionToForm(currentEditing, slot, res, {
          guardianIsMother: String(currentEditing.guardianIsMother || 'Sim').toLowerCase() !== 'não',
        });
        currentEditing = applied.next;
        allApplied.push(...applied.appliedFields);
        setEditing(currentEditing);

        setSlotStates((prev) => ({
          ...prev,
          [slot]: {
            busy: false,
            progress: '',
            previewUrl: lastPreview,
            engine: lastEngine,
            documentType: lastDocType,
            appliedFields: [...new Set([...(prev[slot]?.appliedFields || []), ...applied.appliedFields])],
            rawText: lastRaw,
          },
        }));
      } catch (e: any) {
        setSlotStates((prev) => ({
          ...prev,
          [slot]: {
            ...(prev[slot] || { previewUrl: lastPreview, appliedFields: [] }),
            busy: false,
            progress: '',
            error: e?.message || 'Não foi possível ler este arquivo.',
          },
        }));
      }
    }

    const uniqueApplied = [...new Set(allApplied)];
    if (uniqueApplied.length) {
      setImportFeedback(`Campos preenchidos automaticamente: ${uniqueApplied.join(', ')}.`);
    } else {
      setImportFeedback('Imagem lida, mas nenhum campo legível foi identificado automaticamente. Confira o texto lido ou tente uma foto mais nítida.');
    }
  }

  async function handleImportExcel(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    setImportFeedback('');
    try {
      const parsed = await extractFromSpreadsheetFile(f);
      setImportBundle((prev) => mergeBundles(prev, parsed));
    } catch (e: any) {
      setImportFeedback(`Erro ao ler planilha: ${e?.message || 'arquivo inválido'}`);
    }
  }

  function handleAnalyzeText() {
    if (!pasteText.trim()) return;
    const parsed = extractFromText(pasteText, 'Texto colado');
    setImportBundle((prev) => mergeBundles(prev, parsed));
    setPasteText('');
  }

  function distributeBundle() {
    if (!editing || !importBundle) return;
    const { next, appliedFields, missingCore } = applySmartImportToForm(editing, importBundle);
    setEditing(next);
    setImportFeedback(
      `Preenchidos automaticamente: ${appliedFields.length ? appliedFields.join(', ') : 'nenhum campo novo'}.` +
        (missingCore.length ? ` Ainda falta conferir/preencher: ${missingCore.join(', ')}.` : ' Principais campos preenchidos!')
    );
    setFormTab('id');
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
          <small>Salário mínimo PPI: R$ 1.621,00</small>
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
              Edite qualquer inscrição a qualquer momento, importe imagens/texto/Excel para preenchimento guiado e baixe os 3 documentos oficiais (Formulário 6p, PPI 3p e Termos 4p) ou Excel completo.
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
              placeholder="Buscar por código BR, beneficiário, mãe, responsável ou entrevistador"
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
                <th>Beneficiário / Modalidade</th>
                <th>Responsável / Mãe</th>
                <th>PPI · Renda (SM R$ 1.621)</th>
                <th>Situação</th>
                <th>Editar, Downloads (6p / 3p / 4p) e Ativação</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const d = computeBrDerived(r, state.today);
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
                      <strong>{r.name || (d.unborn ? 'Gestante (criança ainda não nascida)' : 'Sem nome preenchido')}</strong>
                      <small>
                        {d.unborn ? 'Ainda não nasceu' : d.childAge !== null ? `${d.childAge} anos` : 'Idade não informada'} ·{' '}
                        {isHomeCare ? 'Atendimento no lar' : 'Atendimento no Projeto (BR)'}
                      </small>
                      <small>Preenchido por: {r.completedBy || '—'}</small>
                    </td>
                    <td>
                      <strong>{r.guardianName || r.motherName || '—'}</strong>
                      <small>{r.guardianPhone || r.motherPhone || 'Telefone não informado'}</small>
                    </td>
                    <td>
                      <strong>PPI: {d.ppiScore !== null ? `${d.ppiScore} pts` : 'Incompleto'}</strong>
                      <small>
                        {d.householdCount} moradores ({d.unborn ? 'sem nascituro' : 'c/ beneficiário'})
                      </small>
                      <small>
                        {fmtMoney(d.perCapita)}/pessoa · {d.minWagePercent}% do SM
                      </small>
                    </td>
                    <td>
                      <span className={'badge ' + badge.color}>{badge.label}</span>
                      {r.isTest && <span className="badge gray">Teste</span>}
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <button className="button" onClick={() => openEdit(r)}>
                          Editar formulário
                        </button>
                        <button className="button" onClick={() => downloadBrBeneficiaryFormPdf(r, state.today)}>
                          <Download size={14} /> Formulário (6p)
                        </button>
                        <button className="button" onClick={() => downloadBrPpiPdf(r, state.today)}>
                          <Download size={14} /> PPI (3p)
                        </button>
                        <button className="button" onClick={() => downloadBrTermsPdf(r, classes, state.today)}>
                          <Download size={14} /> Termos (4p)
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
          <section role="dialog" aria-modal="true" className="dialog" style={{ maxWidth: 920 }} onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <small>INSCRIÇÃO BR · {editing.codeBr || br.nextCodeBr}</small>
                <h2>{editing.id ? editing.name || 'Editar formulário BR' : 'Nova inscrição BR (pré-cadastro)'}</h2>
              </div>
              <button className="icon-btn" aria-label="Fechar" onClick={() => setEditing(null)}>
                <X size={22} />
              </button>
            </header>

            {editing.id && (
              <div className="document-actions" style={{ marginTop: 0, marginBottom: 14 }}>
                <button type="button" className="button" onClick={() => downloadBrBeneficiaryFormPdf(editing, state.today)}>
                  <Download size={15} /> Formulário do Beneficiário (6p)
                </button>
                <button type="button" className="button" onClick={() => downloadBrPpiPdf(editing, state.today)}>
                  <Download size={15} /> PPI Preenchido (3p)
                </button>
                <button type="button" className="button" onClick={() => downloadBrTermsPdf(editing, classes, state.today)}>
                  <Download size={15} /> Termos de Cessão e Consentimento (4p)
                </button>
                <button type="button" className="button" onClick={() => exportExcel([editing], `Inscricao-${editing.codeBr || editing.id.slice(0, 8)}.xlsx`)}>
                  <Download size={15} /> Excel
                </button>
              </div>
            )}

            <div className="tabs" style={{ flexWrap: 'wrap' }}>
              {TABS.map((t) => (
                <button key={t.id} type="button" className={formTab === t.id ? 'active' : ''} onClick={() => setFormTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>

            {importFeedback && <p className="notice">{importFeedback}</p>}

            <form onSubmit={saveEditing}>
              {formTab === 'import' && (
                <div>
                  <p className="notice" style={{ marginBottom: 14 }}>
                    <Sparkles size={18} /> <strong>Arraste e solte</strong> (ou toque para enviar pelo celular) cada documento na caixa certa abaixo — aceita <strong>foto (JPG/PNG) ou PDF</strong>. Os dados já preenchem automaticamente o formulário (você pode enviar frente e verso na mesma caixa).
                  </p>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                      gap: 12,
                      marginBottom: 16,
                    }}
                  >
                    {(
                      [
                        {
                          slot: 'beneficiary' as DocSlot,
                          title: '1. Documento da Criança (Beneficiário)',
                          hint: 'Certidão de Nascimento, RG/CIN ou Cartão SUS',
                          fills: 'Nome, nascimento, gênero, SUS e filiação',
                          summary: [editing.name, editing.birth ? fmtDate(editing.birth) : '', editing.sus ? `SUS ${editing.sus}` : '']
                            .filter(Boolean)
                            .join(' · '),
                        },
                        {
                          slot: 'mother_guardian' as DocSlot,
                          title: '2. Documento da Mãe / Responsável',
                          hint: 'RG, CNH ou CPF (pode enviar frente e verso)',
                          fills: 'Nome da mãe/responsável, nascimento, CPF, RG e órgão',
                          summary: [
                            editing.guardianIsMother === 'Não' ? editing.guardianName : editing.motherName,
                            editing.guardianIsMother === 'Não' ? editing.guardianCpf : editing.motherCpf,
                            editing.guardianRg ? `RG ${editing.guardianRg}${editing.guardianRgIssuer ? ' ' + editing.guardianRgIssuer : ''}` : '',
                          ]
                            .filter(Boolean)
                            .join(' · '),
                        },
                        {
                          slot: 'residence' as DocSlot,
                          title: '3. Comprovante de Residência',
                          hint: 'Conta de luz (Equatorial), água (Casal) ou internet',
                          fills: 'Rua/sítio/bairro, número, cidade, estado e CEP',
                          summary: [editing.street, editing.addressNumber ? `nº ${editing.addressNumber}` : '', editing.city, editing.zip]
                            .filter(Boolean)
                            .join(', '),
                        },
                      ]
                    ).map((card) => {
                      const st = slotStates[card.slot];
                      const isOver = dragOverSlot === card.slot;
                      return (
                        <div
                          key={card.slot}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragOverSlot !== card.slot) setDragOverSlot(card.slot);
                          }}
                          onDragEnter={(e) => {
                            e.preventDefault();
                            setDragOverSlot(card.slot);
                          }}
                          onDragLeave={(e) => {
                            e.preventDefault();
                            if (dragOverSlot === card.slot) setDragOverSlot(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDragOverSlot(null);
                            if (e.dataTransfer.files?.length) {
                              handleSlotFiles(card.slot, e.dataTransfer.files);
                            }
                          }}
                          style={{
                            border: isOver ? '2px solid var(--accent)' : '2px dashed var(--line)',
                            borderRadius: 12,
                            padding: 14,
                            background: isOver ? 'var(--tint)' : 'var(--panel)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            transition: 'border-color 0.15s, background 0.15s',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                            <strong style={{ fontSize: 14 }}>{card.title}</strong>
                            {st?.engine && (
                              <span className={'badge ' + (st.engine === 'ai-vision' ? 'green' : 'amber')}>
                                {st.engine === 'ai-vision' ? 'IA Visão' : 'OCR local'}
                              </span>
                            )}
                          </div>
                          <small className="muted">{card.hint}</small>

                          {card.slot === 'mother_guardian' && (
                            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                              <input
                                type="checkbox"
                                checked={String(editing.guardianIsMother || 'Sim').toLowerCase() !== 'não'}
                                onChange={(e) => setField('guardianIsMother', e.target.checked ? 'Sim' : 'Não')}
                              />
                              <span>A mãe é a responsável principal</span>
                            </label>
                          )}

                          {st?.previewUrl && (
                            <img
                              src={st.previewUrl}
                              alt={card.title}
                              style={{
                                width: '100%',
                                maxHeight: 110,
                                objectFit: 'cover',
                                borderRadius: 8,
                                border: '1px solid var(--line)',
                              }}
                            />
                          )}

                          <label
                            className={'button ' + (st?.appliedFields?.length ? '' : 'primary')}
                            style={{ cursor: 'pointer', justifyContent: 'center', textAlign: 'center' }}
                          >
                            <ImageIcon size={15} />{' '}
                            {st?.busy ? 'Lendo…' : st?.previewUrl ? 'Arrastar / enviar outro arquivo' : 'Arrastar ou escolher foto / PDF'}
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              multiple
                              className="file-input"
                              disabled={!!st?.busy}
                              onChange={(e) => {
                                handleSlotFiles(card.slot, e.target.files);
                                e.target.value = '';
                              }}
                            />
                          </label>

                          {st?.busy && <small style={{ color: 'var(--accent)', fontWeight: 600 }}>{st.progress}</small>}
                          {st?.error && <small style={{ color: 'var(--danger, #c62828)' }}>{st.error}</small>}

                          {st?.appliedFields?.length ? (
                            <small style={{ color: 'var(--ok, #1b7f4b)', fontWeight: 600 }}>
                              ✓ Preenchido: {st.appliedFields.join(', ')}
                            </small>
                          ) : (
                            <small className="muted">Preenche: {card.fills}</small>
                          )}

                          {card.summary && (
                            <div
                              style={{
                                fontSize: 12,
                                padding: '6px 8px',
                                borderRadius: 8,
                                background: 'var(--tint)',
                                wordBreak: 'break-word',
                              }}
                            >
                              <strong>Atual:</strong> {card.summary}
                            </div>
                          )}

                          {st?.rawText && (
                            <details style={{ fontSize: 11.5 }}>
                              <summary style={{ cursor: 'pointer', color: 'var(--muted)' }}>Ver texto lido</summary>
                              <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 90, overflow: 'auto', margin: '4px 0 0', fontSize: 11 }}>
                                {st.rawText}
                              </pre>
                            </details>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Optional secondary slots: Pai + Outros Moradores */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                      gap: 10,
                      marginBottom: 16,
                    }}
                  >
                    {(
                      [
                        {
                          slot: 'father' as DocSlot,
                          title: 'Documento do Pai (opcional)',
                          summary: [editing.fatherName, editing.fatherBirth ? fmtDate(editing.fatherBirth) : '', editing.fatherPhone]
                            .filter(Boolean)
                            .join(' · '),
                        },
                        {
                          slot: 'household' as DocSlot,
                          title: 'Documento de Outro Morador (irmão, avó…)',
                          summary: `${editDerived?.householdCount || 0} morador(es) na casa`,
                        },
                      ]
                    ).map((extra) => {
                      const st = slotStates[extra.slot];
                      const isOver = dragOverSlot === extra.slot;
                      return (
                        <div
                          key={extra.slot}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragOverSlot !== extra.slot) setDragOverSlot(extra.slot);
                          }}
                          onDragLeave={(e) => {
                            e.preventDefault();
                            if (dragOverSlot === extra.slot) setDragOverSlot(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDragOverSlot(null);
                            if (e.dataTransfer.files?.length) handleSlotFiles(extra.slot, e.dataTransfer.files);
                          }}
                          style={{
                            border: isOver ? '2px solid var(--accent)' : '1px dashed var(--line)',
                            borderRadius: 10,
                            padding: 10,
                            background: isOver ? 'var(--tint)' : 'var(--panel)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <strong style={{ fontSize: 13 }}>{extra.title}</strong>
                            <label className="button" style={{ cursor: 'pointer', padding: '5px 10px', fontSize: 12.5 }}>
                              <Upload size={13} /> {st?.busy ? 'Lendo…' : 'Arrastar / Enviar'}
                              <input
                                type="file"
                                accept="image/*,application/pdf"
                                multiple
                                className="file-input"
                                disabled={!!st?.busy}
                                onChange={(e) => {
                                  handleSlotFiles(extra.slot, e.target.files);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </div>
                          {st?.busy && <small style={{ color: 'var(--accent)' }}>{st.progress}</small>}
                          {st?.error && <small style={{ color: 'var(--danger, #c62828)' }}>{st.error}</small>}
                          {extra.summary && <small className="muted">{extra.summary}</small>}
                        </div>
                      );
                    })}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                    <button type="button" className="button primary" onClick={() => setFormTab('id')}>
                      <CheckCircle2 size={16} /> Conferir e completar formulário →
                    </button>
                    <label className="button" style={{ cursor: 'pointer' }}>
                      <Upload size={15} /> Importar Excel / CSV
                      <input
                        type="file"
                        accept=".xlsx,.csv"
                        className="file-input"
                        onChange={(e) => {
                          handleImportExcel(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {(Object.keys(slotStates).length > 0 || importBundle) && (
                      <button type="button" className="button" onClick={resetImportState}>
                        Limpar miniaturas
                      </button>
                    )}
                  </div>

                  <details style={{ marginBottom: 14 }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 13.5 }}>
                      Ou colar texto do WhatsApp / ficha digitada
                    </summary>
                    <div className="form-grid" style={{ marginTop: 10, marginBottom: 10 }}>
                      <label className="field wide">
                        <span>Cole os dados aqui e clique em Analisar</span>
                        <textarea
                          rows={4}
                          value={pasteText}
                          onChange={(e) => setPasteText(e.target.value)}
                          placeholder={'Ex.:\nCriança: Maria Clara da Silva, 12/05/2021, SUS 708001234567890\nMãe: Ana Paula da Silva, CPF 123.456.789-00, RG 1234567 SSP/AL, (82) 98123-4567\nEndereço: Rua Nova, nº 45, Canapi, AL, 57530-000'}
                        />
                      </label>
                    </div>
                    <button type="button" className="button" disabled={!pasteText.trim()} onClick={handleAnalyzeText}>
                      <Sparkles size={15} /> Analisar texto colado
                    </button>
                  </details>

                  {importBundle && (
                    <div className="card" style={{ marginBottom: 16 }}>
                      <div className="section-head">
                        <div>
                          <h3>Quem é cada pessoa encontrada?</h3>
                          <p>Indique o papel de cada bloco abaixo (a mãe geralmente já vem sugerida como responsável principal).</p>
                        </div>
                        <button type="button" className="button primary" onClick={distributeBundle}>
                          <CheckCircle2 size={16} /> Distribuir no formulário
                        </button>
                      </div>

                      {importBundle.people.length === 0 && (
                        <p className="muted">Nenhuma pessoa estruturada foi detectada automaticamente neste trecho — você pode conferir o endereço abaixo ou preencher manualmente nas abas.</p>
                      )}

                      {importBundle.people.map((person, idx) => (
                        <div key={person.id} className="request-card" style={{ flexWrap: 'wrap', gap: 10, padding: '12px 0' }}>
                          <div style={{ flex: 1, minWidth: 230 }}>
                            <small>{person.sourceLabel}</small>
                            <div>
                              <strong>{person.name || '(Sem nome identificado)'}</strong>
                            </div>
                            <small>
                              {[
                                person.birth ? `Nasc: ${fmtDate(person.birth)}` : '',
                                person.cpf ? `CPF: ${person.cpf}` : '',
                                person.rg ? `RG: ${person.rg}${person.rgIssuer ? ' ' + person.rgIssuer : ''}` : '',
                                person.phone ? `Tel: ${person.phone}` : '',
                                person.sus ? `SUS: ${person.sus}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ') || 'Apenas nome detectado'}
                            </small>
                          </div>
                          <div style={{ minWidth: 230 }}>
                            <select
                              aria-label={`Quem é ${person.name || idx + 1}?`}
                              value={person.role}
                              onChange={(e) => {
                                const nextRole = e.target.value as PersonRoleTarget;
                                setImportBundle((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        people: prev.people.map((x, i) => (i === idx ? { ...x, role: nextRole } : x)),
                                      }
                                    : prev
                                );
                              }}
                            >
                              {ROLE_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      ))}

                      {(importBundle.address.street || importBundle.address.zip || importBundle.address.city) && (
                        <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                            <input
                              type="checkbox"
                              checked={importBundle.address.apply}
                              onChange={(e) =>
                                setImportBundle((prev) =>
                                  prev ? { ...prev, address: { ...prev.address, apply: e.target.checked } } : prev
                                )
                              }
                            />
                            <span>
                              <strong>Endereço detectado:</strong>{' '}
                              {[importBundle.address.street, importBundle.address.city, importBundle.address.state, importBundle.address.zip]
                                .filter(Boolean)
                                .join(', ')}
                            </span>
                          </label>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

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
                    <span>Nome completo do beneficiário (participante)</span>
                    <input
                      value={editing.name || ''}
                      onChange={(e) => setField('name', e.target.value)}
                      required={!editing.unborn}
                      placeholder={editing.unborn ? 'Opcional enquanto criança ainda não nasceu' : 'Nome completo da criança'}
                    />
                  </label>
                  <label className="field wide" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      style={{ width: 'auto', minHeight: 0 }}
                      checked={!!editing.unborn}
                      onChange={(e) => setField('unborn', e.target.checked)}
                    />
                    <span>Criança ainda não nasceu (gestante / Sobrevivência — não entra na contagem de moradores)</span>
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
                  <p className="notice" style={{ marginBottom: 12 }}>
                    <strong>Moradores considerados no cálculo do PPI e renda per capita: {editDerived?.householdCount || 0}</strong>{' '}
                    {editDerived?.unborn
                      ? '(criança ainda não nasceu — não conta nos moradores).'
                      : editDerived?.childAutoAdded
                        ? '(beneficiário já nascido incluído automaticamente na contagem!).'
                        : '(beneficiário já nascido incluído na lista abaixo).'}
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
                    <span>Afiliação religiosa do beneficiário</span>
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
                  <div className="notice" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6, marginBottom: 14 }}>
                    <div>
                      <strong>Pontuação PPI:</strong>{' '}
                      {editDerived?.ppiScore !== null ? `${editDerived?.ppiScore} pontos` : 'Incompleto (responda todas as 10 perguntas)'}
                    </div>
                    <div>
                      <strong>Cálculo de renda (SM = {fmtMoney(editDerived?.minimumWage || DEFAULT_MINIMUM_WAGE)}):</strong>{' '}
                      ({fmtMoney(editDerived?.benefit || 0)} benefício + {fmtMoney(editDerived?.netIncome || 0)} renda − {fmtMoney(editDerived?.housing || 0)} aluguel) ={' '}
                      <strong>{fmtMoney(editDerived?.totalIncome || 0)}</strong> ÷ <strong>{editDerived?.householdCount || 0} moradores</strong> ={' '}
                      <strong>{fmtMoney(editDerived?.perCapita || 0)}/pessoa</strong> ({editDerived?.minWagePercent || 0}% do SM · {editDerived?.incomeBand})
                    </div>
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
                    <span>Salário mínimo no Brasil (R$)</span>
                    <input value={editing.minimumWage || String(DEFAULT_MINIMUM_WAGE)} onChange={(e) => setField('minimumWage', e.target.value)} />
                  </label>
                  <div className="field">
                    <span>Cálculo per capita ({editDerived?.householdCount || 0} moradores)</span>
                    <strong>
                      {fmtMoney(editDerived?.totalIncome || 0)} total · {fmtMoney(editDerived?.perCapita || 0)}/pessoa ({editDerived?.minWagePercent || 0}% do SM)
                    </strong>
                    <small>{editDerived?.incomeBand}</small>
                  </div>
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
                  <Save size={16} /> {busy ? 'Salvando…' : 'Salvar inscrição BR'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
