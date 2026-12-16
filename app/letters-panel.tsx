'use client';
import { useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Download,
  FileText,
  FileUp,
  Mail,
  MailPlus,
  MessageCircle,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import ParticipantAvatar from './participant-avatar';
import CompassionPendingIcons from './compassion-pending-icons';
import { letterStage } from '../server/policy';
import { planVpsLetterRenumbering } from '../server/vps-letters';
import { teacherColor } from '../server/schedule-view';
import { formatAttendanceShiftsBlock, getNextAttendanceShifts } from '../server/attendance-shifts';
import { download, xlsx } from './spreadsheets';
import { findLetterPdf } from './letter-pdf-batch';

type Row = Record<string, any>;
export type LetterStage = 'pendente' | 'entrega_conferir' | 'conferida' | 'enviada';

export function stageDisplayLabel(st: LetterStage, program = 'BR', forTeacher = false): string {
  if (forTeacher) {
    if (st === 'conferida' || st === 'enviada') return 'Concluída';
    if (st === 'entrega_conferir') return 'Entregue';
    return 'Pendente';
  }
  if (st === 'enviada') return program === 'VPS' ? 'Enviada' : 'Enviada à Compassion';
  if (st === 'conferida') return 'Conferida';
  if (st === 'entrega_conferir') return 'Entrega a conferir';
  return 'Pendente';
}

function fmtDate(v?: string) {
  if (!v) return 'Sem prazo';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
}

function waDigits(rawPhone: string): string {
  const first = String(rawPhone || '').split(/[\/;,|]/)[0] || '';
  let d = first.replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('0')) d = d.slice(1);
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d.length >= 12 ? d : '';
}

export interface BatchPdfSummary {
  total: number;
  linked: number;
  created: number;
  unmatched: Array<{ fileName: string; reason: string }>;
}

