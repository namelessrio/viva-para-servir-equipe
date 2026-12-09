import { termModel, termActivityItem } from './term-model';
import { download, escapeHTML } from './spreadsheets';
import { buildLiveScheduleEntries, WEEK_DAYS_MON_SUN, type ScheduleSlotEntry } from '../server/schedule-view';

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return {
    r: ((n >> 16) & 255) / 255,
    g: ((n >> 8) & 255) / 255,
    b: (n & 255) / 255,
  };
}

function pdfClean(s: unknown): string {
  return String(s ?? '')
    .replaceAll('☐', '[ ]')
    .replaceAll('·', '-')
    .replaceAll('—', '-')
    .replaceAll('–', '-')
    .replace(/[^\u0020-\u007e\u00a0-\u00ff\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function textPdf(title: string, lines: string[], filename: string) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([595.28, 841.89]);
  let y = 790;
  const clean = (s: any) => String(s ?? '').replaceAll('☐', '[ ]').replace(/[^\u0020-\u007e\u00a0-\u00ff\n]/g, ' ');
  const logo = await pdf.embedPng(await (await fetch('/vps-logo.png')).arrayBuffer());
  page.drawImage(logo, { x: 45, y: 747, width: 55, height: 55 });
  page.drawText(clean(title).slice(0, 65), { x: 115, y: 772, size: 16, font: bold, color: rgb(0.32, 0.16, 0.5) });
  y = 721;
  function line(text: string) {
    if (y < 55) {
      page = pdf.addPage([595.28, 841.89]);
      y = 790;
    }
    page.drawText(clean(text), { x: 45, y, size: 10, font });
    y -= 16;
  }
  for (const paragraph of lines) {
    let current = '';
    for (let word of clean(paragraph).split(/\s+/)) {
      while (font.widthOfTextAtSize(word, 10) > 500) {
        if (current) {
          line(current);
          current = '';
        }
        line(word.slice(0, 70));
        word = word.slice(70);
      }
      if (font.widthOfTextAtSize(current + ' ' + word, 10) > 500 && current) {
        line(current);
        current = word;
      } else current = [current, word].filter(Boolean).join(' ');
    }
    line(current);
    y -= 6;
  }
  pdf.setTitle(title);
  download(await pdf.save(), filename + '.pdf', 'application/pdf');
}

export function authorizationHTML(p: any, classes: any[], today: string) {
  const groups = classes.filter((c) => p.classIds?.includes(c.id));
  const code = p.codeVps || p.codeBr || p.id;
  const replacements: Record<string, string> = {
    CODE: code,
    NAME: p.name,
    BIRTH: p.birth ? p.birth.split('-').reverse().join('/') : '________________',
    GUARDIAN: p.guardian || p.mother || p.father || '________________',
    PHONE: p.phone || '________________',
    ADDRESS: p.address || '________________',
    CPF: p.cpf || '________________',
    SPORTS: groups.filter((c) => /futebol|jiu/i.test(c.name)).map((c) => c.name).join(', ') || '________________',
    ISSUE_DATE: today.split('-').reverse().join('/'),
  };
  let html = termModel.replaceAll(
    '{{ACTIVITY_ITEMS}}',
    groups.map((c) => termActivityItem.replaceAll('{{ACTIVITY}}', escapeHTML(c.name + ' · ' + (c.schedule || 'Horário a confirmar')))).join('')
  );
  for (const [key, value] of Object.entries(replacements)) html = html.replaceAll('{{' + key + '}}', escapeHTML(value));
  return html;
}

export async function downloadAuthorization(p: any, classes: any[], today: string, format = 'pdf') {
  const html = authorizationHTML(p, classes, today);
  const name = 'Termo-' + (p.codeVps || p.codeBr || p.id);
  if (format === 'word') {
    download(html, name + '.doc', 'application/msword');
    return;
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines = Array.from(doc.body.querySelectorAll('p,li'))
    .map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  await textPdf('Termo de participação e autorização', lines, name);
}

/**
 * Shared A4 Landscape PDF generator matching Daniel's exact official design
 * for BOTH "HORÁRIO SEMANAL DO PROJETO" and "HORÁRIO SEMANAL DO PARTICIPANTE".
 */
async function renderScheduleLandscapePdf(opts: {
  heading: string;
  subtitle: string;
  codeLine?: string;
  entries: ScheduleSlotEntry[];
  timeRows: string[];
  footerLines?: string[];
  groupNames?: string[];
  filename: string;
}) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([841.89, 595.28]); // A4 Landscape
  const W = 841.89;
  const H = 595.28;
  const M = 26;

  // Logo centered at top
  try {
    const logoBytes = await (await fetch('/vps-logo.png')).arrayBuffer();
    const logoImg = await pdf.embedPng(logoBytes);
    page.drawImage(logoImg, { x: W / 2 - 20, y: H - 52, width: 40, height: 40 });
  } catch {}

  const drawCentered = (txt: string, yPos: number, size: number, useBold = false, color = rgb(0.14, 0.12, 0.2)) => {
    const f = useBold ? bold : font;
    const c = pdfClean(txt);
    const tw = f.widthOfTextAtSize(c, size);
    page.drawText(c, { x: (W - tw) / 2, y: yPos, size, font: f, color });
  };

  drawCentered(opts.heading, H - 70, 14, true, rgb(0.14, 0.12, 0.2));
  drawCentered(opts.subtitle, H - 86, 10.5, true, rgb(0.24, 0.22, 0.3));
  if (opts.codeLine) {
    drawCentered(opts.codeLine, H - 99, 9, false, rgb(0.35, 0.35, 0.42));
  }

  // Top purple info strip
  const barY = opts.codeLine ? H - 128 : H - 118;
  page.drawRectangle({ x: M, y: barY, width: W - M * 2, height: 22, color: rgb(0.95, 0.92, 0.99) });
  page.drawText('WhatsApp do projeto: +55 82 98827-8758', {
    x: M + 10,
    y: barY + 7,
    size: 9.5,
    font: bold,
    color: rgb(0.32, 0.16, 0.56),
  });
  const rightBar = 'Informes Gerais - toque para entrar';
  const rbw = bold.widthOfTextAtSize(rightBar, 9.5);
  page.drawText(rightBar, {
    x: W - M - 10 - rbw,
    y: barY + 7,
    size: 9.5,
    font: bold,
    color: rgb(0.24, 0.22, 0.72),
  });

  // Table geometry
  const tableTop = barY - 12;
  const timeColW = 54;
  const dayColW = (W - M * 2 - timeColW) / 7;
  const headerH = 22;

  // Table header
  page.drawRectangle({ x: M, y: tableTop - headerH, width: W - M * 2, height: headerH, color: rgb(0.24, 0.11, 0.44) });
  page.drawText('Horario', { x: M + 8, y: tableTop - 15, size: 9, font: bold, color: rgb(1, 1, 1) });
  WEEK_DAYS_MON_SUN.forEach((col, i) => {
    const x = M + timeColW + i * dayColW;
    page.drawText(pdfClean(col.label), { x: x + 6, y: tableTop - 15, size: 9, font: bold, color: rgb(1, 1, 1) });
  });

  // Compute row heights dynamically to fit cleanly above footer
  const maxFooterSpace = opts.footerLines?.length ? 95 : 44;
  const availH = tableTop - headerH - (34 + maxFooterSpace);
  const tileH = 24;
  const tileGap = 3;
  const rawHeights = opts.timeRows.map((time) => {
    let maxCount = 1;
    for (const col of WEEK_DAYS_MON_SUN) {
      const n = opts.entries.filter((e) => e.day === col.day && e.time === time).length;
      if (n > maxCount) maxCount = n;
    }
    return Math.max(28, maxCount * (tileH + tileGap) + 6);
  });
  const totalRaw = rawHeights.reduce((a, b) => a + b, 0);
  const scale = totalRaw > availH ? availH / totalRaw : 1;

  let curY = tableTop - headerH;
  opts.timeRows.forEach((time, rIdx) => {
    const rowH = rawHeights[rIdx] * scale;
    const rowBottom = curY - rowH;

    // Row background & grid borders
    page.drawRectangle({
      x: M,
      y: rowBottom,
      width: timeColW,
      height: rowH,
      color: rgb(0.96, 0.95, 0.98),
      borderColor: rgb(0.84, 0.82, 0.89),
      borderWidth: 0.6,
    });
    page.drawText(time, {
      x: M + 8,
      y: curY - Math.min(16, rowH / 2 + 4),
      size: 8.5,
      font: bold,
      color: rgb(0.18, 0.16, 0.25),
    });

    WEEK_DAYS_MON_SUN.forEach((col, cIdx) => {
      const cellX = M + timeColW + cIdx * dayColW;
      page.drawRectangle({
        x: cellX,
        y: rowBottom,
        width: dayColW,
        height: rowH,
        borderColor: rgb(0.85, 0.84, 0.9),
        borderWidth: 0.5,
      });

      const items = opts.entries
        .filter((e) => e.day === col.day && e.time === time)
        .sort((a, b) => a.activity.localeCompare(b.activity, 'pt-BR'));

      const effTileH = tileH * scale;
      const effGap = tileGap * scale;
      items.forEach((it, idx) => {
        const ty = curY - 3 * scale - (idx + 1) * effTileH - idx * effGap;
        const c = hexToRgb(it.color);
        page.drawRectangle({
          x: cellX + 3,
          y: ty,
          width: dayColW - 6,
          height: effTileH,
          color: rgb(c.r, c.g, c.b),
        });
        const titleSize = Math.max(6.8, 7.8 * Math.min(1, scale * 1.15));
        const subSize = Math.max(6.0, 6.8 * Math.min(1, scale * 1.15));
        const maxChars = Math.max(14, Math.floor((dayColW - 14) / (titleSize * 0.52)));
        page.drawText(pdfClean(it.activity).slice(0, maxChars), {
          x: cellX + 6,
          y: ty + effTileH - titleSize - 2.5,
          size: titleSize,
          font: bold,
          color: rgb(1, 1, 1),
        });
        page.drawText(pdfClean(it.teacher).slice(0, maxChars + 2), {
          x: cellX + 6,
          y: ty + 3,
          size: subSize,
          font,
          color: rgb(0.95, 0.95, 0.98),
        });
      });
    });

    curY = rowBottom;
  });

  // Optional participant summary lines under table
  if (opts.footerLines?.length) {
    let fy = curY - 16;
    for (const fl of opts.footerLines) {
      if (fy < 46) break;
      page.drawText(pdfClean(fl).slice(0, 140), { x: M, y: fy, size: 8.5, font, color: rgb(0.16, 0.16, 0.22) });
      fy -= 12;
    }
    if (opts.groupNames?.length && fy >= 46) {
      page.drawText(
        pdfClean('Receba os avisos do projeto pelo Informes Gerais e acompanhe sua turma e oficinas pelos grupos abaixo. Para duvidas, utilize o WhatsApp do projeto no topo.'),
        { x: M, y: fy, size: 8, font, color: rgb(0.28, 0.28, 0.35) }
      );
      fy -= 12;
      page.drawText(pdfClean('Grupo(s): ' + opts.groupNames.join('  |  ')), {
        x: M,
        y: fy,
        size: 8.5,
        font: bold,
        color: rgb(0.2, 0.25, 0.7),
      });
    }
  }

  // Footer
  page.drawLine({ start: { x: M, y: 34 }, end: { x: W - M, y: 34 }, thickness: 0.6, color: rgb(0.84, 0.84, 0.88) });
  drawCentered('Site: vivaparaservir.com', 22, 8.2, false, rgb(0.32, 0.32, 0.38));
  drawCentered('Instagram: @vivaparaservir', 11, 8.2, false, rgb(0.32, 0.32, 0.38));

  pdf.setTitle(`${opts.heading} - ${opts.subtitle}`);
  download(await pdf.save(), `${opts.filename}.pdf`, 'application/pdf');
}

export async function downloadProjectSchedulePdf(classes: any[], today = '') {
  const entries = buildLiveScheduleEntries(classes);
  const timeSet = new Set(['06:30', '08:00', '09:30', '14:00', '15:00', '18:00', '18:30']);
  for (const e of entries) if (e.time) timeSet.add(e.time);
  const timeRows = [...timeSet].sort((a, b) => a.localeCompare(b));
  await renderScheduleLandscapePdf({
    heading: 'HORARIO SEMANAL DO PROJETO',
    subtitle: 'Viva para Servir',
    entries,
    timeRows,
    filename: `Horario-Semanal-VPS${today ? '-' + today : ''}`,
  });
}

export async function downloadParticipantSchedule(p: any, classes: any[]) {
  const memberClasses = (classes || []).filter((c) => p.classIds?.includes(c.id));
  const entries = buildLiveScheduleEntries(memberClasses);
  const timeRows = [...new Set(entries.map((e) => e.time).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const code = p.codeBr || p.codeVps || p.id || 'Não informado';
  const footerLines = memberClasses.map((c) => `${c.name} - Professor(a): ${c.teacher || 'Equipe'}`);
  const groupNames = memberClasses.filter((c) => c.type === 'regular' || c.type === 'oficina').map((c) => c.name);

  if (!entries.length) {
    await textPdf(
      'Horário semanal do participante',
      [p.name, `Código: ${code}`, ...footerLines, 'Sem horários semanais cadastrados ainda.'],
      `Horario-${code}`
    );
    return;
  }

  await renderScheduleLandscapePdf({
    heading: 'HORARIO SEMANAL DO PARTICIPANTE',
    subtitle: p.name || 'Participante',
    codeLine: `Codigo: ${code}`,
    entries,
    timeRows,
    footerLines,
    groupNames,
    filename: `Horario-${code}`,
  });
}
