'use client';
import { useMemo, useState } from 'react';
import { Check, Copy, Gift, MessageCircle, Upload, X } from 'lucide-react';
import ParticipantAvatar from './participant-avatar';
import { readSpreadsheet } from './spreadsheets';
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
  const [pendingFilter, setPendingFilter] = useState<'all' | 'pending' | 'clear'>('all');
  const [classFilter, setClassFilter] = useState('');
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeGifts.filter((g: Row) => {
      if (effectiveScope === 'natal' && !isChristmasGift(g)) return false;
      const p = person(g.personId);
      const pend = state.participantPendingSummary?.[p.id] || { hasPending: false, letters: 0, health: 0, profileUpdate: 0, gifts: 0 };
      if (pendingFilter === 'pending' && !pend.hasPending) return false;
      if (pendingFilter === 'clear' && pend.hasPending) return false;
      if (classFilter && !(p.classIds || []).includes(classFilter)) return false;
      if (q) {
        const hay = `${g.giftCode || ''} ${g.description || ''} ${p.name || ''} ${p.codeBr || ''} ${p.codeVps || ''} ${p.guardian || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeGifts, effectiveScope, query, pendingFilter, classFilter, state.participantPendingSummary]);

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
        {canImport && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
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
          </div>
        )}
      </div>

      <div className="tabs" style={{ marginBottom: 12 }}>
        <button className={effectiveScope === 'natal' ? 'active' : ''} onClick={() => setScope('natal')}>
          Presente de Natal ({christmasCount})
        </button>
        <button className={effectiveScope === 'todos' ? 'active' : ''} onClick={() => setScope('todos')}>
          Todos os presentes ({activeGifts.length})
        </button>
      </div>

      <div className="filters">
        <input
          aria-label="Buscar presente"
          placeholder="Buscar por participante, código ou presente"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select aria-label="Filtrar por pendências" value={pendingFilter} onChange={(e) => setPendingFilter(e.target.value as any)}>
          <option value="all">Todas as pendências</option>
          <option value="pending">Com pendências ativas</option>
          <option value="clear">Sem pendências</option>
        </select>
        {!isTeacher && (state.classes || []).length > 0 && (
          <select aria-label="Filtrar por turma" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
            <option value="">Todas as turmas / professoras</option>
            {(state.classes || []).map((c: Row) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.teacher ? `· ${c.teacher}` : ''}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Participante / Turma</th>
              <th>Presente</th>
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
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <strong>{g.description || g.giftCode}</strong>
                      <small>{g.giftCode}</small>
                      <div>
                        {isChristmasGift(g) && <span className="badge purple">Natal</span>}{' '}
                        <span className={'badge ' + (g.status === 'entregue' ? 'green' : 'amber')}>{g.status}</span>
                      </div>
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
                      {canSave && (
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