export default function LettersPanel({
  state,
  profile,
  busy,
  canConfer,
  teacher,
  letterProgram,
  setLetterProgram,
  statusFilter,
  setStatusFilter,
  group,
  setGroup,
  search,
  setSearch,
  onOpenPerson,
  onOpenLetter,
  onOpenLetterPdf,
  onNewVpsLetter,
  onEditSendVpsLetter,
  onDeleteVpsLetters,
  onImport,
  onBatchImportPdfs,
  onChangeStage,
  onBulkApply,
  onToast,
}: {
  state: Row;
  profile: string;
  busy: boolean;
  canConfer: boolean;
  teacher: boolean;
  letterProgram: string;
  setLetterProgram: (v: string) => void;
  statusFilter: string;
  setStatusFilter: (v: string) => void;
  group: string;
  setGroup: (v: string) => void;
  search: string;
  setSearch: (v: string) => void;
  onOpenPerson: (p: Row) => void;
  onOpenLetter: (l: Row) => void;
  onOpenLetterPdf: (l: Row, attachedFile: Row | null) => Promise<void>;
  onNewVpsLetter?: () => void;
  onEditSendVpsLetter?: (l: Row) => void;
  onDeleteVpsLetters?: (ids: string[]) => Promise<void>;
  onImport: () => void;
  onBatchImportPdfs: (files: File[], onProgress: (done: number, total: number) => void) => Promise<BatchPdfSummary>;
  onChangeStage: (l: Row, next: LetterStage) => Promise<void>;
  onBulkApply: (ids: string[], next: LetterStage) => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [teacherFilter, setTeacherFilter] = useState('');
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkQuery, setBulkQuery] = useState('');
  const [bulkTarget, setBulkTarget] = useState<LetterStage>('conferida');
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [batchSummary, setBatchSummary] = useState<BatchPdfSummary | null>(null);
  const [deleteVpsIds, setDeleteVpsIds] = useState<string[] | null>(null);

  const people: Row[] = state.people || [];
  const classes: Row[] = state.classes || [];
  const files: Row[] = state.files || [];

  const peopleById = useMemo(() => new Map<string, Row>(people.map((p) => [p.id, p])), [people]);
  const classById = useMemo(() => new Map<string, Row>(classes.map((c) => [c.id, c])), [classes]);

  const activeLetters = useMemo(
    () =>
      (state.letters || []).filter((l: Row) => {
        const p = peopleById.get(l.personId);
        return p && p.status !== 'inativo';
      }),
    [state.letters, peopleById]
  );

  function personOf(l: Row): Row {
    return peopleById.get(l.personId) || { id: l.personId, name: 'Cadastro arquivado', classIds: [] };
  }

  function teacherOf(p: Row): string {
    const pClasses = (p.classIds || []).map((cid: string) => classById.get(cid)).filter(Boolean) as Row[];
    const reg = pClasses.find((c) => c.type === 'regular' || c.type === 'lar') || pClasses[0];
    return reg?.teacher || 'Sem professora';
  }

  const modalityLetters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeLetters.filter((l: Row) => {
      const p = personOf(l);
      const isBrGroup =
        l.program === 'BR' ||
        l.program === 'Sobrevivência' ||
        (!l.program && (p.programs?.includes('BR') || p.programs?.includes('Sobrevivência')));
      const matchesMod = !letterProgram || (letterProgram === 'BR' ? isBrGroup : l.program === 'VPS');
      if (!matchesMod) return false;
      if (group && !(p.classIds || []).includes(group)) return false;
      if (q) {
        const hay = `${l.letterCode || ''} ${p.name || ''} ${p.codeBr || ''} ${p.codeVps || ''} ${teacherOf(p)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeLetters, letterProgram, group, search, peopleById, classById]);

  // Teacher progress chart (shown for reviewers: Daniel, Doje, Valéria, Bia)
  const teacherStats = useMemo(() => {
    const map = new Map<
      string,
      { name: string; color: string; pendente: number; entrega_conferir: number; conferida: number; enviada: number; total: number }
    >();
    for (const l of modalityLetters) {
      const p = personOf(l);
      const tName = teacherOf(p);
      const st = letterStage(l.status);
      const cur = map.get(tName) || {
        name: tName,
        color: teacherColor(tName),
        pendente: 0,
        entrega_conferir: 0,
        conferida: 0,
        enviada: 0,
        total: 0,
      };
      cur[st]++;
      cur.total++;
      map.set(tName, cur);
    }
    return [...map.values()].sort(
      (a, b) => b.pendente + b.entrega_conferir - (a.pendente + a.entrega_conferir) || b.total - a.total
    );
  }, [modalityLetters]);

  const teacherScoped = useMemo(
    () => (teacherFilter ? modalityLetters.filter((l: Row) => teacherOf(personOf(l)) === teacherFilter) : modalityLetters),
    [modalityLetters, teacherFilter]
  );

  const stageCounts = useMemo(() => {
    const c = { pendente: 0, entrega_conferir: 0, conferida: 0, enviada: 0, concluida: 0, total: teacherScoped.length };
    for (const l of teacherScoped) {
      const st = letterStage(l.status);
      c[st]++;
      if (st === 'conferida' || st === 'enviada') c.concluida++;
    }
    return c;
  }, [teacherScoped]);

  const filteredLetters = useMemo(() => {
    if (!statusFilter) return teacherScoped;
    if (statusFilter === 'abertas') {
      return teacherScoped.filter((l: Row) => ['pendente', 'entrega_conferir'].includes(letterStage(l.status)));
    }
    if (statusFilter === 'concluida') {
      return teacherScoped.filter((l: Row) => ['conferida', 'enviada'].includes(letterStage(l.status)));
    }
    return teacherScoped.filter((l: Row) => letterStage(l.status) === statusFilter);
  }, [teacherScoped, statusFilter]);

  function openLetterWhatsApp(_l: Row, p: Row) {
    const rawSender = teacher
      ? state.actor?.name || 'Professora'
      : teacherOf(p) !== 'Sem professora'
        ? teacherOf(p)
        : state.actor?.name || 'Equipe';
    const senderFirst = String(rawSender).trim().split(/\s+/)[0] || 'Equipe';
    const guardian = String(p.guardian || p.mother || p.father || 'responsável').trim().split(/\s+/)[0];
    const isFemale = String(p.sex || '').trim().toLowerCase().startsWith('f');
    const pronoun = isFemale ? 'ela' : 'ele';
    const shiftsBlock = formatAttendanceShiftsBlock(getNextAttendanceShifts(new Date(), state.noProject || []));
    const msg =
      `Olá, ${guardian}!\n` +
      `Aqui é ${senderFirst}, do *Projeto Viva para Servir*.\n\n` +
      `Estou entrando em contato para avisar que *${p.name}* possui uma *carta pendente* no projeto.\n` +
      `Para que ${pronoun} receba o *Presente de Natal* no dia da entrega, a carta precisa estar atualizada.\n\n` +
      `Pedimos que venha ao projeto com a criança para colocarmos a carta em dia e garantir a entrega do presente!` +
      shiftsBlock;
    const digits = waDigits(p.phone || '');
    if (digits) {
      window.open(`https://wa.me/${digits}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
    } else {
      navigator.clipboard?.writeText(msg).catch(() => {});
      onToast('Telefone não cadastrado — mensagem copiada para a área de transferência.');
    }
  }

  function selectByTokens() {
    const tokens = bulkQuery
      .split(/[\s,;\n]+/)
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);
    if (!tokens.length) return;
    const matched = filteredLetters
      .filter((l: Row) => {
        const p = personOf(l);
        const hay = `${l.letterCode || ''} ${p.codeBr || ''} ${p.codeVps || ''} ${p.name || ''}`.toLowerCase();
        return tokens.some((t) => hay.includes(t));
      })
      .map((l: Row) => l.id);
    setSelectedIds((prev) => [...new Set([...prev, ...matched])]);
    onToast(matched.length ? `${matched.length} carta(s) selecionada(s).` : 'Nenhuma carta encontrada com esses códigos/nomes.');
  }

  async function handleBatchPdfs(fileList: FileList | null) {
    const list = Array.from(fileList || []).filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!list.length) {
      onToast('Selecione um ou mais arquivos PDF de cartas.');
      return;
    }
    setBatchSummary(null);
    setBatchProgress({ done: 0, total: list.length });
    try {
      const summary = await onBatchImportPdfs(list, (done, total) => setBatchProgress({ done, total }));
      setBatchSummary(summary);
    } finally {
      setBatchProgress(null);
    }
  }

  function exportExcel() {
    if (!filteredLetters.length) {
      onToast('Nenhuma carta neste filtro para exportar.');
      return;
    }
    const rows = filteredLetters.map((l: Row) => {
      const p = personOf(l);
      const st = letterStage(l.status);
      const pClasses = (p.classIds || []).map((cid: string) => classById.get(cid)?.name || cid).join(', ');
      return {
        Participante: p.name,
        Código_BR: p.codeBr || '',
        Código_VPS: p.codeVps || '',
        Modalidade: l.program === 'VPS' ? 'VPS' : 'BR',
        Professora: teacherOf(p),
        Turmas: pClasses,
        Código_da_carta: l.letterCode,
        Tipo: l.type,
        Situação: stageDisplayLabel(st, l.program, teacher),
        Prazo: l.due || '',
        Responsável: p.guardian || p.mother || '',
        Telefone: p.phone || '',
      };
    });
    download(
      xlsx(rows, 'Cartas'),
      `VPS-cartas-${letterProgram || 'todas'}-${statusFilter || 'todas'}-${state.today}.xlsx`,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    onToast(`${rows.length} carta(s) exportada(s) em Excel.`);
  }

  return (
    <>
      {/* Intuitive Teacher Letter Progress Chart — visible for reviewers */}
      {!teacher && teacherStats.length > 0 && (
        <section className="card">
          <div className="section-head" style={{ marginBottom: 14 }}>
            <div>
              <h2>Acompanhamento de cartas por professora</h2>
              <p>
                Clique em uma professora para filtrar a lista abaixo ·{' '}
                <span className="legend-dot dot-pending" /> Pendente ·{' '}
                <span className="legend-dot dot-check" /> Entrega a conferir ·{' '}
                <span className="legend-dot dot-ok" /> Conferida ·{' '}
                <span className="legend-dot dot-sent" /> Enviada
              </p>
            </div>
            {teacherFilter && (
              <button type="button" className="button" onClick={() => setTeacherFilter('')}>
                Mostrar todas
              </button>
            )}
          </div>

          <div className="teacher-chart">
            {teacherStats.map((t) => {
              const openCount = t.pendente + t.entrega_conferir;
              const isSelected = teacherFilter === t.name;
              const pct = (n: number) => `${(n / Math.max(1, t.total)) * 100}%`;
              return (
                <button
                  type="button"
                  key={t.name}
                  className={'teacher-bar-row' + (isSelected ? ' selected' : '')}
                  onClick={() => setTeacherFilter(isSelected ? '' : t.name)}
                >
                  <div className="teacher-bar-head">
                    <span className="teacher-bar-name">
                      <i className="teacher-color-dot" style={{ backgroundColor: t.color }} />
                      <strong>{t.name}</strong>
                    </span>
                    <span className="teacher-bar-nums">
                      {t.pendente > 0 && <b className="num-pending">{t.pendente} pend.</b>}
                      {t.entrega_conferir > 0 && <b className="num-check">{t.entrega_conferir} a conferir</b>}
                      {t.conferida > 0 && <b className="num-ok">{t.conferida} conf.</b>}
                      <b className="num-sent">{t.enviada} env.</b>
                      <small className="muted">({openCount} em aberto / {t.total})</small>
                    </span>
                  </div>
                  <div className="teacher-bar-track" aria-hidden="true">
                    {t.pendente > 0 && <span className="seg-pending" style={{ width: pct(t.pendente) }} />}
                    {t.entrega_conferir > 0 && <span className="seg-check" style={{ width: pct(t.entrega_conferir) }} />}
                    {t.conferida > 0 && <span className="seg-ok" style={{ width: pct(t.conferida) }} />}
                    {t.enviada > 0 && <span className="seg-sent" style={{ width: pct(t.enviada) }} />}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Letters List + Filters + Batch PDF Import + Bulk Action */}
      <section className="card">
        <div className="section-head">
          <div>
            <h2>
              Correspondências · {filteredLetters.length}
              {teacherFilter ? ` · ${teacherFilter}` : ''}
            </h2>
            {teacher ? (
              <p>
                {stageCounts.pendente} pendente(s) · {stageCounts.entrega_conferir} entregue(s) aguardando confirmação · {stageCounts.concluida} concluída(s)
              </p>
            ) : (
              <p>
                {stageCounts.pendente} pendente(s) · {stageCounts.entrega_conferir} entrega a conferir · {stageCounts.conferida} conferida(s) · {stageCounts.enviada} enviada(s)
              </p>
            )}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {canConfer && (
              <button
                type="button"
                className={'button ' + (bulkMode ? 'primary' : '')}
                onClick={() => {
                  setBulkMode(!bulkMode);
                  if (bulkMode) {
                    setSelectedIds([]);
                    setBulkQuery('');
                  }
                }}
              >
                <CheckCheck size={16} /> {bulkMode ? 'Fechar seleção' : 'Selecionar em lote'}
              </button>
            )}
            {!teacher && (
              <button type="button" className="button" onClick={exportExcel}>
                <Download size={16} /> Baixar Excel ({filteredLetters.length})
              </button>
            )}
            {(canConfer || state.permissions?.letters?.import) && !teacher && (
              <label className="button primary" style={{ cursor: busy || batchProgress ? 'wait' : 'pointer' }}>
                <FileUp size={16} />
                {batchProgress ? `Importando PDFs (${batchProgress.done}/${batchProgress.total})…` : 'Importar PDFs das cartas'}
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  multiple
                  disabled={busy || !!batchProgress}
                  className="file-input"
                  onChange={(e) => {
                    handleBatchPdfs(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            {state.permissions?.letters?.import && !teacher && (
              <button type="button" className="button" onClick={onImport}>
                <Upload size={16} /> Importar planilha
              </button>
            )}
          </div>
        </div>

        {/* Multi-PDF Batch Import Result */}
        {batchSummary && (
          <div className="batch-pdf-result">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <strong>
                Importação de PDFs concluída: {batchSummary.linked} vinculado(s) a cartas existentes
                {batchSummary.created > 0 ? ` · ${batchSummary.created} nova(s) carta(s) criada(s)` : ''}
                {batchSummary.unmatched.length > 0 ? ` · ${batchSummary.unmatched.length} sem correspondência` : ''}
              </strong>
              <button type="button" className="text-button" onClick={() => setBatchSummary(null)}>
                Fechar resumo
              </button>
            </div>
            {batchSummary.unmatched.length > 0 && (
              <ul className="error-list" style={{ marginTop: 8 }}>
                {batchSummary.unmatched.map((u, i) => (
                  <li key={i}>
                    <strong>{u.fileName}</strong>: {u.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="filters">
          <label className="search">
            <Search size={18} />
            <input
              placeholder="Buscar por nome, código BR/VPS ou código da carta"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select aria-label="Modalidade das cartas" value={letterProgram} onChange={(e) => setLetterProgram(e.target.value)}>
            <option value="BR">BR (inclui Atendimento no lar)</option>
            <option value="VPS">VPS</option>
            <option value="">Todas as modalidades</option>
          </select>
          <select aria-label="Turma" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">Todas as turmas</option>
            {classes.map((c: Row) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {teacher ? (
            <select aria-label="Situação da carta" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Todas ({stageCounts.total})</option>
              <option value="pendente">Pendente ({stageCounts.pendente})</option>
              <option value="entrega_conferir">Entregue — aguardando confirmação ({stageCounts.entrega_conferir})</option>
              <option value="concluida">Concluída ({stageCounts.concluida})</option>
            </select>
          ) : (
            <select aria-label="Situação da carta" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Todas ({stageCounts.total})</option>
              <option value="abertas">Em aberto — Pendente + A conferir ({stageCounts.pendente + stageCounts.entrega_conferir})</option>
              <option value="pendente">Pendente ({stageCounts.pendente})</option>
              <option value="entrega_conferir">Entrega a conferir ({stageCounts.entrega_conferir})</option>
              <option value="conferida">Conferida ({stageCounts.conferida})</option>
              <option value="enviada">
                {letterProgram === 'VPS' ? 'Enviada' : 'Enviada à Compassion'} ({stageCounts.enviada})
              </option>
            </select>
          )}
        </div>

        {/* Bulk selection bar — works on ANY active filter for reviewers */}
        {canConfer && (bulkMode || selectedIds.length > 0) && (
          <div className="floating-bulk-bar">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <input
                style={{ flex: 1, minWidth: 220 }}
                placeholder="Digite códigos (C010..., BR0665...) ou nomes para marcar"
                value={bulkQuery}
                onChange={(e) => setBulkQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    selectByTokens();
                  }
                }}
              />
              <button type="button" className="button" onClick={selectByTokens}>
                Marcar digitados
              </button>
              <button
                type="button"
                className="button"
                onClick={() => setSelectedIds(filteredLetters.map((x: Row) => x.id))}
              >
                Selecionar todas neste filtro ({filteredLetters.length})
              </button>
              {selectedIds.length > 0 && (
                <button type="button" className="button" onClick={() => setSelectedIds([])}>
                  Limpar ({selectedIds.length})
                </button>
              )}
            </div>
            {selectedIds.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 8 }}>
                <strong>Alterar {selectedIds.length} carta(s) selecionada(s) para:</strong>
                <select
                  aria-label="Nova situação em lote"
                  className={`status-select stage-${bulkTarget}`}
                  value={bulkTarget}
                  onChange={(e) => setBulkTarget(e.target.value as LetterStage)}
                >
                  <option value="pendente">Pendente</option>
                  <option value="entrega_conferir">Entrega a conferir</option>
                  <option value="conferida">Conferida</option>
                  <option value="enviada">{letterProgram === 'VPS' ? 'Enviada' : 'Enviada à Compassion'}</option>
                </select>
                <button
                  type="button"
                  className="button primary"
                  disabled={busy}
                  onClick={async () => {
                    await onBulkApply(selectedIds, bulkTarget);
                    setSelectedIds([]);
                    setBulkQuery('');
                  }}
                >
                  <Check size={16} /> Aplicar a todas ({selectedIds.length})
                </button>
                {onDeleteVpsLetters &&
                  !teacher &&
                  state.permissions?.letters?.save &&
                  (() => {
                    const vpsSelectedIds = selectedIds.filter((sid) => {
                      const found = activeLetters.find((x: Row) => x.id === sid);
                      return found && String(found.program || '').toUpperCase() === 'VPS';
                    });
                    if (!vpsSelectedIds.length) return null;
                    return (
                      <button
                        type="button"
                        className="button danger"
                        disabled={busy}
                        onClick={() => setDeleteVpsIds(vpsSelectedIds)}
                        title="Excluir as cartas VPS selecionadas e renumerar automaticamente os códigos das demais"
                      >
                        <Trash2 size={15} /> Excluir VPS ({vpsSelectedIds.length})
                      </button>
                    );
                  })()}
              </div>
            )}
          </div>
        )}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {canConfer && (
                  <th style={{ width: 34 }}>
                    <input
                      type="checkbox"
                      aria-label="Selecionar todas as cartas filtradas"
                      checked={filteredLetters.length > 0 && filteredLetters.every((l: Row) => selectedIds.includes(l.id))}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? filteredLetters.map((l: Row) => l.id) : [])
                      }
                    />
                  </th>
                )}
                <th>Participante / Turma</th>
                <th>Código da carta / Prazo</th>
                <th>Situação</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredLetters.map((l: Row) => {
                const p = personOf(l);
                const st = letterStage(l.status);
                const tName = teacherOf(p);
                const pClasses = (p.classIds || []).map((cid: string) => classById.get(cid)?.name).filter(Boolean).join(', ');
                const attachedPdf = findLetterPdf(l, files);
                const overdue = st === 'pendente' && l.due && l.due < state.today;
                const checked = selectedIds.includes(l.id);
                const teacherDone = teacher && (st === 'conferida' || st === 'enviada');

                return (
                  <tr key={l.id}>
                    {canConfer && (
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Selecionar carta ${l.letterCode}`}
                          checked={checked}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...new Set([...prev, l.id])] : prev.filter((x) => x !== l.id)
                            )
                          }
                        />
                      </td>
                    )}
                    <td>
                      <button type="button" className="person-cell" onClick={() => onOpenPerson(p)}>
                        <ParticipantAvatar person={p} profile={profile} />
                        <span>
                          <strong>{p.name}<CompassionPendingIcons personId={p.id} summary={state.participantPendingSummary} /></strong>
                          <small>
                            {[p.codeBr, p.codeVps].filter(Boolean).join(' · ')} · {tName}
                          </small>
                          <small>{pClasses || 'Sem turma'}</small>
                        </span>
                      </button>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="text-button"
                        style={{ fontWeight: 700, padding: 0, textDecoration: 'underline' }}
                        onClick={() => onOpenLetter(l)}
                      >
                        {l.letterCode}
                      </button>
                      <small style={{ display: 'block' }}>
                        {l.program === 'VPS' ? 'VPS' : 'BR'} · {l.type} · {fmtDate(l.due)}
                        {overdue ? ' · ATRASADA' : ''}
                      </small>
                      {attachedPdf ? (
                        <span className="badge blue" style={{ marginTop: 3 }} title={attachedPdf.name}>
                          {/^image\//i.test(attachedPdf.mime || '') ? 'Foto da carta anexada' : 'PDF oficial anexado'}
                        </span>
                      ) : l.program === 'VPS' ? (
                        <span className={String(l.body || '').trim() ? 'badge purple' : 'badge amber'} style={{ marginTop: 3 }}>
                          {String(l.body || '').trim() ? 'Carta VPS · Texto preenchido' : 'Carta VPS · Aguardando texto/arquivo'}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      {canConfer ? (
                        <select
                          aria-label={`Situação da carta ${l.letterCode}`}
                          className={`status-select stage-${st}`}
                          value={st}
                          disabled={busy}
                          onChange={(e) => onChangeStage(l, e.target.value as LetterStage)}
                        >
                          <option value="pendente">Pendente</option>
                          <option value="entrega_conferir">Entrega a conferir</option>
                          <option value="conferida">Conferida</option>
                          <option value="enviada">{l.program === 'VPS' ? 'Enviada' : 'Enviada à Compassion'}</option>
                        </select>
                      ) : teacher ? (
                        teacherDone ? (
                          <span className="badge stage-concluida">Concluída</span>
                        ) : (
                          <div className="teacher-stage-wrap">
                            <select
                              aria-label={`Entrega da carta ${l.letterCode}`}
                              className={`status-select stage-${st}`}
                              value={st}
                              disabled={busy}
                              onChange={(e) => onChangeStage(l, e.target.value as LetterStage)}
                            >
                              <option value="pendente">Pendente</option>
                              <option value="entrega_conferir">Entregue</option>
                            </select>
                            {st === 'entrega_conferir' && (
                              <small className="awaiting-confirm-note">Aguardando confirmação</small>
                            )}
                          </div>
                        )
                      ) : (
                        <span className={`badge stage-${st}`}>
                          {stageDisplayLabel(st, l.program)}
                        </span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {l.program === 'VPS' && !teacher && state.permissions?.letters?.save && onEditSendVpsLetter && (
                          <button
                            type="button"
                            className="button primary"
                            onClick={() => onEditSendVpsLetter(l)}
                            title="Escrever texto da carta VPS, anexar arquivo e enviar ao e-mail do padrinho"
                          >
                            <Mail size={15} /> Editar carta / Enviar
                          </button>
                        )}
                        {(attachedPdf || l.program === 'VPS') && (
                          <button
                            type="button"
                            className="button"
                            onClick={() => onOpenLetterPdf(l, attachedPdf)}
                            title={
                              attachedPdf
                                ? `Baixar ${attachedPdf.name}`
                                : String(l.body || '').trim()
                                  ? 'Baixar PDF da carta VPS preenchida'
                                  : 'Baixar PDF da carta VPS em branco para imprimir'
                            }
                          >
                            <FileText size={15} /> {attachedPdf || String(l.body || '').trim() ? 'Abrir Carta' : 'Baixar em branco'}
                          </button>
                        )}
                        <button type="button" className="button" onClick={() => onOpenLetter(l)}>
                          Detalhes
                        </button>
                        <button
                          type="button"
                          className={l.program === 'VPS' && !teacher && onEditSendVpsLetter ? 'button' : 'button primary'}
                          onClick={() => openLetterWhatsApp(l, p)}
                          title={p.phone ? `Enviar cobrança no WhatsApp (${p.phone})` : 'Copiar mensagem de cobrança'}
                        >
                          <MessageCircle size={15} /> WhatsApp
                        </button>
                        {l.program === 'VPS' && !teacher && state.permissions?.letters?.save && onDeleteVpsLetters && (
                          <button
                            type="button"
                            className="button danger"
                            disabled={busy}
                            onClick={() => setDeleteVpsIds([l.id])}
                            title="Excluir carta VPS e renumerar automaticamente as demais cartas do mesmo tipo deste participante"
                          >
                            <Trash2 size={15} /> Excluir
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!filteredLetters.length && <p className="empty">Nenhuma correspondência encontrada neste filtro.</p>}
        </div>
      </section>

      {deleteVpsIds && deleteVpsIds.length > 0 && onDeleteVpsLetters && (() => {
        const targets = deleteVpsIds
          .map((did) => activeLetters.find((x: Row) => x.id === did))
          .filter(Boolean) as Row[];
        const renumberPreview = planVpsLetterRenumbering(targets, activeLetters, peopleById);
        return (
          <div className="scrim" onClick={() => !busy && setDeleteVpsIds(null)}>
            <section
              role="dialog"
              aria-modal="true"
              aria-label="Confirmar exclusão de carta VPS"
              className="dialog"
              style={{ maxWidth: 540 }}
              onClick={(e) => e.stopPropagation()}
            >
              <header>
                <div>
                  <small>CORRESPONDÊNCIAS · PROGRAMA VPS</small>
                  <h2>
                    {targets.length === 1
                      ? `Excluir carta ${targets[0].letterCode}?`
                      : `Excluir ${targets.length} cartas VPS?`}
                  </h2>
                </div>
                <button type="button" className="icon-btn" aria-label="Fechar" onClick={() => !busy && setDeleteVpsIds(null)}>
                  <X size={20} />
                </button>
              </header>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <p>
                  {targets.length === 1 ? (
                    <>
                      A carta <strong>{targets[0].letterCode}</strong> ({personOf(targets[0]).name} · {targets[0].type}) e seus anexos serão excluídos permanentemente.
                    </>
                  ) : (
                    <>
                      As <strong>{targets.length}</strong> cartas VPS selecionadas ({targets.map((t) => t.letterCode).join(', ')}) e seus anexos serão excluídas permanentemente.
                    </>
                  )}
                </p>
                {renumberPreview.length > 0 ? (
                  <div className="notice" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                    <strong>Renumeração automática dos códigos ({renumberPreview.length}):</strong>
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                      {renumberPreview.map((ch) => (
                        <li key={ch.letter.id}>
                          <strong>{ch.oldCode}</strong> → <strong>{ch.newCode}</strong> ({personOf(ch.letter).name})
                        </li>
                      ))}
                    </ul>
                    <small>
                      Os arquivos anexados, PDFs e referências dessas cartas também passarão a usar o novo código automaticamente.
                    </small>
                  </div>
                ) : (
                  <p className="muted" style={{ fontSize: 13 }}>
                    Nenhuma outra carta precisa ser renumerada. A próxima carta criada desse tipo retomará a numeração sequencial.
                  </p>
                )}
              </div>
              <div className="modal-actions" style={{ marginTop: 16 }}>
                <button type="button" className="button" disabled={busy} onClick={() => setDeleteVpsIds(null)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="button danger"
                  disabled={busy}
                  onClick={async () => {
                    const idsToDelete = [...deleteVpsIds];
                    await onDeleteVpsLetters(idsToDelete);
                    setSelectedIds((prev) => prev.filter((x) => !idsToDelete.includes(x)));
                    setDeleteVpsIds(null);
                  }}
                >
                  <Trash2 size={15} /> {busy ? 'Excluindo…' : 'Confirmar exclusão'}
                </button>
              </div>
            </section>
          </div>
        );
      })()}
    </>
  );
}
