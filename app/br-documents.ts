import {
  DEFAULT_MINIMUM_WAGE,
  buildPpiHouseholdRows,
  computeBrDerived,
  normalizeBrStaffName,
} from '../server/br-registrations';
import { download } from './spreadsheets';

type Row = Record<string, any>;

const MONTHS_PT = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

function cleanText(s: unknown): string {
  return String(s ?? '')
    .replaceAll('—', '-')
    .replaceAll('–', '-')
    .replaceAll('“', '"')
    .replaceAll('”', '"')
    .replaceAll('’', "'")
    .replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function norm(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function fmtDateBr(v?: string): string {
  if (!v) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v).trim());
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const m2 = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(v).trim());
  return m2 ? v : '';
}

function dateDigits(v?: string): string {
  const br = fmtDateBr(v);
  return br ? br.replace(/\D/g, '') : '';
}

function fmtLongDatePt(v?: string): string {
  const br = fmtDateBr(v);
  if (!br) return '';
  const [dd, mm, yyyy] = br.split('/');
  const monthName = MONTHS_PT[Math.max(0, Math.min(11, Number(mm) - 1))] || mm;
  return `${dd} de ${monthName} de ${yyyy}`;
}

function fmtMoneyBr(n: number): string {
  const fixed = Number(n || 0).toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const withDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${withDots},${decPart}`;
}

function splitName(fullName: string) {
  const parts = cleanText(fullName).split(/\s+/).filter(Boolean);
  if (!parts.length) return { first: '', middle: '', last: '', surname: '' };
  if (parts.length === 1) return { first: parts[0], middle: '', last: '', surname: '' };
  if (parts.length === 2) return { first: parts[0], middle: '', last: parts[1], surname: parts[1] };
  return {
    first: parts[0],
    middle: parts.slice(1, -1).join(' '),
    last: parts[parts.length - 1],
    surname: parts.slice(1).join(' '),
  };
}

function extractCodeSuffix(codeBr?: string): string {
  const digits = String(codeBr || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0665') && digits.length >= 9) return digits.slice(4, 9);
  return digits.slice(-5).padStart(5, '0');
}

function guardianOf(reg: Row) {
  const isMother = String(reg.guardianIsMother || 'Sim').toLowerCase() !== 'não';
  const name = cleanText(reg.guardianName || (isMother ? reg.motherName : ''));
  const phone = cleanText(reg.guardianPhone || (isMother ? reg.motherPhone : '') || reg.fatherPhone || '');
  const cpf = cleanText(reg.guardianCpf || (isMother ? reg.motherCpf : ''));
  const birth = String(reg.guardianBirth || (isMother ? reg.motherBirth : '') || '').trim();
  const rg = cleanText(reg.guardianRg || '');
  const rgIssuer = cleanText(reg.guardianRgIssuer || '');
  const relationship = cleanText(reg.guardianRelationship || (isMother ? 'Mãe' : ''));
  return { name, phone, cpf, birth, rg, rgIssuer, relationship };
}

function listSet(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => norm(x)).filter(Boolean);
  return String(v || '')
    .split(/[|;,\n]/)
    .map((x) => norm(x))
    .filter(Boolean);
}

function hasAny(selected: string[], target: string, aliases: string[] = []): boolean {
  const candidates = [norm(target), ...aliases.map(norm)].filter(Boolean);
  return selected.some((s) => candidates.some((c) => s === c));
}

function matchesSingle(val: unknown, target: string, aliases: string[] = []): boolean {
  const v = norm(val);
  if (!v) return false;
  const candidates = [norm(target), ...aliases.map(norm)].filter(Boolean);
  return candidates.some((c) => v === c || v.includes(c));
}

function resolveCdprGroup(reg: Row, childAge: number | null): string {
  if (reg.cdprGroup) return String(reg.cdprGroup).trim();
  if (childAge === null) return '';
  if (childAge <= 2) return '0-2';
  if (childAge <= 5) return '3-5';
  if (childAge <= 8) return '6-8';
  if (childAge <= 11) return '9-11';
  if (childAge <= 14) return '12-14';
  if (childAge <= 18) return '15-18';
  return '19+';
}

function drawX(page: any, cx: number, cy: number, rgb: any, half = 2.9, thickness = 1.05) {
  const ink = rgb(0.08, 0.09, 0.14);
  page.drawLine({ start: { x: cx - half, y: cy - half }, end: { x: cx + half, y: cy + half }, thickness, color: ink });
  page.drawLine({ start: { x: cx - half, y: cy + half }, end: { x: cx + half, y: cy - half }, thickness, color: ink });
}

function drawFit(
  page: any,
  text: string,
  x: number,
  y: number,
  maxW: number,
  font: any,
  baseSize: number,
  rgb: any,
  minSize = 5.5
) {
  const t = cleanText(text);
  if (!t) return;
  let size = baseSize;
  while (size > minSize && font.widthOfTextAtSize(t, size) > maxW) {
    size -= 0.4;
  }
  let out = t;
  while (out.length > 1 && font.widthOfTextAtSize(out, size) > maxW) {
    out = out.slice(0, -1);
  }
  page.drawText(out, { x, y, size, font, color: rgb(0.07, 0.08, 0.13) });
}

function drawWrapped(
  page: any,
  text: string,
  x: number,
  y: number,
  maxW: number,
  maxLines: number,
  lineHeight: number,
  font: any,
  size: number,
  rgb: any
) {
  const words = cleanText(text).split(' ').filter(Boolean);
  if (!words.length) return;
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(cand, size) <= maxW) cur = cand;
    else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  lines.slice(0, maxLines).forEach((ln, i) => {
    page.drawText(ln, { x, y: y - i * lineHeight, size, font, color: rgb(0.07, 0.08, 0.13) });
  });
}

function drawCharGrid(
  page: any,
  text: string,
  startX: number,
  y: number,
  pitch: number,
  maxChars: number,
  font: any,
  size: number,
  rgb: any
) {
  const chars = cleanText(text).toUpperCase().slice(0, maxChars).split('');
  const ink = rgb(0.07, 0.08, 0.13);
  chars.forEach((ch, idx) => {
    if (!ch || ch === ' ') return;
    page.drawText(ch, { x: startX + idx * pitch, y, size, font, color: ink });
  });
}

const DATE_OFFSETS_BL = [0, 13.2, 28.4, 41.6, 56.7, 69.9, 83.2, 96.4];

function drawDateGridBL(page: any, isoDate: string | undefined, startX: number, y: number, font: any, size: number, rgb: any) {
  const d = dateDigits(isoDate);
  if (d.length !== 8) return;
  const ink = rgb(0.07, 0.08, 0.13);
  for (let i = 0; i < 8; i++) {
    page.drawText(d[i], { x: startX + DATE_OFFSETS_BL[i], y, size, font, color: ink });
  }
}

function drawFooter(page: any, brDate: string, font: any, rgb: any) {
  if (!brDate) return;
  page.drawText(`Canapi, ${brDate}`, { x: 43.2, y: 17.4, size: 8, font, color: rgb(0.1, 0.11, 0.16) });
}

// =========================================================================
// Coordinate maps derived directly from public/templates/inscricao-br-oficial.pdf
// =========================================================================

const P9_LIKES: Array<[string, number, number, string[]?]> = [
  ['Arte ou Desenho', 55.1, 713.2, ['arte', 'desenho']],
  ['Jogos com Bola', 55.1, 699.4],
  ['Beisebol', 55.1, 685.5],
  ['Basquete', 55.1, 671.7],
  ['Ciclismo', 55.1, 657.8, ['bicicleta']],
  ['Bate palmas no ritmo', 55.1, 644.0, ['bate palmas']],
  ['Dançar', 131.9, 713.2],
  ['Bonecas', 131.9, 699.4],
  ['Jogos em grupo', 131.9, 685.5],
  ['Esconde-Esconde', 131.9, 671.7],
  ['Cinco-Marias', 131.9, 657.8],
  ['Pular', 131.9, 644.0],
  ['Ouvir histórias', 213.4, 713.2],
  ['Bolas de Gude', 213.4, 699.4],
  ['Música', 213.4, 685.5],
  ['Instrumento Musical', 213.4, 671.7],
  ['Pingue-Pongue', 213.4, 657.8],
  ['Brincar de Casinha', 213.4, 644.0],
  ['Leitura', 301.5, 713.2],
  ['Brincar de Rolar a Bola', 301.5, 699.4],
  ['Bambolê', 301.5, 685.5],
  ['Corrida', 301.5, 671.7],
  ['Pronunciar Palavras', 301.5, 657.8],
  ['Esportes', 301.5, 644.0],
  ['Contar Histórias', 394.8, 713.2],
  ['Natação', 394.8, 699.4],
  ['Brincar de Jogar a Bola', 394.8, 685.5],
  ['Carros de brinquedo', 394.8, 671.7],
  ['Críquete', 394.8, 657.8],
  ['Pular Corda', 394.8, 644.0],
  ['Futebol', 489.6, 713.2],
  ['Vôlei ou Handebol', 489.6, 699.4, ['volei', 'handebol']],
  ['Canto', 489.6, 685.5],
  ['Caminhar', 489.6, 671.7],
  ['Juntar as palavras de uma frase', 489.6, 657.8, ['juntar as palavras']],
];

const P9_DUTIES: Array<[string, number, number, string[]?]> = [
  ['Não há Tarefas Domésticas - Muito Jovem', 52.3, 596.0, ['muito jovem', 'nao ha tarefas']],
  ['Cuidar dos Animais', 52.3, 578.0],
  ['Comprar e Vender no Mercado/Feira', 52.3, 563.5, ['mercado', 'feira']],
  ['Transporte de Água', 184.2, 595.7],
  ['Cuidar de Crianças', 184.2, 582.4],
  ['Limpeza', 184.2, 568.4],
  ['Jardinagem / Agricultura', 285.2, 596.0, ['jardinagem', 'agricultura']],
  ['Recolher Lenha', 285.2, 582.4],
  ['Ajudar na Cozinha', 285.2, 568.4],
  ['Arrumar as camas', 407.7, 596.0],
  ['Levar Recados', 407.7, 582.4],
  ['Costurar', 407.7, 568.4],
  ['Ensinar Outros', 505.1, 596.0],
  ['Lavar Roupas', 505.1, 582.4],
];

const P9_PROJECT_ACTS: Array<[string, number, number, string[]?]> = [
  ['Criança Frequenta as Atividades do Projeto com Seus Responsáveis', 56.0, 516.3, ['com seus responsaveis']],
  ['Dança ou Teatro', 56.0, 496.3],
  ['Fazer Artes e Trabalhos Manuais', 56.0, 476.3, ['trabalhos manuais']],
  ['Viagem de Campo / Excursões', 56.0, 458.5, ['excursoes']],
  ['Aprender sobre Deus', 191.8, 516.3],
  ['Aprender Novas Habilidades Vocacionais', 191.8, 496.3, ['habilidades vocacionais']],
  ['Ouvir Histórias Bíblicas', 191.8, 476.3],
  ['Participar das Atividades de Voluntariado', 314.6, 516.3, ['voluntariado']],
  ['Brincadeiras de Jogos', 314.6, 496.3],
  ['Praticando Esportes', 314.6, 476.3],
  ['Cantar Músicas', 443.2, 516.3],
  ['Lanche/Hora da Refeição', 443.2, 496.3, ['lanche', 'refeicao']],
  ['Passar tempo com os Amigos', 443.2, 476.3, ['amigos']],
];

const P9_SUBJECTS: Array<[string, number, number, string[]?]> = [
  ['Arte', 53.8, 413.4],
  ['Negócios', 53.8, 398.1],
  ['Tecnologia / Computação', 53.8, 382.3, ['computacao', 'informatica']],
  ['Saúde', 186.8, 413.4],
  ['História', 186.8, 398.1],
  ['Língua Estrangeira', 186.8, 382.3, ['ingles']],
  ['Matemática', 298.8, 413.4],
  ['Música', 298.8, 398.1],
  ['Educação física', 298.8, 382.3],
  ['Rimas / Poesia', 401.4, 413.4, ['rimas', 'poesia']],
  ['Ciências', 401.4, 398.1],
  ['Estudos sociais', 401.4, 382.3],
  ['Economia', 502.5, 413.4],
  ['Literatura', 502.5, 398.1],
  ['Leitura', 502.5, 382.3, ['portugues']],
];

const P9_NOT_ENROLLED: Array<[string, number, number, string[]?]> = [
  ['Menor', 52.3, 241.8],
  ['Criança está Trabalhando', 52.3, 223.1],
  ['Finanças Necessárias não Disponíveis', 52.3, 206.0, ['financas']],
  ['Completou o Ensino Planejado', 188.4, 241.8],
  ['Aguardando Vaga na Escola', 188.4, 223.1],
  ['Desistiu mas Frequentando Atividades do Projeto', 188.4, 206.0, ['desistiu']],
  ['Problemas de Saúde', 341.2, 241.8],
  ['Sem Opção Apropriada Disponível', 341.2, 223.1],
  ['Aguardando Resultados de Testes/Exames de Admissão', 341.2, 206.0, ['exames de admissao']],
  ['Outro', 503.1, 241.8],
];

const P9_VOCATIONAL: Array<[string, number, number, string[]?]> = [
  ['Não Matriculado', 54.5, 153.8],
  ['Agricultura', 54.5, 131.4],
  ['Arquitetura/Projeto', 54.5, 108.6],
  ['Arte / Design', 54.5, 84.1],
  ['Mecânico/Automotivo', 156.5, 153.8],
  ['Negócios/Administração', 156.5, 131.4],
  ['Culinária / Serviços de Alimentação', 156.5, 108.6, ['culinaria']],
  ['Negócios têxteis', 156.5, 84.1],
  ['Estudos de Comunicação', 260.7, 153.8],
  ['Tecnologia da computação', 260.7, 131.4],
  ['Construção / Comerciante', 260.7, 108.6],
  ['Cosméticos', 260.7, 84.1],
  ['Elétrica/Eletrônica', 367.7, 153.8],
  ['Hospitalidade/Hotel/Turismo', 367.7, 131.4, ['hospitalidade', 'turismo']],
  ['Programa de Geração de Renda no Projeto', 367.7, 108.6, ['geracao de renda']],
  ['Industrial/Produção/Fabricação', 367.7, 84.1, ['industrial']],
  ['Paramédicos/Medicina/Serviços de Saúde', 466.3, 153.8, ['paramedicos']],
  ['Telecomunicação', 466.3, 131.4],
  ['Transporte / Motorista', 466.3, 108.6],
  ['Outro', 466.3, 84.1],
];

const P10_MAJOR: Array<[string, number, number]> = [
  ['Não Matriculado', 49.5, 738.0], ['Contabilidade / Finanças', 49.5, 724.0], ['Agricultura', 49.5, 710.0], ['Arquitetura', 49.5, 696.0],
  ['Arte / Design', 49.5, 682.0], ['Biologia', 49.5, 668.0], ['Empresas / Gestão / Comércio', 49.5, 654.0], ['Estudos de Comunicação', 49.5, 640.0],
  ['Desenvolvimento de Comunidade', 179.8, 738.0], ['Criminologia / Aplicação da Lei', 179.8, 724.0], ['Economia', 179.8, 710.0], ['Educação', 179.8, 696.0],
  ['Engenharia', 179.8, 682.0], ['Meio Ambiente', 179.8, 668.0], ['Artes Plásticas', 179.8, 654.0], ['Governo / Ciência Política', 179.8, 640.0],
  ['História', 321.1, 738.0], ['Tecnologia da Informação', 321.1, 724.0], ['Língua Estrangeira', 321.1, 710.0], ['Direito', 321.1, 696.0],
  ['Matemática', 321.1, 682.0], ['Medicina / Serviços de Saúde', 321.1, 668.0], ['Enfermagem', 321.1, 654.0], ['Hospitalidade/Gestão de Hotel/Artes Culinárias', 321.1, 640.0],
  ['Psicologia', 456.9, 738.0], ['Vendas e marketing', 456.9, 724.0], ['Ciências', 456.9, 710.0], ['Sociologia / Ciências Sociais', 456.9, 696.0],
  ['Teologia / Estudos Cristãos', 456.9, 682.0], ['Turismo', 456.9, 668.0], ['Transporte', 456.9, 654.0], ['Outro', 456.9, 640.0],
];

const P10_RELIGION: Array<[string, number, number, string[]?]> = [
  ['Animista/Tribal/Ancestral', 52.3, 568.8, ['animista']],
  ['Budista', 52.3, 549.8],
  ['Católico', 152.7, 568.8, ['catolica']],
  ['Cristão', 152.7, 549.8, ['crista']],
  ['Hindu', 227.7, 568.8],
  ['Judeu', 227.7, 549.8],
  ['Mórmon', 295.4, 568.8],
  ['Muçulmano', 295.4, 549.8],
  ['Protestante', 380.5, 568.8, ['evangelic']],
  ['Nenhum', 380.0, 549.8, ['nenhuma', 'sem religiao']],
  ['Outro', 465.2, 568.8, ['outra']],
];

const P10_CHRISTIAN_ACTS: Array<[string, number, number]> = [
  ['Igreja/Escola Dominical', 49.0, 510.1],
  ['Grupo de Jovens', 145.5, 510.1],
  ['Escola Bíblica', 217.7, 510.1],
  ['Acampamento', 281.7, 510.1],
  ['Escola Bíblica de Férias', 347.6, 510.1],
  ['Coral', 442.6, 510.1],
  ['Só frequenta o Projeto', 480.5, 510.1],
];

const P10_DISABILITIES: Array<[string, number, number]> = [
  ['Braço Esquerdo Deficiente', 63.5, 374.5], ['Mão Esquerda Deficiente', 63.5, 359.5], ['Perna Esquerda Deficiente', 63.5, 344.5], ['Pé Esquerdo Deficiente', 63.5, 329.5],
  ['Braço Direito Deficiente', 170.5, 374.5], ['Mão Direita Deficiente', 170.5, 359.5], ['Perna Direita Deficiente', 170.5, 344.5], ['Pé Direito Deficiente', 170.5, 329.5],
  ['Deficiência na Coluna', 313.5, 374.5], ['Deficiência Auditiva', 313.5, 344.5], ['Surdo', 313.5, 329.9],
  ['Deficiência Visual', 450.5, 374.5], ['Cego', 450.5, 359.5], ['Deficiência na Fala', 450.5, 344.5], ['Mudo', 450.5, 329.9],
];

const P10_CHRONIC: Array<[string, number, number, string[]?]> = [
  ['Asma', 288.0, 286.0], ['Câncer', 288.0, 272.2], ['Fibrose Cística', 288.0, 257.5],
  ['Paralisia Cerebral', 353.5, 286.0], ['Diabetes', 353.5, 272.2], ['Epilepsia', 353.5, 257.5],
  ['Cardiopatia', 426.5, 286.0, ['cardiopatias']], ['Espinha Bífida', 426.5, 272.2], ['Escoliose', 426.5, 257.5],
  ['Poliomielite (Paralisia Infantil)', 494.8, 286.0, ['poliomielite']], ['Outro', 494.8, 257.5, ['outra']],
];

const P10_MENTAL: Array<[string, number, number, string[]?]> = [
  ['Déficit de Atenção/Hiperatividade (TDAH)', 53.0, 214.5, ['tdah', 'hiperatividade']],
  ['Autismo', 53.0, 195.0],
  ['Depressão', 149.8, 216.5],
  ['Síndrome de Down', 149.8, 195.0],
  ['Distúrbios Emocionais/Comportamentais', 239.0, 216.5, ['emocionais', 'comportamentais']],
  ['Distúrbio Alcoólico Fetal', 239.0, 195.0],
  ['Dificuldades de Aprendizagem', 347.0, 216.5, ['aprendizagem']],
  ['Atraso Mental', 347.0, 195.0],
  ['Lesão Cerebral Traumática', 456.5, 216.5],
  ['Transtorno Bipolar', 456.5, 195.0],
];

const P11_FAMILY_RELIGION: Array<[string, number, number, string[]?]> = [
  ['Animista / Tribal / Ancestral', 53.4, 550.8, ['animista']],
  ['Budista', 53.4, 522.6],
  ['Católico', 136.6, 550.8, ['catolica']],
  ['Cristão', 136.6, 522.7, ['crista']],
  ['Hindu', 218.8, 550.8],
  ['Judeu', 218.8, 522.6],
  ['Mórmon', 301.7, 550.8],
  ['Muçulmano', 301.7, 522.7],
  ['Protestante', 384.6, 550.8, ['evangelic']],
  ['Tribal', 384.0, 522.7],
  ['Nenhum', 466.5, 550.8, ['nenhuma', 'sem religiao']],
  ['Outro', 467.5, 522.7, ['outra']],
];

const P12_CHRONIC: Array<[string, number, number, string[]?]> = [
  ['Asma', 48.8, 81.2], ['Câncer', 48.8, 51.8],
  ['Paralisia Cerebral', 127.8, 81.2], ['Fibrose Cística', 127.8, 51.8],
  ['Diabetes', 228.1, 81.2], ['Epilepsia', 228.1, 51.8],
  ['Cardiopatias', 300.4, 81.2, ['cardiopatia']], ['Poliomielite (Paralisia Infantil)', 300.4, 58.8, ['poliomielite']],
  ['Escoliose', 400.8, 81.2], ['Espinha Bífida', 400.8, 51.8],
  ['Outra', 481.8, 81.2, ['outro']],
];

const P13_DISABILITIES: Array<[string, number, number]> = [
  ['Braço Esquerdo Deficiente', 46.0, 723.4], ['Mão Esquerda Deficiente', 46.0, 696.2],
  ['Perna Esquerda Deficiente', 46.0, 668.6], ['Pé Esquerdo Deficiente', 46.0, 641.1],
  ['Braço Direito Deficiente', 173.8, 724.4], ['Mão Direita Deficiente', 173.8, 698.2],
  ['Perna Direita Deficiente', 173.8, 668.6], ['Pé Direito Deficiente', 173.8, 641.1],
  ['Deficiência na Coluna', 317.2, 723.4], ['Deficiência na Fala', 317.2, 663.6], ['Mudo', 317.2, 642.1],
  ['Deficiência Auditiva', 438.6, 724.4], ['Surdo', 438.6, 698.7],
  ['Deficiência Visual', 438.6, 663.6], ['Cego', 438.6, 642.1],
];

/**
 * Stamps all 13 pages of the official Compassion PDF template in-place.
 * Exported so both browser downloads and Node visual-verification tests can invoke it.
 */
export async function buildOfficialBrPacketBytes(
  reg: Row,
  today: string,
  templateBytes: ArrayBuffer | Uint8Array,
  pageIndices?: number[]
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const fullDoc = await PDFDocument.load(templateBytes);
  const font = await fullDoc.embedFont(StandardFonts.Helvetica);
  const bold = await fullDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = fullDoc.getPages();

  const d = computeBrDerived(reg, today);
  const g = guardianOf(reg);
  const members = buildPpiHouseholdRows(reg, today);
  const beneficiaryName = cleanText(reg.name || '');
  const bParts = splitName(beneficiaryName);
  const gParts = splitName(g.name);
  const codeBr = cleanText(reg.codeBr || '');
  const suffix = extractCodeSuffix(codeBr);
  const fcpDigits = cleanText(reg.fcpCode || '0665').replace(/\D/g, '').padStart(4, '0').slice(0, 4);
  const regIsoDate = String(reg.termsDate || reg.completedOn || reg.ppiDate || today || '').trim();
  const regBrDate = fmtDateBr(regIsoDate);
  const regLongDate = fmtLongDatePt(regIsoDate);
  const ppiIsoDate = String(reg.ppiDate || regIsoDate).trim();
  const completedIso = String(reg.completedOn || regIsoDate).trim();
  const witness = cleanText(
    normalizeBrStaffName(reg.witnessName) ||
      normalizeBrStaffName(reg.completedBy) ||
      normalizeBrStaffName(reg.ppiInterviewer) ||
      'Daniel Tenório'
  );
  const filledBy = cleanText(
    normalizeBrStaffName(reg.completedBy) ||
      normalizeBrStaffName(reg.ppiInterviewer) ||
      'Daniel Tenório'
  );
  const rgCpfText = [g.rg, g.cpf].filter(Boolean).join(' / ');
  const isLegalAdult = d.childAge !== null && d.childAge >= 18;
  const wantPage = (idx: number) => !pageIndices || pageIndices.includes(idx);

  // =========================================================================
  // PAGE 1 (idx 0): PPI — Lista de Membros da Residência + Renda Familiar
  // =========================================================================
  if (wantPage(0) && pages[0]) {
    const p = pages[0];
    members.slice(0, 15).forEach((m, i) => {
      const y = 668.4 - i * 22.97;
      drawFit(p, m.name || '', 100.7, y, 212, font, 8.8, rgb);
      const ageVal = m.age !== '' && m.age !== undefined && m.age !== null ? String(m.age) : '';
      if (ageVal) drawFit(p, ageVal, 323.3, y, 28, font, 8.8, rgb);
      drawFit(p, m.relationship || '', 359.8, y + 0.4, 180, font, 8, rgb);
    });

    // Dados sobre Renda familiar (Benefício do Governo separado da Renda Mensal Líquida do Trabalho)
    const hasBenefit = d.benefit > 0 || Boolean(d.benefitLabel);
    if (d.benefitLabel) {
      drawFit(p, d.benefitLabel, 187.1, 269.9, 195, font, 8.2, rgb);
    } else if (!hasBenefit && (d.netIncome > 0 || d.housing > 0)) {
      drawFit(p, 'Não recebe', 187.1, 269.9, 195, font, 8.0, rgb);
    }
    if (hasBenefit || d.netIncome > 0 || d.housing > 0) {
      drawFit(p, fmtMoneyBr(d.benefit), 476.2, 269.8, 70, font, 8, rgb);
      drawFit(p, fmtMoneyBr(d.netIncome), 476.2, 252.4, 70, font, 8, rgb);
      drawFit(p, fmtMoneyBr(d.housing), 476.2, 236.0, 70, font, 8, rgb);
      drawFit(p, fmtMoneyBr(d.totalIncome), 476.1, 219.6, 70, font, 8, rgb);
      if (d.householdCount > 0) drawFit(p, fmtMoneyBr(d.perCapita), 476.1, 203.7, 70, font, 8, rgb);
    }
    drawFit(p, fmtMoneyBr(d.minimumWage || DEFAULT_MINIMUM_WAGE), 476.1, 187.9, 70, font, 8, rgb);
    drawFooter(p, regBrDate, font, rgb);
  }

  // =========================================================================
  // PAGE 2 (idx 1): PPI — Cartão de Pontuação Brasil 2013
  // =========================================================================
  if (wantPage(1) && pages[1]) {
    const p = pages[1];
    const ppiD = dateDigits(ppiIsoDate);
    const ppiDateXs = [43.2, 58.1, 71.0, 83.9, 96.8, 109.7, 123.9, 138.0];
    if (ppiD.length === 8) {
      ppiDateXs.forEach((x, i) => p.drawText(ppiD[i], { x, y: 754.7, size: 7.5, font, color: rgb(0.07, 0.08, 0.13) }));
    }
    const nat = cleanText(reg.nationality || 'BR').toUpperCase().slice(0, 2);
    if (nat[0]) p.drawText(nat[0], { x: 182.8, y: 754.7, size: 7.5, font, color: rgb(0.07, 0.08, 0.13) });
    if (nat[1]) p.drawText(nat[1], { x: 201.4, y: 754.7, size: 7.5, font, color: rgb(0.07, 0.08, 0.13) });
    [246.4, 258.2, 270.6, 284.7].forEach((x, i) => {
      if (fcpDigits[i]) p.drawText(fcpDigits[i], { x, y: 754.7, size: 7.5, font, color: rgb(0.07, 0.08, 0.13) });
    });
    [349.8, 366.4, 383.5, 400.5, 418.0].forEach((x, i) => {
      if (suffix[i]) p.drawText(suffix[i], { x, y: 754.7, size: 7.5, font, color: rgb(0.07, 0.08, 0.13) });
    });

    drawFit(p, bParts.first, 37.8, 723.3, 106, font, 7.6, rgb);
    drawFit(p, bParts.middle, 163.0, 723.3, 96, font, 7.6, rgb);
    drawFit(p, bParts.last, 277.0, 723.3, 76, font, 7.6, rgb);
    drawFit(p, cleanText(reg.preferredName || bParts.first), 375.3, 723.3, 114, font, 7.6, rgb);

    const sx = norm(reg.sex);
    if (sx.startsWith('m')) drawX(p, 169.3, 699.2, rgb, 3.2);
    else if (sx.startsWith('f')) drawX(p, 266.2, 699.2, rgb, 3.2);

    const bd = dateDigits(reg.birth);
    const bXs = [395.6, 408.1, 420.5, 432.3, 444.1, 455.9, 467.7, 479.5];
    if (bd.length === 8) {
      bXs.forEach((x, i) => p.drawText(bd[i], { x, y: 698.1, size: 7.6, font, color: rgb(0.07, 0.08, 0.13) }));
    }

    const ansXs = [123.4, 151.7, 178.9, 209.7, 237.3, 265.6, 293.7, 321.1, 351.9, 385.0];
    for (let i = 1; i <= 10; i++) {
      const a = d.ppiAnswers[String(i)];
      if (a) p.drawText(a, { x: ansXs[i - 1], y: 659.5, size: 7.8, font: bold, color: rgb(0.07, 0.08, 0.13) });
    }
    if (d.ppiScore !== null) {
      p.drawText(String(d.ppiScore), { x: 149.7, y: 635.1, size: 8, font: bold, color: rgb(0.07, 0.08, 0.13) });
    }
    drawFooter(p, regBrDate, font, rgb);
  }

  // =========================================================================
  // PAGE 3 (idx 2): Ficha Socioeconômica
  // =========================================================================
  if (wantPage(2) && pages[2]) {
    const p = pages[2];
    if (d.socioTotalScore !== null) drawFit(p, String(d.socioTotalScore), 458, 731.0, 80, bold, 9.5, rgb);
    [225.8, 239.1, 252.2, 265.4, 278.6].forEach((x, i) => {
      if (suffix[i]) p.drawText(suffix[i], { x, y: 690.0, size: 9, font, color: rgb(0.07, 0.08, 0.13) });
    });

    if (reg.addressTime) drawFit(p, reg.addressTime, 176.1, 646.9, 150, font, 8, rgb);
    if (reg.previousAddressTime) drawFit(p, reg.previousAddressTime, 417.1, 646.9, 130, font, 8, rgb);
    if (reg.walkMinutes) drawFit(p, reg.walkMinutes, 75.0, 610.2, 65, font, 8, rgb);

    if (matchesSingle(reg.otherProjectChildren, 'sim')) drawX(p, 202.2, 611.7, rgb);
    else if (matchesSingle(reg.otherProjectChildren, 'nao')) drawX(p, 235.1, 611.7, rgb);

    if (matchesSingle(reg.otherSponsorship, 'sim')) drawX(p, 375.4, 611.7, rgb);
    else if (matchesSingle(reg.otherSponsorship, 'nao')) drawX(p, 408.3, 611.7, rgb);

    if (d.householdCount > 0 && (d.benefit > 0 || d.netIncome > 0)) {
      drawFit(p, fmtMoneyBr(d.perCapita), 268.2, 592.0, 90, font, 9, rgb);
    }
    if (d.ppiScore !== null) drawFit(p, String(d.ppiScore), 486.2, 592.0, 50, font, 9, rgb);

    if (matchesSingle(reg.childWorks, 'sim')) drawX(p, 69.7, 545.9, rgb);
    else if (matchesSingle(reg.childWorks, 'nao')) drawX(p, 102.7, 545.9, rgb);
    if (reg.childWorkDescription) drawFit(p, reg.childWorkDescription, 158, 543.5, 92, font, 7.8, rgb);

    if (matchesSingle(reg.childStudies, 'sim')) drawX(p, 283.0, 545.9, rgb);
    else if (matchesSingle(reg.childStudies, 'nao')) drawX(p, 316.0, 545.9, rgb);
    if (reg.schoolName) drawFit(p, reg.schoolName, 398.0, 543.5, 155, font, 7.8, rgb);
    if (reg.schoolShift) drawFit(p, reg.schoolShift, 286.0, 528.5, 46, font, 7.6, rgb);
    if (reg.grade) drawFit(p, reg.grade, 357.0, 528.5, 82, font, 7.6, rgb);
    if (matchesSingle(reg.canReadWrite, 'sim')) drawX(p, 507.9, 532.5, rgb);
    else if (matchesSingle(reg.canReadWrite, 'nao')) drawX(p, 538.7, 532.5, rgb);

    // 011 Sobre a moradia da família
    if (matchesSingle(reg.housingOwnership, 'propria')) drawX(p, 67.0, 467.0, rgb);
    else if (matchesSingle(reg.housingOwnership, 'cedida')) drawX(p, 67.0, 454.5, rgb);
    else if (matchesSingle(reg.housingOwnership, 'invadida')) drawX(p, 67.0, 442.0, rgb);
    else if (matchesSingle(reg.housingOwnership, 'alugada')) drawX(p, 67.0, 429.5, rgb);

    if (matchesSingle(reg.housingDividers, 'sim')) drawX(p, 166.0, 445.0, rgb);
    else if (matchesSingle(reg.housingDividers, 'nao')) drawX(p, 166.0, 432.0, rgb);

    if (matchesSingle(reg.housingBathroom, 'sim')) drawX(p, 296.0, 454.5, rgb);
    else if (matchesSingle(reg.housingBathroom, 'externo')) drawX(p, 296.0, 442.5, rgb);
    else if (matchesSingle(reg.housingBathroom, 'nao tem')) drawX(p, 296.0, 427.5, rgb);

    if (matchesSingle(reg.housingWater, 'rede publica', ['agua disponivel'])) drawX(p, 399.5, 465.5, rgb);
    else if (matchesSingle(reg.housingWater, 'poco')) drawX(p, 515.5, 465.5, rgb);
    else if (matchesSingle(reg.housingWater, 'nao ha')) drawX(p, 399.5, 444.5, rgb);

    if (d.socioSubtotal011 !== null) drawFit(p, String(d.socioSubtotal011), 455, 491.0, 70, bold, 9, rgb);

    // 012 Características da moradia
    if (matchesSingle(reg.housingQuality, 'boa')) drawX(p, 67.0, 374.5, rgb);
    else if (matchesSingle(reg.housingQuality, 'regular')) drawX(p, 67.0, 359.5, rgb);
    else if (matchesSingle(reg.housingQuality, 'deficiente')) drawX(p, 67.0, 344.5, rgb);
    else if (matchesSingle(reg.housingQuality, 'pessima')) drawX(p, 67.0, 329.5, rgb);
    if (d.socioSubtotal012 !== null) drawFit(p, String(d.socioSubtotal012), 455, 394.0, 70, bold, 9, rgb);

    // 013 Bens
    if (matchesSingle(reg.hasOtherProperty, 'nao')) drawX(p, 188.0, 306.0, rgb);
    else if (matchesSingle(reg.hasOtherProperty, 'sim')) drawX(p, 232.0, 306.0, rgb);
    if (reg.otherPropertyValue) drawFit(p, reg.otherPropertyValue, 308.0, 303.5, 95, font, 7.6, rgb);

    if (matchesSingle(reg.hasCar, 'nao')) drawX(p, 128.0, 292.0, rgb);
    else if (matchesSingle(reg.hasCar, 'sim')) drawX(p, 171.5, 292.0, rgb);
    if (reg.carBrand) drawFit(p, reg.carBrand, 234.0, 289.5, 76, font, 7.6, rgb);
    if (reg.carYear) drawFit(p, reg.carYear, 322.0, 289.5, 48, font, 7.6, rgb);

    if (matchesSingle(reg.hasMotorcycle, 'nao')) drawX(p, 128.0, 278.5, rgb);
    else if (matchesSingle(reg.hasMotorcycle, 'sim')) drawX(p, 171.5, 278.5, rgb);
    if (reg.motorcycleBrand) drawFit(p, reg.motorcycleBrand, 234.0, 276.0, 76, font, 7.6, rgb);
    if (reg.motorcycleYear) drawFit(p, reg.motorcycleYear, 322.0, 276.0, 48, font, 7.6, rgb);

    if (matchesSingle(reg.housingProgram, 'nao')) drawX(p, 234.0, 263.5, rgb);
    else if (matchesSingle(reg.housingProgram, 'sim')) drawX(p, 273.5, 263.5, rgb);
    if (d.socioSubtotal013 !== null) drawFit(p, String(d.socioSubtotal013), 455, 310.0, 70, bold, 9, rgb);

    // 014–019 Hábitos alimentares e Saúde
    if (reg.mealsPerDay) drawFit(p, reg.mealsPerDay, 76.0, 212.2, 110, font, 7.8, rgb);
    if (reg.usualFood) drawFit(p, reg.usualFood, 223.0, 212.2, 320, font, 7.8, rgb);
    if (matchesSingle(reg.vaccinesUpToDate, 'sim')) drawX(p, 162.8, 201.7, rgb);
    else if (matchesSingle(reg.vaccinesUpToDate, 'nao')) drawX(p, 197.8, 201.7, rgb);
    if (reg.vaccineReason) drawFit(p, reg.vaccineReason, 260.0, 198.5, 290, font, 7.6, rgb);
    if (matchesSingle(reg.bedwetting, 'sim')) drawX(p, 162.8, 184.5, rgb);
    else if (matchesSingle(reg.bedwetting, 'nao')) drawX(p, 197.8, 184.5, rgb);
    if (reg.familyIllnesses) drawFit(p, reg.familyIllnesses, 250.0, 160.9, 300, font, 7.8, rgb);
    const compNotes = [reg.housingDescription, reg.observations].filter(Boolean).join(' · ');
    if (compNotes) drawWrapped(p, compNotes, 45.0, 108.0, 505, 4, 11.5, font, 7.6, rgb);

    drawFooter(p, regBrDate, font, rgb);
  }

  // =========================================================================
  // PAGE 4 (idx 3): Termo de Cessão de Direitos de Imagem
  // =========================================================================
  if (wantPage(3) && pages[3]) {
    const p = pages[3];
    drawFit(p, g.name, 250.3, 661.1, 258, font, 7.4, rgb);
    drawFit(p, cleanText(reg.street || ''), 86.0, 630.1, 232, font, 7.2, rgb);
    drawFit(p, cleanText(reg.addressNumber || ''), 346.3, 630.1, 30, font, 7.2, rgb);
    drawFit(p, cleanText(reg.city || 'Canapi'), 430.5, 630.1, 80, font, 7.2, rgb);
    drawFit(p, cleanText(reg.state || 'Alagoas'), 127.3, 614.5, 90, font, 7.2, rgb);
    drawFit(p, g.cpf, 325.7, 614.5, 118, font, 7.2, rgb);
    drawFit(p, g.rg, 185.2, 598.9, 98, font, 7.2, rgb);
    drawFit(p, g.rgIssuer, 346.5, 598.9, 44, font, 7.2, rgb);
    drawFit(p, beneficiaryName, 210.4, 583.5, 224, font, 7.4, rgb);
    if (d.childAge !== null) drawFit(p, String(d.childAge), 84.8, 567.9, 80, font, 7.4, rgb);

    // Replace "Fortaleza, ____ de ____ de 20____" with "Canapi, DD de <mês> de AAAA."
    p.drawRectangle({ x: 80, y: 249.5, width: 275, height: 15, color: rgb(1, 1, 1) });
    p.drawText(`Canapi, ${regLongDate || '____ de ____________ de 20____'}.`, {
      x: 84.0,
      y: 254.2,
      size: 9.3,
      font,
      color: rgb(0.07, 0.08, 0.13),
    });

    // Signature line at y=223.3 stays COMPLETELY BLANK; print guardian name cleanly beside label + RG/CPF
    if (g.name) drawFit(p, `— ${g.name}`, 232.0, 207.7, 260, font, 8.2, rgb);
    if (rgCpfText) drawFit(p, rgCpfText, 121.6, 195.3, 180, font, 7.2, rgb);
    // Witness signature line at y=109.5 stays BLANK; print witness name neatly below the line
    if (witness) drawFit(p, witness, 84.0, 99.0, 165, font, 7.6, rgb);
  }

  // =========================================================================
  // PAGE 5 (idx 4): Termo de Consentimento e Ciência dos Pais ou Responsável
  // =========================================================================
  if (wantPage(4) && pages[4]) {
    const p = pages[4];
    drawFit(p, g.name, 105.7, 270.2, 248, font, 7.4, rgb);
    drawFit(p, g.rg, 470.9, 270.2, 68, font, 7.4, rgb);
    drawFit(p, beneficiaryName, 203.7, 254.6, 200, font, 7.4, rgb);
    drawFit(p, cleanText(reg.projectName || 'Viva para Servir'), 385.0, 223.7, 170, font, 7.6, rgb);

    // Replace "Fortaleza, ____ de ____ de 20____" with "Canapi, DD de <mês> de AAAA."
    p.drawRectangle({ x: 80, y: 169.5, width: 275, height: 15, color: rgb(1, 1, 1) });
    p.drawText(`Canapi, ${regLongDate || '____ de ____________ de 20____'}.`, {
      x: 84.0,
      y: 174.0,
      size: 9.3,
      font,
      color: rgb(0.07, 0.08, 0.13),
    });

    // Signature line at y=143.1 stays BLANK; print guardian name cleanly beside label + RG/CPF
    if (g.name) drawFit(p, `— ${g.name}`, 232.0, 127.5, 260, font, 8.2, rgb);
    if (rgCpfText) drawFit(p, rgCpfText, 121.5, 114.9, 180, font, 7.2, rgb);
    // Witness line at y=65.3 stays BLANK; print witness name below line
    if (witness) drawFit(p, witness, 84.0, 55.0, 165, font, 7.6, rgb);
  }

  // =========================================================================
  // PAGE 6 (idx 5): Declaração de Coleta de Informação Pessoal
  // =========================================================================
  if (wantPage(5) && pages[5]) {
    const p = pages[5];
    const proj = cleanText(reg.projectName || 'Viva para Servir');
    drawFit(p, proj, 157.4, 788.7, 260, font, 7.4, rgb);
    drawFit(p, proj, 326.6, 191.4, 210, font, 7.4, rgb);
    drawFit(p, beneficiaryName, 134.7, 125.4, 340, font, 7.8, rgb);

    // Guardião Legal (Assinatura stays BLANK)
    drawFit(p, g.name, 104.0, 89.5, 190, font, 7.4, rgb);
    if (regBrDate) drawFit(p, regBrDate, 131.0, 64.3, 120, font, 8, rgb);

    // Beneficiário (Se legalmente Maior) — ONLY if >= 18
    if (isLegalAdult) {
      drawFit(p, beneficiaryName, 382.0, 89.5, 175, font, 7.4, rgb);
      if (regBrDate) drawFit(p, regBrDate, 408.0, 64.3, 120, font, 8, rgb);
    }
    drawFooter(p, regBrDate, font, rgb);
  }

  // =========================================================================
  // PAGE 7 (idx 6): Consentimento e Renúncia de Responsabilidade do Beneficiário
  // =========================================================================
  if (wantPage(6) && pages[6]) {
    const p = pages[6];
    const proj = cleanText(reg.projectName || 'Viva para Servir');
    drawFit(p, proj, 370.0, 797.0, 180, font, 7.2, rgb);

    // FIXED: Fill Nome do Beneficiário (was missing in old example!) + Número do Beneficiário
    drawFit(p, beneficiaryName, 126.0, 740.2, 255, font, 7.8, rgb);
    drawFit(p, codeBr, 487.6, 740.2, 72, font, 7.2, rgb);

    // Check all 14 consent clauses
    const clauseYs = [629.2, 619.0, 598.9, 558.9, 519.0, 499.2, 469.4, 449.2, 429.1, 399.1, 378.9, 349.1, 319.1, 229.3];
    clauseYs.forEach((cy) => drawX(p, 57.2, cy, rgb, 3.0));

    // Guardião Legal (Assinatura stays BLANK)
    drawFit(p, g.name, 103.8, 152.1, 190, font, 7.4, rgb);
    if (regBrDate) drawFit(p, regBrDate, 131.0, 126.3, 120, font, 8, rgb);

    // Beneficiário (Se legalmente Maior) — ONLY if >= 18
    if (isLegalAdult) {
      drawFit(p, beneficiaryName, 382.0, 152.1, 175, font, 7.4, rgb);
      if (regBrDate) drawFit(p, regBrDate, 408.0, 126.3, 120, font, 8, rgb);
    }

    // Testemunhas (Assinatura stays BLANK)
    drawFit(p, witness, 242.2, 101.9, 180, font, 7.4, rgb);
    if (regBrDate) drawFit(p, regBrDate, 270.0, 76.3, 120, font, 8, rgb);
    drawFooter(p, regBrDate, font, rgb);
  }

  // =========================================================================
  // PAGE 8 (idx 7): Formulário de Registro do Beneficiário — BL-001-04 (1/4)
  // =========================================================================
  if (wantPage(7) && pages[7]) {
    const p = pages[7];
    // 001 suffix
    drawCharGrid(p, suffix, 228.1, 786.6, 13.2, 5, font, 9, rgb);

    // 003 Tipo de Informação
    if (matchesSingle(reg.informationType, 'atualizacao')) drawX(p, 60.0, 636.8, rgb);
    else drawX(p, 60.0, 650.5, rgb); // Registro Inicial

    // 004 Número NBR
    if (reg.nbrNumber) drawCharGrid(p, reg.nbrNumber, 136.0, 635.5, 13.2, 15, font, 9, rgb);

    // 005 Tipo de Financiamento / Tipo de Programa
    const fund = norm(reg.fundingType);
    const serv = norm(reg.serviceType);
    if (fund.includes('sobreviv') || reg.unborn) drawX(p, 357.1, 652.8, rgb);
    else drawX(p, 357.1, 637.7, rgb); // Apadrinhamento

    if (serv.includes('lar') || fund.includes('lar') || fund.includes('sobreviv') || (d.childAge !== null && d.childAge < 3)) {
      drawX(p, 470.5, 652.8, rgb); // Atendimento no Lar
    } else {
      drawX(p, 470.5, 637.7, rgb); // Atendimento no Projeto
    }

    // 006 Nome do Beneficiário (caracteres não latinos) — manter sempre em branco conforme orientação
    // 007 Primeiro Nome, 008 Sobrenome, 009 Prefere ser chamado por
    drawCharGrid(p, bParts.first, 136.0, 556.5, 13.2, 30, font, 9, rgb);
    drawCharGrid(p, bParts.surname, 136.0, 529.7, 13.2, 30, font, 9, rgb);
    drawCharGrid(p, cleanText(reg.preferredName || bParts.first), 136.0, 504.7, 13.2, 30, font, 9, rgb);

    // 010 Gênero
    const sx = norm(reg.sex);
    if (reg.unborn || sx.includes('gestac')) drawX(p, 130.5, 471.4, rgb);
    else if (sx.startsWith('m')) drawX(p, 70.8, 471.4, rgb);
    else if (sx.startsWith('f')) drawX(p, 70.8, 458.6, rgb);

    // 011 Data de Nascimento
    drawDateGridBL(p, reg.birth, 224.7, 458.8, font, 9, rgb);

    // 012 Grupo Etário CDPR
    const cdpr = resolveCdprGroup(reg, d.childAge);
    const cdprCoords: Record<string, [number, number]> = {
      '0-2': [431.0, 469.4],
      '3-5': [431.0, 455.2],
      '6-8': [464.5, 469.4],
      '9-11': [464.5, 455.2],
      '12-14': [500.5, 469.4],
      '15-18': [500.5, 455.2],
      '19+': [538.5, 455.2],
    };
    if (cdpr && cdprCoords[cdpr]) drawX(p, cdprCoords[cdpr][0], cdprCoords[cdpr][1], rgb);

    // 013 HVC
    if (matchesSingle(reg.hvc, 'sim')) drawX(p, 72.0, 435.5, rgb);

    // 014 Nacionalidade & 015 Idioma & 016 Comentários Gerais
    drawCharGrid(p, cleanText(reg.nationality || 'BR'), 98.9, 408.3, 13.2, 2, font, 9, rgb);
    drawCharGrid(p, cleanText(reg.language || 'PT'), 156.7, 407.9, 13.2, 2, font, 9, rgb);
    if (reg.generalComments) drawWrapped(p, reg.generalComments, 250.0, 432.0, 300, 3, 10.5, font, 7.6, rgb);

    // 017–022 Endereço Principal
    const streetFull = [reg.street, reg.addressNumber && !String(reg.street || '').includes(String(reg.addressNumber)) ? `N ${reg.addressNumber}` : '']
      .filter(Boolean)
      .join(', ');
    drawCharGrid(p, cleanText(reg.country || 'Brasil'), 80.7, 360.7, 13.2, 34, font, 9, rgb);
    drawCharGrid(p, streetFull, 80.7, 339.5, 13.2, 34, font, 9, rgb);
    drawCharGrid(p, cleanText(reg.city || 'Canapi'), 80.4, 318.3, 13.2, 34, font, 9, rgb);
    drawCharGrid(p, cleanText(reg.state || 'Alagoas'), 80.7, 297.5, 13.2, 20, font, 9, rgb);
    drawCharGrid(p, cleanText(reg.zip || '57530-000'), 409.2, 297.2, 13.2, 10, font, 9, rgb);
    if (reg.latitude) drawCharGrid(p, reg.latitude, 163.0, 277.5, 13.2, 10, font, 8.5, rgb);
    if (reg.longitude) drawCharGrid(p, reg.longitude, 409.2, 277.5, 13.2, 10, font, 8.5, rgb);

    // 024–029 Endereço Alternativo
    const sameAlt = String(reg.alternateSame || 'Sim').toLowerCase() !== 'não';
    drawCharGrid(p, cleanText(sameAlt ? reg.country || 'Brasil' : reg.alternateCountry), 80.7, 232.8, 13.2, 34, font, 9, rgb);
    drawCharGrid(p, cleanText(sameAlt ? streetFull : reg.alternateStreet), 80.7, 211.6, 13.2, 34, font, 9, rgb);
    drawCharGrid(p, cleanText(sameAlt ? reg.city || 'Canapi' : reg.alternateCity), 80.4, 190.5, 13.2, 34, font, 9, rgb);
    drawCharGrid(p, cleanText(sameAlt ? reg.state || 'Alagoas' : reg.alternateState), 80.7, 169.7, 13.2, 20, font, 9, rgb);
    drawCharGrid(p, cleanText(sameAlt ? reg.zip || '57530-000' : reg.alternateZip), 409.2, 169.3, 13.2, 10, font, 9, rgb);

    // 030 Telefone & 031 E-mail
    const phoneDigits = g.phone.replace(/\D/g, '');
    drawCharGrid(p, phoneDigits, 121.0, 106.8, 13.2, 12, font, 9, rgb);
    if (reg.contactEmail) drawCharGrid(p, reg.contactEmail, 121.0, 73.5, 13.2, 32, font, 8.5, rgb);

    drawFooter(p, regBrDate, font, rgb);
  }

  // =========================================================================
  // PAGE 9 (idx 8): Formulário de Registro — BL-001-04 (2/4) Passatempos & Educação
  // =========================================================================
  if (wantPage(8) && pages[8]) {
    const p = pages[8];
    drawCharGrid(p, suffix, 253.9, 780.4, 13.2, 5, font, 9, rgb);

    const likes = [...listSet(reg.likesYoung), ...listSet(reg.likesOlder)];
    P9_LIKES.forEach(([lbl, x, y, aliases]) => {
      if (hasAny(likes, lbl, aliases)) drawX(p, x, y, rgb);
    });

    const duties = listSet(reg.householdDuties);
    P9_DUTIES.forEach(([lbl, x, y, aliases]) => {
      if (hasAny(duties, lbl, aliases)) drawX(p, x, y, rgb);
    });

    const acts = listSet(reg.projectActivities);
    P9_PROJECT_ACTS.forEach(([lbl, x, y, aliases]) => {
      if (hasAny(acts, lbl, aliases)) drawX(p, x, y, rgb);
    });

    const subjs = listSet(reg.favoriteSubjects);
    P9_SUBJECTS.forEach(([lbl, x, y, aliases]) => {
      if (hasAny(subjs, lbl, aliases)) drawX(p, x, y, rgb);
    });

    // 037 País & 038 Ano/Série
    if (reg.grade || matchesSingle(reg.childStudies, 'sim')) {
      drawCharGrid(p, cleanText(reg.nationality || 'BR'), 59.8, 313.8, 13.2, 2, font, 9, rgb);
    }
    if (reg.grade) drawCharGrid(p, reg.grade, 119.6, 313.8, 13.2, 20, font, 9, rgb);

    // 039 Desempenho Escolar
    if (matchesSingle(reg.performance, 'abaixo')) drawX(p, 422.3, 316.9, rgb);
    else if (matchesSingle(reg.performance, 'acima')) drawX(p, 497.3, 316.9, rgb);
    else if (matchesSingle(reg.performance, 'media', ['na media'])) drawX(p, 422.3, 302.4, rgb);

    // 040 Motivo não matriculado
    P9_NOT_ENROLLED.forEach(([lbl, x, y, aliases]) => {
      if (matchesSingle(reg.notEnrolledReason, lbl, aliases)) drawX(p, x, y, rgb);
    });

    // 041 Treinamento Técnico / Vocacional
    P9_VOCATIONAL.forEach(([lbl, x, y, aliases]) => {
      if (matchesSingle(reg.vocational, lbl, aliases)) drawX(p, x, y, rgb);
    });

    drawFooter(p, regBrDate, font, rgb);
  }

  // =========================================================================
  // PAGE 10 (idx 9): Formulário de Registro — BL-001-04 (3/4) Fé, Saúde & Núcleo Familiar
  // =========================================================================
  if (wantPage(9) && pages[9]) {
    const p = pages[9];
    drawCharGrid(p, suffix, 260.7, 780.4, 13.2, 5, font, 9, rgb);

    // 043 Especialização
    P10_MAJOR.forEach(([lbl, x, y]) => {
      if (matchesSingle(reg.major, lbl)) drawX(p, x, y, rgb);
    });

    // 044 Religião da criança
    P10_RELIGION.forEach(([lbl, x, y, aliases]) => {
      if (matchesSingle(reg.childReligion, lbl, aliases)) drawX(p, x, y, rgb);
    });

    // 045 Atividades Cristãs
    const cActs = listSet(reg.christianActivities);
    P10_CHRISTIAN_ACTS.forEach(([lbl, x, y]) => {
      if (hasAny(cActs, lbl)) drawX(p, x, y, rgb);
    });

    // 046 Confessa Jesus como Salvador? & 047 Data
    if (matchesSingle(reg.confession, 'sim')) drawX(p, 67.5, 476.3, rgb);
    else if (matchesSingle(reg.confession, 'nao')) drawX(p, 122.5, 476.3, rgb);
    else if (matchesSingle(reg.confession, 'desconhecido')) drawX(p, 177.8, 476.3, rgb);
    drawDateGridBL(p, reg.confessionDate, 317.3, 470.8, font, 9, rgb);

    // 048 Peso (kg), 049 Altura (cm), 050 Tratamento Médico Regular
    if (reg.weight) {
      const wStr = String(reg.weight).replace(',', '.').replace(/[^\d.]/g, '');
      const [intW = '', decW = ''] = wStr.split('.');
      const paddedInt = intW.padStart(3, ' ').slice(-3);
      drawCharGrid(p, paddedInt, 42.0, 417.5, 13.2, 3, font, 9, rgb);
      if (decW) drawCharGrid(p, decW.slice(0, 1), 94.5, 417.5, 13.2, 1, font, 9, rgb);
    }
    if (reg.height) {
      const hDigits = String(reg.height).replace(/\D/g, '').padStart(3, ' ').slice(-3);
      drawCharGrid(p, hDigits, 125.0, 417.5, 13.2, 3, font, 9, rgb);
    }
    if (reg.regularTreatment) drawWrapped(p, reg.regularTreatment, 248.0, 434.0, 305, 3, 11, font, 7.8, rgb);

    // 051 Necessidades Especiais
    const dis = listSet(reg.disabilities);
    P10_DISABILITIES.forEach(([lbl, x, y]) => {
      if (hasAny(dis, lbl)) drawX(p, x, y, rgb);
    });

    // 052 Comentários Médicos & 053 Doenças Crônicas
    if (reg.medicalComments) drawWrapped(p, reg.medicalComments, 44.0, 286.0, 222, 3, 10.5, font, 7.6, rgb);
    const ch = listSet(reg.chronicIllnesses);
    P10_CHRONIC.forEach(([lbl, x, y, aliases]) => {
      if (hasAny(ch, lbl, aliases)) drawX(p, x, y, rgb);
    });

    // 055 Condições de Desenvolvimento Mental
    const ment = listSet(reg.mentalConditions);
    P10_MENTAL.forEach(([lbl, x, y, aliases]) => {
      if (hasAny(ment, lbl, aliases)) drawX(p, x, y, rgb);
    });

    // 056 Pais Naturais Juntos Agora?
    if (matchesSingle(reg.parentsTogether, 'sim')) drawX(p, 81.7, 128.9, rgb);
    else if (matchesSingle(reg.parentsTogether, 'nao')) drawX(p, 81.7, 113.2, rgb);
    else if (matchesSingle(reg.parentsTogether, 'desconhecido')) drawX(p, 126.1, 128.9, rgb);

    // 057 Estado Civil
    const pm = norm(reg.parentsMarital);
    if (pm.includes('falec')) drawX(p, 258.6, 118.0, rgb);
    else if (pm.includes('nunca')) drawX(p, 374.8, 130.8, rgb);
    else if (pm.includes('divorci') || pm.includes('separad')) drawX(p, 374.8, 118.0, rgb);
    else if (pm.includes('desconhec')) drawX(p, 495.5, 130.8, rgb);
    else if (pm.includes('casad') || pm.includes('uniao')) drawX(p, 258.6, 130.8, rgb);

    // 058–061 Pai & Mãe vivos / moram com beneficiário
    if (matchesSingle(reg.fatherAlive, 'sim')) drawX(p, 76.3, 54.0, rgb);
    else if (matchesSingle(reg.fatherAlive, 'nao')) drawX(p, 105.0, 54.0, rgb);
    else if (matchesSingle(reg.fatherAlive, 'desconhecido')) drawX(p, 134.5, 54.0, rgb);

    if (matchesSingle(reg.fatherLives, 'sim')) drawX(p, 221.3, 54.0, rgb);
    else if (matchesSingle(reg.fatherLives, 'nao')) drawX(p, 253.0, 54.0, rgb);

    if (matchesSingle(reg.motherAlive, 'sim')) drawX(p, 327.4, 54.0, rgb);
    else if (matchesSingle(reg.motherAlive, 'nao')) drawX(p, 356.0, 54.0, rgb);
    else if (matchesSingle(reg.motherAlive, 'desconhecido')) drawX(p, 385.5, 54.0, rgb);

    if (matchesSingle(reg.motherLives, 'sim')) drawX(p, 472.3, 54.0, rgb);
    else if (matchesSingle(reg.motherLives, 'nao')) drawX(p, 504.0, 54.0, rgb);

    drawFooter(p, regBrDate, font, rgb);
  }

  // =========================================================================
  // PAGE 11 (idx 10): Formulário de Registro — BL-001-04 (4/4) Emprego, Família & Nota
  // =========================================================================
  if (wantPage(10) && pages[10]) {
    const p = pages[10];
    drawCharGrid(p, suffix, 258.3, 781.4, 13.2, 5, font, 9, rgb);

    // 063 Emprego Pai & 064 Ocupação
    if (matchesSingle(reg.maleEmployment, 'regularmente')) drawX(p, 55.3, 719.0, rgb);
    else if (matchesSingle(reg.maleEmployment, 'esporadicamente')) drawX(p, 55.3, 696.2, rgb);
    else if (matchesSingle(reg.maleEmployment, 'desempregad')) drawX(p, 55.3, 673.0, rgb);
    if (reg.maleOccupationCode) drawCharGrid(p, reg.maleOccupationCode, 247.0, 716.0, 13.2, 2, font, 9, rgb);

    // 065 Emprego Mãe & 066 Ocupação
    if (matchesSingle(reg.femaleEmployment, 'regularmente')) drawX(p, 339.3, 721.5, rgb);
    else if (matchesSingle(reg.femaleEmployment, 'esporadicamente')) drawX(p, 339.3, 698.0, rgb);
    else if (matchesSingle(reg.femaleEmployment, 'desempregad')) drawX(p, 339.3, 673.0, rgb);
    if (reg.femaleOccupationCode) drawCharGrid(p, reg.femaleOccupationCode, 531.0, 716.0, 13.2, 2, font, 9, rgb);

    // 067 Nome de Família & 068 Religião da Família
    if (reg.householdName) drawCharGrid(p, reg.householdName, 121.0, 599.0, 13.2, 30, font, 9, rgb);
    P11_FAMILY_RELIGION.forEach(([lbl, x, y, aliases]) => {
      if (matchesSingle(reg.familyReligion, lbl, aliases)) drawX(p, x, y, rgb);
    });

    // 069–073 Membros da Família (até 8 linhas)
    const primaryIdx = members.findIndex(
      (m) => norm(m.role).includes('principal') || m.source === 'guardian' || (norm(m.name) && norm(m.name) === norm(g.name))
    );
    members.slice(0, 8).forEach((m, i) => {
      const y = 450.8 - i * 21.6;
      drawFit(p, cleanText(m.name || '').toUpperCase(), 45.5, y, 184, font, 7.5, rgb);
      const relLabel =
        norm(m.relationship).includes('crianca inscrita') || norm(m.relationship) === 'candidato' || norm(m.relationship) === 'candidata'
          ? 'BENEFICIÁRIO'
          : cleanText(m.relationship || '').toUpperCase();
      drawFit(p, relLabel, 243.5, y, 36, font, 6.4, rgb, 3.8);
      const mSuffix = extractCodeSuffix(m.codeBr);
      if (mSuffix) drawFit(p, mSuffix, 288.0, y, 60, font, 7.6, rgb);
      const isMain = i === primaryIdx;
      const isResp = !!m.isCaregiver || isMain;
      if (isResp) drawX(p, 416.1, y + 3.1, rgb, 2.8);
      if (isMain) drawX(p, 508.1, y + 3.1, rgb, 2.8);
    });

    // 074–077 Nota
    if (matchesSingle(reg.noteVisibility, 'todos')) drawX(p, 248.8, 239.3, rgb);
    else if (matchesSingle(reg.noteVisibility, 'escritorio')) drawX(p, 121.6, 239.4, rgb);
    else if (matchesSingle(reg.noteVisibility, 'icp')) drawX(p, 53.4, 239.4, rgb);

    const noteTypeCoords: Array<[string, number, number, string[]?]> = [
      ['Explicação da Foto', 53.4, 189.0, ['foto']],
      ['Explicação da Educação', 136.6, 189.0, ['educacao']],
      ['Evento Mais Importante da Vida', 235.8, 189.0, ['evento']],
      ['Revisão de Perfil', 320.7, 189.0, ['revisao']],
      ['Explicação de Saúde', 429.8, 189.0, ['saude']],
      ['Outro', 514.0, 189.0],
    ];
    noteTypeCoords.forEach(([lbl, x, y, aliases]) => {
      if (matchesSingle(reg.noteType, lbl, aliases)) drawX(p, x, y, rgb);
    });
    if (reg.noteTitle) drawFit(p, reg.noteTitle, 78.0, 159.5, 460, font, 8, rgb);
    if (reg.beneficiaryNote) drawWrapped(p, reg.beneficiaryNote, 45.0, 118.0, 505, 4, 11, font, 7.8, rgb);

    // 078 Preenchido em & 079 Preenchido por
    drawDateGridBL(p, completedIso, 118.7, 46.6, font, 9, rgb);
    drawCharGrid(p, filledBy, 342.8, 47.5, 13.2, 16, font, 9, rgb);
    drawFooter(p, regBrDate, font, rgb);
  }

  // =========================================================================
  // PAGE 12 (idx 11): Registro Complementar — Atendimento no Lar (BL-003-04 1/2)
  // =========================================================================
  if (wantPage(11) && pages[11]) {
    const p = pages[11];
    drawCharGrid(p, suffix, 226.8, 785.8, 13.2, 5, font, 9, rgb);
    drawCharGrid(p, bParts.surname, 136.9, 761.4, 13.2, 30, font, 9, rgb);

    // Auto-fill Responsável Principal (003, 004, 005)
    drawCharGrid(p, gParts.first, 136.9, 626.0, 13.2, 30, font, 9, rgb);
    drawCharGrid(p, gParts.surname, 136.9, 594.8, 13.2, 30, font, 9, rgb);
    drawDateGridBL(p, g.birth, 137.5, 565.8, font, 9, rgb);

    // 006–007 Ex-beneficiário
    if (reg.caregiverFormerCode) drawCharGrid(p, reg.caregiverFormerCode, 166.0, 513.5, 13.2, 11, font, 9, rgb);
    if (reg.caregiverFormerSurname) drawCharGrid(p, reg.caregiverFormerSurname, 166.0, 483.5, 13.2, 28, font, 9, rgb);

    // 008 Alfabetização
    if (matchesSingle(reg.caregiverLiteracy, 'analfabeto')) drawX(p, 65.2, 428.7, rgb);
    else if (matchesSingle(reg.caregiverLiteracy, 'nivel iii', ['nivel 3'])) drawX(p, 232.7, 428.7, rgb);
    else if (matchesSingle(reg.caregiverLiteracy, 'nivel ii', ['nivel 2'])) drawX(p, 181.7, 428.7, rgb);
    else if (matchesSingle(reg.caregiverLiteracy, 'nivel i', ['nivel 1'])) drawX(p, 127.8, 428.2, rgb);

    // 009 Escolaridade
    if (matchesSingle(reg.caregiverEducation, 'fundamental')) drawX(p, 316.5, 429.8, rgb);
    else if (matchesSingle(reg.caregiverEducation, 'medio')) drawX(p, 386.8, 429.8, rgb);
    else if (matchesSingle(reg.caregiverEducation, 'universit', ['superior'])) drawX(p, 460.0, 429.8, rgb);

    // 010 Gravidez & 011 Complicação
    if (matchesSingle(reg.caregiverPregnant, 'nao esta gravida', ['nao'])) drawX(p, 284.8, 346.0, rgb);
    else if (matchesSingle(reg.caregiverPregnant, 'gravida', ['sim']) || reg.unborn) drawX(p, 184.2, 346.0, rgb);
    if (reg.caregiverPregnancyIssues) drawFit(p, reg.caregiverPregnancyIssues, 185.0, 314.0, 365, font, 8, rgb);

    // 012 Condição de saúde
    if (matchesSingle(reg.caregiverHealth, 'extremamente')) drawX(p, 184.2, 278.8, rgb);
    else if (matchesSingle(reg.caregiverHealth, 'precaria')) drawX(p, 306.0, 278.8, rgb);
    else if (matchesSingle(reg.caregiverHealth, 'regular')) drawX(p, 387.5, 278.8, rgb);
    else if (matchesSingle(reg.caregiverHealth, 'boa')) drawX(p, 470.0, 278.8, rgb);

    // 013 Tratamento regular
    if (reg.caregiverTreatment) drawWrapped(p, reg.caregiverTreatment, 45.0, 212.0, 505, 4, 12, font, 8, rgb);

    // 014 Amamentação
    if (matchesSingle(reg.caregiverBreastfeeding, 'complemento')) drawX(p, 226.0, 140.6, rgb);
    else if (matchesSingle(reg.caregiverBreastfeeding, 'exclusivo')) drawX(p, 330.0, 140.6, rgb);
    else if (matchesSingle(reg.caregiverBreastfeeding, 'nao esta', ['nao'])) drawX(p, 425.5, 140.6, rgb);

    // 015 Doenças crônicas do responsável
    const cChr = listSet(reg.caregiverChronic);
    P12_CHRONIC.forEach(([lbl, x, y, aliases]) => {
      if (hasAny(cChr, lbl, aliases)) drawX(p, x, y, rgb);
    });

    drawFooter(p, regBrDate, font, rgb);
  }

  // =========================================================================
  // PAGE 13 (idx 12): Registro Complementar — Atendimento no Lar (BL-003-04 2/2)
  // =========================================================================
  if (wantPage(12) && pages[12]) {
    const p = pages[12];
    // 016 Full ID: BR + 0665 + suffix (fixed missing BR0665!)
    drawCharGrid(p, cleanText(reg.nationality || 'BR'), 166.5, 780.8, 13.2, 2, font, 9, rgb);
    drawCharGrid(p, fcpDigits, 198.0, 780.8, 13.2, 4, font, 9, rgb);
    drawCharGrid(p, suffix, 256.8, 780.8, 13.2, 5, font, 9, rgb);

    // 017 Necessidades especiais do responsável
    const cDis = listSet(reg.caregiverDisabilities);
    P13_DISABILITIES.forEach(([lbl, x, y]) => {
      if (hasAny(cDis, lbl)) drawX(p, x, y, rgb);
    });

    // 018–022 Histórico de gestações anteriores
    drawDateGridBL(p, reg.lastPregnancyEnd, 196.7, 548.5, font, 9, rgb);
    if (reg.previousPregnancies) drawCharGrid(p, String(reg.previousPregnancies).padStart(2, ' ').slice(-2), 196.7, 522.0, 13.2, 2, font, 9, rgb);
    if (reg.liveBirths) drawCharGrid(p, String(reg.liveBirths).padStart(2, ' ').slice(-2), 196.7, 497.0, 13.2, 2, font, 9, rgb);
    if (reg.prematureBirths) drawCharGrid(p, String(reg.prematureBirths).padStart(2, ' ').slice(-2), 196.7, 472.0, 13.2, 2, font, 9, rgb);
    if (reg.miscarriages) drawCharGrid(p, String(reg.miscarriages).padStart(2, ' ').slice(-2), 196.7, 447.0, 13.2, 2, font, 9, rgb);

    // 023–030 Gravidez atual
    drawDateGridBL(p, reg.expectedDelivery, 167.5, 374.8, font, 9, rgb);
    drawDateGridBL(p, reg.prenatal1, 167.5, 342.2, font, 9, rgb);
    drawDateGridBL(p, reg.prenatal2, 167.5, 311.0, font, 9, rgb);
    drawDateGridBL(p, reg.prenatal3, 167.5, 282.0, font, 9, rgb);
    drawDateGridBL(p, reg.prenatal4, 167.5, 251.9, font, 9, rgb);
    drawDateGridBL(p, reg.postpartum, 167.5, 217.2, font, 9, rgb);
    drawDateGridBL(p, reg.tetanus1, 391.4, 342.2, font, 9, rgb);
    drawDateGridBL(p, reg.tetanus2, 391.4, 311.0, font, 9, rgb);

    // 031 Preenchido em & 032 Preenchido por
    drawDateGridBL(p, completedIso, 116.2, 48.5, font, 9, rgb);
    drawCharGrid(p, filledBy, 341.0, 48.5, 13.2, 16, font, 9, rgb);
    drawFooter(p, regBrDate, font, rgb);
  }

  // Extract requested subset or return all 13 pages
  if (!pageIndices || pageIndices.length === pages.length) {
    return await fullDoc.save();
  }
  const subset = await PDFDocument.create();
  const copied = await subset.copyPages(fullDoc, pageIndices);
  copied.forEach((cp) => subset.addPage(cp));
  return await subset.save();
}

let cachedTemplatePromise: Promise<ArrayBuffer> | null = null;
async function fetchOfficialTemplate(): Promise<ArrayBuffer> {
  if (!cachedTemplatePromise) {
    cachedTemplatePromise = fetch('/templates/inscricao-br-oficial.pdf').then((res) => {
      if (!res.ok) throw new Error('Não foi possível carregar o modelo oficial de inscrição BR.');
      return res.arrayBuffer();
    });
  }
  return (await cachedTemplatePromise).slice(0);
}

function fileSlug(reg: Row): string {
  const code = cleanText(reg.codeBr || 'PRE-CADASTRO').replace(/\s+/g, '');
  const name = cleanText(reg.name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return name ? `${code}_${name}` : code;
}

/** Pacote Completo — todos os 13 documentos oficiais de uma vez (PPI 3p + Termos 4p + Formulário 6p) */
export async function downloadBrFullPacketPdf(reg: Row, today: string) {
  const tpl = await fetchOfficialTemplate();
  const bytes = await buildOfficialBrPacketBytes(reg, today, tpl);
  download(bytes, `Inscricao-BR-Completa-13p-${fileSlug(reg)}.pdf`, 'application/pdf');
}

/** 1) PPI + Ficha Socioeconômica — 3 páginas (páginas 1–3 do modelo oficial) */
export async function downloadBrPpiPdf(reg: Row, today: string) {
  const tpl = await fetchOfficialTemplate();
  const bytes = await buildOfficialBrPacketBytes(reg, today, tpl, [0, 1, 2]);
  download(bytes, `PPI-Ficha-Socioeconomica-3p-${fileSlug(reg)}.pdf`, 'application/pdf');
}

/** 2) Termos de Cessão e Consentimento — 4 páginas (páginas 4–7 do modelo oficial) */
export async function downloadBrTermsPdf(reg: Row, _classes: Row[], today: string) {
  const tpl = await fetchOfficialTemplate();
  const bytes = await buildOfficialBrPacketBytes(reg, today, tpl, [3, 4, 5, 6]);
  download(bytes, `Termos-Cessao-Consentimento-4p-${fileSlug(reg)}.pdf`, 'application/pdf');
}

/** 3) Formulário do Beneficiário + Complementar Lar — 6 páginas (páginas 8–13 do modelo oficial) */
export async function downloadBrBeneficiaryFormPdf(reg: Row, today: string) {
  const tpl = await fetchOfficialTemplate();
  const bytes = await buildOfficialBrPacketBytes(reg, today, tpl, [7, 8, 9, 10, 11, 12]);
  download(bytes, `Formulario-Beneficiario-6p-${fileSlug(reg)}.pdf`, 'application/pdf');
}
