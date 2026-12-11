import { download, documentHTML, escapeHTML } from './spreadsheets';

function safeWinAnsi(text: any): string {
  return String(text ?? '')
    .replace(/[“”«»]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, '-')
    .replace(/…/g, '...')
    .replace(/•/g, '·')
    .replace(/[^\u0020-\u007e\u00a0-\u00ff\n]/g, ' ');
}

function drawVisualBarcode(page: any, code: string, x: number, y: number, width: number, height: number, color: any) {
  const str = String(code || 'VPS0665').toUpperCase();
  const bits: number[] = [1, 0, 1, 1, 0, 1];
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    bits.push(1, c & 1 ? 1 : 0, 0, c & 2 ? 1 : 0, 1, 0, c & 4 ? 1 : 0, 0, c & 8 ? 1 : 0, 1, 0);
  }
  bits.push(1, 0, 1, 1, 0, 1);
  const unit = width / bits.length;
  for (let i = 0; i < bits.length; i++) {
    if (bits[i]) {
      page.drawRectangle({ x: x + i * unit, y, width: Math.max(0.7, unit * 0.92), height, color });
    }
  }
}

function calcAgeLabel(birth?: string): string {
  if (!birth || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) return '';
  const now = new Date();
  const [y, m, d] = birth.split('-').map(Number);
  let a = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) a -= 1;
  return a >= 0 && a <= 120 ? `${a} anos` : '';
}

function firstWord(s?: string): string {
  return String(s || '').trim().split(/\s+/)[0] || '';
}

function headlineForVpsType(type?: string, sponsorRole = 'Padrinho'): string {
  const t = String(type || '').toLowerCase();
  if (t.includes('primeiro')) return `Minha Primeira Carta`;
  if (t.includes('agradecimento')) return `Carta de Agradecimento`;
  if (t.includes('programada')) return `Carta para meu ${sponsorRole}`;
  return `Carta para meu ${sponsorRole}`;
}

