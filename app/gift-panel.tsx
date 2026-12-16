'use client';
import { useMemo, useState } from 'react';
import { Check, CheckCircle2, Copy, FileSpreadsheet, Gift, MessageCircle, PackageCheck, PenLine, Search, Upload, X } from 'lucide-react';
import ParticipantAvatar from './participant-avatar';
import CompassionPendingIcons from './compassion-pending-icons';
import { download, readSpreadsheet, xlsx } from './spreadsheets';
import { readLettersOrGiftsPDF } from './pdf-import';
import { formatAttendanceShiftsBlock, getNextAttendanceShifts } from '../server/attendance-shifts';

type Row = Record<string, any>;

function isChristmasGift(g: Row): boolean {
  if (String(g.category || '').toLowerCase() === 'natal') return true;
  const hay = `${g.giftCode || ''} ${g.description || ''}`.toLowerCase();
  return /natal|christmas|xmas/.test(hay);
}

function firstWhatsAppDigits(rawPhone: string): string {
  if (!rawPhone) return '';
  const first = String(rawPhone).split(/[\/;,|]/)[0] || '';
  let digits = first.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10 || digits.length === 11) {
    digits = '55' + digits;
  }
  return digits.length >= 12 ? digits : '';
}

function firstName(full: string): string {
  const clean = String(full || '').trim();
  if (!clean) return 'responsável';
  return clean.split(/\s+/)[0];
}

export function buildChristmasWhatsAppMessage(params: {
  guardianName: string;
  participantName: string;
  senderName: string;
  hasPending: boolean;
  sex?: string;
  skipSignatureNotice?: boolean;
  className?: string;
  classSchedule?: string;
  noProject?: Array<{ day?: string; groupId?: string }>;
  now?: Date;
}): string {
  const guardian = firstName(params.guardianName);
  const participant = String(params.participantName || 'a criança').trim();
  const participantFirst = firstName(participant);
  const senderFirst = firstName(params.senderName || 'Equipe');
  const isFemale = String(params.sex || '').trim().toLowerCase().startsWith('f');
  const pronoun = isFemale ? 'ela' : 'ele';
  const article = isFemale ? 'a' : 'o';
  const possessive = isFemale ? 'dela' : 'dele';

  if (params.skipSignatureNotice) {
    const classInfo = [params.className, params.classSchedule].filter(Boolean).join(' — ');
    return (
      `Olá, ${guardian}!\n` +
      `Aqui é ${senderFirst}, do *Projeto Viva para Servir*.\n\n` +
      `Estou entrando em contato para avisar que *${participant}* vai receber o *Presente de Natal*! 🎁\n\n` +
      `Está tudo certo com o cadastro ${possessive}. Pedimos que traga ${article} *${participantFirst}* no dia e horário de atendimento da turma ${possessive}` +
      (classInfo ? ` (*${classInfo}*)` : '') +
      ` para receber o presente.`
    );
  }

  const shiftsBlock = formatAttendanceShiftsBlock(getNextAttendanceShifts(params.now || new Date(), params.noProject || []));

  if (params.hasPending) {
    return (
      `Olá, ${guardian}!\n` +
      `Aqui é ${senderFirst}, do *Projeto Viva para Servir*.\n\n` +
      `Estou entrando em contato para avisar que *${participant}* vai receber o *Presente de Natal*! 🎁\n` +
      `Para que ${pronoun} receba o presente no dia da entrega, precisa estar com todas as pendências em dia.\n\n` +
      `Como consta pendência em aberto, pedimos que venha ao projeto com a criança para atualizarmos tudo. Sem esse comparecimento, não conseguiremos liberar a entrega do presente.` +
      shiftsBlock
    );
  }

  return (
    `Olá, ${guardian}!\n` +
    `Aqui é ${senderFirst}, do *Projeto Viva para Servir*.\n\n` +
    `Estou entrando em contato para avisar que *${participant}* vai receber o *Presente de Natal*! 🎁\n` +
    `Para que ${pronoun} receba o presente no dia da entrega, você precisa vir ao projeto para coletarmos sua assinatura e realizarmos algumas atualizações no cadastro ${possessive}.\n\n` +
    `Sem esse comparecimento, não conseguiremos liberar a entrega do presente.` +
    shiftsBlock
  );
}

