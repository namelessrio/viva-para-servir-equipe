'use client';
import { useMemo, useState } from 'react';
import { Check, CheckCircle2, Copy, FileSpreadsheet, Gift, MessageCircle, PackageCheck, PenLine, Search, Upload, X } from 'lucide-react';
import ParticipantAvatar from './participant-avatar';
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
  const [viewMode, setViewMode] = useState<'assinaturas' | 'entrega'>('assinaturas');
  const [pendingFilter, setPendingFilter] = useState<'all' | 'pending' | 'clear'>('all');
  const [signedFilter, setSignedFilter] = useState<'all' | 'signed' | 'unsigned'>('all');
  const [deliveryFilter, setDeliveryFilter] = useState<'all' | 'delivered' | 'pending'>('all');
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
  const canMarkDelivered = canSave && !isTeacher;
  const canFullEdit = canSave && !isTeacher && !isAnaOrRamon;

  const peopleById = useMemo(
    () => new Map<string, Row>((state.people || []).map((p: Row) => [p.id, p])),
    [state.people]
  );
  const classesById = useMemo(
    () => new Map<string, Row>((state.classes || []).map((c: Row) => [c.id, c])),
    [state.classes]
  );

  const person = (id: string): Row => peopleById.get(id) || { id, name: 'Cadastro arquivado', status: 'inativo' };

  function resolveTeacherForPerson(p: Row): { classLabel: string; teacherName: string; regularClassName: string; regularSchedule: string } {
    const personClasses = (p.classIds || []).map((cid: string) => classesById.get(cid)).filter(Boolean) as Row[];
    const regular = personClasses.find((c) => c.type === 'regular' || c.type === 'lar') || personClasses[0];
    const classLabel = personClasses.map((c) => c.name).join(', ') || 'Sem turma';
    const teacherName = isTeacher
      ? state.actor?.name || 'Equipe'
      : regular?.teacher || state.actor?.name || 'Equipe';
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
    return [...(state.classes || [])].sort((a, b) => order(a) - order(b) || String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
  }, [state.classes]);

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
  const deliveredInScope = useMemo(
    () => baseScoped.filter((g: Row) => String(g.status || '').trim().toLowerCase() === 'entregue').length,
    [baseScoped]
  );
  const undeliveredInScope = baseScoped.length - deliveredInScope;
  const deliveredPercent = baseScoped.length > 0 ? Math.round((deliveredInScope / baseScoped.length) * 100) : 0;

  const filtered = useMemo(() => {
    const list = baseScoped.filter((g: Row) => {
      const signed = Boolean(g.guardianSigned);
      const delivered = String(g.status || '').trim().toLowerCase() === 'entregue';
      if (signedFilter === 'signed' && !signed) return false;
      if (signedFilter === 'unsigned' && signed) return false;
      if (deliveryFilter === 'delivered' && !delivered) return false;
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
  }, [baseScoped, signedFilter, deliveryFilter]);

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

  async function updateGiftDelivery(g: Row, nextDelivered: boolean) {
    const curDelivered = String(g.status || '').trim().toLowerCase() === 'entregue';
    if (!canMarkDelivered || curDelivered === nextDelivered) return;
    setDeliveringId(g.id);
    try {
      await act(
        {
          action: 'save',
          kind: 'gifts',
          data: {
            ...g,
            status: nextDelivered ? 'entregue' : 'pendente',
          },
        },
        nextDelivered ? 'Presente marcado como entregue!' : 'Entrega marcada como pendente.'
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
      return {
        'Código': [p.codeBr, p.codeVps].filter(Boolean).join(' / ') || p.id,
        'Participante': p.name || '',
        'Assinatura do responsável': signed ? 'Assinado' : 'Sem assinatura',
        'Assinado em': signed ? formatSignedDate(g.guardianSignedAt) : '',
        'Assinado por': signed ? g.guardianSignedBy || '' : '',
        'Entrega do presente': delivered ? 'Entregue' : 'Pendente',
        'Entregue em': delivered ? formatSignedDate(g.deliveredAt) : '',
        'Entregue por': delivered ? g.deliveredBy || '' : '',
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
        {canMarkDelivered && (
          <div className="tabs" style={{ marginBottom: 0 }}>
            <button
              type="button"
              className={viewMode === 'assinaturas' ? 'active' : ''}
              onClick={() => setViewMode('assinaturas')}
            >
              <PenLine size={14} style={{ marginRight: 5, verticalAlign: -2 }} />
              Presentes e Assinaturas ({signedInScope}/{baseScoped.length})
            </button>
            <button
              type="button"
              className={viewMode === 'entrega' ? 'active' : ''}
              onClick={() => setViewMode('entrega')}
            >
              <PackageCheck size={14} style={{ marginRight: 5, verticalAlign: -2 }} />
              Entrega de Presentes ({deliveredInScope}/{baseScoped.length})
            </button>
          </div>
        )}
      </div>

      {/* Resumo unificado: Assinaturas + Entregas em tempo real */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: 10,
          marginBottom: 14,
        }}
      >
        <button
          type="button"
          onClick={() => {
            setSignedFilter('all');
            setDeliveryFilter('all');
          }}
          style={{
            textAlign: 'left',
            padding: '10px 14px',
            borderRadius: 12,
            border: signedFilter === 'all' && deliveryFilter === 'all' ? '2px solid var(--brand, #6743a2)' : '1px solid var(--line, #e5e7eb)',
            background: 'var(--surface-2, rgba(103,67,162,0.05))',
            cursor: 'pointer',
          }}
        >
          <small style={{ display: 'block', opacity: 0.75, fontWeight: 600 }}>TOTAL NO FILTRO</small>
          <strong style={{ fontSize: 20, display: 'block' }}>{baseScoped.length}</strong>
          <small>{selectedClasses.length ? `${selectedClasses.length} turma(s)` : 'Todas as turmas'}</small>
        </button>
        <button
          type="button"
          onClick={() => setSignedFilter(signedFilter === 'signed' ? 'all' : 'signed')}
          style={{
            textAlign: 'left',
            padding: '10px 14px',
            borderRadius: 12,
            border: signedFilter === 'signed' ? '2px solid #15803d' : '1px solid rgba(21,128,61,0.35)',
            background: 'rgba(21,128,61,0.08)',
            cursor: 'pointer',
          }}
        >
          <small style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#15803d', fontWeight: 700 }}>
            <CheckCircle2 size={14} /> ASSINADOS
          </small>
          <strong style={{ fontSize: 20, display: 'block', color: '#15803d' }}>
            {signedInScope} <span style={{ fontSize: 13, fontWeight: 600 }}>({signedPercent}%)</span>
          </strong>
          <small>{unsignedInScope} sem assinatura</small>
        </button>
        <button
          type="button"
          onClick={() => setDeliveryFilter(deliveryFilter === 'delivered' ? 'all' : 'delivered')}
          style={{
            textAlign: 'left',
            padding: '10px 14px',
            borderRadius: 12,
            border: deliveryFilter === 'delivered' ? '2px solid #1d4ed8' : '1px solid rgba(29,78,216,0.35)',
            background: 'rgba(29,78,216,0.08)',
            cursor: 'pointer',
          }}
        >
          <small style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#1d4ed8', fontWeight: 700 }}>
            <PackageCheck size={14} /> ENTREGUES
          </small>
          <strong style={{ fontSize: 20, display: 'block', color: '#1d4ed8' }}>
            {deliveredInScope} <span style={{ fontSize: 13, fontWeight: 600 }}>({deliveredPercent}%)</span>
          </strong>
          <small>Clique para ver entregues</small>
        </button>
        <button
          type="button"
          onClick={() => setDeliveryFilter(deliveryFilter === 'pending' ? 'all' : 'pending')}
          style={{
            textAlign: 'left',
            padding: '10px 14px',
            borderRadius: 12,
            border: deliveryFilter === 'pending' ? '2px solid #c2410c' : '1px solid rgba(194,65,12,0.35)',
            background: 'rgba(194,65,12,0.08)',
            cursor: 'pointer',
          }}
        >
          <small style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#c2410c', fontWeight: 700 }}>
            <Gift size={14} /> FALTA ENTREGAR
          </small>
          <strong style={{ fontSize: 20, display: 'block', color: '#c2410c' }}>{undeliveredInScope}</strong>
          <small>Clique para ver pendentes</small>
        </button>
      </div>

      <div className="filters">
        <label className="search" style={{ flex: 1, minWidth: 220 }}>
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
        <div
          style={{
            marginBottom: 14,
            padding: '10px 12px',
            borderRadius: 12,
            border: '1px solid var(--line, #e5e7eb)',
            background: 'var(--surface-2, rgba(103,67,162,0.03))',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <strong style={{ fontSize: 13 }}>
              Filtrar turmas {selectedClasses.length > 0 ? `(${selectedClasses.length} selecionada${selectedClasses.length === 1 ? '' : 's'})` : '(todas)'}:
            </strong>
            <button
              type="button"
              className={'button' + (selectedClasses.length === 0 ? ' primary' : '')}
              style={{ padding: '4px 10px', fontSize: 12 }}
              onClick={() => setSelectedClasses([])}
            >
              Todas
            </button>
            {regularAHIds.length > 0 && (
              <button
                type="button"
                className="button"
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => setSelectedClasses(regularAHIds)}
              >
                Turmas A a H
              </button>
            )}
            {larClassIds.length > 0 && (
              <button
                type="button"
                className="button"
                style={{ padding: '4px 10px', fontSize: 12 }}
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
                Limpar turmas
              </button>
            )}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {sortedClasses.map((c: Row) => {
              const active = selectedClasses.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleClassFilter(c.id)}
                  aria-pressed={active}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: active ? 700 : 500,
                    cursor: 'pointer',
                    border: active ? '1.5px solid var(--brand, #6743a2)' : '1px solid var(--line, #d1d5db)',
                    background: active ? 'var(--brand, #6743a2)' : 'transparent',
                    color: active ? '#fff' : 'inherit',
                  }}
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
            <PackageCheck size={17} /> Pesquise pelo <strong>nome da criança</strong>, <strong>código BR</strong> ou <strong>código VPS</strong>, confira o código no presente e toque em <strong>Marcar como entregue</strong>. Tudo reflete na hora para toda a equipe.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
            {filtered.map((g: Row) => {
              const p = person(g.personId);
              const { classLabel, teacherName } = resolveTeacherForPerson(p);
              const signed = Boolean(g.guardianSigned);
              const delivered = String(g.status || '').trim().toLowerCase() === 'entregue';
              const isDelivering = deliveringId === g.id;
              const isSigning = signingId === g.id;
              const pend = state.participantPendingSummary?.[p.id] || { hasPending: false };
              const participantCode = [p.codeBr, p.codeVps].filter(Boolean).join(' · ') || 'Sem código';
              return (
                <article
                  key={g.id}
                  style={{
                    padding: 14,
                    borderRadius: 14,
                    border: delivered ? '2px solid #1d4ed8' : '1px solid var(--line, #e5e7eb)',
                    background: delivered ? 'rgba(29,78,216,0.06)' : 'var(--surface, #fff)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div className="person-cell" style={{ alignItems: 'center' }}>
                    <ParticipantAvatar person={p} profile={profile} />
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', fontSize: 15 }}>{p.name}</strong>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 3 }}>
                        <span className="badge purple" style={{ fontSize: 12, fontWeight: 700 }}>{participantCode}</span>
                        <span className="badge gray" style={{ fontSize: 11.5 }}>{classLabel}</span>
                      </div>
                      <small style={{ display: 'block', marginTop: 2 }}>
                        Prof.: {teacherName} · Presente: <strong>{g.giftCode || g.description}</strong>
                      </small>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <span className={'badge ' + (signed ? 'green' : 'amber')}>
                      {signed ? 'Assinado ✓' : 'Sem assinatura'}
                    </span>
                    {pend.hasPending ? (
                      <span className="badge amber">Com pendência</span>
                    ) : (
                      <span className="badge green">Sem pendências</span>
                    )}
                    {!signed && (
                      <button
                        type="button"
                        className="text-button"
                        style={{ fontSize: 12, padding: '2px 4px' }}
                        disabled={busy || isSigning}
                        onClick={() => updateGuardianSignature(g, true)}
                      >
                        Marcar assinado
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 'auto' }}>
                    <button
                      type="button"
                      className={'button ' + (delivered ? '' : 'primary')}
                      disabled={busy || isDelivering}
                      onClick={() => updateGiftDelivery(g, !delivered)}
                      style={{
                        flex: 1,
                        justifyContent: 'center',
                        padding: '10px 14px',
                        fontWeight: 700,
                        ...(delivered
                          ? { background: '#dbeafe', color: '#1d4ed8', borderColor: '#1d4ed8' }
                          : {}),
                      }}
                    >
                      {delivered ? (
                        <>
                          <Check size={16} /> Entregue ✓ (desfazer)
                        </>
                      ) : (
                        <>
                          <PackageCheck size={16} /> Marcar como entregue
                        </>
                      )}
                    </button>
                  </div>
                  {delivered && (g.deliveredAt || g.deliveredBy) && (
                    <small style={{ color: '#1d4ed8', fontSize: 11.5 }}>
                      Entregue{g.deliveredAt ? ` em ${formatSignedDate(g.deliveredAt)}` : ''}
                      {g.deliveredBy ? ` por ${firstName(g.deliveredBy)}` : ''}
                    </small>
                  )}
                </article>
              );
            })}
          </div>
          {!filtered.length && <p className="empty">Nenhum presente encontrado neste filtro.</p>}
        </div>
      ) : (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Participante / Turma</th>
              <th>Assinatura do responsável</th>
              <th>Presente e Entrega</th>
              <th>Pendências do participante</th>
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
                pend.letters > 0 ? `Carta (${pend.letters})` : '',
                !isTeacher && pend.health > 0 ? `Médico (${pend.health})` : '',
                pend.profileUpdate > 0 ? 'Perfil' : '',
                pend.gifts > 0 ? 'Presente' : '',
              ].filter(Boolean);
              const delivered = String(g.status || '').trim().toLowerCase() === 'entregue';

              return (
                <tr key={g.id}>
                  <td>
                    <div className="person-cell">
                      <ParticipantAvatar person={p} profile={profile} />
                      <span>
                        <strong>{p.name}</strong>
                        <small>{[p.codeBr, p.codeVps].filter(Boolean).join(' · ')}</small>
                        <small>
                          {classLabel} · Prof.: {teacherName}
                        </small>
                      </span>
                    </div>
                  </td>
                  <td>
                    {(() => {
                      const signed = Boolean(g.guardianSigned);
                      const isUpdating = signingId === g.id;
                      if (!canSave) {
                        return (
                          <span className={'badge ' + (signed ? 'green' : 'amber')}>
                            {signed ? 'Assinado' : 'Sem assinatura'}
                          </span>
                        );
                      }
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                          <select
                            aria-label={`Assinatura do responsável de ${p.name}`}
                            value={signed ? 'signed' : 'unsigned'}
                            disabled={busy || isUpdating}
                            onChange={(e) => updateGuardianSignature(g, e.target.value === 'signed')}
                            style={{
                              padding: '6px 28px 6px 10px',
                              borderRadius: 999,
                              fontWeight: 700,
                              fontSize: 12.5,
                              cursor: 'pointer',
                              border: signed ? '1.5px solid #15803d' : '1.5px solid #c2410c',
                              backgroundColor: signed ? '#dcfce7' : '#ffedd5',
                              color: signed ? '#166534' : '#9a3412',
                              minWidth: 145,
                            }}
                          >
                            <option value="unsigned">Sem assinatura</option>
                            <option value="signed">Assinado ✓</option>
                          </select>
                          {signed && g.guardianSignedAt && (
                            <small style={{ color: '#15803d', fontSize: 11.5 }}>
                              Em {formatSignedDate(g.guardianSignedAt)}
                              {g.guardianSignedBy ? ` · ${firstName(g.guardianSignedBy)}` : ''}
                            </small>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                      <strong>{g.description || g.giftCode}</strong>
                      <small>{g.giftCode}</small>
                      {canMarkDelivered ? (
                        <select
                          aria-label={`Entrega do presente de ${p.name}`}
                          value={delivered ? 'entregue' : 'pendente'}
                          disabled={busy || deliveringId === g.id}
                          onChange={(e) => updateGiftDelivery(g, e.target.value === 'entregue')}
                          style={{
                            padding: '5px 26px 5px 10px',
                            borderRadius: 999,
                            fontWeight: 700,
                            fontSize: 12,
                            cursor: 'pointer',
                            border: delivered ? '1.5px solid #1d4ed8' : '1.5px solid #d97706',
                            backgroundColor: delivered ? '#dbeafe' : '#fef3c7',
                            color: delivered ? '#1e40af' : '#92400e',
                            minWidth: 132,
                          }}
                        >
                          <option value="pendente">Pendente</option>
                          <option value="entregue">Entregue ✓</option>
                        </select>
                      ) : (
                        <div>
                          {isChristmasGift(g) && <span className="badge purple">Natal</span>}{' '}
                          <span className={'badge ' + (delivered ? 'blue' : 'amber')}>{delivered ? 'Entregue' : g.status}</span>
                        </div>
                      )}
                      {delivered && (g.deliveredAt || g.deliveredBy) && (
                        <small style={{ color: '#1d4ed8', fontSize: 11.5 }}>
                          Em {formatSignedDate(g.deliveredAt)}
                          {g.deliveredBy ? ` · ${firstName(g.deliveredBy)}` : ''}
                        </small>
                      )}
                      {g.due && <small>Prazo: {g.due.split('-').reverse().join('/')}</small>}
                    </div>
                  </td>
                  <td>
                    {pend.hasPending ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span className="badge amber">Com pendência ativa</span>
                        {!isTeacher && pendTags.length > 0 && <small>{pendTags.join(' · ')}</small>}
                        {isTeacher && <small>Precisa regularizar antes da entrega</small>}
                      </div>
                    ) : (
                      <span className="badge green">Sem pendências</span>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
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