export async function buildVpsLetterPdfBytes(
  letter: any,
  person: any,
  sponsor: any,
  options?: { blank?: boolean; bodyOverride?: string; verse?: string }
): Promise<{ bytes: Uint8Array; filename: string; code: string }> {
  const code = letter.letterCode || 'CARTA-' + letter.id;
  const logo = new Uint8Array(await (await fetch('/vps-logo.png')).arrayBuffer());
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const logoImg = await pdf.embedPng(logo);

  const W = 595.28;
  const H = 841.89;
  const M = 28;

  // Purple Palette (Youth / Adolescent Editorial — inspired by BR structure, VPS purple identity)
  const purpleDeep = rgb(0.32, 0.16, 0.56);
  const purpleMain = rgb(0.42, 0.25, 0.68);
  const purpleAccent = rgb(0.55, 0.37, 0.84);
  const frameLav = rgb(0.925, 0.905, 0.965);
  const softTint = rgb(0.972, 0.962, 0.992);
  const lineRule = rgb(0.84, 0.79, 0.92);
  const ink = rgb(0.15, 0.13, 0.21);
  const muted = rgb(0.42, 0.38, 0.5);
  const white = rgb(1, 1, 1);

  const participantCode = person?.codeVps || person?.codeBr || 'VPS';
  const participantName = person?.name || 'Participante';
  const sponsorName = sponsor?.name || 'Padrinho / Madrinha';
  const sponsorCode = sponsor?.code || sponsor?.sponsorCode || (sponsor?.id ? String(sponsor.id).slice(0, 8).toUpperCase() : 'VPS-PAD');
  const sponsorFirst = firstWord(sponsor?.name);
  const sponsorIsFem =
    Boolean(sponsorFirst) &&
    /(a|ane|ene|ine|elle|ele|ice|ise|ete|ite|iz|ys|is)$/i.test(sponsorFirst) &&
    !/(luca|joshua|elias|jonas|lucas|matias|nicolas|davi|josue)$/i.test(sponsorFirst);
  const sponsorLabel = sponsor?.name ? (sponsorIsFem ? 'Madrinha' : 'Padrinho') : 'Padrinho / Madrinha';
  const sexLabel = person?.sex && person.sex !== 'não informado' ? person.sex.charAt(0).toUpperCase() + person.sex.slice(1) : '';
  const ageLabel = calcAgeLabel(person?.birth);
  const metaSub = [sexLabel, ageLabel, 'Programa VPS'].filter(Boolean).join(' · ');
  const letterType = letter.type || 'Carta de Relacionamento';
  const todayBr = new Date().toLocaleDateString('pt-BR');
  const dateFilled = options?.blank ? '' : letter.day ? String(letter.day).split('-').reverse().join('/') : todayBr;

  const bodyText = options?.blank ? '' : String(options?.bodyOverride ?? letter.body ?? '').trim();
  const verseText = options?.blank ? '' : String(options?.verse ?? letter.verse ?? '').trim();

  const innerX = M + 22;
  const innerW = W - M * 2 - 36;
  const textMaxW = innerW - 38;
  const bodySize = 11;
  const lineSpacing = 22;

  // Wrap text into lines ahead of time so we know exact page count
  const wrappedLines: string[] = [];
  if (bodyText) {
    for (const para of safeWinAnsi(bodyText).split('\n')) {
      if (!para.trim()) {
        wrappedLines.push('');
        continue;
      }
      let cur = '';
      for (const word of para.split(/\s+/)) {
        const cand = cur ? `${cur} ${word}` : word;
        if (font.widthOfTextAtSize(cand, bodySize) > textMaxW && cur) {
          wrappedLines.push(cur);
          cur = word;
        } else {
          cur = cand;
        }
      }
      if (cur) wrappedLines.push(cur);
    }
  }

  const page1CardTop = H - 108 - 70;
  const page1CardBottom = 178;
  const page1FirstLineY = page1CardTop - 52;
  const page1Lines = Math.floor((page1FirstLineY - (page1CardBottom + 24)) / lineSpacing) + 1;

  const extraLinesPerPage = 27;
  const overflowCount = Math.max(0, wrappedLines.length - page1Lines);
  const totalPages = 1 + Math.ceil(overflowCount / extraLinesPerPage);

  const drawFooter = (p: any, pageNum: number) => {
    p.drawImage(logoImg, { x: M, y: 14, width: 24, height: 24 });
    p.drawText(safeWinAnsi(`Projeto Viva para Servir · Programa VPS · ${code}`), {
      x: M + 30,
      y: 24,
      size: 8.5,
      font: bold,
      color: purpleDeep,
    });
    p.drawText('Primeira Igreja Batista em Canapi - AL · vivaparaservir.com', {
      x: M + 30,
      y: 14,
      size: 7.5,
      font,
      color: muted,
    });
    const rightFoot = `Página ${pageNum} de ${totalPages}`;
    p.drawText(safeWinAnsi(rightFoot), {
      x: W - M - font.widthOfTextAtSize(safeWinAnsi(rightFoot), 8),
      y: 20,
      size: 8,
      font,
      color: muted,
    });
  };

  // === PAGE 1 ===
  const page = pdf.addPage([W, H]);
  const headerBottom = H - 102;

  // Top-left metadata
  page.drawText(safeWinAnsi(`${sponsorCode} · ${sponsorLabel}: ${sponsorName}`).slice(0, 48), {
    x: M + 4,
    y: H - 30,
    size: 9.5,
    font: bold,
    color: ink,
  });
  page.drawText(safeWinAnsi(`${participantCode} - ${participantName}`).slice(0, 48), {
    x: M + 4,
    y: H - 45,
    size: 9.5,
    font: bold,
    color: purpleDeep,
  });
  page.drawText(safeWinAnsi(metaSub), {
    x: M + 4,
    y: H - 59,
    size: 8.5,
    font,
    color: muted,
  });
  page.drawText(safeWinAnsi(`Tipo: ${letterType}`), {
    x: M + 4,
    y: H - 74,
    size: 8.5,
    font: bold,
    color: purpleMain,
  });

  // Top-center barcode + code
  const bcX = 292;
  page.drawText(safeWinAnsi(`CÓDIGO: ${code}`), {
    x: bcX,
    y: H - 30,
    size: 8.5,
    font: bold,
    color: ink,
  });
  drawVisualBarcode(page, code, bcX, H - 64, 152, 24, ink);
  page.drawText(safeWinAnsi(`${code} · ${dateFilled || todayBr}`), {
    x: bcX,
    y: H - 77,
    size: 7.5,
    font,
    color: muted,
  });

  // Top-right PURPLE geometric badge with VPS logo (replaces BR Compassion blue square)
  const badgeW = 94;
  const badgeH = 74;
  const badgeX = W - M - badgeW;
  const badgeY = H - 88;
  page.drawRectangle({ x: badgeX, y: badgeY, width: badgeW, height: badgeH, color: purpleDeep });
  page.drawRectangle({ x: badgeX, y: badgeY, width: 6, height: badgeH, color: purpleAccent });
  page.drawRectangle({ x: badgeX + badgeW - 14, y: badgeY + badgeH - 14, width: 14, height: 14, color: purpleMain });
  page.drawRectangle({ x: badgeX + 19, y: badgeY + 14, width: 56, height: 50, color: white });
  page.drawImage(logoImg, { x: badgeX + 24, y: badgeY + 16, width: 46, height: 46 });
  page.drawText('PROGRAMA VPS', {
    x: badgeX + 16,
    y: badgeY + 4,
    size: 7,
    font: bold,
    color: rgb(0.9, 0.85, 0.99),
  });

  // Lavender outer frame + left purple stripe
  const frameTop = headerBottom - 6;
  const frameBottom = 46;
  const frameH = frameTop - frameBottom;
  page.drawRectangle({ x: M, y: frameBottom, width: W - M * 2, height: frameH, color: frameLav });
  page.drawRectangle({ x: M, y: frameBottom, width: 8, height: frameH, color: purpleMain });

  // Title header inside frame
  const titleY = frameTop - 36;
  page.drawText(safeWinAnsi(letterType.toUpperCase()), {
    x: innerX,
    y: titleY + 12,
    size: 8.5,
    font: bold,
    color: purpleAccent,
  });
  const headline = headlineForVpsType(letterType, sponsorIsFem ? 'Madrinha' : 'Padrinho');
  page.drawText(safeWinAnsi(headline), {
    x: innerX,
    y: titleY - 8,
    size: 19,
    font: bold,
    color: purpleDeep,
  });
  const dateText = dateFilled ? `Data: ${dateFilled}` : 'Data: _____ / _____ / ________';
  page.drawText(safeWinAnsi(dateText), {
    x: innerX + innerW - font.widthOfTextAtSize(safeWinAnsi(dateText), 9.5),
    y: titleY - 4,
    size: 9.5,
    font: bold,
    color: ink,
  });
  page.drawRectangle({ x: innerX, y: titleY - 20, width: 64, height: 3, color: purpleMain });
  page.drawRectangle({ x: innerX + 68, y: titleY - 20, width: 18, height: 3, color: purpleAccent });

  // Main white writing card with left purple accent stripe
  const cardTop = titleY - 34;
  const cardH = cardTop - page1CardBottom;
  page.drawRectangle({
    x: innerX,
    y: page1CardBottom,
    width: innerW,
    height: cardH,
    color: white,
    borderColor: lineRule,
    borderWidth: 1,
  });
  page.drawRectangle({ x: innerX, y: page1CardBottom, width: 4.5, height: cardH, color: purpleMain });

  const greetY = cardTop - 26;
  const greeting = sponsorFirst
    ? `Olá, ${sponsorIsFem ? 'querida madrinha' : 'querido padrinho'} ${sponsorFirst}!`
    : 'Olá, querido(a) padrinho / madrinha,';
  page.drawText(safeWinAnsi(greeting), {
    x: innerX + 18,
    y: greetY,
    size: 11.5,
    font: bold,
    color: purpleDeep,
  });

  // Ruled lines + page 1 text
  for (let i = 0; i < page1Lines; i++) {
    const ly = page1FirstLineY - i * lineSpacing;
    page.drawLine({
      start: { x: innerX + 18, y: ly - 4 },
      end: { x: innerX + innerW - 18, y: ly - 4 },
      thickness: 0.6,
      color: lineRule,
    });
    if (wrappedLines[i]) {
      page.drawText(wrappedLines[i], {
        x: innerX + 18,
        y: ly,
        size: bodySize,
        font,
        color: ink,
      });
    }
  }

  if (totalPages === 1) {
    const sigText = bodyText
      ? `Com carinho, ${participantName} · ${participantCode}`
      : 'Assinatura do participante: _______________________________________';
    page.drawText(safeWinAnsi(sigText), {
      x: innerX + 18,
      y: page1CardBottom + 10,
      size: 9.5,
      font: italic,
      color: purpleMain,
    });
  } else {
    page.drawText(safeWinAnsi('Continua na próxima página...'), {
      x: innerX + 18,
      y: page1CardBottom + 10,
      size: 9,
      font: italic,
      color: muted,
    });
  }

  // Bottom verse / prayer request card
  const bCardTop = page1CardBottom - 14;
  const bCardBottom = frameBottom + 16;
  const bCardH = bCardTop - bCardBottom;
  page.drawRectangle({
    x: innerX,
    y: bCardBottom,
    width: innerW,
    height: bCardH,
    color: softTint,
    borderColor: lineRule,
    borderWidth: 1,
  });
  page.drawRectangle({ x: innerX, y: bCardBottom, width: 4.5, height: bCardH, color: purpleAccent });
  page.drawText('VERSÍCULO, PEDIDO DE ORAÇÃO OU RECADO ESPECIAL', {
    x: innerX + 18,
    y: bCardTop - 20,
    size: 8.5,
    font: bold,
    color: purpleDeep,
  });
  for (let i = 0; i < 3; i++) {
    const ly = bCardTop - 42 - i * 21;
    if (ly > bCardBottom + 10) {
      page.drawLine({
        start: { x: innerX + 18, y: ly - 4 },
        end: { x: innerX + innerW - 18, y: ly - 4 },
        thickness: 0.6,
        color: lineRule,
      });
    }
  }
  if (verseText) {
    page.drawText(safeWinAnsi(verseText).slice(0, 92), {
      x: innerX + 18,
      y: bCardTop - 42,
      size: 10,
      font: italic,
      color: ink,
    });
  }
  drawFooter(page, 1);

  // === CONTINUATION PAGES (if letter text is longer than 1 page) ===
  let cursor = page1Lines;
  for (let pNum = 2; pNum <= totalPages; pNum++) {
    const p2 = pdf.addPage([W, H]);
    p2.drawRectangle({ x: M, y: 46, width: W - M * 2, height: H - 84, color: frameLav });
    p2.drawRectangle({ x: M, y: 46, width: 8, height: H - 84, color: purpleMain });
    p2.drawText(safeWinAnsi(`${letterType} · ${code} · ${participantName}`), {
      x: innerX,
      y: H - 62,
      size: 10.5,
      font: bold,
      color: purpleDeep,
    });
    const cTop = H - 78;
    const cBottom = 64;
    p2.drawRectangle({ x: innerX, y: cBottom, width: innerW, height: cTop - cBottom, color: white, borderColor: lineRule, borderWidth: 1 });
    p2.drawRectangle({ x: innerX, y: cBottom, width: 4.5, height: cTop - cBottom, color: purpleMain });
    const startY = cTop - 28;
    for (let i = 0; i < extraLinesPerPage; i++) {
      const ly = startY - i * lineSpacing;
      if (ly < cBottom + 28) break;
      p2.drawLine({ start: { x: innerX + 18, y: ly - 4 }, end: { x: innerX + innerW - 18, y: ly - 4 }, thickness: 0.6, color: lineRule });
      if (wrappedLines[cursor]) {
        p2.drawText(wrappedLines[cursor], { x: innerX + 18, y: ly, size: bodySize, font, color: ink });
      }
      cursor += 1;
    }
    if (pNum === totalPages) {
      p2.drawText(safeWinAnsi(`Com carinho, ${participantName} · ${participantCode}`), {
        x: innerX + 18,
        y: cBottom + 12,
        size: 9.5,
        font: italic,
        color: purpleMain,
      });
    }
    drawFooter(p2, pNum);
  }

  pdf.setTitle(safeWinAnsi(`${code} · VPS · Viva para Servir`));
  const bytes = await pdf.save();
  const suffix = options?.blank ? '-em-branco' : '';
  return { bytes, filename: `${code}${suffix}.pdf`, code };
}