export default function GiftPanel({
  state,
  busy,
  act,
  profile,
  importFile,
  request,
}: {
  state: any;
  busy: boolean;
  act: (b: any, m?: string) => Promise<any>;
  profile: string;
  importFile: () => void;
  request: (b?: any, url?: string) => Promise<any>;
}) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'natal' | 'todos'>('natal');
  const [viewMode, setViewMode] = useState<'assinaturas' | 'entrega' | 'nao_entregue'>('assinaturas');
  const [pendingFilter, setPendingFilter] = useState<'all' | 'pending' | 'clear'>('all');
  const [signedFilter, setSignedFilter] = useState<'all' | 'signed' | 'unsigned'>('all');
  const [deliveryFilter, setDeliveryFilter] = useState<'all' | 'delivered' | 'not_delivered' | 'pending'>('all');
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [signingId, setSigningId] = useState<string | null>(null);
  const [deliveringId, setDeliveringId] = useState<string | null>(null);
  const [editing, setEditing] = useState<any>(null);
  const [msgModal, setMsgModal] = useState<{
    person: Row;
    phoneDigits: string;
    senderName: string;
    hasPending: boolean;
    text: string;
    copied: boolean;
  } | null>(null);

  // Inline Christmas PDF/Excel import modal
  const [xmasOpen, setXmasOpen] = useState(false);
  const [xmasFileName, setXmasFileName] = useState('');
  const [xmasRows, setXmasRows] = useState<Row[]>([]);
  const [xmasPreview, setXmasPreview] = useState<Row | null>(null);
  const [xmasBusy, setXmasBusy] = useState(false);
  const [xmasError, setXmasError] = useState('');

  const canImport = !!state.permissions?.gifts?.import;
  const canSave = !!state.permissions?.gifts?.save;
  const isTeacher = state.actor?.role === 'professor';
  const actorKey = String(state.actor?.username || state.actor?.id || '').toLowerCase();
  const isAnaOrRamon = actorKey === 'ana' || actorKey === 'anna' || actorKey === 'ramon' || state.actor?.id === 'anna' || state.actor?.id === 'ramon';
  const isFullGiftManager = state.actor?.role === 'diretor' || ['doje', 'doge', 'valeria', 'bia'].includes(actorKey);
  const canMarkDelivered = canSave && (isFullGiftManager || isAnaOrRamon);
  const canFullEdit = canSave && isFullGiftManager;

  const peopleById = useMemo(
    () => new Map<string, Row>((state.people || []).map((p: Row) => [p.id, p])),
    [state.people]
  );
  const allClassesList: Row[] = state.classDirectory || state.classes || [];
  const classesById = useMemo(
    () => new Map<string, Row>(allClassesList.map((c: Row) => [c.id, c])),
    [allClassesList]
  );

  const person = (id: string): Row => peopleById.get(id) || { id, name: 'Cadastro arquivado', status: 'inativo' };

  function resolveTeacherForPerson(p: Row): { classLabel: string; teacherName: string; regularClassName: string; regularSchedule: string } {
    const personClasses = (p.classIds || []).map((cid: string) => classesById.get(cid)).filter(Boolean) as Row[];
    const regular = personClasses.find((c) => c.type === 'regular' || c.type === 'lar') || personClasses[0];
    const classLabel = personClasses.map((c) => c.name).join(', ') || 'Sem turma';
    const teacherName = regular?.teacher || state.actor?.name || 'Equipe';
    return {
      classLabel,
      teacherName,
      regularClassName: regular?.name || '',
      regularSchedule: regular?.schedule || '',
    };
  }

  const activeGifts = useMemo(
    () =>
      (state.gifts || []).filter((g: Row) => {
        const p = peopleById.get(g.personId);
        return p && p.status !== 'inativo';
      }),
    [state.gifts, peopleById]
  );

  const christmasCount = useMemo(() => activeGifts.filter(isChristmasGift).length, [activeGifts]);

  const effectiveScope = scope === 'natal' && christmasCount === 0 && activeGifts.length > 0 ? 'todos' : scope;

  const sortedClasses = useMemo(() => {
    const order = (c: Row) => {
      if (c.type === 'regular') return 0;
      if (c.type === 'lar') return 1;
      if (c.type === 'regular_jiu') return 2;
      return 3;
    };
    return [...allClassesList].sort((a, b) => order(a) - order(b) || String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
  }, [allClassesList]);

  const regularAHIds = useMemo(
    () =>
      sortedClasses
        .filter((c: Row) => c.type === 'regular' && /^turma\s+[a-h]\b/i.test(String(c.name || '').trim()))
        .map((c: Row) => c.id),
    [sortedClasses]
  );

  const larClassIds = useMemo(
    () => sortedClasses.filter((c: Row) => c.type === 'lar').map((c: Row) => c.id),
    [sortedClasses]
  );

  function toggleClassFilter(classId: string) {
    setSelectedClasses((prev) => (prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]));
  }

  // Scope + class + search + pending (before signature filter) so signature counters reflect selected classes
  const baseScoped = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeGifts.filter((g: Row) => {
      if (effectiveScope === 'natal' && !isChristmasGift(g)) return false;
      const p = person(g.personId);
      const pend = state.participantPendingSummary?.[p.id] || { hasPending: false, letters: 0, health: 0, profileUpdate: 0, gifts: 0 };
      if (pendingFilter === 'pending' && !pend.hasPending) return false;
      if (pendingFilter === 'clear' && pend.hasPending) return false;
      if (selectedClasses.length > 0 && !(p.classIds || []).some((cid: string) => selectedClasses.includes(cid))) return false;
      if (q) {
        const hay = `${g.giftCode || ''} ${g.description || ''} ${p.name || ''} ${p.codeBr || ''} ${p.codeVps || ''} ${p.guardian || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeGifts, effectiveScope, query, pendingFilter, selectedClasses, state.participantPendingSummary]);

  const signedInScope = useMemo(() => baseScoped.filter((g: Row) => Boolean(g.guardianSigned)).length, [baseScoped]);
  const unsignedInScope = baseScoped.length - signedInScope;
  const signedPercent = baseScoped.length > 0 ? Math.round((signedInScope / baseScoped.length) * 100) : 0;
  const isNotDeliveredStatus = (s?: string) => {
    const v = String(s || '').trim().toLowerCase();
    return v === 'nao_entregue' || v === 'não entregue';
  };
  const deliveredInScope = useMemo(
    () => baseScoped.filter((g: Row) => String(g.status || '').trim().toLowerCase() === 'entregue').length,
    [baseScoped]
  );
  const notDeliveredInScope = useMemo(
    () => baseScoped.filter((g: Row) => isNotDeliveredStatus(g.status)).length,
    [baseScoped]
  );
  const undeliveredInScope = baseScoped.length - deliveredInScope;
  const deliveredPercent = baseScoped.length > 0 ? Math.round((deliveredInScope / baseScoped.length) * 100) : 0;

  const filtered = useMemo(() => {
    const list = baseScoped.filter((g: Row) => {
      const signed = Boolean(g.guardianSigned);
      const delivered = String(g.status || '').trim().toLowerCase() === 'entregue';
      const notDelivered = isNotDeliveredStatus(g.status);
      if (viewMode === 'nao_entregue' && !notDelivered) return false;
      if (signedFilter === 'signed' && !signed) return false;
      if (signedFilter === 'unsigned' && signed) return false;
      if (deliveryFilter === 'delivered' && !delivered) return false;
      if (deliveryFilter === 'not_delivered' && !notDelivered) return false;
      if (deliveryFilter === 'pending' && delivered) return false;
      return true;
    });
    return [...list].sort((a: Row, b: Row) => {
      const pa = person(a.personId);
      const pb = person(b.personId);
      const ca = resolveTeacherForPerson(pa).regularClassName || 'ZZZ';
      const cb = resolveTeacherForPerson(pb).regularClassName || 'ZZZ';
      return ca.localeCompare(cb, 'pt-BR') || String(pa.name || '').localeCompare(String(pb.name || ''), 'pt-BR');
    });
  }, [baseScoped, signedFilter, deliveryFilter, viewMode]);

  async function updateGuardianSignature(g: Row, nextSigned: boolean) {
    if (!canSave || Boolean(g.guardianSigned) === nextSigned) return;
    setSigningId(g.id);
    try {
      await act(
        {
          action: 'save',
          kind: 'gifts',
          data: {
            ...g,
            guardianSigned: nextSigned,
          },
        },
        nextSigned ? 'Assinatura do responsável marcada.' : 'Assinatura marcada como pendente.'
      );
    } finally {
      setSigningId(null);
    }
  }

  async function updateGiftDeliveryStatus(g: Row, nextStatus: 'entregue' | 'nao_entregue' | 'pendente') {
    const curStatus = String(g.status || '').trim().toLowerCase();
    const normalizedCur = curStatus === 'entregue' ? 'entregue' : isNotDeliveredStatus(curStatus) ? 'nao_entregue' : 'pendente';
    if (!canMarkDelivered || normalizedCur === nextStatus) return;
    setDeliveringId(g.id);
    try {
      await act(
        {
          action: 'save',
          kind: 'gifts',
          data: {
            ...g,
            status: nextStatus,
          },
        },
        nextStatus === 'entregue'
          ? 'Presente marcado como entregue!'
          : nextStatus === 'nao_entregue'
            ? 'Presente marcado como não entregue.'
            : 'Entrega marcada como pendente.'
      );
    } finally {
      setDeliveringId(null);
    }
  }

  function formatSignedDate(iso?: string): string {
    if (!iso) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
  }

  function exportFilteredExcel() {
    if (!filtered.length) return;
    const rowsOut: Row[] = filtered.map((g: Row) => {
      const p = person(g.personId);
      const { classLabel, teacherName } = resolveTeacherForPerson(p);
      const pend = state.participantPendingSummary?.[p.id] || {
        hasPending: false,
        letters: 0,
        health: 0,
        profileUpdate: 0,
        gifts: 0,
      };
      const pendTags = [
        pend.letters > 0 ? `Carta (${pend.letters})` : '',
        !isTeacher && pend.health > 0 ? `Saúde (${pend.health})` : '',
        pend.profileUpdate > 0 ? 'Perfil' : '',
        pend.gifts > 0 ? 'Presente' : '',
      ].filter(Boolean);
      const signed = Boolean(g.guardianSigned);
      const delivered = String(g.status || '').trim().toLowerCase() === 'entregue';
      const notDelivered = isNotDeliveredStatus(g.status);
      return {
        'Código': [p.codeBr, p.codeVps].filter(Boolean).join(' / ') || p.id,
        'Participante': p.name || '',
        'Assinatura do responsável': signed ? 'Assinado' : 'Sem assinatura',
        'Assinado em': signed ? formatSignedDate(g.guardianSignedAt) : '',
        'Assinado por': signed ? g.guardianSignedBy || '' : '',
        'Entrega do presente': delivered ? 'Entregue' : notDelivered ? 'Não entregue' : 'Pendente',
        'Entregue em': delivered ? formatSignedDate(g.deliveredAt) : notDelivered ? formatSignedDate(g.notDeliveredAt) : '',
        'Entregue por': delivered ? g.deliveredBy || '' : notDelivered ? g.notDeliveredBy || '' : '',
        'Turma': classLabel,
        'Professora': teacherName,
        'Pendências': pend.hasPending ? (pendTags.length ? `Com pendência (${pendTags.join(', ')})` : 'Com pendência ativa') : 'Sem pendências',
        'Presente': g.description || g.giftCode || '',
        'Código do presente': g.giftCode || '',
        'Responsável': p.guardian || p.mother || p.father || '',
        'Telefone': p.phone || '',
      };
    });
    const expSigned = filtered.filter((g: Row) => Boolean(g.guardianSigned)).length;
    const expUnsigned = filtered.length - expSigned;
    const expPct = Math.round((expSigned / filtered.length) * 100);
    const expDelivered = filtered.filter((g: Row) => String(g.status || '').trim().toLowerCase() === 'entregue').length;
    const expDelPct = Math.round((expDelivered / filtered.length) * 100);
    rowsOut.push({
      'Código': 'Resumo',
      'Participante': `${filtered.length} participante(s) no filtro`,
      'Assinatura do responsável': `${expSigned} assinado(s) (${expPct}%) · ${expUnsigned} pendente(s)`,
      'Assinado em': '',
      'Assinado por': '',
      'Entrega do presente': `${expDelivered} entregue(s) (${expDelPct}%) · ${filtered.length - expDelivered} falta(m)`,
      'Entregue em': '',
      'Entregue por': '',
      'Turma': selectedClasses.length
        ? selectedClasses.map((cid) => classesById.get(cid)?.name || cid).join(', ')
        : 'Todas as turmas',
      'Professora': '',
      'Pendências': '',
      'Presente': '',
      'Código do presente': '',
      'Responsável': '',
      'Telefone': '',
    });
    const scopeTag = effectiveScope === 'natal' ? 'Presentes-Natal' : 'Presentes';
    download(
      xlsx(rowsOut, 'Presentes'),
      `${scopeTag}-${state.today || new Date().toISOString().slice(0, 10)}.xlsx`,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  }

  function openWhatsAppDirect(p: Row, g?: Row) {
    const pend = state.participantPendingSummary?.[p.id] || { hasPending: false };
    const { teacherName, regularClassName, regularSchedule } = resolveTeacherForPerson(p);
    const guardian = p.guardian || p.mother || p.father || 'responsável';
    const skipSig = Boolean(g?.skipSignatureNotice || p.codeVps === 'VPS0665037');
    const text = buildChristmasWhatsAppMessage({
      guardianName: guardian,
      participantName: p.name,
      senderName: teacherName,
      hasPending: !!pend.hasPending,
      sex: p.sex,
      skipSignatureNotice: skipSig,
      className: regularClassName,
      classSchedule: regularSchedule,
      noProject: state.noProject || [],
    });
    const phoneDigits = firstWhatsAppDigits(p.phone || '');
    if (phoneDigits) {
      window.open(`https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    } else {
      setMsgModal({ person: p, phoneDigits: '', senderName: teacherName, hasPending: !!pend.hasPending, text, copied: false });
    }
  }

  function openMessagePreview(p: Row, g?: Row) {
    const pend = state.participantPendingSummary?.[p.id] || { hasPending: false };
    const { teacherName, regularClassName, regularSchedule } = resolveTeacherForPerson(p);
    const guardian = p.guardian || p.mother || p.father || 'responsável';
    const skipSig = Boolean(g?.skipSignatureNotice || p.codeVps === 'VPS0665037');
    const text = buildChristmasWhatsAppMessage({
      guardianName: guardian,
      participantName: p.name,
      senderName: teacherName,
      hasPending: !!pend.hasPending,
      sex: p.sex,
      skipSignatureNotice: skipSig,
      className: regularClassName,
      classSchedule: regularSchedule,
      noProject: state.noProject || [],
    });
    const phoneDigits = firstWhatsAppDigits(p.phone || '');
    setMsgModal({ person: p, phoneDigits, senderName: teacherName, hasPending: !!pend.hasPending, text, copied: false });
  }

  async function handleChristmasFile(file: File | undefined) {
    if (!file) return;
    setXmasError('');
    setXmasPreview(null);
    setXmasRows([]);
    setXmasFileName(file.name);
    setXmasBusy(true);
    try {
      const year = String(state.today || new Date().toISOString()).slice(0, 4);
      let rows: Row[];
      if (/\.pdf$/i.test(file.name)) {
        rows = await readLettersOrGiftsPDF(file, 'gifts', { christmas: true, year });
      } else {
        const raw = await readSpreadsheet(file);
        rows = raw.map((r: Row, idx: number) => {
          const code = String(r.codigo || r.Código || r.code || r.codeBr || r.codeVps || '').trim().toUpperCase();
          return {
            ...r,
            codigo: code,
            codigo_presente:
              String(r.codigo_presente || r['codigo do presente'] || r['Código do presente'] || '').trim() ||
              `NATAL-${year}-${code || idx + 1}`,
            descricao: String(r.descricao || r.Descrição || r.presente || '').trim() || `Presente de Natal ${year}`,
            categoria: 'natal',
            situacao: String(r.situacao || r.Situação || r.status || '').trim() || 'pendente',
          };
        });
      }
      setXmasRows(rows);
      const prev = await request({ action: 'importPreview', kind: 'gifts', rows });
      setXmasPreview(prev);
    } catch (e: any) {
      setXmasError(e?.message || 'Não foi possível ler o arquivo.');
    } finally {
      setXmasBusy(false);
    }
  }

  async function confirmChristmasImport() {
    if (!xmasPreview || !xmasRows.length) return;
    setXmasBusy(true);
    setXmasError('');
    try {
      const r = await act(
        { action: 'importApply', kind: 'gifts', rows: xmasRows, confirm: true, revision: xmasPreview.revision },
        `${xmasPreview.plan.length} presente(s) de Natal importado(s)!`
      );
      if (r) {
        setXmasOpen(false);
        setXmasPreview(null);
        setXmasRows([]);
        setXmasFileName('');
        setScope('natal');
      }
    } catch (e: any) {
      setXmasError(e?.message || 'Erro ao gravar importação.');
    } finally {
      setXmasBusy(false);
    }
  }

  return (
    <section className="card">
      <div className="section-head">
        <div>
          <h2>Presentes &amp; Presente de Natal</h2>
          <p>
            {isTeacher
              ? 'Participantes das suas turmas com presente — envie a mensagem automática no WhatsApp do responsável.'
              : 'Importe a lista de Presente de Natal (PDF ou Excel), acompanhe pendências e envie o aviso no WhatsApp.'}
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="button"
            disabled={!filtered.length}
            onClick={exportFilteredExcel}
            title="Baixar a lista filtrada de presentes e assinaturas em Excel"
          >
            <FileSpreadsheet size={16} /> Baixar Excel ({filtered.length})
          </button>
          {canImport && (
            <>
              <button
                className="button primary"
                onClick={() => {
                  setXmasError('');
                  setXmasPreview(null);
                  setXmasRows([]);
                  setXmasFileName('');
                  setXmasOpen(true);
                }}
              >
                <Gift size={16} /> Importar Presente de Natal (PDF / Excel)
              </button>
              <button className="button" onClick={importFile}>
                <Upload size={16} /> Importar outros presentes
              </button>
            </>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div className="tabs" style={{ marginBottom: 0 }}>
          <button className={effectiveScope === 'natal' ? 'active' : ''} onClick={() => setScope('natal')}>
            Presente de Natal ({christmasCount})
          </button>
          <button className={effectiveScope === 'todos' ? 'active' : ''} onClick={() => setScope('todos')}>
            Todos os presentes ({activeGifts.length})
          </button>
        </div>
        <div className="tabs" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className={viewMode === 'assinaturas' ? 'active' : ''}
            onClick={() => setViewMode('assinaturas')}
          >
            <PenLine size={14} style={{ marginRight: 5, verticalAlign: -2 }} />
            Presentes e Assinaturas ({signedInScope}/{baseScoped.length})
          </button>
          {canMarkDelivered && (
            <button
              type="button"
              className={viewMode === 'entrega' ? 'active' : ''}
              onClick={() => setViewMode('entrega')}
            >
              <PackageCheck size={14} style={{ marginRight: 5, verticalAlign: -2 }} />
              Entrega de Presentes ({deliveredInScope}/{baseScoped.length})
            </button>
          )}
          <button
            type="button"
            className={viewMode === 'nao_entregue' ? 'active' : ''}
            onClick={() => setViewMode('nao_entregue')}
          >
            <X size={14} style={{ marginRight: 5, verticalAlign: -2 }} />
            Não entregues ({notDeliveredInScope})
          </button>
        </div>
      </div>

      {/* Resumo unificado: Assinaturas + Entregas em tempo real */}
      <div className="gift-kpi-grid">
        <button
          type="button"
          className={'gift-kpi-card' + (signedFilter === 'all' && deliveryFilter === 'all' ? ' is-active' : '')}
          onClick={() => {
            setSignedFilter('all');
            setDeliveryFilter('all');
          }}
        >
          <small>TOTAL NO FILTRO</small>
          <strong>{baseScoped.length}</strong>
          <span>{selectedClasses.length ? `${selectedClasses.length} turma(s)` : 'Todas as turmas'}</span>
        </button>
        <button
          type="button"
          className={'gift-kpi-card tone-green' + (signedFilter === 'signed' ? ' is-active' : '')}
          onClick={() => setSignedFilter(signedFilter === 'signed' ? 'all' : 'signed')}
        >
          <small>
            <CheckCircle2 size={14} /> ASSINADOS
          </small>
          <strong>
            {signedInScope} <em>({signedPercent}%)</em>
          </strong>
          <span>{unsignedInScope} sem assinatura</span>
        </button>
        <button
          type="button"
          className={'gift-kpi-card tone-blue' + (deliveryFilter === 'delivered' ? ' is-active' : '')}
          onClick={() => setDeliveryFilter(deliveryFilter === 'delivered' ? 'all' : 'delivered')}
        >
          <small>
            <PackageCheck size={14} /> ENTREGUES
          </small>
          <strong>
            {deliveredInScope} <em>({deliveredPercent}%)</em>
          </strong>
          <span>Clique para filtrar</span>
        </button>
        <button
          type="button"
          className={'gift-kpi-card tone-red' + (deliveryFilter === 'not_delivered' || viewMode === 'nao_entregue' ? ' is-active' : '')}
          onClick={() => {
            if (viewMode === 'nao_entregue') {
              setViewMode('assinaturas');
              setDeliveryFilter('all');
            } else {
              setDeliveryFilter(deliveryFilter === 'not_delivered' ? 'all' : 'not_delivered');
            }
          }}
        >
          <small>
            <X size={14} /> NÃO ENTREGUES
          </small>
          <strong>{notDeliveredInScope}</strong>
          <span>Clique para filtrar</span>
        </button>
        <button
          type="button"
          className={'gift-kpi-card tone-amber' + (deliveryFilter === 'pending' ? ' is-active' : '')}
          onClick={() => setDeliveryFilter(deliveryFilter === 'pending' ? 'all' : 'pending')}
        >
          <small>
            <Gift size={14} /> FALTA ENTREGAR
          </small>
          <strong>{undeliveredInScope}</strong>
          <span>Clique para filtrar</span>
        </button>
      </div>

      <div className="filters">
        <label className="search" style={{ flex: 1, minWidth: 200 }}>
          <Search size={17} />
          <input
            aria-label="Buscar presente"
            placeholder="Buscar por nome da criança, código BR, código VPS ou presente"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select aria-label="Filtrar por assinatura do responsável" value={signedFilter} onChange={(e) => setSignedFilter(e.target.value as any)}>
          <option value="all">Assinatura: Todas ({baseScoped.length})</option>
          <option value="signed">Assinados ({signedInScope})</option>
          <option value="unsigned">Sem assinatura ({unsignedInScope})</option>
        </select>
        <select aria-label="Filtrar por entrega do presente" value={deliveryFilter} onChange={(e) => setDeliveryFilter(e.target.value as any)}>
          <option value="all">Entrega: Todas ({baseScoped.length})</option>
          <option value="delivered">Entregues ({deliveredInScope})</option>
          <option value="not_delivered">Não entregues ({notDeliveredInScope})</option>
          <option value="pending">Falta entregar ({undeliveredInScope})</option>
        </select>
        <select aria-label="Filtrar por pendências" value={pendingFilter} onChange={(e) => setPendingFilter(e.target.value as any)}>
          <option value="all">Todas as pendências</option>
          <option value="pending">Com pendências ativas</option>
          <option value="clear">Sem pendências</option>
        </select>
      </div>

      {/* Filtro multi-turmas: selecione quantas turmas precisar */}
      {sortedClasses.length > 1 && (
        <div className="gift-class-box">
          <div className="gift-class-head">
            <strong>
              Turmas {selectedClasses.length > 0 ? `(${selectedClasses.length} selecionada${selectedClasses.length === 1 ? '' : 's'})` : '(todas)'}:
            </strong>
            <button
              type="button"
              className={'button' + (selectedClasses.length === 0 ? ' primary' : '')}
              style={{ padding: '4px 10px', fontSize: 12, minHeight: 32 }}
              onClick={() => setSelectedClasses([])}
            >
              Todas
            </button>
            {regularAHIds.length > 0 && (
              <button
                type="button"
                className="button"
                style={{ padding: '4px 10px', fontSize: 12, minHeight: 32 }}
                onClick={() => setSelectedClasses(regularAHIds)}
              >
                Turmas A a H
              </button>
            )}
            {larClassIds.length > 0 && (
              <button
                type="button"
                className="button"
                style={{ padding: '4px 10px', fontSize: 12, minHeight: 32 }}
                onClick={() => setSelectedClasses(larClassIds)}
              >
                Atendimento no lar
              </button>
            )}
            {selectedClasses.length > 0 && (
              <button
                type="button"
                className="text-button"
                style={{ fontSize: 12, padding: '2px 6px' }}
                onClick={() => setSelectedClasses([])}
              >
                Limpar
              </button>
            )}
          </div>
          <div className="gift-class-chips">
            {sortedClasses.map((c: Row) => {
              const active = selectedClasses.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleClassFilter(c.id)}
                  aria-pressed={active}
                  className={'gift-class-chip' + (active ? ' active' : '')}
                >
                  {active ? '✓ ' : ''}
                  {c.name}
                  {c.teacher ? ` · ${c.teacher.split(' ')[0]}` : ''}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === 'entrega' && canMarkDelivered ? (
        <div>
          <p className="notice" style={{ marginBottom: 12 }}>
            <PackageCheck size={17} /> Pesquise pelo <strong>nome da criança</strong>, <strong>código BR</strong> ou <strong>código VPS</strong>, confira o código no presente e marque as caixinhas <strong>Assinado</strong> e <strong>Entregue</strong>. Tudo reflete na hora para toda a equipe.
          </p>
          <div className="gift-delivery-grid">
            {filtered.map((g: Row) => {
              const p = person(g.personId);
              const { classLabel, teacherName } = resolveTeacherForPerson(p);
              const signed = Boolean(g.guardianSigned);
              const delivered = String(g.status || '').trim().toLowerCase() === 'entregue';
              const notDelivered = isNotDeliveredStatus(g.status);
              const isDelivering = deliveringId === g.id;
              const isSigning = signingId === g.id;
              const pend = state.participantPendingSummary?.[p.id] || { hasPending: false };
              const participantCode = [p.codeBr, p.codeVps].filter(Boolean).join(' · ') || 'Sem código';
              return (
                <article key={g.id} className={'gift-delivery-card' + (delivered ? ' is-delivered' : notDelivered ? ' is-not-delivered' : '')}>
                  <div className="person-cell" style={{ alignItems: 'center' }}>
                    <ParticipantAvatar person={p} profile={profile} />
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', fontSize: 15 }}>
                        {p.name}
                        <CompassionPendingIcons personId={p.id} summary={state.participantPendingSummary} />
                      </strong>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 3 }}>
                        <span className="badge purple">{participantCode}</span>
                        <span className="badge gray">{classLabel}</span>
                      </div>
                      <small style={{ display: 'block', marginTop: 3 }}>
                        Prof.: {teacherName} · Presente: <strong>{g.giftCode || g.description}</strong>
                      </small>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    {isChristmasGift(g) && <span className="badge purple">Natal</span>}
                    {pend.hasPending ? (
                      <span className="badge amber">Com pendência</span>
                    ) : (
                      <span className="badge green">Sem pendências</span>
                    )}
                  </div>
                  <div className="gift-check-group is-delivery">
                    <label className={'badge gift-check-pill ' + (signed ? 'green' : 'gray')}>
                      <input
                        type="checkbox"
                        checked={signed}
                        disabled={busy || isSigning}
                        aria-label={`Assinado: ${p.name}`}
                        onChange={(e) => updateGuardianSignature(g, e.currentTarget.checked)}
                      />
                      <span>Assinado</span>
                    </label>
                    <label className={'badge gift-check-pill ' + (delivered ? 'blue' : 'gray')}>
                      <input
                        type="checkbox"
                        checked={delivered}
                        disabled={busy || isDelivering}
                        aria-label={`Entregue: ${p.name}`}
                        onChange={(e) => updateGiftDeliveryStatus(g, e.currentTarget.checked ? 'entregue' : 'pendente')}
                      />
                      <span>Entregue</span>
                    </label>
                    <label className={'badge gift-check-pill ' + (notDelivered ? 'red' : 'gray')}>
                      <input
                        type="checkbox"
                        checked={notDelivered}
                        disabled={busy || isDelivering}
                        aria-label={`Não entregue: ${p.name}`}
                        onChange={(e) => updateGiftDeliveryStatus(g, e.currentTarget.checked ? 'nao_entregue' : 'pendente')}
                      />
                      <span>Não entregue</span>
                    </label>
                  </div>
                  {(signed && g.guardianSignedAt) || (delivered && g.deliveredAt) || (notDelivered && g.notDeliveredAt) ? (
                    <div className="gift-check-meta">
                      {signed && g.guardianSignedAt && (
                        <span>
                          Assinado em {formatSignedDate(g.guardianSignedAt)}
                          {g.guardianSignedBy ? ` · ${firstName(g.guardianSignedBy)}` : ''}
                        </span>
                      )}
                      {delivered && g.deliveredAt && (
                        <span>
                          Entregue em {formatSignedDate(g.deliveredAt)}
                          {g.deliveredBy ? ` · ${firstName(g.deliveredBy)}` : ''}
                        </span>
                      )}
                      {notDelivered && g.notDeliveredAt && (
                        <span>
                          Não entregue em {formatSignedDate(g.notDeliveredAt)}
                          {g.notDeliveredBy ? ` · ${firstName(g.notDeliveredBy)}` : ''}
                        </span>
                      )}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
          {!filtered.length && <p className="empty">Nenhum presente encontrado neste filtro.</p>}
        </div>
      ) : (
      <div className="table-wrap gift-responsive-table">
        <table>
          <thead>
            <tr>
              <th>Participante / Turma</th>
              <th>Presente e Situação</th>
              <th>Pendências</th>
              <th>WhatsApp do responsável</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((g: Row) => {
              const p = person(g.personId);
              const { classLabel, teacherName } = resolveTeacherForPerson(p);
              const pend = state.participantPendingSummary?.[p.id] || {
                hasPending: false,
                letters: 0,
                health: 0,
                profileUpdate: 0,
                gifts: 0,
              };
              const phoneDigits = firstWhatsAppDigits(p.phone || '');
              const pendTags = [
                pend.compassionPhoto ? 'Foto Compassion' : '',
                pend.letters > 0 ? `Carta (${pend.letters})` : '',
                !isTeacher && pend.health > 0 ? `Médico (${pend.health})` : '',
                pend.profileUpdate > 0 && !pend.compassionPhoto ? 'Perfil' : '',
                pend.gifts > 0 ? 'Presente' : '',
              ].filter(Boolean);
              const signed = Boolean(g.guardianSigned);
              const delivered = String(g.status || '').trim().toLowerCase() === 'entregue';
              const notDelivered = isNotDeliveredStatus(g.status);

              return (
                <tr key={g.id}>
                  <td data-label="Participante">
                    <div className="person-cell">
                      <ParticipantAvatar person={p} profile={profile} />
                      <span>
                        <strong>{p.name}<CompassionPendingIcons personId={p.id} summary={state.participantPendingSummary} /></strong>
                        <small>{[p.codeBr, p.codeVps].filter(Boolean).join(' · ')}</small>
                        <small>
                          {classLabel} · Prof.: {teacherName}
                        </small>
                      </span>
                    </div>
                  </td>
                  <td data-label="Presente e Situação">
                    <div className="gift-status-cell">
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        <strong>{g.description || g.giftCode}</strong>
                        {isChristmasGift(g) && <span className="badge purple">Natal</span>}
                      </div>
                      <small>{g.giftCode}{g.due ? ` · Prazo: ${g.due.split('-').reverse().join('/')}` : ''}</small>
                      <div className="gift-check-group">
                        {canSave ? (
                          <label className={'badge gift-check-pill ' + (signed ? 'green' : 'gray')}>
                            <input
                              type="checkbox"
                              checked={signed}
                              disabled={busy || signingId === g.id}
                              aria-label={`Assinado: ${p.name}`}
                              onChange={(e) => updateGuardianSignature(g, e.currentTarget.checked)}
                            />
                            <span>Assinado</span>
                          </label>
                        ) : (
                          <span className={'badge ' + (signed ? 'green' : 'gray')}>
                            {signed ? 'Assinado' : 'Sem assinatura'}
                          </span>
                        )}
                        {canMarkDelivered ? (
                          <>
                            <label className={'badge gift-check-pill ' + (delivered ? 'blue' : 'gray')}>
                              <input
                                type="checkbox"
                                checked={delivered}
                                disabled={busy || deliveringId === g.id}
                                aria-label={`Entregue: ${p.name}`}
                                onChange={(e) => updateGiftDeliveryStatus(g, e.currentTarget.checked ? 'entregue' : 'pendente')}
                              />
                              <span>Entregue</span>
                            </label>
                            <label className={'badge gift-check-pill ' + (notDelivered ? 'red' : 'gray')}>
                              <input
                                type="checkbox"
                                checked={notDelivered}
                                disabled={busy || deliveringId === g.id}
                                aria-label={`Não entregue: ${p.name}`}
                                onChange={(e) => updateGiftDeliveryStatus(g, e.currentTarget.checked ? 'nao_entregue' : 'pendente')}
                              />
                              <span>Não entregue</span>
                            </label>
                          </>
                        ) : (
                          <span className={'badge ' + (delivered ? 'blue' : notDelivered ? 'red' : 'gray')}>
                            {delivered ? 'Entregue' : notDelivered ? 'Não entregue' : 'Pendente'}
                          </span>
                        )}
                      </div>
                      {(signed && g.guardianSignedAt) || (delivered && g.deliveredAt) || (notDelivered && g.notDeliveredAt) ? (
                        <div className="gift-check-meta">
                          {signed && g.guardianSignedAt && (
                            <span>
                              Assinado: {formatSignedDate(g.guardianSignedAt)}
                              {g.guardianSignedBy ? ` (${firstName(g.guardianSignedBy)})` : ''}
                            </span>
                          )}
                          {delivered && g.deliveredAt && (
                            <span>
                              Entregue: {formatSignedDate(g.deliveredAt)}
                              {g.deliveredBy ? ` (${firstName(g.deliveredBy)})` : ''}
                            </span>
                          )}
                          {notDelivered && g.notDeliveredAt && (
                            <span>
                              Não entregue: {formatSignedDate(g.notDeliveredAt)}
                              {g.notDeliveredBy ? ` (${firstName(g.notDeliveredBy)})` : ''}
                            </span>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </td>
                  <td data-label="Pendências">
                    {pend.hasPending ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                        <span className="badge amber">Com pendência ativa</span>
                        {!isTeacher && pendTags.length > 0 && <small>{pendTags.join(' · ')}</small>}
                        {isTeacher && <small>Precisa regularizar antes da entrega</small>}
                      </div>
                    ) : (
                      <span className="badge green">Sem pendências</span>
                    )}
                  </td>
                  <td data-label="WhatsApp">
                    <div className="gift-wa-actions">
                      <button
                        type="button"
                        className="button primary"
                        onClick={() => openWhatsAppDirect(p, g)}
                        title={phoneDigits ? `Abrir WhatsApp (${p.phone})` : 'Sem telefone cadastrado — abrir prévia para copiar'}
                      >
                        <MessageCircle size={15} /> {phoneDigits ? 'WhatsApp' : 'Ver mensagem'}
                      </button>
                      <button type="button" className="button" onClick={() => openMessagePreview(p, g)}>
                        Prévia / copiar
                      </button>
                      {canFullEdit && (
                        <button type="button" className="button" onClick={() => setEditing({ ...g })}>
                          Atualizar
                        </button>
                      )}
                    </div>
                    <small style={{ display: 'block', marginTop: 4 }}>
                      {p.guardian || p.mother || p.father || 'Responsável não informado'}
                      {p.phone ? ` · ${p.phone}` : ' · Sem telefone'}
                    </small>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!filtered.length && (
          <p className="empty">
            {canImport
              ? 'Nenhum presente encontrado neste filtro. Clique em "Importar Presente de Natal (PDF / Excel)" para carregar a lista.'
              : 'Nenhum presente cadastrado para as suas turmas neste filtro.'}
          </p>
        )}
      </div>
      )}

      {/* Modal: Prévia / edição / cópia da mensagem de WhatsApp */}
      {msgModal && (
        <div className="scrim" onClick={() => setMsgModal(null)}>
          <section className="dialog" role="dialog" aria-modal="true" aria-label="Mensagem WhatsApp — Presente de Natal" onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <small>PRESENTE DE NATAL · WHATSAPP</small>
                <h2>{msgModal.person.name}</h2>
              </div>
              <button className="icon-btn" aria-label="Fechar" onClick={() => setMsgModal(null)}>
                <X size={20} />
              </button>
            </header>
            <p className="muted" style={{ marginBottom: 10 }}>
              Responsável: <strong>{msgModal.person.guardian || msgModal.person.mother || 'Não informado'}</strong> · Telefone:{' '}
              <strong>{msgModal.person.phone || 'Não cadastrado'}</strong> · Remetente: <strong>{msgModal.senderName}</strong>
            </p>
            <label className="field wide">
              <span>Texto da mensagem (pode ajustar antes de enviar)</span>
              <textarea
                rows={7}
                value={msgModal.text}
                onChange={(e) => setMsgModal({ ...msgModal, text: e.target.value, copied: false })}
              />
            </label>
            <div className="modal-actions" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(msgModal.text);
                    setMsgModal({ ...msgModal, copied: true });
                  } catch {
                    setMsgModal({ ...msgModal, copied: false });
                  }
                }}
              >
                {msgModal.copied ? <Check size={16} /> : <Copy size={16} />} {msgModal.copied ? 'Copiado!' : 'Copiar texto'}
              </button>
              {msgModal.phoneDigits ? (
                <a
                  className="button primary"
                  href={`https://wa.me/${msgModal.phoneDigits}?text=${encodeURIComponent(msgModal.text)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle size={16} /> Abrir no WhatsApp
                </a>
              ) : (
                <span className="badge amber">Cadastre o telefone para abrir direto no WhatsApp</span>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Modal: Importar Presente de Natal (PDF ou Excel) */}
      {xmasOpen && (
        <div className="scrim" onClick={() => !xmasBusy && setXmasOpen(false)}>
          <section className="dialog" role="dialog" aria-modal="true" aria-label="Importar Presente de Natal" onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <small>PRESENTE DE NATAL</small>
                <h2>Importar lista (PDF ou Excel)</h2>
              </div>
              <button className="icon-btn" aria-label="Fechar" onClick={() => !xmasBusy && setXmasOpen(false)}>
                <X size={20} />
              </button>
            </header>

            <p className="notice" style={{ marginBottom: 12 }}>
              Envie o <strong>PDF</strong> ou <strong>Excel/CSV</strong> com os códigos dos participantes (<code>BR0665...</code> ou <code>VPS0665...</code>). O sistema identifica cada criança, vincula à lista de <strong>Presente de Natal</strong> e já libera o botão do WhatsApp para você e para cada professora.
            </p>

            <label className="dropzone" style={{ marginBottom: 12 }}>
              <Upload size={28} />
              <strong>{xmasFileName || 'Clique ou arraste o PDF / Excel de Presente de Natal'}</strong>
              <span>Aceita .PDF, .XLSX ou .CSV · correspondência exata por código</span>
              <input
                type="file"
                accept=".pdf,.xlsx,.csv"
                className="file-input"
                disabled={xmasBusy}
                onChange={(e) => {
                  handleChristmasFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>

            {xmasBusy && <p className="notice">Processando arquivo e conferindo participantes…</p>}
            {xmasError && <p className="notice" style={{ borderColor: 'var(--danger, #c62828)' }}>{xmasError}</p>}

            {xmasPreview && (
              <div>
                <p className="notice">
                  <strong>{xmasPreview.plan.length}</strong> participante(s) encontrado(s) ·{' '}
                  <strong>{xmasPreview.errors.length}</strong> aviso(s).
                </p>
                {xmasPreview.errors.length > 0 && (
                  <div style={{ marginBottom: 10 }}>
                    <ul className="error-list">
                      {xmasPreview.errors.slice(0, 10).map((err: Row, i: number) => (
                        <li key={i}>
                          Linha {err.line}: {err.message}
                        </li>
                      ))}
                    </ul>
                    {xmasPreview.plan.length > 0 && (
                      <button
                        type="button"
                        className="button"
                        disabled={xmasBusy}
                        onClick={async () => {
                          const badLines = new Set(xmasPreview.errors.map((e: Row) => Number(e.line)));
                          const cleaned = xmasRows.filter((_, idx) => !badLines.has(idx + 2));
                          setXmasBusy(true);
                          try {
                            setXmasRows(cleaned);
                            setXmasPreview(await request({ action: 'importPreview', kind: 'gifts', rows: cleaned }));
                          } catch (e: any) {
                            setXmasError(e?.message || 'Erro ao revalidar.');
                          } finally {
                            setXmasBusy(false);
                          }
                        }}
                      >
                        Remover {xmasPreview.errors.length} linha(s) com aviso e manter {xmasPreview.plan.length} válido(s)
                      </button>
                    )}
                  </div>
                )}
                <div className="table-wrap" style={{ maxHeight: 260, overflow: 'auto', marginBottom: 12 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Código</th>
                        <th>Participante</th>
                        <th>Operação</th>
                        <th>Presente</th>
                      </tr>
                    </thead>
                    <tbody>
                      {xmasPreview.plan.map((item: Row) => (
                        <tr key={item.line}>
                          <td>{item.code}</td>
                          <td>{item.label}</td>
                          <td>
                            <span className={'badge ' + (item.operation === 'criar' ? 'green' : 'amber')}>{item.operation}</span>
                          </td>
                          <td>{item.details?.presente || 'Presente de Natal'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="modal-actions">
                  <button type="button" className="button" onClick={() => setXmasOpen(false)} disabled={xmasBusy}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="button primary"
                    disabled={xmasBusy || !!xmasPreview.errors.length || !xmasPreview.plan.length}
                    onClick={confirmChristmasImport}
                  >
                    <Check size={16} /> Confirmar importação ({xmasPreview.plan.length})
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Modal: Atualizar presente */}
      {editing && (
        <div className="scrim" onClick={() => setEditing(null)}>
          <section className="dialog" role="dialog" aria-modal="true" aria-label="Presente" onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <small>PRESENTES</small>
                <h2>{editing.giftCode}</h2>
              </div>
              <button className="icon-btn" aria-label="Fechar" onClick={() => setEditing(null)}>
                <X size={20} />
              </button>
            </header>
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
                <label className="field wide">
                  <span>Assinatura do responsável</span>
                  <select
                    value={editing.guardianSigned ? 'signed' : 'unsigned'}
                    onChange={(e) => setEditing({ ...editing, guardianSigned: e.target.value === 'signed' })}
                  >
                    <option value="unsigned">Sem assinatura</option>
                    <option value="signed">Assinado</option>
                  </select>
                </label>
                <label className="field wide">
                  <span>Categoria</span>
                  <select
                    value={editing.category || (isChristmasGift(editing) ? 'natal' : 'padrinho')}
                    onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  >
                    <option value="natal">Presente de Natal</option>
                    <option value="padrinho">Presente de Padrinho</option>
                  </select>
                </label>
                {[
                  ['description', 'Descrição'],
                  ['status', 'Situação (ex.: pendente, entregue)'],
                  ['pending', 'Pendências do presente'],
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
              <div className="modal-actions">
                <button type="button" className="button" onClick={() => setEditing(null)}>
                  Cancelar
                </button>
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
