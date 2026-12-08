import {
  DEFAULT_MINIMUM_WAGE,
  PPI_QUESTIONS,
  brAddressLine,
  computeBrDerived,
} from '../server/br-registrations';
import { authorizationHTML } from './participant-documents';
import { download } from './spreadsheets';

type Row = Record<string, any>;

function clean(s: unknown): string {
  return String(s ?? '')
    .replaceAll('☐', '[ ]')
    .replaceAll('☑', '[X]')
    .replaceAll('✓', '[X]')
    .replaceAll('—', '-')
    .replaceAll('–', '-')
    .replaceAll('·', '|')
    .replaceAll('“', '"')
    .replaceAll('”', '"')
    .replaceAll('’', "'")
    .replace(/[^\u0020-\u007e\u00a0-\u00ff\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fmtDate(v?: string): string {
  if (!v) return 'Não informada';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
}

function fmtMoney(n: number): string {
  return `R$ ${Number(n || 0).toFixed(2).replace('.', ',')}`;
}

function joinList(v: unknown): string {
  if (Array.isArray(v)) return v.filter(Boolean).join(', ') || 'Não informado';
  return String(v || 'Não informado');
}

function guardianInfo(reg: Row) {
  const isMother = String(reg.guardianIsMother || 'Sim').toLowerCase() === 'sim';
  return {
    name: reg.guardianName || (isMother ? reg.motherName : '') || 'Não informado',
    phone: reg.guardianPhone || (isMother ? reg.motherPhone : '') || 'Não informado',
    cpf: reg.guardianCpf || (isMother ? reg.motherCpf : '') || 'Não informado',
    birth: reg.guardianBirth || (isMother ? reg.motherBirth : '') || '',
    relationship: reg.guardianRelationship || (isMother ? 'Mãe' : '') || 'Não informado',
    rg: [reg.guardianRg, reg.guardianRgIssuer].filter(Boolean).join(' / ') || 'Não informado',
  };
}

async function createPdfHelper() {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let logoImg: any = null;
  try {
    const res = await fetch('/vps-logo.png');
    if (res.ok) logoImg = await pdf.embedPng(await res.arrayBuffer());
  } catch {
    logoImg = null;
  }

  const W = 595.28;
  const H = 841.89;
  const M = 40;
  const violet = rgb(0.33, 0.16, 0.56);
  const dark = rgb(0.14, 0.16, 0.22);
  const muted = rgb(0.42, 0.44, 0.52);
  const border = rgb(0.82, 0.8, 0.88);
  const tint = rgb(0.95, 0.94, 0.98);

  function addPageWithHeader(docTitle: string, subtitle: string, pageNum: number, totalPages: number) {
    const page = pdf.addPage([W, H]);
    if (logoImg) {
      page.drawImage(logoImg, { x: M, y: H - 72, width: 42, height: 42 });
    }
    const textX = logoImg ? M + 52 : M;
    page.drawText(clean(docTitle).slice(0, 72), { x: textX, y: H - 46, size: 13.5, font: bold, color: violet });
    page.drawText(clean(subtitle).slice(0, 96), { x: textX, y: H - 62, size: 8.5, font, color: muted });
    page.drawLine({ start: { x: M, y: H - 78 }, end: { x: W - M, y: H - 78 }, thickness: 1.2, color: violet });
    page.drawLine({ start: { x: M, y: 36 }, end: { x: W - M, y: 36 }, thickness: 0.6, color: border });
    page.drawText(clean(`Primeira Igreja Batista em Canapi | Projeto Viva para Servir (FCP 0665)`), {
      x: M,
      y: 22,
      size: 7.5,
      font,
      color: muted,
    });
    page.drawText(`Pagina ${pageNum} de ${totalPages}`, {
      x: W - M - 72,
      y: 22,
      size: 7.5,
      font: bold,
      color: muted,
    });

    let y = H - 96;

    const section = (title: string) => {
      y -= 4;
      page.drawRectangle({ x: M, y: y - 14, width: W - M * 2, height: 18, color: tint, borderColor: border, borderWidth: 0.5 });
      page.drawText(clean(title).toUpperCase().slice(0, 88), { x: M + 8, y: y - 9, size: 8.8, font: bold, color: violet });
      y -= 24;
    };

    const wrap = (text: string, maxWidth: number, size: number, useBold = false) => {
      const f = useBold ? bold : font;
      const words = clean(text).split(' ');
      const lines: string[] = [];
      let cur = '';
      for (const word of words) {
        const candidate = cur ? `${cur} ${word}` : word;
        if (f.widthOfTextAtSize(candidate, size) <= maxWidth) {
          cur = candidate;
        } else {
          if (cur) lines.push(cur);
          cur = word;
        }
      }
      if (cur) lines.push(cur);
      return lines.length ? lines : [''];
    };

    const kv = (label: string, value: unknown, x = M, maxWidth = W - M * 2) => {
      const lbl = `${clean(label)}: `;
      const lw = bold.widthOfTextAtSize(lbl, 8.8);
      const val = clean(value || 'Não informado');
      const firstLines = wrap(val, Math.max(120, maxWidth - lw), 8.8, false);
      page.drawText(lbl, { x, y, size: 8.8, font: bold, color: dark });
      page.drawText(firstLines[0] || '', { x: x + lw, y, size: 8.8, font, color: dark });
      y -= 13;
      for (let i = 1; i < firstLines.length; i++) {
        page.drawText(firstLines[i], { x, y, size: 8.8, font, color: dark });
        y -= 12.5;
      }
    };

    const kvRow = (pairs: Array<[string, unknown]>) => {
      const colW = (W - M * 2) / pairs.length;
      const startY = y;
      let maxDrop = 14;
      pairs.forEach(([label, value], i) => {
        const x = M + i * colW;
        const lbl = `${clean(label)}: `;
        const lw = bold.widthOfTextAtSize(lbl, 8.5);
        const val = clean(value || '—');
        const lines = wrap(val, Math.max(60, colW - lw - 8), 8.5, false);
        page.drawText(lbl, { x, y: startY, size: 8.5, font: bold, color: dark });
        page.drawText(lines[0] || '', { x: x + lw, y: startY, size: 8.5, font, color: dark });
        for (let k = 1; k < lines.length; k++) {
          page.drawText(lines[k], { x, y: startY - k * 11.5, size: 8.5, font, color: dark });
        }
        maxDrop = Math.max(maxDrop, lines.length * 11.5 + 3);
      });
      y -= maxDrop;
    };

    const paragraph = (text: string, size = 8.8, isBold = false) => {
      const lines = wrap(text, W - M * 2, size, isBold);
      for (const l of lines) {
        if (y < 52) break;
        page.drawText(l, { x: M, y, size, font: isBold ? bold : font, color: dark });
        y -= size + 4;
      }
      y -= 3;
    };

    const signatures = (leftLabel: string, rightLabel: string, dateText: string) => {
      const sy = Math.min(y - 16, 130);
      page.drawText(clean(`Canapi/AL, ${dateText}.`), { x: M, y: sy + 38, size: 9, font, color: dark });
      page.drawLine({ start: { x: M, y: sy }, end: { x: M + 225, y: sy }, thickness: 0.8, color: dark });
      page.drawLine({ start: { x: W - M - 225, y: sy }, end: { x: W - M, y: sy }, thickness: 0.8, color: dark });
      page.drawText(clean(leftLabel).slice(0, 48), { x: M, y: sy - 12, size: 8, font: bold, color: dark });
      page.drawText(clean(rightLabel).slice(0, 48), { x: W - M - 225, y: sy - 12, size: 8, font: bold, color: dark });
    };

    return {
      page,
      section,
      kv,
      kvRow,
      paragraph,
      signatures,
      skip: (px: number) => {
        y -= px;
      },
      getY: () => y,
    };
  }

  return { pdf, addPageWithHeader };
}

/**
 * 1) Formulário do Beneficiário — 6 páginas
 */
export async function downloadBrBeneficiaryFormPdf(reg: Row, today: string) {
  const { pdf, addPageWithHeader } = await createPdfHelper();
  const d = computeBrDerived(reg, today);
  const g = guardianInfo(reg);
  const code = reg.codeBr || 'PRE-CADASTRO';
  const beneficiaryName = reg.name || 'Não informado';
  const sub = `Beneficiário: ${beneficiaryName} | Código BR: ${code} | FCP: ${reg.fcpCode || '0665'}`;

  // Página 1 — Identificação do Beneficiário e Endereço
  const p1 = addPageWithHeader('FORMULÁRIO DO BENEFICIÁRIO — INSCRIÇÃO BR', sub, 1, 6);
  p1.section('1. Dados Institucionais e do Registro');
  p1.kvRow([['Igreja Parceira', reg.churchName || 'Primeira Igreja Batista em Canapi'], ['Projeto', reg.projectName || 'Viva para Servir']]);
  p1.kvRow([['Código da FCP', reg.fcpCode || '0665'], ['Código BR', code], ['Situação', reg.status || 'pré-cadastro']]);
  p1.kvRow([['Tipo de informação', reg.informationType || 'Registro Inicial'], ['Programa', reg.fundingType || 'Apadrinhamento']]);
  p1.kvRow([['Local de atendimento', reg.serviceType || 'Atendimento no Projeto'], ['Data preenchimento', fmtDate(reg.completedOn)]]);
  p1.kv('Preenchido por', reg.completedBy);

  p1.section('2. Identificação do Beneficiário');
  p1.kv('Nome completo do beneficiário', beneficiaryName);
  p1.kvRow([['Nome de preferência', reg.preferredName || beneficiaryName], ['Gênero', reg.sex]]);
  p1.kvRow([['Data de nascimento', fmtDate(reg.birth)], ['Idade calculada', d.childAge !== null ? `${d.childAge} anos` : 'Não informada'], ['Estimada?', reg.birthEstimated || 'Não']]);
  p1.kvRow([['Cartão SUS', reg.sus], ['Criança altamente vulnerável (HVC)', reg.hvc || 'Não informado']]);
  p1.kvRow([['Nacionalidade', reg.nationality || 'BR'], ['Idioma de correspondência', reg.language || 'PT']]);
  p1.kv('Comentários gerais', reg.generalComments);

  p1.section('3. Endereço Principal e Alternativo');
  p1.kv('Endereço completo', brAddressLine(reg));
  p1.kvRow([['Número (termo)', reg.addressNumber], ['CEP', reg.zip], ['Cidade / UF', `${reg.city || 'Canapi'} / ${reg.state || 'Alagoas'}`]]);
  p1.kvRow([['E-mail de contato', reg.contactEmail || 'Não possui'], ['Endereço alternativo igual?', reg.alternateSame || 'Sim']]);
  if (String(reg.alternateSame || 'Sim').toLowerCase() === 'não') {
    p1.kv('Endereço alternativo', [reg.alternateStreet, reg.alternateCity, reg.alternateState, reg.alternateZip].filter(Boolean).join(', '));
  }

  // Página 2 — Família, Responsáveis e Moradores da Residência
  const p2 = addPageWithHeader('FORMULÁRIO DO BENEFICIÁRIO — FAMÍLIA E MORADORES', sub, 2, 6);
  p2.section('4. Mãe, Pai e Responsável Legal');
  p2.kvRow([['Nome da mãe', reg.motherName], ['Telefone da mãe', reg.motherPhone]]);
  p2.kvRow([['CPF da mãe', reg.motherCpf], ['Nascimento da mãe', fmtDate(reg.motherBirth)], ['Mãe é responsável?', reg.guardianIsMother || 'Sim']]);
  p2.kvRow([['Responsável principal', g.name], ['Parentesco', g.relationship]]);
  p2.kvRow([['CPF do responsável', g.cpf], ['RG / Órgão', g.rg], ['Telefone', g.phone]]);
  p2.kvRow([['Nome do pai', reg.fatherName], ['Nascimento do pai', fmtDate(reg.fatherBirth)], ['Telefone do pai', reg.fatherPhone]]);
  p2.kvRow([['Pais juntos?', reg.parentsTogether], ['Estado civil dos pais', reg.parentsMarital]]);
  p2.kvRow([['Pai vivo / mora junto', `${reg.fatherAlive || '—'} / ${reg.fatherLives || '—'}`], ['Mãe viva / mora junto', `${reg.motherAlive || '—'} / ${reg.motherLives || '—'}`]]);
  p2.kvRow([['Emprego masc.', `${reg.maleEmployment || '—'} (${reg.maleOccupation || '—'})`], ['Emprego fem.', `${reg.femaleEmployment || '—'} (${reg.femaleOccupation || '—'})`]]);
  p2.kv('Nome / sobrenome da família', reg.householdName);

  p2.section(`5. Moradores da Residência (${d.householdCount} ${d.unborn ? '— criança ainda não nascida' : '— incluindo o beneficiário'})`);
  const members = Array.isArray(reg.household) ? reg.household.filter((m: Row) => m && (m.name || m.relationship)) : [];
  if (d.childAutoAdded) {
    p2.paragraph(`- ${beneficiaryName} | ${d.childAge ?? '—'} anos | Beneficiário(a) inscrito(a) | Código: ${code}`, 8.5, true);
  }
  for (const m of members) {
    const flags = [m.isCaregiver ? 'Cuidador' : '', m.role || ''].filter(Boolean).join(' · ');
    p2.paragraph(`- ${m.name || 'Sem nome'} | Idade: ${m.age ?? '—'} | Parentesco: ${m.relationship || '—'}${flags ? ' | ' + flags : ''}`, 8.5);
  }
  if (!members.length && !d.childAutoAdded) p2.paragraph('Nenhum morador cadastrado ainda.');

  // Página 3 — Interesses, Atividades e Educação
  const p3 = addPageWithHeader('FORMULÁRIO DO BENEFICIÁRIO — EDUCAÇÃO E INTERESSES', sub, 3, 6);
  p3.section('6. Interesses e Atividades do Beneficiário');
  p3.kv('Coisas de que gosta (1 a 2 anos)', joinList(reg.likesYoung));
  p3.kv('Coisas de que gosta (a partir de 3 anos)', joinList(reg.likesOlder));
  p3.kv('Atividades favoritas no projeto', joinList(reg.projectActivities));
  p3.kv('Tarefas domésticas', joinList(reg.householdDuties));
  p3.kv('Matérias escolares favoritas', joinList(reg.favoriteSubjects));

  p3.section('7. Educação Formal e Escolaridade');
  p3.kvRow([['A criança estuda?', reg.childStudies], ['Educação formal', reg.formalEducation], ['Turno escolar', reg.schoolShift]]);
  p3.kvRow([['Ano / série escolar', reg.grade], ['Desempenho acadêmico', reg.performance], ['Sabe ler e escrever?', reg.canReadWrite]]);
  p3.kv('Nome da escola', reg.schoolName);
  p3.kvRow([['Motivo de não estar matriculado', reg.notEnrolledReason], ['Curso técnico / vocacional', reg.vocational]]);
  p3.kvRow([['A criança trabalha?', reg.childWorks], ['Em que trabalha', reg.childWorkDescription]]);

  // Página 4 — Fé e Saúde
  const p4 = addPageWithHeader('FORMULÁRIO DO BENEFICIÁRIO — FÉ E SAÚDE', sub, 4, 6);
  p4.section('8. Vida Espiritual e Afiliação Religiosa');
  p4.kvRow([['Afiliação religiosa do beneficiário', reg.childReligion], ['Afiliação religiosa da família', reg.familyReligion]]);
  p4.kv('Atividades cristãs', joinList(reg.christianActivities));
  p4.kvRow([['Confessa Jesus como Salvador?', reg.confession], ['Data da confissão de fé', fmtDate(reg.confessionDate)]]);

  p4.section('9. Avaliação de Saúde e Nutrição');
  p4.kvRow([['Peso (kg)', reg.weight], ['Altura (cm)', reg.height], ['Refeições por dia', reg.mealsPerDay]]);
  p4.kv('O que costuma comer', reg.usualFood);
  p4.kvRow([['Vacinação atualizada?', reg.vaccinesUpToDate], ['Motivo se não atualizada', reg.vaccineReason]]);
  p4.kvRow([['Tratamento médico regular', reg.regularTreatment], ['Enurese noturna', reg.bedwetting]]);
  p4.kv('Necessidades especiais', joinList(reg.disabilities));
  p4.kv('Doenças crônicas', joinList(reg.chronicIllnesses));
  p4.kv('Condições de desenvolvimento mental', joinList(reg.mentalConditions));
  p4.kv('Doenças dos demais membros da família', reg.familyIllnesses);
  p4.kv('Comentários médicos', reg.medicalComments);

  // Página 5 — Moradia, Renda e Notas
  const p5 = addPageWithHeader('FORMULÁRIO DO BENEFICIÁRIO — MORADIA E RENDA', sub, 5, 6);
  p5.section('10. Condições de Moradia e Acesso ao Projeto');
  p5.kvRow([['Tempo no endereço atual', reg.addressTime], ['Tempo no endereço anterior', reg.previousAddressTime], ['Minutos a pé até o projeto', reg.walkMinutes]]);
  p5.kvRow([['Outras crianças da casa no projeto', reg.otherProjectChildren], ['Outro apadrinhamento?', reg.otherSponsorship]]);
  p5.kv('Observações sobre condições da moradia', reg.housingDescription);

  p5.section('11. Resumo Socioeconômico e Renda Familiar');
  p5.kvRow([['Benefício do governo', reg.governmentBenefitName], ['Valor do benefício', fmtMoney(d.benefit)]]);
  p5.kvRow([['Renda mensal líquida do trabalho', fmtMoney(d.netIncome)], ['Aluguel / prestação', fmtMoney(d.housing)]]);
  p5.kvRow([['Total renda familiar líquida', fmtMoney(d.totalIncome)], ['Moradores considerados', `${d.householdCount}`], ['Renda per capita', fmtMoney(d.perCapita)]]);
  p5.kvRow([['Salário mínimo de referência', fmtMoney(d.minimumWage)], ['% do Salário Mínimo', `${d.minWagePercent}% (${d.minWageRatio.toFixed(2)} SM)`]]);
  p5.kv('Enquadramento', d.incomeBand);
  p5.kv('Pontuação PPI', d.ppiScore !== null ? `${d.ppiScore} pontos` : 'Incompleto');

  p5.section('12. Observações da Visita e Nota do Beneficiário');
  p5.kv('Observações da visita / critérios adicionais', reg.observations);
  p5.kvRow([['Tipo da nota', reg.noteType], ['Título', reg.noteTitle], ['Visibilidade', reg.noteVisibility]]);
  p5.kv('Nota do beneficiário', reg.beneficiaryNote);

  // Página 6 — Complemento de Atendimento no Lar e Assinaturas
  const p6 = addPageWithHeader('FORMULÁRIO DO BENEFICIÁRIO — ATENDIMENTO NO LAR E ASSINATURAS', sub, 6, 6);
  p6.section('13. Complemento de Atendimento no Lar / Sobrevivência (Gestante / 1 a 3 anos)');
  p6.kvRow([['Aplica atendimento no lar?', reg.homeCareApplicable || (String(reg.serviceType || '').toLowerCase().includes('lar') ? 'Sim' : 'Não')], ['Alfabetização da responsável', reg.caregiverLiteracy], ['Escolaridade', reg.caregiverEducation]]);
  p6.kvRow([['Situação de gravidez', reg.caregiverPregnant], ['Complicações na gravidez', reg.caregiverPregnancyIssues]]);
  p6.kvRow([['Saúde da responsável', reg.caregiverHealth], ['Tratamento regular', reg.caregiverTreatment], ['Amamentação', reg.caregiverBreastfeeding]]);
  p6.kvRow([['Data prevista do parto', fmtDate(reg.expectedDelivery)], ['Término última gestação', fmtDate(reg.lastPregnancyEnd)]]);
  p6.kvRow([['Pré-natal 1 / 2', `${reg.prenatal1 || '—'} / ${reg.prenatal2 || '—'}`], ['Pré-natal 3 / 4', `${reg.prenatal3 || '—'} / ${reg.prenatal4 || '—'}`], ['Pós-parto', reg.postpartum || '—']]);
  p6.kvRow([['Tétano dose 1 / 2', `${reg.tetanus1 || '—'} / ${reg.tetanus2 || '—'}`], ['Gestações / Nascidos vivos', `${reg.previousPregnancies || '—'} / ${reg.liveBirths || '—'}`]]);
  p6.kvRow([['Prematuros / Abortos', `${reg.prematureBirths || '—'} / ${reg.miscarriages || '—'}`], ['Doenças crônicas resp.', joinList(reg.caregiverChronic)]]);

  p6.section('14. Conferência e Assinaturas');
  p6.paragraph(`Declaro que as informações acima referentes ao(à) beneficiário(a) ${beneficiaryName} (Código BR: ${code}) foram conferidas e refletem a realidade da família na data de preenchimento.`);
  p6.signatures(`Responsável: ${g.name}`, `Entrevistador / Equipe: ${reg.completedBy || 'Coordenação VPS'}`, fmtDate(reg.completedOn || today));

  pdf.setTitle(`Formulário do Beneficiário - ${beneficiaryName} (${code})`);
  download(await pdf.save(), `Formulario-Beneficiario-${code}.pdf`, 'application/pdf');
}

/**
 * 2) PPI Preenchido — 3 páginas
 */
export async function downloadBrPpiPdf(reg: Row, today: string) {
  const { pdf, addPageWithHeader } = await createPdfHelper();
  const d = computeBrDerived(reg, today);
  const g = guardianInfo(reg);
  const code = reg.codeBr || 'PRE-CADASTRO';
  const beneficiaryName = reg.name || 'Não informado';
  const sub = `Beneficiário: ${beneficiaryName} | Código BR: ${code} | PPI: ${d.ppiScore !== null ? d.ppiScore + ' pts' : 'Incompleto'}`;

  // Página 1 — Identificação, Moradores e Cálculo de Renda
  const p1 = addPageWithHeader('ÍNDICE DE PROBABILIDADE DE POBREZA (PPI) — PREENCHIDO', sub, 1, 3);
  p1.section('1. Identificação da Entrevista PPI');
  p1.kvRow([['Nome do beneficiário', beneficiaryName], ['Código BR', code]]);
  p1.kvRow([['Responsável legal', g.name], ['Parentesco', g.relationship], ['Telefone', g.phone]]);
  p1.kvRow([['Data da entrevista PPI', fmtDate(reg.ppiDate || reg.completedOn)], ['Entrevistador PPI', reg.ppiInterviewer || reg.completedBy]]);
  p1.kvRow([['Igreja Parceira', reg.churchName || 'Primeira Igreja Batista em Canapi'], ['FCP', reg.fcpCode || '0665']]);

  p1.section(`2. Composição Familiar / Moradores (${d.householdCount} moradores${d.unborn ? ' — criança ainda não nascida' : ' — incluindo beneficiário'})`);
  const members = Array.isArray(reg.household) ? reg.household.filter((m: Row) => m && (m.name || m.relationship)) : [];
  if (d.childAutoAdded) {
    p1.paragraph(`- ${beneficiaryName} | Idade: ${d.childAge ?? '—'} | Beneficiário(a) (contado automaticamente por já ter nascido)`, 8.6, true);
  }
  for (const m of members) {
    p1.paragraph(`- ${m.name || 'Sem nome'} | Idade: ${m.age ?? '—'} | Parentesco: ${m.relationship || '—'}${m.isCaregiver ? ' | Cuidador' : ''}`, 8.6);
  }
  p1.kv('Confirmei todos os moradores da residência', reg.householdConfirmed || 'Sim');

  p1.section(`3. Cálculo de Renda Familiar e Per Capita (Salário Mínimo: ${fmtMoney(d.minimumWage || DEFAULT_MINIMUM_WAGE)})`);
  p1.kvRow([['(+) Benefício do governo', `${reg.governmentBenefitName || 'Não informado'}: ${fmtMoney(d.benefit)}`], ['(+) Renda mensal líquida do trabalho', fmtMoney(d.netIncome)]]);
  p1.kvRow([['(=) Renda bruta somada', fmtMoney(d.grossIncome)], ['(-) Aluguel ou prestação da moradia', fmtMoney(d.housing)]]);
  p1.kvRow([['(=) Total da renda familiar líquida', fmtMoney(d.totalIncome)], ['(÷) Quantidade de moradores', `${d.householdCount}`]]);
  p1.kvRow([['(=) Renda per capita mensal', fmtMoney(d.perCapita)], ['Proporção do salário mínimo', `${d.minWagePercent}% (${d.minWageRatio.toFixed(2)} SM)`]]);
  p1.kvRow([['Referência 1/4 SM', fmtMoney(d.quarterMinWage)], ['Referência 1/2 SM', fmtMoney(d.halfMinWage)]]);
  p1.kv('Enquadramento de renda', d.incomeBand);

  // Página 2 — Questionário PPI 1 a 10
  const p2 = addPageWithHeader('PPI PREENCHIDO — QUESTIONÁRIO E PONTUAÇÃO (1 A 10)', sub, 2, 3);
  p2.section('4. Respostas do Questionário PPI Brasil');
  for (const q of PPI_QUESTIONS) {
    const selected = String(d.ppiAnswers[q.num] || '').toUpperCase();
    const opt = q.options.find((o) => o.code === selected);
    const pts = opt ? `${opt.points} pts` : 'Não respondida';
    p2.paragraph(`${q.label}`, 8.8, true);
    p2.paragraph(`   Resposta marcada: ${opt ? `[X] ${opt.label}` : '[ ] Não respondida'}   (${pts})`, 8.5);
  }
  p2.section('5. Resultado Final do PPI');
  p2.kvRow([['Pontuação total PPI', d.ppiScore !== null ? `${d.ppiScore} pontos` : 'Incompleto'], ['Renda per capita', `${fmtMoney(d.perCapita)} (${d.minWagePercent}% do SM)`]]);

  // Página 3 — Observações e Assinaturas
  const p3 = addPageWithHeader('PPI PREENCHIDO — OBSERVAÇÕES E ASSINATURAS', sub, 3, 3);
  p3.section('6. Observações da Visita, Situações Especiais e Critérios Adicionais');
  p3.paragraph(reg.observations || 'Sem observações adicionais registradas na entrevista.');
  p3.kv('Condições da moradia', reg.housingDescription || 'Não informado');
  p3.kv('Comentários gerais', reg.generalComments || 'Não informado');

  p3.section('7. Declaração de Veracidade e Assinaturas');
  p3.paragraph(`Confirmamos que todas as respostas do PPI e o levantamento de moradores (${d.householdCount}) e renda per capita (${fmtMoney(d.perCapita)}) referentes ao(à) beneficiário(a) ${beneficiaryName} (${code}) foram verificados em entrevista domiciliar/presencial.`);
  p3.signatures(`Responsável: ${g.name}`, `Entrevistador PPI: ${reg.ppiInterviewer || reg.completedBy || 'Equipe VPS'}`, fmtDate(reg.ppiDate || reg.completedOn || today));

  pdf.setTitle(`PPI Preenchido - ${beneficiaryName} (${code})`);
  download(await pdf.save(), `PPI-${code}.pdf`, 'application/pdf');
}

/**
 * 3) Termos de Cessão e Consentimento — 4 páginas
 */
export async function downloadBrTermsPdf(reg: Row, classes: Row[], today: string) {
  const { pdf, addPageWithHeader } = await createPdfHelper();
  const g = guardianInfo(reg);
  const code = reg.codeBr || 'PRE-CADASTRO';
  const beneficiaryName = reg.name || 'Não informado';
  const termDate = fmtDate(reg.termsDate || reg.completedOn || today);
  const address = brAddressLine(reg) || 'Não informado';
  const sub = `Beneficiário: ${beneficiaryName} | Código BR: ${code} | Data: ${termDate}`;

  // Página 1 — Termo Oficial de Participação e Consentimento (texto fiel de term-model.ts)
  const p1 = addPageWithHeader('TERMOS DE CESSÃO E CONSENTIMENTO — PARTICIPAÇÃO', sub, 1, 4);
  p1.section('1. Termo de Participação e Consentimento (Texto Oficial)');
  const officialHtml = authorizationHTML(
    {
      id: reg.id,
      name: beneficiaryName,
      codeBr: code,
      birth: reg.birth || '',
      guardian: g.name,
      mother: reg.motherName || '',
      father: reg.fatherName || '',
      phone: g.phone,
      address,
      cpf: g.cpf,
      classIds: [],
    },
    classes,
    reg.termsDate || reg.completedOn || today
  );
  const parsed = new DOMParser().parseFromString(officialHtml, 'text/html');
  const officialLines = Array.from(parsed.body.querySelectorAll('p,li'))
    .map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim())
    .filter((l) => l && !/^Viva para Servir$/.test(l) && !/^_{5,}/.test(l));
  for (const line of officialLines) {
    if (p1.getY() < 65) break;
    p1.paragraph(line, 8.6);
  }

  // Página 2 — Termo de Cessão e Autorização de Uso de Imagem, Voz e Vídeo
  const p2 = addPageWithHeader('TERMOS DE CESSÃO E CONSENTIMENTO — IMAGEM E VOZ', sub, 2, 4);
  p2.section('2. Termo de Cessão e Autorização de Uso de Imagem, Vídeo e Áudio');
  p2.kvRow([['Nome do beneficiário', beneficiaryName], ['Código BR', code]]);
  p2.kvRow([['Responsável legal', g.name], ['RG / Órgão', g.rg], ['CPF', g.cpf]]);
  p2.kv('Endereço completo', address);
  p2.skip(6);
  p2.paragraph(`Pelo presente instrumento, eu, ${g.name}, portador(a) do RG ${g.rg} e CPF ${g.cpf}, na qualidade de responsável legal pelo(a) beneficiário(a) ${beneficiaryName}, nascido(a) em ${fmtDate(reg.birth)}, AUTORIZO, a título gratuito, a Primeira Igreja Batista em Canapi / Projeto Viva para Servir (FCP 0665) e a organização parceira de apadrinhamento a captar, armazenar e utilizar fotografias, vídeos, gravações de voz e depoimentos do(a) beneficiário(a) exclusivamente para fins institucionais, educativos, relatórios de acompanhamento, apresentação a padrinhos e comunicação oficial do projeto.`);
  p2.paragraph('A presente autorização é concedida de forma livre e espontânea, sem fins lucrativos, preservando integralmente a dignidade, segurança e integridade do(a) beneficiário(a). Esta autorização não condiciona a vaga ou participação nas atividades do projeto.');
  p2.paragraph('[ ] AUTORIZO o uso de imagem, vídeo e voz nos termos acima.     [ ] NÃO AUTORIZO.');
  p2.signatures(`Responsável: ${g.name}`, 'Coordenação / Direção — Viva para Servir', termDate);

  // Página 3 — Termo de Consentimento para Apadrinhamento, Correspondências e LGPD
  const p3 = addPageWithHeader('TERMOS DE CESSÃO E CONSENTIMENTO — APADRINHAMENTO E LGPD', sub, 3, 4);
  p3.section('3. Consentimento para Apadrinhamento, Correspondências e Proteção de Dados (LGPD)');
  p3.kvRow([['Nome do beneficiário', beneficiaryName], ['Código BR', code], ['Modalidade', reg.serviceType || 'Atendimento no Projeto']]);
  p3.skip(6);
  p3.paragraph(`Eu, ${g.name}, responsável legal pelo(a) beneficiário(a) ${beneficiaryName}, declaro ciência e consentimento para o tratamento dos dados cadastrais, escolares, familiares, socioeconômicos (PPI) e de acompanhamento de saúde do(a) beneficiário(a) pelo Projeto Viva para Servir (Primeira Igreja Batista em Canapi), em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD).`);
  p3.paragraph('Os dados de saúde e informações sensíveis permanecem com acesso restrito aos perfis autorizados da equipe e são utilizados exclusivamente para o cuidado integral do(a) beneficiário(a) e cumprimento dos requisitos do programa de apadrinhamento.');
  p3.paragraph('Autorizo ainda que a equipe do projeto receba, revise e intermedeie as correspondências e presentes enviados entre padrinho e beneficiário(a), zelando pela proteção da criança e da família.');
  p3.paragraph('[ ] AUTORIZO o tratamento de dados e mediação de correspondências.     [ ] NÃO AUTORIZO.');
  p3.signatures(`Responsável: ${g.name}`, 'Coordenação / Direção — Viva para Servir', termDate);

  // Página 4 — Declaração Final, Saúde/Esporte e Assinaturas
  const p4 = addPageWithHeader('TERMOS DE CESSÃO E CONSENTIMENTO — DECLARAÇÃO FINAL', sub, 4, 4);
  p4.section('4. Declaração Final de Ciência, Saúde e Assinaturas');
  p4.kvRow([['Nome do beneficiário', beneficiaryName], ['Código BR', code], ['Cartão SUS', reg.sus || 'Não informado']]);
  p4.kvRow([['Responsável legal', g.name], ['RG / Órgão', g.rg], ['CPF', g.cpf]]);
  p4.kvRow([['Telefone', g.phone], ['Endereço', address]]);
  p4.skip(8);
  p4.paragraph(`1. Declaro que li, compreendi e concordo integralmente com os Termos de Participação, Cessão de Imagem, Apadrinhamento e Proteção de Dados (páginas 1 a 4) referentes ao(à) beneficiário(a) ${beneficiaryName}.`);
  p4.paragraph('2. Autorizo a participação do(a) beneficiário(a) nas atividades pedagógicas, culturais, esportivas e de acompanhamento de saúde oferecidas pelo Projeto Viva para Servir, comprometendo-me a manter os dados de contato, vacinação e frequência atualizados.');
  p4.paragraph('3. Estou ciente de que a inclusão definitiva no programa BR depende da validação pela direção e parceira Compassion, podendo o cadastro ser migrado para o programa próprio VPS da igreja caso não seja ativado no lote BR.');
  p4.signatures(`Responsável Legal: ${g.name} (CPF: ${g.cpf})`, `Equipe / Direção: ${reg.completedBy || 'Viva para Servir'}`, termDate);

  pdf.setTitle(`Termos de Cessão e Consentimento - ${beneficiaryName} (${code})`);
  download(await pdf.save(), `Termos-Cessao-Consentimento-${code}.pdf`, 'application/pdf');
}