export async function downloadLetter(
  letter: any,
  person: any,
  sponsor: any,
  format: string,
  options?: { blank?: boolean; bodyOverride?: string; verse?: string }
) {
  const code = letter.letterCode || 'CARTA-' + letter.id;
  const logo = new Uint8Array(await (await fetch('/vps-logo.png')).arrayBuffer());
  const details = [
    ['Código da carta', code],
    ['Tipo', letter.type],
    ['Apadrinhado', person.name],
    ['Código do participante', person.codeVps || person.codeBr || 'Não informado'],
    ['Padrinho', sponsor?.name || 'Não informado'],
    ['Código do padrinho', sponsor?.code || sponsor?.sponsorCode || sponsor?.id || 'Não informado'],
  ];

  if (format === 'word') {
    let binary = '';
    for (const byte of logo) binary += String.fromCharCode(byte);
    const content = `<img src="data:image/png;base64,${btoa(binary)}" alt="Viva para Servir" width="95" height="95"><table>${details
      .map(([k, v]) => `<tr><th>${escapeHTML(k)}</th><td>${escapeHTML(v)}</td></tr>`)
      .join('')}</table><p style="white-space:pre-wrap">${escapeHTML(letter.body || '')}</p>`;
    download(documentHTML('Correspondência · ' + code, content), code + '.doc', 'application/msword');
    return;
  }

  // Cartas do BR mantêm exatamente o layout original sem nenhuma alteração
  if (letter.program !== 'VPS') {
    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const image = await pdf.embedPng(logo);
    const safe = safeWinAnsi;
    let page = pdf.addPage([595.28, 841.89]);
    let y = 790;
    page.drawImage(image, { x: 48, y: 734, width: 74, height: 74 });
    page.drawText('Viva para Servir', { x: 138, y: 774, size: 21, font: bold, color: rgb(0.31, 0.14, 0.55) });
    page.drawText('Correspondência · ' + code, { x: 138, y: 749, size: 10, font });
    y = 710;
    function line(text: string, size = 11, useBold = false) {
      if (y < 62) {
        page = pdf.addPage([595.28, 841.89]);
        y = 786;
      }
      page.drawText(safe(text), { x: 48, y, size, font: useBold ? bold : font, color: rgb(0.16, 0.12, 0.2) });
      y -= size + 9;
    }
    for (const [key, value] of details) line(key + ': ' + value, 10);
    y -= 22;
    for (const paragraph of safe(letter.body || '').split('\n')) {
      let current = '';
      for (const word of paragraph.split(/\s+/)) {
        if (font.widthOfTextAtSize(current + ' ' + word, 11) > 495 && current) {
          line(current);
          current = word;
        } else {
          current = [current, word].filter(Boolean).join(' ');
        }
      }
      line(current);
      y -= 5;
    }
    pdf.setTitle(code + ' · Viva para Servir');
    download(await pdf.save(), code + '.pdf', 'application/pdf');
    return;
  }

  // Cartas do VPS: novo modelo editorial roxo para adolescentes
  const { bytes, filename } = await buildVpsLetterPdfBytes(letter, person, sponsor, options);
  download(bytes, filename, 'application/pdf');
}
