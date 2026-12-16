'use client';
import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  MessageCircle,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  ArrowRightLeft,
  X,
  Save,
  Lock,
  Upload,
  Sparkles,
  Check,
  ChevronLeft,
  Pencil,
  Users,
} from 'lucide-react';
import { age } from '../server/policy';
import { formatAttendanceShiftsBlock, getNextAttendanceShifts } from '../server/attendance-shifts';
import {
  BR_BENEFIT_OPTIONS,
  BR_BREASTFEEDING_OPTIONS,
  BR_CAREGIVER_EDU_OPTIONS,
  BR_CAREGIVER_HEALTH_OPTIONS,
  BR_CHRISTIAN_ACTIVITIES_OPTIONS,
  BR_CHRONIC_OPTIONS,
  BR_DISABILITIES_OPTIONS,
  BR_DUTIES_OPTIONS,
  BR_EMPLOYMENT_FEMALE_OPTIONS,
  BR_EMPLOYMENT_MALE_OPTIONS,
  BR_FAMILY_RELIGION_OPTIONS,
  BR_LIKES_OPTIONS,
  BR_LITERACY_OPTIONS,
  BR_MAJOR_OPTIONS,
  BR_MARITAL_OPTIONS,
  BR_MENTAL_OPTIONS,
  BR_NOTE_TYPE_OPTIONS,
  BR_NOTE_VISIBILITY_OPTIONS,
  BR_NOT_ENROLLED_REASONS,
  BR_PROJECT_ACTIVITIES_OPTIONS,
  BR_RELIGION_OPTIONS,
  BR_SUBJECTS_OPTIONS,
  BR_VOCATIONAL_OPTIONS,
  DEFAULT_MINIMUM_WAGE,
  PPI_QUESTIONS,
  applySharedFamilyData,
  buildPpiHouseholdRows,
  computeBrDerived,
  evaluateBrCompleteness,
  findMatchingFamilyRecords,
  inferPpiFromForm,
  listKnownFamilySources,
  normalizeBenefitName,
  normalizeBrCodeInput,
  normalizeBrStaffName,
  resolveHouseholdMembers,
} from '../server/br-registrations';
import { downloadBrFullPacketPdf } from './br-documents';
import {
  applySmartImportToForm,
  extractFromSpreadsheetFile,
  extractFromText,
  type PersonRoleTarget,
  type SmartImportBundle,
} from './br-smart-import';

type Row = Record<string, any>;

const TABS = [
  { id: 'import', label: 'Texto Guia' },
  { id: 'id', label: 'Identificação' },
  { id: 'address', label: 'Endereço' },
  { id: 'family', label: 'Família' },
  { id: 'household', label: 'Moradores' },
  { id: 'school', label: 'Passatempos, escola e fé' },
  { id: 'health', label: 'Saúde e hábitos' },
  { id: 'ppi', label: 'PPI (1–10)' },
  { id: 'terms', label: 'Renda, moradia e termos' },
  { id: 'homecare', label: 'Atendimento no lar' },
];

function MultiChecks({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: unknown;
  onChange: (next: string[]) => void;
}) {
  const selected = Array.isArray(value) ? value.map(String) : [];
  const normVal = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  const isChecked = (opt: string) => selected.some((s) => normVal(s) === normVal(opt));
  const toggle = (opt: string) => {
    if (isChecked(opt)) onChange(selected.filter((s) => normVal(s) !== normVal(opt)));
    else onChange([...selected, opt]);
  };
  return (
    <div className="field wide">
      <span>
        {label} {selected.length > 0 ? `(${selected.length} selecionado(s))` : '(opcional)'}
      </span>
      <div className="checks">
        {options.map((opt) => (
          <label key={opt}>
            <input type="checkbox" checked={isChecked(opt)} onChange={() => toggle(opt)} />
            {opt}
          </label>
        ))}
      </div>
    </div>
  );
}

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

function firstWhatsAppDigits(rawPhone: string): string {
  if (!rawPhone) return '';
  const first = String(rawPhone).split(/[\/;,|]/)[0] || '';
  let digits = first.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10 || digits.length === 11) digits = '55' + digits;
  return digits.length >= 12 ? digits : '';
}

function buildBrRegistrationWhatsAppMessage(params: {
  guardianName: string;
  beneficiaryName: string;
  unborn?: boolean;
  senderName: string;
  noProject?: Array<{ day?: string; groupId?: string }>;
}): string {
  const guardian = String(params.guardianName || 'responsável').trim().split(/\s+/)[0] || 'responsável';
  const senderFirst = String(params.senderName || 'Equipe').trim().split(/\s+/)[0] || 'Equipe';
  const beneficiary = String(params.beneficiaryName || '').trim();
  const shiftsBlock = formatAttendanceShiftsBlock(getNextAttendanceShifts(new Date(), params.noProject || []));
  const aboutLine = beneficiary
    ? `sobre a inscrição de *${beneficiary}* no projeto.`
    : `sobre a inscrição no projeto.`;
  const attendLine = params.unborn
    ? `Pedimos que compareça presencialmente ao projeto para finalizarmos o cadastro.`
    : `Pedimos que compareça presencialmente ao projeto, *trazendo a criança*, para finalizarmos o cadastro.`;
  return (
    `Olá, ${guardian}!\n` +
    `Aqui é ${senderFirst}, do *Projeto Viva para Servir*.\n\n` +
    `Estou entrando em contato ${aboutLine}\n` +
    `${attendLine}` +
    shiftsBlock
  );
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
  const [completenessFilter, setCompletenessFilter] = useState<'all' | 'complete' | 'pending'>('all');
  const [showTest, setShowTest] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [formTab, setFormTab] = useState('id');
  const dialogRef = useRef<HTMLElement | null>(null);
  const [activating, setActivating] = useState<{ mode: 'br' | 'vps'; reg: Row; classIds: string[]; reason: string } | null>(null);
  const [waFallback, setWaFallback] = useState<{ title: string; text: string; copied: boolean } | null>(null);
  const [quickCodeEdit, setQuickCodeEdit] = useState<{ reg: Row; codeBr: string } | null>(null);
  const [keepBlankCode, setKeepBlankCode] = useState(false);

  // Single text-guide state inside modal
  const [pasteText, setPasteText] = useState('');
  const [importBundle, setImportBundle] = useState<SmartImportBundle | null>(null);
  const [importFeedback, setImportFeedback] = useState('');
  const [syncFamilyOnSave, setSyncFamilyOnSave] = useState(true);
  const autoFilledFamilyKeyRef = useRef('');

  function resetImportState() {
    setPasteText('');
    setImportBundle(null);
    setImportFeedback('');
    setSyncFamilyOnSave(true);
    setKeepBlankCode(false);
    autoFilledFamilyKeyRef.current = '';
  }

  function applyFamilyMatchIfFound(candidateDraft: Row, overwrite = false): {
    next: Row;
    matched: ReturnType<typeof findMatchingFamilyRecords>;
    appliedFields: string[];
  } {
    const matched = findMatchingFamilyRecords(candidateDraft, rows, state.people || []);
    if (!matched.length) return { next: candidateDraft, matched, appliedFields: [] };
    const res = applySharedFamilyData(candidateDraft, matched[0], state.today, { overwrite });
    return { next: res.next, matched, appliedFields: res.appliedFields };
  }

  function makeNewDraft() {
    return {
      ...br.defaults,
      minimumWage: String(DEFAULT_MINIMUM_WAGE),
      unborn: false,
      codeBr: '',
      status: 'pré-cadastro',
      household: [
        { source: 'child', name: '', birth: '', age: '', relationship: 'Candidato', role: '', codeBr: '', isCaregiver: false },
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
  const statusScoped = realRows.filter((r) => {
    const st = r.status || 'pré-cadastro';
    if (statusFilter && statusFilter !== 'all' && st !== statusFilter) return false;
    return true;
  });
  const completeInScope = statusScoped.filter((r) => evaluateBrCompleteness(r, state.today).isComplete).length;
  const pendingInScope = statusScoped.length - completeInScope;

  const filtered = statusScoped.filter((r) => {
    if (completenessFilter !== 'all') {
      const comp = evaluateBrCompleteness(r, state.today);
      if (completenessFilter === 'complete' && !comp.isComplete) return false;
      if (completenessFilter === 'pending' && comp.isComplete) return false;
    }
    if (!search.trim()) return true;
    const hay = [r.codeBr, r.name, r.motherName, r.guardianName, r.completedBy, r.migratedCodeVps]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(search.toLowerCase());
  });

  const migratedVpsCount = rows.filter((r) => !r.isTest && r.status === 'migrado_vps').length;
  const preRealRows = rows.filter((r) => !r.isTest && (r.status || 'pré-cadastro') === 'pré-cadastro');
  const preCompleteCount = preRealRows.filter((r) => evaluateBrCompleteness(r, state.today).isComplete).length;
  const prePendingCount = preRealRows.length - preCompleteCount;

  function openRegistrationWhatsApp(r: Row) {
    const d = computeBrDerived(r, state.today);
    const guardian = r.guardianName || r.motherName || 'responsável';
    const text = buildBrRegistrationWhatsAppMessage({
      guardianName: guardian,
      beneficiaryName: r.name || '',
      unborn: d.unborn,
      senderName: state.actor?.name || 'Equipe',
      noProject: state.noProject || [],
    });
    const digits = firstWhatsAppDigits(r.guardianPhone || r.motherPhone || r.fatherPhone || '');
    if (digits) {
      window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    } else {
      setWaFallback({
        title: `${r.codeBr || 'Inscrição BR'} · ${r.name || guardian}`,
        text,
        copied: false,
      });
    }
  }

  function openNew() {
    resetImportState();
    setFormTab('import');
    setEditing(makeNewDraft());
  }

  function openEdit(r: Row) {
    resetImportState();
    setFormTab('id');
    const hydrated = {
      ...br.defaults,
      minimumWage: r.minimumWage || String(DEFAULT_MINIMUM_WAGE),
      ...r,
      completedBy: normalizeBrStaffName(r.completedBy || br.defaults.completedBy),
      ppiInterviewer: normalizeBrStaffName(r.ppiInterviewer || br.defaults.ppiInterviewer),
      witnessName: normalizeBrStaffName(r.witnessName),
      household: buildPpiHouseholdRows(r, state.today),
      ppiAnswers: { ...(r.ppiAnswers || {}) },
    };
    const { next, matched, appliedFields } = applyFamilyMatchIfFound(hydrated, false);
    if (matched.length) {
      autoFilledFamilyKeyRef.current = `${matched[0].id}:${next.guardianCpf || next.motherCpf || ''}`;
      if (appliedFields.length) {
        setImportFeedback(
          `Núcleo familiar encontrado (${matched[0].name} · ${matched[0].code}): ${appliedFields.length} campo(s) compartilhado(s) preenchido(s) automaticamente.`
        );
      }
    }
    setEditing(next);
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

  function handleSingleTextDrop(e: React.DragEvent<HTMLTextAreaElement>) {
    const droppedText = e.dataTransfer.getData('text/plain');
    if (droppedText) {
      e.preventDefault();
      setPasteText((prev) => (prev ? `${prev}\n${droppedText}` : droppedText));
      return;
    }
    const f = e.dataTransfer.files?.[0];
    if (f && (/text\//i.test(f.type) || /\.(txt|csv)$/i.test(f.name))) {
      e.preventDefault();
      f.text().then((txt) => setPasteText((prev) => (prev ? `${prev}\n${txt}` : txt)));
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
    const { next: fromImport, appliedFields, missingCore } = applySmartImportToForm(editing, importBundle, state.today);
    const fam = applyFamilyMatchIfFound(fromImport, false);
    if (fam.matched.length) {
      autoFilledFamilyKeyRef.current = `${fam.matched[0].id}:${fam.next.guardianCpf || fam.next.motherCpf || ''}`;
    }
    setEditing(fam.next);
    const famNote =
      fam.matched.length && fam.appliedFields.length
        ? ` Núcleo familiar de ${fam.matched[0].name} (${fam.matched[0].code}) completou +${fam.appliedFields.length} campo(s) compartilhado(s)!`
        : '';
    setImportFeedback(
      `Preenchidos automaticamente: ${appliedFields.length ? appliedFields.join(', ') : 'nenhum campo novo'}.` +
        famNote +
        (missingCore.length ? ` Ainda falta conferir/preencher: ${missingCore.join(', ')}.` : ' Principais campos preenchidos!')
    );
    setFormTab('id');
  }

  const currentTabIdx = TABS.findIndex((t) => t.id === formTab);
  const prevTab = currentTabIdx > 0 ? TABS[currentTabIdx - 1] : null;
  const nextTab = currentTabIdx >= 0 && currentTabIdx < TABS.length - 1 ? TABS[currentTabIdx + 1] : null;

  function analyzeAndApplyNow() {
    if (!editing || !pasteText.trim()) return null;
    const parsed = extractFromText(pasteText, 'Texto guia');
    if (!parsed.people.length && !parsed.address.street && !parsed.address.zip && !parsed.address.city) {
      setImportFeedback('Não encontrei campos reconhecíveis no texto. Confira ou pule para digitar manualmente.');
      return null;
    }
    setImportBundle(parsed);
    const { next: fromImport, appliedFields, missingCore } = applySmartImportToForm(editing, parsed, state.today);
    const fam = applyFamilyMatchIfFound(fromImport, false);
    if (fam.matched.length) {
      autoFilledFamilyKeyRef.current = `${fam.matched[0].id}:${fam.next.guardianCpf || fam.next.motherCpf || ''}`;
    }
    setEditing(fam.next);
    setPasteText('');
    const famNote =
      fam.matched.length && fam.appliedFields.length
        ? ` Núcleo familiar de ${fam.matched[0].name} (${fam.matched[0].code}) completou +${fam.appliedFields.length} campo(s) compartilhado(s)!`
        : '';
    setImportFeedback(
      `Preenchidos automaticamente (${appliedFields.length}): ${appliedFields.join(', ')}.` +
        famNote +
        (missingCore.length ? ` Confira/complete: ${missingCore.join(', ')}.` : ' Principais campos preenchidos!')
    );
    return fam.next;
  }

  async function saveEditing(e?: React.FormEvent, closeAfter = false) {
    if (e) e.preventDefault();
    if (!editing) return;
    // If user typed Texto Guia and clicked Save directly without clicking Analyze first, apply it automatically!
    let baseEditing = editing;
    if (formTab === 'import' && pasteText.trim()) {
      const parsed = extractFromText(pasteText, 'Texto guia');
      if (parsed.people.length || parsed.address.street || parsed.address.zip || parsed.address.city) {
        setImportBundle(parsed);
        const { next: fromImport, appliedFields } = applySmartImportToForm(editing, parsed, state.today);
        const fam = applyFamilyMatchIfFound(fromImport, false);
        baseEditing = fam.next;
        setPasteText('');
        if (appliedFields.length || fam.appliedFields.length) {
          setImportFeedback(
            `Texto guia distribuído automaticamente: ${appliedFields.join(', ')}.` +
              (fam.matched.length && fam.appliedFields.length
                ? ` Núcleo familiar de ${fam.matched[0].name} completou +${fam.appliedFields.length} campo(s).`
                : '')
          );
        }
      }
    }
    // Persist any auto-inferred PPI answers along with explicit ones so they stay saved
    const mergedPpi = { ...inferPpiFromForm(baseEditing, state.today), ...(baseEditing.ppiAnswers || {}) };
    const normalizedCode = normalizeBrCodeInput(baseEditing.codeBr);
    const payload = { ...baseEditing, codeBr: normalizedCode, ppiAnswers: mergedPpi };
    const r = await act(
      { action: 'saveBrRegistration', data: payload, syncFamily: syncFamilyOnSave, keepBlankCode: keepBlankCode && !normalizedCode },
      closeAfter || !nextTab
        ? baseEditing.id
          ? 'Inscrição BR salva.'
          : 'Pré-cadastro BR salvo. Ainda não entra como ativo até ser ativado.'
        : `Etapa salva! Avançando para "${nextTab.label}".`
    );
    if (!r) return;
    if (Array.isArray(r.syncedSiblings) && r.syncedSiblings.length > 0) {
      setImportFeedback(
        `Dados familiares compartilhados automaticamente com: ${r.syncedSiblings
          .map((s: Row) => `${s.name || 'Irmão(ã)'} (${s.codeBr || 'BR'})`)
          .join(', ')}.`
      );
    }
    if (closeAfter || !nextTab) {
      setEditing(null);
    } else {
      const saved = r.record || payload;
      setEditing({
        ...br.defaults,
        minimumWage: saved.minimumWage || String(DEFAULT_MINIMUM_WAGE),
        ...saved,
        household: buildPpiHouseholdRows(saved, state.today),
        ppiAnswers: { ...(saved.ppiAnswers || mergedPpi) },
      });
      setFormTab(nextTab.id);
      dialogRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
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
  const editCompleteness = editing ? evaluateBrCompleteness(editing, state.today) : null;
  const familyMatches = editing ? findMatchingFamilyRecords(editing, rows, state.people || []) : [];
  const knownFamilies = editing ? listKnownFamilySources(rows, editing.id || '') : [];

  const setField = (k: string, v: any) =>
    setEditing((prev) => {
      if (!prev) return prev;
      let next: Row = { ...prev, [k]: v };
      // Age rule: < 3 years => Apadrinhamento + Atendimento no Lar; >= 3 years => Apadrinhamento + Atendimento no Projeto; unborn => Intervenção de Sobrevivência + Atendimento no Lar
      if (k === 'unborn') {
        if (v) {
          next.fundingType = 'Intervenção de Sobrevivência';
          next.serviceType = 'Atendimento no Lar';
        } else if (next.birth) {
          const a = age(next.birth, state.today);
          if (a !== null) {
            next.fundingType = 'Apadrinhamento';
            next.serviceType = a < 3 ? 'Atendimento no Lar' : 'Atendimento no Projeto';
          }
        }
      } else if (k === 'birth' && v && !next.unborn) {
        const a = age(v, state.today);
        if (a !== null) {
          next.fundingType = 'Apadrinhamento';
          next.serviceType = a < 3 ? 'Atendimento no Lar' : 'Atendimento no Projeto';
        }
      }
      // Keep Mother and Guardian fields independently editable; only copy Mother -> Guardian when explicitly choosing "Sim"
      if (k === 'guardianIsMother' && v === 'Sim') {
        if (next.motherName) next.guardianName = next.motherName;
        if (next.motherBirth) next.guardianBirth = next.motherBirth;
        if (next.motherCpf) next.guardianCpf = next.motherCpf;
        if (next.motherPhone) next.guardianPhone = next.motherPhone;
        next.guardianRelationship = 'Mãe';
      } else if (k === 'guardianIsMother' && v === 'Não') {
        if (String(next.guardianRelationship || '').trim().toLowerCase() === 'mãe') {
          next.guardianRelationship = '';
        }
      } else if (['motherName', 'guardianName'].includes(k)) {
        const mNorm = String(next.motherName || '').trim().toLowerCase();
        const gNorm = String(next.guardianName || '').trim().toLowerCase();
        if (mNorm && gNorm && mNorm !== gNorm) {
          next.guardianIsMother = 'Não';
          if (String(next.guardianRelationship || '').trim().toLowerCase() === 'mãe') {
            next.guardianRelationship = '';
          }
        }
      }
      const gIsMother = String(next.guardianIsMother || 'Sim').toLowerCase() !== 'não';
      // Keep linked household rows synced automatically when editing child/mother/father
      if (['name', 'birth', 'motherName', 'motherBirth', 'fatherName', 'fatherBirth'].includes(k) && Array.isArray(next.household)) {
        next.household = next.household.map((m: Row) => {
          if (m.source === 'child' && (k === 'name' || k === 'birth')) {
            return { ...m, name: next.name || m.name, birth: next.birth || m.birth };
          }
          if ((m.source === 'mother' || (gIsMother && m.source === 'guardian')) && (k === 'motherName' || k === 'motherBirth')) {
            return { ...m, name: next.motherName || m.name, birth: next.motherBirth || m.birth };
          }
          if (m.source === 'father' && (k === 'fatherName' || k === 'fatherBirth')) {
            return { ...m, name: next.fatherName || m.name, birth: next.fatherBirth || m.birth };
          }
          return m;
        });
      }
      // Automatic family nucleus match: when guardian Name + 11-digit CPF match an existing registration/participant, auto-fill shared household fields!
      if (['guardianName', 'guardianCpf', 'motherName', 'motherCpf', 'guardianIsMother'].includes(k)) {
        const matched = findMatchingFamilyRecords(next, rows, state.people || []);
        if (matched.length > 0) {
          const matchKey = `${matched[0].id}:${String(next.guardianCpf || next.motherCpf || '').replace(/\D/g, '')}`;
          if (autoFilledFamilyKeyRef.current !== matchKey) {
            const res = applySharedFamilyData(next, matched[0], state.today, { overwrite: false });
            autoFilledFamilyKeyRef.current = matchKey;
            next = res.next;
            if (res.appliedFields.length > 0) {
              setImportFeedback(
                `Núcleo familiar encontrado: mesmo responsável de ${res.matchedName} (${res.matchedCode}). ` +
                  `Endereço, contatos, responsáveis, moradores, renda e PPI preenchidos automaticamente (${res.appliedFields.length} campo(s))!`
              );
            }
          }
        }
      }
      return next;
    });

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
          <small>
            {preCompleteCount} completo(s) · {prePendingCount} com pendência(s)
          </small>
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
          <small>
            {Array.isArray(br.availableGaps) && br.availableGaps.length > 0
              ? `Livres na fila: ${br.availableGaps.map((c: string) => c.slice(-3).replace(/^0+/, '') || c).join(', ')}`
              : 'Salário mínimo PPI: R$ 1.621,00'}
          </small>
        </div>
        <div className="metric card">
          <div className="metric-top">
            <span>Migrados para o VPS</span>
            <span className="metric-icon blue">
              <ArrowRightLeft size={21} />
            </span>
          </div>
          <strong>{migratedVpsCount}</strong>
          <small>Próximo código VPS: {br.nextCodeVps}</small>
        </div>
      </div>

      <section className="card">
        <div className="section-head">
          <div>
            <h2>Inscrições BR (Compassion · Pré-cadastro)</h2>
            <p>
              Acompanhe quais cadastros já estão completos ou com pendências, chame o responsável no WhatsApp e baixe o pacote oficial de 13 páginas pronto para assinaturas.
            </p>
          </div>
          <div className="heading-actions">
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
            <option value="all">Todas as inscrições ({realRows.length})</option>
          </select>
          <select
            aria-label="Status de preenchimento"
            value={completenessFilter}
            onChange={(e) => setCompletenessFilter(e.target.value as 'all' | 'complete' | 'pending')}
          >
            <option value="all">Preenchimento: Todos ({statusScoped.length})</option>
            <option value="complete">Completos ({completeInScope})</option>
            <option value="pending">Com pendências ({pendingInScope})</option>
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
                <th>Responsável / Contato</th>
                <th>PPI · Renda (SM R$ 1.621)</th>
                <th>Situação</th>
                <th>Ações e Downloads</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const d = computeBrDerived(r, state.today);
                const comp = evaluateBrCompleteness(r, state.today);
                const st = r.status || 'pré-cadastro';
                const badge = STATUS_BADGE[st] || { label: st, color: 'gray' };
                const isHomeCare = String(r.serviceType || '').toLowerCase().includes('lar') || String(r.fundingType || '').toLowerCase().includes('lar');
                const locked = !!r.codeLocked || st === 'ativo';
                const hasPhone = Boolean(firstWhatsAppDigits(r.guardianPhone || r.motherPhone || r.fatherPhone || ''));
                return (
                  <tr key={r.id}>
                    <td>
                      {r.codeBr ? (
                        <strong>{r.codeBr}</strong>
                      ) : (
                        <span className="badge amber">Sem BR</span>
                      )}
                      {locked && (
                        <small style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <Lock size={11} /> travado
                        </small>
                      )}
                      {!locked && !r.isTest && state.permissions?.brRegistrations?.save && (
                        <div style={{ marginTop: 4 }}>
                          <button
                            type="button"
                            className="text-button"
                            style={{ fontSize: 12, padding: 0, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            onClick={() => setQuickCodeEdit({ reg: r, codeBr: r.codeBr || '' })}
                            title="Editar ou limpar o número da BR deste pré-cadastro"
                          >
                            <Pencil size={12} /> {r.codeBr ? 'Editar BR' : 'Definir BR'}
                          </button>
                        </div>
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
                      <small>Preenchido por: {normalizeBrStaffName(r.completedBy) || '—'}</small>
                    </td>
                    <td>
                      <strong>{r.guardianName || r.motherName || '—'}</strong>
                      <small>{r.guardianPhone || r.motherPhone || 'Telefone não informado'}</small>
                      {(() => {
                        const sibs = findMatchingFamilyRecords(r, rows, state.people || []);
                        if (!sibs.length) return null;
                        return (
                          <small style={{ color: 'var(--brand)', fontWeight: 600 }}>
                            Mesmo núcleo: {sibs.map((x) => `${x.name.split(' ')[0]} (${x.code})`).join(', ')}
                          </small>
                        );
                      })()}
                    </td>
                    <td>
                      <strong>PPI: {d.ppiScore !== null ? `${d.ppiScore} pts` : `${comp.ppiAnsweredCount}/10`}</strong>
                      <small>
                        {d.householdCount} moradores ({d.unborn ? 'sem nascituro' : 'c/ beneficiário'})
                      </small>
                      <small>
                        {fmtMoney(d.perCapita)}/pessoa · {d.minWagePercent}% do SM
                      </small>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 5 }}>
                        {comp.isComplete ? (
                          <span className="badge br-complete">Completo</span>
                        ) : (
                          <span
                            className="badge red"
                            title={comp.pendingTabs.map((t) => TABS.find((x) => x.id === t)?.label || t).join(', ')}
                          >
                            Pendências ({comp.pendingTabs.length})
                          </span>
                        )}
                        <span className={'badge ' + badge.color}>{badge.label}</span>
                        {r.isTest && <span className="badge gray">Teste</span>}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <button
                          className="button wa-btn"
                          onClick={() => openRegistrationWhatsApp(r)}
                          title={hasPhone ? 'Enviar mensagem no WhatsApp para finalizar cadastro presencialmente' : 'Ver e copiar mensagem de WhatsApp'}
                        >
                          <MessageCircle size={14} /> WhatsApp
                        </button>
                        <button className="button" onClick={() => openEdit(r)}>
                          Editar formulário
                        </button>
                        <button
                          className="button primary"
                          onClick={() => downloadBrFullPacketPdf(r, state.today)}
                          title="Baixar o documento oficial completo (13 páginas: PPI, Termos e Formulário)"
                        >
                          <Download size={14} /> Baixar termos e PPI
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

      {waFallback && (
        <div className="scrim" onClick={() => setWaFallback(null)}>
          <section role="dialog" aria-modal="true" className="dialog" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <small>WHATSAPP · INSCRIÇÃO BR</small>
                <h2>{waFallback.title}</h2>
              </div>
              <button className="icon-btn" aria-label="Fechar" onClick={() => setWaFallback(null)}>
                <X size={22} />
              </button>
            </header>
            <p className="notice" style={{ marginBottom: 12 }}>
              Telefone ainda não cadastrado neste pré-cadastro. Copie a mensagem abaixo ou informe o telefone em <strong>Editar formulário</strong>.
            </p>
            <textarea rows={9} readOnly value={waFallback.text} style={{ marginBottom: 12 }} />
            <div className="modal-actions">
              <button type="button" className="button" onClick={() => setWaFallback(null)}>
                Fechar
              </button>
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  navigator.clipboard?.writeText(waFallback.text).catch(() => {});
                  setWaFallback((prev) => (prev ? { ...prev, copied: true } : prev));
                }}
              >
                <Copy size={15} /> {waFallback.copied ? 'Mensagem copiada!' : 'Copiar mensagem'}
              </button>
            </div>
          </section>
        </div>
      )}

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

      {quickCodeEdit && (
        <div className="scrim" onClick={() => !busy && setQuickCodeEdit(null)}>
          <section role="dialog" aria-modal="true" className="dialog" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <small>EDITAR NÚMERO BR · PRÉ-CADASTRO</small>
                <h2>{quickCodeEdit.reg.name || 'Inscrição BR'}</h2>
              </div>
              <button type="button" className="icon-btn" aria-label="Fechar" onClick={() => !busy && setQuickCodeEdit(null)}>
                <X size={20} />
              </button>
            </header>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const normalized = normalizeBrCodeInput(quickCodeEdit.codeBr);
                const r = await act(
                  {
                    action: 'saveBrRegistration',
                    data: { ...quickCodeEdit.reg, codeBr: normalized },
                    syncFamily: false,
                    keepBlankCode: !normalized,
                  },
                  normalized ? `Código BR atualizado para ${normalized}.` : 'Código BR deixado em branco (vaga liberada na fila).'
                );
                if (r) setQuickCodeEdit(null);
              }}
            >
              <label className="field wide">
                <span>Número da BR (digite completo ou apenas o final, ex.: 382)</span>
                <input
                  value={quickCodeEdit.codeBr}
                  onChange={(e) => setQuickCodeEdit({ ...quickCodeEdit, codeBr: e.target.value })}
                  onBlur={() =>
                    setQuickCodeEdit((prev) => (prev ? { ...prev, codeBr: normalizeBrCodeInput(prev.codeBr) } : prev))
                  }
                  placeholder={`Ex.: ${br.nextCodeBr} (ou deixe em branco)`}
                  autoFocus
                />
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                <button
                  type="button"
                  className="button"
                  onClick={() => setQuickCodeEdit({ ...quickCodeEdit, codeBr: br.nextCodeBr })}
                >
                  Próximo livre ({br.nextCodeBr})
                </button>
                {(br.availableGaps || []).slice(0, 8).map((g: string) => (
                  <button
                    key={g}
                    type="button"
                    className="button"
                    style={{ fontSize: 12 }}
                    onClick={() => setQuickCodeEdit({ ...quickCodeEdit, codeBr: g })}
                  >
                    {g.slice(-3)}
                  </button>
                ))}
                {quickCodeEdit.codeBr && (
                  <button
                    type="button"
                    className="button"
                    onClick={() => setQuickCodeEdit({ ...quickCodeEdit, codeBr: '' })}
                  >
                    Deixar em branco
                  </button>
                )}
              </div>
              <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
                Cadastros com pendência podem ficar sem BR para não ocupar a fila. Ao deixar em branco, o número volta automaticamente para a ordem das próximas inscrições.
              </p>
              <div className="modal-actions" style={{ marginTop: 14 }}>
                <button type="button" className="button" disabled={busy} onClick={() => setQuickCodeEdit(null)}>
                  Cancelar
                </button>
                <button type="submit" className="button primary" disabled={busy}>
                  <Save size={15} /> {busy ? 'Salvando…' : 'Salvar número BR'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {editing && (
        <div className="scrim" onClick={() => setEditing(null)}>
          <section ref={dialogRef} role="dialog" aria-modal="true" className="dialog" style={{ maxWidth: 920 }} onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <small>INSCRIÇÃO BR · {editing.codeBr || `Sem BR (próximo livre: ${br.nextCodeBr})`}</small>
                <h2>{editing.id ? editing.name || 'Editar formulário BR' : 'Nova inscrição BR (pré-cadastro)'}</h2>
              </div>
              <button className="icon-btn" aria-label="Fechar" onClick={() => setEditing(null)}>
                <X size={22} />
              </button>
            </header>

            {/* Hide downloads while creating a brand-new registration so the screen stays 100% focused on the registration steps */}
            {editing.id && (
              <div className="document-actions" style={{ marginTop: 0, marginBottom: 14, alignItems: 'center' }}>
                <button
                  type="button"
                  className="button primary"
                  onClick={() => downloadBrFullPacketPdf(editing, state.today)}
                >
                  <Download size={15} /> Baixar termos e PPI (13p)
                </button>
                <button
                  type="button"
                  className="button wa-btn"
                  onClick={() => openRegistrationWhatsApp(editing)}
                >
                  <MessageCircle size={15} /> WhatsApp
                </button>
                <button
                  type="button"
                  className={'button ' + (editCompleteness?.isComplete ? 'br-complete-btn' : '')}
                  onClick={() => setField('formCompleted', !(editCompleteness?.isComplete))}
                  title="Alterar status de preenchimento entre Completo (azul) e Pendências"
                >
                  {editCompleteness?.isComplete ? (
                    <>
                      <CheckCircle2 size={15} /> Completo
                    </>
                  ) : (
                    <>
                      <AlertCircle size={15} /> Marcar como Completo
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Intuitive visual Step-by-Step Wizard with per-step pending highlights */}
            <div className="wizard-wrap">
              <div className="wizard-head">
                <strong>
                  Passo {currentTabIdx + 1} de {TABS.length}: {TABS[currentTabIdx]?.label}
                </strong>
                <small style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {editCompleteness?.isComplete ? (
                    <span className="badge br-complete">Completo</span>
                  ) : (
                    <span className="badge red">
                      {editCompleteness?.pendingTabs.length || 0} etapa(s) com pendência
                    </span>
                  )}
                </small>
              </div>
              <div className="wizard-progress" aria-hidden="true">
                <span className="wizard-progress-bar" style={{ width: `${((currentTabIdx + 1) / TABS.length) * 100}%` }} />
              </div>
              <div className="wizard-steps" role="tablist" aria-label="Etapas da inscrição BR">
                {TABS.map((t, i) => {
                  const isActive = formTab === t.id;
                  const tabIssues = editCompleteness?.tabIssues?.[t.id] || [];
                  const hasPending = tabIssues.length > 0;
                  const isCompletedData = editCompleteness?.completedTabs?.includes(t.id) && !hasPending;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      title={hasPending ? `Pendências nesta etapa: ${tabIssues.join(' · ')}` : t.label}
                      className={
                        'wizard-step' +
                        (isActive ? ' active' : '') +
                        (hasPending ? ' pending' : isCompletedData ? ' done' : '')
                      }
                      onClick={() => {
                        setFormTab(t.id);
                        dialogRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      <span className="wizard-step-num">
                        {hasPending ? '!' : isCompletedData ? <Check size={12} /> : i + 1}
                      </span>
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
              {editCompleteness && editCompleteness.pendingTabs.length > 0 && (
                <div className="wizard-pending-summary">
                  <AlertCircle size={14} />
                  <span>
                    <strong>Etapas com pendências:</strong>{' '}
                    {editCompleteness.pendingTabs
                      .map((tid) => {
                        const label = TABS.find((t) => t.id === tid)?.label || tid;
                        const detail = editCompleteness.tabIssues[tid]?.join(', ');
                        return detail ? `${label} (${detail})` : label;
                      })
                      .join(' · ')}
                  </span>
                </div>
              )}
            </div>

            {familyMatches.length > 0 && (() => {
              const primary = familyMatches[0];
              const pAddr = [primary.record?.street, primary.record?.addressNumber ? `nº ${primary.record.addressNumber}` : '', primary.record?.city]
                .filter((x) => x && !/^(n[aã]o informado|a confirmar)\.?$/i.test(String(x).trim()))
                .join(', ');
              return (
                <div
                  className="notice"
                  style={{
                    marginBottom: 12,
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 8,
                    borderColor: 'var(--brand)',
                  }}
                >
                  <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Users size={16} />
                      <strong>
                        Mesmo núcleo familiar: {familyMatches.map((m) => `${m.name} (${m.code})`).join(', ')}
                      </strong>
                      {pAddr && <small style={{ opacity: 0.85 }}>· Endereço atual: {pAddr}</small>}
                    </span>
                    <button
                      type="button"
                      className="button primary"
                      onClick={() => {
                        if (!editing) return;
                        const res = applySharedFamilyData(editing, primary, state.today, { overwrite: true });
                        setEditing(res.next);
                        setImportFeedback(
                          `Endereço atualizado e dados da família copiados de ${res.matchedName} (${res.matchedCode}) — dados individuais da criança mantidos!`
                        );
                      }}
                    >
                      Usar endereço e dados atualizados
                    </button>
                  </div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={syncFamilyOnSave}
                      onChange={(e) => setSyncFamilyOnSave(e.target.checked)}
                    />
                    Ao salvar, compartilhar automaticamente endereço, responsáveis, moradores, renda e PPI com os cadastros de irmãos
                  </label>
                </div>
              );
            })()}

            {!familyMatches.length && knownFamilies.length > 0 && (formTab === 'import' || formTab === 'id' || formTab === 'address') && (
              <div
                className="notice"
                style={{
                  marginBottom: 12,
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Users size={16} />
                  <strong>Irmão(ã) de uma família já cadastrada?</strong> Aproveite o endereço atualizado e os dados da família em 1 toque:
                </span>
                <select
                  aria-label="Utilizar endereço e dados atualizados de uma família já cadastrada"
                  defaultValue=""
                  style={{ width: '100%', maxWidth: 620 }}
                  onChange={(e) => {
                    const famId = e.target.value;
                    if (!famId || !editing) return;
                    const picked = knownFamilies.find((f) => f.id === famId);
                    if (!picked) return;
                    const res = applySharedFamilyData(editing, picked, state.today, { overwrite: true });
                    autoFilledFamilyKeyRef.current = `${picked.id}:${String(res.next.guardianCpf || res.next.motherCpf || '').replace(/\D/g, '')}`;
                    setEditing(res.next);
                    setImportFeedback(
                      `Endereço atualizado (${picked.addressSummary}) e dados da família de ${picked.guardianName} aplicados automaticamente!`
                    );
                    e.target.value = '';
                  }}
                >
                  <option value="">Selecionar família já cadastrada para puxar endereço e dados…</option>
                  {knownFamilies.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.guardianName} · {f.addressSummary} ({f.siblingNames.map((n) => n.split(' ')[0]).join(', ')})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {importFeedback && <p className="notice">{importFeedback}</p>}

            <form onSubmit={saveEditing}>
              {formTab === 'import' && (
                <div>
                  <p className="notice" style={{ marginBottom: 14 }}>
                    <Sparkles size={18} /> <strong>Opcional:</strong> cole ou arraste abaixo um único texto com os dados da família (beneficiário, mãe/responsável, documentos, endereço, pai, moradores) para preencher o formulário automaticamente — ou clique em <strong>Pular e digitar manualmente</strong>.
                  </p>

                  <label className="field wide" style={{ marginBottom: 12 }}>
                    <span>Texto guia para preenchimento automático (espaço único)</span>
                    <textarea
                      rows={8}
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      onDrop={handleSingleTextDrop}
                      placeholder={
                        'Cole ou arraste aqui todo o texto de uma vez (WhatsApp, anotação ou ficha)...\n\n' +
                        'Exemplo:\n' +
                        'Beneficiário: Maria Clara da Silva, 12/05/2021, Feminino, SUS 708001234567890\n' +
                        'Mãe: Ana Paula da Silva, 10/03/1992, CPF 123.456.789-00, RG 1234567 SSP/AL, (82) 98123-4567\n' +
                        'Pai: José Carlos da Silva, 05/08/1989\n' +
                        'Endereço: Rua São José, nº 45, Centro, Canapi - AL, CEP 57530-000\n' +
                        'Bolsa Família: 600 · Renda: 800 · Aluguel: 250'
                      }
                    />
                  </label>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                    <button
                      type="button"
                      className="button primary"
                      disabled={!pasteText.trim()}
                      onClick={() => {
                        const applied = analyzeAndApplyNow();
                        if (applied) {
                          setFormTab('id');
                          dialogRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                        }
                      }}
                    >
                      <Sparkles size={16} /> Analisar e preencher formulário →
                    </button>
                    <button type="button" className="button" onClick={() => setFormTab('id')}>
                      Pular e digitar manualmente →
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
                    {(pasteText.trim() || importBundle) && (
                      <button type="button" className="button" onClick={resetImportState}>
                        Limpar
                      </button>
                    )}
                  </div>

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
                  <div className="field wide">
                    <span>
                      Código BR (001){' '}
                      {editing.codeLocked || editing.status === 'ativo'
                        ? '(travado após ativação)'
                        : '(editável · em branco enquanto houver pendência)'}
                    </span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      <input
                        style={{ flex: 1, minWidth: 200 }}
                        value={editing.codeBr || ''}
                        disabled={!!editing.codeLocked || editing.status === 'ativo'}
                        onChange={(e) => {
                          setKeepBlankCode(!e.target.value.trim());
                          setField('codeBr', e.target.value);
                        }}
                        onBlur={() => {
                          const norm = normalizeBrCodeInput(editing.codeBr);
                          if (norm !== (editing.codeBr || '')) setField('codeBr', norm);
                        }}
                        placeholder={`Em branco (ao concluir pega ${br.nextCodeBr}) ou digite ex.: 382`}
                      />
                      {!(editing.codeLocked || editing.status === 'ativo') && (
                        <>
                          <button
                            type="button"
                            className="button"
                            onClick={() => {
                              setKeepBlankCode(false);
                              setField('codeBr', br.nextCodeBr);
                            }}
                          >
                            Usar próximo ({br.nextCodeBr})
                          </button>
                          {editing.codeBr && (
                            <button
                              type="button"
                              className="button"
                              onClick={() => {
                                setKeepBlankCode(true);
                                setField('codeBr', '');
                              }}
                            >
                              Deixar em branco
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    {!(editing.codeLocked || editing.status === 'ativo') &&
                      Array.isArray(br.availableGaps) &&
                      br.availableGaps.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6, alignItems: 'center' }}>
                          <small className="muted">Livres na fila:</small>
                          {br.availableGaps.slice(0, 10).map((g: string) => (
                            <button
                              key={g}
                              type="button"
                              className="button"
                              style={{ minHeight: 28, padding: '2px 9px', fontSize: 12 }}
                              onClick={() => {
                                setKeepBlankCode(false);
                                setField('codeBr', g);
                              }}
                            >
                              {g}
                            </button>
                          ))}
                        </div>
                      )}
                  </div>
                  <label className="field">
                    <span>Tipo de informação (003)</span>
                    <select value={editing.informationType || 'Registro Inicial'} onChange={(e) => setField('informationType', e.target.value)}>
                      <option value="Registro Inicial">Registro Inicial</option>
                      <option value="Atualização de Informação">Atualização de Informação</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Tipo de financiamento / programa (005)</span>
                    <select value={editing.fundingType || 'Apadrinhamento'} onChange={(e) => setField('fundingType', e.target.value)}>
                      <option value="Apadrinhamento">Apadrinhamento</option>
                      <option value="Intervenção de Sobrevivência">Intervenção de Sobrevivência</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Local de atendimento (005)</span>
                    <select value={editing.serviceType || 'Atendimento no Projeto'} onChange={(e) => setField('serviceType', e.target.value)}>
                      <option value="Atendimento no Projeto">Atendimento no Projeto (BR)</option>
                      <option value="Atendimento no Lar">Atendimento no Lar</option>
                    </select>
                  </label>
                  <label className="field wide">
                    <span>Nome completo do beneficiário (007 / 008 — participante)</span>
                    <input
                      value={editing.name || ''}
                      onChange={(e) => setField('name', e.target.value)}
                      placeholder="Nome completo (pode ficar em branco se ainda não nasceu)"
                    />
                  </label>
                  <label className="field wide" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      style={{ width: 'auto', minHeight: 0 }}
                      checked={!!editing.unborn}
                      onChange={(e) => setField('unborn', e.target.checked)}
                    />
                    <span>Criança ainda não nasceu (Em gestação / Sobrevivência — não entra na contagem de moradores)</span>
                  </label>
                  <label className="field">
                    <span>Prefere ser chamado por (009)</span>
                    <input value={editing.preferredName || ''} onChange={(e) => setField('preferredName', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Data de nascimento (011)</span>
                    <input type="date" value={editing.birth || ''} onChange={(e) => setField('birth', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Gênero (010)</span>
                    <select value={editing.sex || ''} onChange={(e) => setField('sex', e.target.value)}>
                      <option value="">Selecionar</option>
                      <option value="Masculino">Masculino</option>
                      <option value="Feminino">Feminino</option>
                      <option value="Em gestação">Em gestação</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Grupo etário CDPR (012 — automático pela idade)</span>
                    <select value={editing.cdprGroup || ''} onChange={(e) => setField('cdprGroup', e.target.value)}>
                      <option value="">Automático pela data de nascimento</option>
                      {['0-2', '3-5', '6-8', '9-11', '12-14', '15-18', '19+'].map((g) => (
                        <option key={g} value={g}>{g} anos</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>É HVC — altamente vulnerável? (013)</span>
                    <select value={editing.hvc || ''} onChange={(e) => setField('hvc', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Não">Não</option>
                      <option value="Sim">Sim</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Número NBR (004 — opcional)</span>
                    <input value={editing.nbrNumber || ''} onChange={(e) => setField('nbrNumber', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Cartão SUS</span>
                    <input value={editing.sus || ''} onChange={(e) => setField('sus', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Nacionalidade (014) / Idioma (015)</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input style={{ width: '50%' }} value={editing.nationality || 'BR'} onChange={(e) => setField('nationality', e.target.value)} placeholder="BR" />
                      <input style={{ width: '50%' }} value={editing.language || 'PT'} onChange={(e) => setField('language', e.target.value)} placeholder="PT" />
                    </div>
                  </label>
                  <label className="field">
                    <span>Data da inscrição / preenchimento (078)</span>
                    <input type="date" value={editing.completedOn || ''} onChange={(e) => setField('completedOn', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Preenchido por (079)</span>
                    <input value={editing.completedBy || ''} onChange={(e) => setField('completedBy', e.target.value)} placeholder="Ex.: Daniel Tenório" />
                  </label>
                  <label className="field wide">
                    <span>Comentários gerais (016)</span>
                    <textarea rows={2} value={editing.generalComments || ''} onChange={(e) => setField('generalComments', e.target.value)} />
                  </label>
                </div>
              )}

              {formTab === 'address' && (
                <div className="form-grid">
                  <label className="field wide">
                    <span>Rua / Avenida, bairro e complemento (018 e Termo de Cessão)</span>
                    <input value={editing.street || ''} onChange={(e) => setField('street', e.target.value)} placeholder="Ex.: Rua São José, Centro" />
                  </label>
                  <label className="field">
                    <span>Número (para o termo)</span>
                    <input value={editing.addressNumber || ''} onChange={(e) => setField('addressNumber', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>CEP (021)</span>
                    <input value={editing.zip || ''} onChange={(e) => setField('zip', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Cidade (019)</span>
                    <input value={editing.city || ''} onChange={(e) => setField('city', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Estado (020)</span>
                    <input value={editing.state || ''} onChange={(e) => setField('state', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Telefone de contato (030)</span>
                    <input value={editing.guardianPhone || editing.motherPhone || ''} onChange={(e) => setField('guardianPhone', e.target.value)} placeholder="(82) 9..." />
                  </label>
                  <label className="field">
                    <span>E-mail de contato (031)</span>
                    <input value={editing.contactEmail || ''} onChange={(e) => setField('contactEmail', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>GPS — Latitude / Longitude (022 — opcional)</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input style={{ width: '50%' }} value={editing.latitude || ''} onChange={(e) => setField('latitude', e.target.value)} placeholder="Lat" />
                      <input style={{ width: '50%' }} value={editing.longitude || ''} onChange={(e) => setField('longitude', e.target.value)} placeholder="Lng" />
                    </div>
                  </label>
                  <label className="field">
                    <span>Endereço alternativo (024–029) igual ao principal?</span>
                    <select value={editing.alternateSame || 'Sim'} onChange={(e) => setField('alternateSame', e.target.value)}>
                      <option value="Sim">Sim (copiar endereço principal)</option>
                      <option value="Não">Não (preencher diferente)</option>
                    </select>
                  </label>
                  {String(editing.alternateSame || 'Sim').toLowerCase() === 'não' && (
                    <>
                      <label className="field wide">
                        <span>Rua alternativa (025)</span>
                        <input value={editing.alternateStreet || ''} onChange={(e) => setField('alternateStreet', e.target.value)} />
                      </label>
                      <label className="field">
                        <span>Cidade alternativa (026)</span>
                        <input value={editing.alternateCity || ''} onChange={(e) => setField('alternateCity', e.target.value)} />
                      </label>
                      <label className="field">
                        <span>Estado (027) / CEP (028)</span>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <input style={{ width: '50%' }} value={editing.alternateState || ''} onChange={(e) => setField('alternateState', e.target.value)} placeholder="UF" />
                          <input style={{ width: '50%' }} value={editing.alternateZip || ''} onChange={(e) => setField('alternateZip', e.target.value)} placeholder="CEP" />
                        </div>
                      </label>
                    </>
                  )}
                  <label className="field">
                    <span>Tempo neste endereço (Ficha 003)</span>
                    <input value={editing.addressTime || ''} onChange={(e) => setField('addressTime', e.target.value)} placeholder="Ex.: 2 anos" />
                  </label>
                  <label className="field">
                    <span>Tempo no endereço anterior (Ficha 003)</span>
                    <input value={editing.previousAddressTime || ''} onChange={(e) => setField('previousAddressTime', e.target.value)} placeholder="Ex.: 3 anos" />
                  </label>
                  <label className="field">
                    <span>Minutos a pé até o Projeto (Ficha 004)</span>
                    <input value={editing.walkMinutes || ''} onChange={(e) => setField('walkMinutes', e.target.value)} placeholder="Ex.: 10" />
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
                    <span>Nome do responsável principal (usado em todos os termos e assinaturas)</span>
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
                    <span>RG do responsável</span>
                    <input value={editing.guardianRg || ''} onChange={(e) => setField('guardianRg', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Órgão expedidor do RG (ex.: SSP/AL)</span>
                    <input value={editing.guardianRgIssuer || ''} onChange={(e) => setField('guardianRgIssuer', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Nascimento do responsável (Atendimento no Lar 005)</span>
                    <input type="date" value={editing.guardianBirth || ''} onChange={(e) => setField('guardianBirth', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Parentesco do responsável</span>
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
                    <span>Pais naturais juntos agora? (056)</span>
                    <select value={editing.parentsTogether || ''} onChange={(e) => setField('parentsTogether', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                      <option value="Desconhecido">Desconhecido</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Estado civil dos pais (057)</span>
                    <select value={editing.parentsMarital || ''} onChange={(e) => setField('parentsMarital', e.target.value)}>
                      <option value="">Não informado</option>
                      {BR_MARITAL_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Pai biológico está vivo? (058)</span>
                    <select value={editing.fatherAlive || ''} onChange={(e) => setField('fatherAlive', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                      <option value="Desconhecido">Desconhecido</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Pai mora com o beneficiário? (059)</span>
                    <select value={editing.fatherLives || ''} onChange={(e) => setField('fatherLives', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Mãe biológica está viva? (060)</span>
                    <select value={editing.motherAlive || ''} onChange={(e) => setField('motherAlive', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                      <option value="Desconhecido">Desconhecido</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Mãe mora com o beneficiário? (061)</span>
                    <select value={editing.motherLives || ''} onChange={(e) => setField('motherLives', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Emprego do pai / resp. masc. (063)</span>
                    <select value={editing.maleEmployment || ''} onChange={(e) => setField('maleEmployment', e.target.value)}>
                      <option value="">Não informado</option>
                      {BR_EMPLOYMENT_MALE_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Ocupação / código masc. (064)</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input style={{ flex: 1 }} value={editing.maleOccupation || ''} onChange={(e) => setField('maleOccupation', e.target.value)} placeholder="Descrição" />
                      <input style={{ width: 70 }} value={editing.maleOccupationCode || ''} onChange={(e) => setField('maleOccupationCode', e.target.value)} placeholder="Cód." />
                    </div>
                  </label>
                  <label className="field">
                    <span>Emprego da mãe / resp. fem. (065)</span>
                    <select value={editing.femaleEmployment || ''} onChange={(e) => setField('femaleEmployment', e.target.value)}>
                      <option value="">Não informado</option>
                      {BR_EMPLOYMENT_FEMALE_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Ocupação / código fem. (066)</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input style={{ flex: 1 }} value={editing.femaleOccupation || ''} onChange={(e) => setField('femaleOccupation', e.target.value)} placeholder="Descrição" />
                      <input style={{ width: 70 }} value={editing.femaleOccupationCode || ''} onChange={(e) => setField('femaleOccupationCode', e.target.value)} placeholder="Cód." />
                    </div>
                  </label>
                  <label className="field">
                    <span>Nome de Família (067)</span>
                    <input value={editing.householdName || ''} onChange={(e) => setField('householdName', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Afiliação religiosa da família (068)</span>
                    <select value={editing.familyReligion || ''} onChange={(e) => setField('familyReligion', e.target.value)}>
                      <option value="">Não informado</option>
                      {BR_FAMILY_RELIGION_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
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
                        style={{ maxWidth: 74 }}
                        value={m.age ?? ''}
                        onChange={(e) => {
                          const next = editing.household.map((x: Row, i: number) => (i === idx ? { ...x, age: e.target.value } : x));
                          setField('household', next);
                        }}
                      />
                      <input
                        placeholder="Parentesco (070)"
                        value={m.relationship || ''}
                        onChange={(e) => {
                          const next = editing.household.map((x: Row, i: number) => (i === idx ? { ...x, relationship: e.target.value } : x));
                          setField('household', next);
                        }}
                      />
                      <input
                        placeholder="Código BR (071)"
                        style={{ maxWidth: 125 }}
                        value={m.codeBr || ''}
                        onChange={(e) => {
                          const next = editing.household.map((x: Row, i: number) => (i === idx ? { ...x, codeBr: e.target.value } : x));
                          setField('household', next);
                        }}
                      />
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                        <input
                          type="checkbox"
                          checked={!!m.isCaregiver}
                          onChange={(e) => {
                            const next = editing.household.map((x: Row, i: number) => (i === idx ? { ...x, isCaregiver: e.target.checked } : x));
                            setField('household', next);
                          }}
                        />
                        Responsável (072)
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                        <input
                          type="radio"
                          name="primaryCaregiverRow"
                          checked={String(m.role || '').toLowerCase().includes('principal')}
                          onChange={() => {
                            const next = editing.household.map((x: Row, i: number) => ({
                              ...x,
                              role: i === idx ? 'Responsável principal' : '',
                              isCaregiver: i === idx ? true : !!x.isCaregiver,
                            }));
                            setField('household', next);
                          }}
                        />
                        Principal (073)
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
                  <MultiChecks
                    label="033 · Coisas Que Eu Gosto"
                    options={BR_LIKES_OPTIONS}
                    value={editing.likesOlder?.length ? editing.likesOlder : editing.likesYoung}
                    onChange={(next) => setField('likesOlder', next)}
                  />
                  <MultiChecks
                    label="034 · Tarefas Domésticas (crianças com mais de 3 anos)"
                    options={BR_DUTIES_OPTIONS}
                    value={editing.householdDuties}
                    onChange={(next) => setField('householdDuties', next)}
                  />
                  <MultiChecks
                    label="035 · Atividades Favoritas no Projeto"
                    options={BR_PROJECT_ACTIVITIES_OPTIONS}
                    value={editing.projectActivities}
                    onChange={(next) => setField('projectActivities', next)}
                  />
                  <MultiChecks
                    label="036 · Matérias Favoritas na Escola"
                    options={BR_SUBJECTS_OPTIONS}
                    value={editing.favoriteSubjects}
                    onChange={(next) => setField('favoriteSubjects', next)}
                  />
                  <label className="field">
                    <span>A criança estuda? (Ficha 010)</span>
                    <select value={editing.childStudies || ''} onChange={(e) => setField('childStudies', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Sabe ler e escrever? (Ficha 010)</span>
                    <select value={editing.canReadWrite || ''} onChange={(e) => setField('canReadWrite', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </label>
                  <label className="field wide">
                    <span>Nome da Escola (Ficha 010)</span>
                    <input value={editing.schoolName || ''} onChange={(e) => setField('schoolName', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Turno escolar (Ficha 010)</span>
                    <input value={editing.schoolShift || ''} onChange={(e) => setField('schoolShift', e.target.value)} placeholder="Manhã / Tarde / Integral" />
                  </label>
                  <label className="field">
                    <span>Ano / Série escolar local (038 e Ficha 010)</span>
                    <input value={editing.grade || ''} onChange={(e) => setField('grade', e.target.value)} placeholder="Ex.: Berçário, 1º Ano" />
                  </label>
                  <label className="field">
                    <span>Desempenho escolar (039)</span>
                    <select value={editing.performance || ''} onChange={(e) => setField('performance', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Abaixo da Média">Abaixo da Média</option>
                      <option value="Na Média">Na Média</option>
                      <option value="Acima da Média">Acima da Média</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Motivo de não estar matriculado (040 — se aplicável)</span>
                    <select value={editing.notEnrolledReason || ''} onChange={(e) => setField('notEnrolledReason', e.target.value)}>
                      <option value="">Não se aplica</option>
                      {BR_NOT_ENROLLED_REASONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Treinamento técnico / vocacional (041)</span>
                    <select value={editing.vocational || ''} onChange={(e) => setField('vocational', e.target.value)}>
                      <option value="">Não informado</option>
                      {BR_VOCATIONAL_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Especialização ou curso que estuda (043)</span>
                    <select value={editing.major || ''} onChange={(e) => setField('major', e.target.value)}>
                      <option value="">Não informado</option>
                      {BR_MAJOR_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Afiliação religiosa da criança (044)</span>
                    <select value={editing.childReligion || ''} onChange={(e) => setField('childReligion', e.target.value)}>
                      <option value="">Não informado</option>
                      {BR_RELIGION_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Confessa a Jesus como Salvador? (046)</span>
                    <select value={editing.confession || ''} onChange={(e) => setField('confession', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                      <option value="Desconhecido">Desconhecido</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Data da 1ª Confissão de Fé (047 — opcional)</span>
                    <input type="date" value={editing.confessionDate || ''} onChange={(e) => setField('confessionDate', e.target.value)} />
                  </label>
                  <MultiChecks
                    label="045 · Atividades Cristãs"
                    options={BR_CHRISTIAN_ACTIVITIES_OPTIONS}
                    value={editing.christianActivities}
                    onChange={(next) => setField('christianActivities', next)}
                  />
                </div>
              )}

              {formTab === 'health' && (
                <div className="form-grid">
                  <label className="field">
                    <span>Peso em Kg (048)</span>
                    <input value={editing.weight || ''} onChange={(e) => setField('weight', e.target.value)} placeholder="Ex.: 14.5" />
                  </label>
                  <label className="field">
                    <span>Altura em cm (049)</span>
                    <input value={editing.height || ''} onChange={(e) => setField('height', e.target.value)} placeholder="Ex.: 92" />
                  </label>
                  <label className="field wide">
                    <span>Tratamento médico regular (050)</span>
                    <input value={editing.regularTreatment || ''} onChange={(e) => setField('regularTreatment', e.target.value)} />
                  </label>
                  <MultiChecks
                    label="051 · Necessidades Especiais"
                    options={BR_DISABILITIES_OPTIONS}
                    value={editing.disabilities}
                    onChange={(next) => setField('disabilities', next)}
                  />
                  <MultiChecks
                    label="053 · Doenças Crônicas"
                    options={BR_CHRONIC_OPTIONS}
                    value={editing.chronicIllnesses}
                    onChange={(next) => setField('chronicIllnesses', next)}
                  />
                  <MultiChecks
                    label="055 · Condições de Desenvolvimento Mental"
                    options={BR_MENTAL_OPTIONS}
                    value={editing.mentalConditions}
                    onChange={(next) => setField('mentalConditions', next)}
                  />
                  <label className="field wide">
                    <span>Comentários médicos (052)</span>
                    <textarea rows={2} value={editing.medicalComments || ''} onChange={(e) => setField('medicalComments', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Faz quantas refeições por dia? (Ficha 014)</span>
                    <input value={editing.mealsPerDay || ''} onChange={(e) => setField('mealsPerDay', e.target.value)} placeholder="Ex.: 3" />
                  </label>
                  <label className="field">
                    <span>O que costuma comer? (Ficha 015)</span>
                    <input value={editing.usualFood || ''} onChange={(e) => setField('usualFood', e.target.value)} placeholder="Ex.: arroz, feijão, macarrão" />
                  </label>
                  <label className="field">
                    <span>Carteira de vacina atualizada? (Ficha 016)</span>
                    <select value={editing.vaccinesUpToDate || ''} onChange={(e) => setField('vaccinesUpToDate', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Se não atualizada, por quê? (Ficha 016)</span>
                    <input value={editing.vaccineReason || ''} onChange={(e) => setField('vaccineReason', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Enurese noturna / faz xixi na cama? (Ficha 017)</span>
                    <select value={editing.bedwetting || ''} onChange={(e) => setField('bedwetting', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Doença nos demais membros da família? (Ficha 018)</span>
                    <input value={editing.familyIllnesses || ''} onChange={(e) => setField('familyIllnesses', e.target.value)} />
                  </label>
                </div>
              )}

              {formTab === 'ppi' && (
                <div>
                  <div className="notice" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6, marginBottom: 14 }}>
                    <div>
                      <strong>Pontuação PPI Brasil 2013:</strong>{' '}
                      {editDerived?.ppiScore !== null ? `${editDerived?.ppiScore} pontos` : 'Incompleto (responda as 10 perguntas para somar)'}
                    </div>
                    <div>
                      <strong>Cálculo de renda (SM = {fmtMoney(editDerived?.minimumWage || DEFAULT_MINIMUM_WAGE)}):</strong>{' '}
                      ({fmtMoney(editDerived?.benefit || 0)} benefício + {fmtMoney(editDerived?.netIncome || 0)} renda − {fmtMoney(editDerived?.housing || 0)} aluguel) ={' '}
                      <strong>{fmtMoney(editDerived?.totalIncome || 0)}</strong> ÷ <strong>{editDerived?.householdCount || 0} moradores</strong> ={' '}
                      <strong>{fmtMoney(editDerived?.perCapita || 0)}/pessoa</strong> ({editDerived?.minWagePercent || 0}% do SM · {editDerived?.incomeBand})
                    </div>
                    {editDerived && editDerived.householdCount > 0 && editDerived.perCapita > editDerived.quarterMinWage && (
                      <small style={{ color: '#dc2626', fontWeight: 600 }}>
                        Obs. PPI: Renda per capita acima de 25% do salário mínimo ({fmtMoney(editDerived.quarterMinWage)}) — conferir elegibilidade.
                      </small>
                    )}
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
                    {PPI_QUESTIONS.map((q) => {
                      const currentCode = editDerived?.ppiAnswers?.[q.num] || '';
                      const isAuto = !editing.ppiAnswers?.[q.num] && Boolean(currentCode);
                      return (
                        <div className="ppi-q-card wide" key={q.num}>
                          <div className="ppi-q-head">
                            <strong>{q.label}</strong>
                            {isAuto && <span className="badge blue">Preenchido automaticamente</span>}
                          </div>
                          <div className="ppi-opt-grid" role="radiogroup" aria-label={q.label}>
                            {q.options.map((opt) => {
                              const selected = currentCode === opt.code;
                              return (
                                <button
                                  key={opt.code}
                                  type="button"
                                  role="radio"
                                  aria-checked={selected}
                                  className={'ppi-opt-btn' + (selected ? ' selected' : '')}
                                  onClick={() =>
                                    setField('ppiAnswers', {
                                      ...(editing.ppiAnswers || {}),
                                      [q.num]: selected ? '' : opt.code,
                                    })
                                  }
                                >
                                  <span className="ppi-opt-code">{opt.code}</span>
                                  <span className="ppi-opt-text">{opt.label.replace(/^[A-E]\.\s*/, '')}</span>
                                  <small className="ppi-opt-pts">{opt.points} pts</small>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {formTab === 'terms' && (
                <div className="form-grid">
                  <div className="notice wide" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6, margin: '0 0 4px' }}>
                    <strong>Dados sobre Renda Familiar (PPI pág. 1 — Benefício separado da Renda do Trabalho)</strong>
                    <small>
                      1) Informe <strong>qual benefício do governo</strong> a família recebe (se tiver) e o valor mensal dele.{' '}
                      2) Em <strong>Renda Mensal Líquida de todos que trabalham</strong>, coloque <strong>apenas</strong> o que vem de trabalho/salário — <strong>nunca repita</strong> o benefício do governo ali.
                    </small>
                    {editDerived?.possibleDuplicateBenefit && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 4 }}>
                        <small style={{ color: '#dc2626', fontWeight: 700 }}>
                          Atenção: a renda do trabalho está igual ao benefício ({fmtMoney(editDerived.benefit)}) com pai e mãe desempregados. O benefício não deve entrar na renda do trabalho!
                        </small>
                        <button type="button" className="button" onClick={() => setField('householdNetIncome', '0')}>
                          Corrigir (zerar renda do trabalho)
                        </button>
                      </div>
                    )}
                    {editDerived && editDerived.benefit > 0 && !editDerived.benefitLabel && (
                      <small style={{ color: '#b45309', fontWeight: 700 }}>
                        Especifique abaixo qual é o benefício do governo (ex.: Bolsa Família, BPC / LOAS) em vez de apenas “sim”.
                      </small>
                    )}
                  </div>

                  <label className="field">
                    <span>Benefício do Governo — Qual? (se tiver)</span>
                    <select
                      value={
                        BR_BENEFIT_OPTIONS.includes(normalizeBenefitName(editing.governmentBenefitName))
                          ? normalizeBenefitName(editing.governmentBenefitName)
                          : normalizeBenefitName(editing.governmentBenefitName)
                            ? 'Outro benefício'
                            : editDerived?.benefit
                              ? 'Outro benefício'
                              : 'Não recebe'
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === 'Não recebe') {
                          setField('governmentBenefitName', '');
                          setField('governmentBenefitAmount', '');
                        } else if (val === 'Outro benefício') {
                          if (!normalizeBenefitName(editing.governmentBenefitName)) setField('governmentBenefitName', '');
                        } else {
                          setField('governmentBenefitName', val);
                        }
                      }}
                    >
                      {BR_BENEFIT_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Nome exato do benefício (se outro / detalhar)</span>
                    <input
                      value={normalizeBenefitName(editing.governmentBenefitName)}
                      onChange={(e) => setField('governmentBenefitName', e.target.value)}
                      placeholder="Ex.: Bolsa Família, BPC / LOAS (deixe vazio se não recebe)"
                    />
                  </label>
                  <label className="field">
                    <span>Valor mensal do Benefício do Governo (R$)</span>
                    <input
                      value={editing.governmentBenefitAmount || ''}
                      onChange={(e) => setField('governmentBenefitAmount', e.target.value)}
                      placeholder="0,00 (somente se receber benefício)"
                    />
                  </label>
                  <label className="field">
                    <span>Total Renda Mensal Líquida SOMENTE de quem trabalha (R$)</span>
                    <input
                      value={editing.householdNetIncome || ''}
                      onChange={(e) => setField('householdNetIncome', e.target.value)}
                      placeholder="0,00 — NÃO incluir benefício do governo aqui"
                    />
                  </label>
                  <label className="field">
                    <span>Aluguel ou Prestação da Casa Própria (R$)</span>
                    <input
                      value={editing.housingPayment || ''}
                      onChange={(e) => setField('housingPayment', e.target.value)}
                      placeholder="0,00"
                    />
                  </label>
                  <label className="field">
                    <span>Valor do Salário Mínimo no mês (R$)</span>
                    <input value={editing.minimumWage || String(DEFAULT_MINIMUM_WAGE)} onChange={(e) => setField('minimumWage', e.target.value)} />
                  </label>
                  <div className="notice wide" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4, margin: '2px 0 6px' }}>
                    <strong>
                      Fórmula Oficial PPI: {fmtMoney(editDerived?.benefit || 0)} (Benefício) + {fmtMoney(editDerived?.netIncome || 0)} (Trabalho) − {fmtMoney(editDerived?.housing || 0)} (Aluguel) ={' '}
                      {fmtMoney(editDerived?.totalIncome || 0)} Total
                    </strong>
                    <span>
                      <strong>Renda Per Capita ({editDerived?.householdCount || 0} moradores): {fmtMoney(editDerived?.perCapita || 0)}/pessoa</strong> ·{' '}
                      {editDerived?.minWagePercent || 0}% do SM ({editDerived?.incomeBand})
                    </span>
                  </div>

                  {/* Ficha Socioeconômica p.3 */}
                  <div className="notice wide" style={{ margin: '6px 0' }}>
                    <strong>Ficha Socioeconômica (pág. 3):</strong>{' '}
                    Pontuação Geral (001): <strong>{editDerived?.socioTotalScore ?? '—'}</strong> · Moradia (011):{' '}
                    {editDerived?.socioSubtotal011 ?? '—'} · Características (012): {editDerived?.socioSubtotal012 ?? '—'} · Bens (013):{' '}
                    {editDerived?.socioSubtotal013 ?? '—'}
                  </div>

                  <label className="field">
                    <span>Outras crianças da mesma casa no Projeto? (005)</span>
                    <select value={editing.otherProjectChildren || ''} onChange={(e) => setField('otherProjectChildren', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Participa de outro programa de apadrinhamento? (006)</span>
                    <select value={editing.otherSponsorship || ''} onChange={(e) => setField('otherSponsorship', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>A criança trabalha? (009)</span>
                    <select value={editing.childWorks || ''} onChange={(e) => setField('childWorks', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim</option>
                      <option value="Não">Não</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Se trabalha, em quê? (009)</span>
                    <input value={editing.childWorkDescription || ''} onChange={(e) => setField('childWorkDescription', e.target.value)} />
                  </label>

                  <label className="field">
                    <span>011 · Situação da casa</span>
                    <select value={editing.housingOwnership || ''} onChange={(e) => setField('housingOwnership', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Própria">Própria [4]</option>
                      <option value="Cedida">Cedida [3]</option>
                      <option value="Invadida">Invadida [2]</option>
                      <option value="Alugada">Alugada [1]</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>011 · Divisórias entre locais onde dormem crianças e adultos?</span>
                    <select value={editing.housingDividers || ''} onChange={(e) => setField('housingDividers', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim [5]</option>
                      <option value="Não">Não [0]</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>011 · Tem banheiro dentro da casa?</span>
                    <select value={editing.housingBathroom || ''} onChange={(e) => setField('housingBathroom', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Sim">Sim [5]</option>
                      <option value="Externo">Não. Tem banheiro externo [3]</option>
                      <option value="Não tem">Não tem banheiro [0]</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>011 · Condições de água</span>
                    <select value={editing.housingWater || ''} onChange={(e) => setField('housingWater', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Rede pública">Água disponível em rede pública [5]</option>
                      <option value="Poço">Poço [3]</option>
                      <option value="Não há">Não há disponibilidade de água [0]</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>012 · Características da moradia</span>
                    <select value={editing.housingQuality || ''} onChange={(e) => setField('housingQuality', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Boa">Boa [8]</option>
                      <option value="Regular">Regular [6]</option>
                      <option value="Deficiente">Deficiente [3]</option>
                      <option value="Péssima">Péssima [0]</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>013 · Inscrita em algum programa de habitação?</span>
                    <select value={editing.housingProgram || ''} onChange={(e) => setField('housingProgram', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Não">Não</option>
                      <option value="Sim">Sim</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>013 · Possui outra casa ou terreno?</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <select style={{ width: '50%' }} value={editing.hasOtherProperty || ''} onChange={(e) => setField('hasOtherProperty', e.target.value)}>
                        <option value="">—</option>
                        <option value="Não">Não [0]</option>
                        <option value="Sim">Sim [4]</option>
                      </select>
                      <input style={{ width: '50%' }} value={editing.otherPropertyValue || ''} onChange={(e) => setField('otherPropertyValue', e.target.value)} placeholder="Valor R$" />
                    </div>
                  </label>
                  <label className="field">
                    <span>013 · Possui automóvel?</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <select style={{ width: 95 }} value={editing.hasCar || ''} onChange={(e) => setField('hasCar', e.target.value)}>
                        <option value="">—</option>
                        <option value="Não">Não [0]</option>
                        <option value="Sim">Sim [4]</option>
                      </select>
                      <input style={{ flex: 1 }} value={editing.carBrand || ''} onChange={(e) => setField('carBrand', e.target.value)} placeholder="Marca" />
                      <input style={{ width: 65 }} value={editing.carYear || ''} onChange={(e) => setField('carYear', e.target.value)} placeholder="Ano" />
                    </div>
                  </label>
                  <label className="field">
                    <span>013 · Possui moto?</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <select style={{ width: 95 }} value={editing.hasMotorcycle || ''} onChange={(e) => setField('hasMotorcycle', e.target.value)}>
                        <option value="">—</option>
                        <option value="Não">Não [0]</option>
                        <option value="Sim">Sim [3]</option>
                      </select>
                      <input style={{ flex: 1 }} value={editing.motorcycleBrand || ''} onChange={(e) => setField('motorcycleBrand', e.target.value)} placeholder="Marca" />
                      <input style={{ width: 65 }} value={editing.motorcycleYear || ''} onChange={(e) => setField('motorcycleYear', e.target.value)} placeholder="Ano" />
                    </div>
                  </label>

                  {/* Termos e Notas */}
                  <label className="field">
                    <span>Data dos termos (local sempre Canapi)</span>
                    <input type="date" value={editing.termsDate || ''} onChange={(e) => setField('termsDate', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Nome da testemunha (impresso abaixo da linha de assinatura)</span>
                    <input value={editing.witnessName || ''} onChange={(e) => setField('witnessName', e.target.value)} placeholder={editing.completedBy || 'Daniel Tenório'} />
                  </label>
                  <label className="field">
                    <span>Nota · Visível para (074)</span>
                    <select value={editing.noteVisibility || ''} onChange={(e) => setField('noteVisibility', e.target.value)}>
                      <option value="">Não se aplica</option>
                      {BR_NOTE_VISIBILITY_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Nota · Tipo (075)</span>
                    <select value={editing.noteType || ''} onChange={(e) => setField('noteType', e.target.value)}>
                      <option value="">Não se aplica</option>
                      {BR_NOTE_TYPE_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                  <label className="field wide">
                    <span>Título da Nota (076)</span>
                    <input value={editing.noteTitle || ''} onChange={(e) => setField('noteTitle', e.target.value)} />
                  </label>
                  <label className="field wide">
                    <span>Nota do beneficiário (077)</span>
                    <textarea rows={2} value={editing.beneficiaryNote || ''} onChange={(e) => setField('beneficiaryNote', e.target.value)} />
                  </label>
                  <label className="field wide">
                    <span>Informações complementares / visita (Ficha 019)</span>
                    <textarea rows={2} value={editing.observations || ''} onChange={(e) => setField('observations', e.target.value)} />
                  </label>
                  <div className="notice wide" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <strong>Situação final do preenchimento:</strong>{' '}
                      {editCompleteness?.isComplete ? (
                        <span className="badge br-complete">Completo</span>
                      ) : (
                        <span className="badge red">Pendências</span>
                      )}
                      <small style={{ display: 'block', marginTop: 4 }}>
                        Cadastros com PPI respondido até esta etapa ficam como Completo (azul). Você pode ajustar manualmente abaixo.
                      </small>
                    </div>
                    <button
                      type="button"
                      className={'button ' + (editCompleteness?.isComplete ? 'br-complete-btn' : 'primary')}
                      onClick={() => setField('formCompleted', !(editCompleteness?.isComplete))}
                    >
                      <CheckCircle2 size={15} />{' '}
                      {editCompleteness?.isComplete ? 'Marcado como Completo (voltar p/ Pendências)' : 'Marcar cadastro como Completo'}
                    </button>
                  </div>
                </div>
              )}

              {formTab === 'homecare' && (
                <div className="form-grid">
                  <p className="notice wide">
                    Registro Complementar — Atendimento no Lar (BL-003-04 · págs. 12–13). Nome e nascimento do responsável são puxados automaticamente da aba Família. Deixe em branco o que não se aplicar.
                  </p>
                  <label className="field">
                    <span>Se responsável for ex-beneficiário — código (006)</span>
                    <input value={editing.caregiverFormerCode || ''} onChange={(e) => setField('caregiverFormerCode', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Sobrenome do ex-beneficiário (007)</span>
                    <input value={editing.caregiverFormerSurname || ''} onChange={(e) => setField('caregiverFormerSurname', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Nível de alfabetização do responsável (008)</span>
                    <select value={editing.caregiverLiteracy || ''} onChange={(e) => setField('caregiverLiteracy', e.target.value)}>
                      <option value="">Não informado</option>
                      {BR_LITERACY_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Escolaridade do responsável (009)</span>
                    <select value={editing.caregiverEducation || ''} onChange={(e) => setField('caregiverEducation', e.target.value)}>
                      <option value="">Não informado</option>
                      {BR_CAREGIVER_EDU_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Situação de gravidez da responsável (010)</span>
                    <select value={editing.caregiverPregnant || ''} onChange={(e) => setField('caregiverPregnant', e.target.value)}>
                      <option value="">Não informado</option>
                      <option value="Grávida">Grávida</option>
                      <option value="Não está Grávida">Não está Grávida</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Se grávida, houve/há complicação? (011)</span>
                    <input value={editing.caregiverPregnancyIssues || ''} onChange={(e) => setField('caregiverPregnancyIssues', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Condição de saúde do responsável (012)</span>
                    <select value={editing.caregiverHealth || ''} onChange={(e) => setField('caregiverHealth', e.target.value)}>
                      <option value="">Não informado</option>
                      {BR_CAREGIVER_HEALTH_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Situação de amamentação (014)</span>
                    <select value={editing.caregiverBreastfeeding || ''} onChange={(e) => setField('caregiverBreastfeeding', e.target.value)}>
                      <option value="">Não informado</option>
                      {BR_BREASTFEEDING_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                  <label className="field wide">
                    <span>Responsável faz tratamento regular de saúde (013)</span>
                    <textarea rows={2} value={editing.caregiverTreatment || ''} onChange={(e) => setField('caregiverTreatment', e.target.value)} />
                  </label>
                  <MultiChecks
                    label="015 · Doenças crônicas do responsável"
                    options={BR_CHRONIC_OPTIONS}
                    value={editing.caregiverChronic}
                    onChange={(next) => setField('caregiverChronic', next)}
                  />
                  <MultiChecks
                    label="017 · Necessidades especiais do responsável"
                    options={BR_DISABILITIES_OPTIONS}
                    value={editing.caregiverDisabilities}
                    onChange={(next) => setField('caregiverDisabilities', next)}
                  />

                  <div className="notice wide" style={{ margin: '6px 0' }}>
                    <strong>Informação da Gestação — Somente Sobrevivência (018–030)</strong>
                  </div>
                  <label className="field">
                    <span>Término da última gestação (018)</span>
                    <input type="date" value={editing.lastPregnancyEnd || ''} onChange={(e) => setField('lastPregnancyEnd', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Nº de gestações anteriores (019)</span>
                    <input value={editing.previousPregnancies || ''} onChange={(e) => setField('previousPregnancies', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Crianças nascidas vivas (020)</span>
                    <input value={editing.liveBirths || ''} onChange={(e) => setField('liveBirths', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Partos prematuros (021) / Abortos (022)</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input style={{ width: '50%' }} value={editing.prematureBirths || ''} onChange={(e) => setField('prematureBirths', e.target.value)} placeholder="Prematuros" />
                      <input style={{ width: '50%' }} value={editing.miscarriages || ''} onChange={(e) => setField('miscarriages', e.target.value)} placeholder="Abortos" />
                    </div>
                  </label>
                  <label className="field">
                    <span>Data prevista do parto (023)</span>
                    <input type="date" value={editing.expectedDelivery || ''} onChange={(e) => setField('expectedDelivery', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Consulta pós-parto (028)</span>
                    <input type="date" value={editing.postpartum || ''} onChange={(e) => setField('postpartum', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Pré-natal 1 (024)</span>
                    <input type="date" value={editing.prenatal1 || ''} onChange={(e) => setField('prenatal1', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Pré-natal 2 (025)</span>
                    <input type="date" value={editing.prenatal2 || ''} onChange={(e) => setField('prenatal2', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Pré-natal 3 (026)</span>
                    <input type="date" value={editing.prenatal3 || ''} onChange={(e) => setField('prenatal3', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Pré-natal 4 (027)</span>
                    <input type="date" value={editing.prenatal4 || ''} onChange={(e) => setField('prenatal4', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Tétano — Dose 1 (029)</span>
                    <input type="date" value={editing.tetanus1 || ''} onChange={(e) => setField('tetanus1', e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Tétano — Dose 2 (030)</span>
                    <input type="date" value={editing.tetanus2 || ''} onChange={(e) => setField('tetanus2', e.target.value)} />
                  </label>
                  <div className="notice wide" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <strong>Situação final do preenchimento:</strong>{' '}
                      {editCompleteness?.isComplete ? (
                        <span className="badge br-complete">Completo</span>
                      ) : (
                        <span className="badge red">Pendências</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className={'button ' + (editCompleteness?.isComplete ? 'br-complete-btn' : 'primary')}
                      onClick={() => setField('formCompleted', !(editCompleteness?.isComplete))}
                    >
                      <CheckCircle2 size={15} />{' '}
                      {editCompleteness?.isComplete ? 'Marcado como Completo (voltar p/ Pendências)' : 'Marcar cadastro como Completo'}
                    </button>
                  </div>
                </div>
              )}

              <div className="modal-actions">
                {prevTab ? (
                  <button
                    type="button"
                    className="button"
                    style={{ marginRight: 'auto' }}
                    onClick={() => {
                      setFormTab(prevTab.id);
                      dialogRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <ChevronLeft size={16} /> Etapa anterior ({prevTab.label})
                  </button>
                ) : (
                  <button type="button" className="button" style={{ marginRight: 'auto' }} onClick={() => setEditing(null)}>
                    Cancelar
                  </button>
                )}
                {nextTab && (
                  <button type="button" disabled={busy} className="button" onClick={() => saveEditing(undefined, true)}>
                    <Save size={15} /> Salvar e fechar
                  </button>
                )}
                <button type="submit" disabled={busy} className="button primary">
                  <Save size={16} />{' '}
                  {busy
                    ? 'Salvando…'
                    : nextTab
                      ? `Salvar e ir para ${nextTab.label} →`
                      : 'Salvar e concluir inscrição'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
