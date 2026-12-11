import { download, documentHTML, escapeHTML } from './spreadsheets';

export interface VpsPdfPhotoAttachment {
  bytes: Uint8Array;
  mime: string;
  name?: string;
  caption?: string;
}

function safeWinAnsi(text: any): string {
  return String(text ?? '')
    .replace(/[“”«»]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, '-')
    .replace(/…/g, '...')
    .replace(/•/g, '·')
    .replace(/[^\u0020-\u007e\u00a0-\u00ff\n]/g, ' ');
}

/**
 * Draws a crisp rounded rectangle in pdf-lib (using SVG path in top-down coordinates).
 * Note: pdf-lib's drawSvgPath treats (x, y) as top-left of the SVG coordinate system,
 * with +y going DOWN, so we convert from bottom-left (x, y, w, h) to top-left (x, y + h).
 */
function drawRoundedRect(
  page: any,
  opts: {
    x: number;
    y: number;
    width: number;
    height: number;
    radius: number;
    color?: any;
    borderColor?: any;
    borderWidth?: number;
    opacity?: number;
  }
) {
  const { x, y, width: w, height: h, color, borderColor, borderWidth, opacity } = opts;
  const r = Math.min(opts.radius, w / 2, h / 2);
  const path = [
    `M ${r} 0`,
    `L ${w - r} 0`,
    `Q ${w} 0 ${w} ${r}`,
    `L ${w} ${h - r}`,
    `Q ${w} ${h} ${w - r} ${h}`,
    `L ${r} ${h}`,
    `Q 0 ${h} 0 ${h - r}`,
    `L 0 ${r}`,
    `Q 0 0 ${r} 0`,
    'Z',
  ].join(' ');
  page.drawSvgPath(path, {
    x,
    y: y + h,
    color,
    borderColor,
    borderWidth,
    opacity,
  });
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
      page.drawRectangle({ x: x + i * unit, y, width: Math.max(0.65, unit * 0.88), height, color });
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

function firstTwoNames(s?: string): string {
  return String(s || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).join(' ') || 'Participante';
}

function headlineForVpsType(type?: string, sponsorIsFem = false): string {
  const t = String(type || '').toLowerCase();
  if (t.includes('primeiro')) return 'Minha Primeira Carta';
  if (t.includes('agradecimento')) return 'Carta de Agradecimento';
  return sponsorIsFem ? 'Carta para minha Madrinha' : 'Carta para meu Padrinho';
}

async function embedAnyImage(pdf: any, att: VpsPdfPhotoAttachment) {
  const mime = String(att.mime || '').toLowerCase();
  const b = att.bytes;
  // Detect PNG magic bytes (89 50 4E 47) or JPEG magic bytes (FF D8 FF)
  const isPng = mime.includes('png') || (b.length > 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47);
  const isJpg = mime.includes('jpeg') || mime.includes('jpg') || (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff);
  if (isPng) return pdf.embedPng(b);
  if (isJpg) return pdf.embedJpg(b);

  // Browser fallback (e.g. WebP) -> convert via canvas to JPEG
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([new Uint8Array(b)], { type: mime || 'image/jpeg' });
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Não foi possível converter imagem anexada.'));
        el.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        const raw = atob(dataUrl.split(',')[1] || '');
        const out = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
        return pdf.embedJpg(out);
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return null;
}

export async function buildVpsLetterPdfBytes(
  letter: any,
  person: any,
  sponsor: any,
  options?: {
    blank?: boolean;
    bodyOverride?: string;
    verse?: string;
    attachments?: VpsPdfPhotoAttachment[];
    logoBytes?: Uint8Array;
  }
): Promise<{ bytes: Uint8Array; filename: string; code: string }> {
  const code = letter.letterCode || 'CARTA-' + letter.id;
  const logo = options?.logoBytes || new Uint8Array(await (await fetch('/vps-logo.png')).arrayBuffer());
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const serifBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const serifItalic = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const logoImg = await pdf.embedPng(logo);

  const W = 595.28;
  const H = 841.89;
  const M = 32;

  // Soft, warm modern purple stationery palette (clean & inviting, never stiff)
  const purpleDeep = rgb(0.31, 0.17, 0.53);
  const purpleMain = rgb(0.45, 0.27, 0.72);
  const purpleSoft = rgb(0.64, 0.5, 0.86);
  const purpleMist = rgb(0.96, 0.945, 0.985);
  const purplePill = rgb(0.92, 0.885, 0.975);
  const warmBg = rgb(0.992, 0.988, 0.997);
  const lineSoft = rgb(0.875, 0.84, 0.935);
  const ruleDot = rgb(0.86, 0.825, 0.925);
  const ink = rgb(0.18, 0.14, 0.25);
  const muted = rgb(0.46, 0.41, 0.54);
  const white = rgb(1, 1, 1);

  const participantCode = person?.codeVps || person?.codeBr || 'VPS';
  const participantName = person?.name || 'Participante';
  const participantTwoNames = firstTwoNames(participantName);
  const sponsorName = sponsor?.name || 'Padrinho / Madrinha';
  const sponsorFirst = firstWord(sponsor?.name);
  const sponsorIsFem =
    Boolean(sponsorFirst) &&
    /(a|ane|ene|ine|elle|ele|ice|ise|ete|ite|iz|ys|is)$/i.test(sponsorFirst) &&
    !/(luca|joshua|elias|jonas|lucas|matias|nicolas|davi|josue)$/i.test(sponsorFirst);
  const sponsorLabel = sponsor?.name ? (sponsorIsFem ? 'Madrinha' : 'Padrinho') : 'Padrinho / Madrinha';
  const sexLabel = person?.sex && person.sex !== 'não informado' ? person.sex.charAt(0).toUpperCase() + person.sex.slice(1) : '';
  const ageLabel = calcAgeLabel(person?.birth);
  const metaSub = [participantCode, sexLabel, ageLabel].filter(Boolean).join(' · ');
  const letterType = letter.type || 'Carta de Relacionamento';
  const todayBr = new Date().toLocaleDateString('pt-BR');
  const dateFilled = options?.blank ? '' : letter.day ? String(letter.day).split('-').reverse().join('/') : todayBr;

  const bodyText = options?.blank ? '' : String(options?.bodyOverride ?? letter.body ?? '').trim();
  const verseText = options?.blank ? '' : String(options?.verse ?? letter.verse ?? '').trim();

  // Embed any attached photos ahead of time so we know exact total page count
  const embeddedPhotos: Array<{ img: any; name: string; caption?: string }> = [];
  if (!options?.blank && Array.isArray(options?.attachments) && options.attachments.length > 0) {
    for (const att of options.attachments) {
      try {
        const img = await embedAnyImage(pdf, att);
        if (img) embeddedPhotos.push({ img, name: att.name || 'Foto anexada', caption: att.caption });
      } catch {
        // Skip unreadable image silently
      }
    }
  }

  const cardX = M + 18;
  const cardW = W - M * 2 - 22;
  const textMaxW = cardW - 44;
  const bodySize = 11.2;
  const lineSpacing = 22.5;

  // Word-wrap letter body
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

  const page1CardTop = H - 188;
  const page1CardBottom = 172;
  const page1FirstLineY = page1CardTop - 28;
  const page1Lines = Math.floor((page1FirstLineY - (page1CardBottom + 32)) / lineSpacing) + 1;

  const extraLinesPerPage = 26;
  const overflowCount = Math.max(0, wrappedLines.length - page1Lines);
  const textPageCount = 1 + Math.ceil(overflowCount / extraLinesPerPage);
  const photoPageCount = embeddedPhotos.length > 0 ? Math.ceil(embeddedPhotos.length / 2) : 0;
  const totalPages = textPageCount + photoPageCount;

  const drawSoftBackdrop = (p: any) => {
    // Gentle warm page base
    p.drawRectangle({ x: 0, y: 0, width: W, height: H, color: warmBg });
    // Soft organic circles in top-right & bottom-left corners (whisper-subtle, modern stationery touch)
    p.drawCircle({ x: W - 26, y: H - 24, size: 118, color: purpleMist, opacity: 0.9 });
    p.drawCircle({ x: W - 78, y: H - 6, size: 58, color: purplePill, opacity: 0.45 });
    p.drawCircle({ x: 24, y: 38, size: 74, color: purpleMist, opacity: 0.7 });
    // Soft rounded left vertical bookmark accent (modern echo of BR stripe, purple tones)
    drawRoundedRect(p, { x: M - 4, y: 58, width: 7, height: H - 180, radius: 3.5, color: purpleMain });
    drawRoundedRect(p, { x: M + 5, y: 84, width: 2.5, height: H - 232, radius: 1.25, color: purpleSoft, opacity: 0.55 });
  };

  const drawFooter = (p: any, pageNum: number) => {
    p.drawLine({
      start: { x: M, y: 44 },
      end: { x: W - M, y: 44 },
      thickness: 0.6,
      color: lineSoft,
    });
    p.drawImage(logoImg, { x: M, y: 14, width: 22, height: 22 });
    p.drawText(safeWinAnsi(`Projeto Viva para Servir · Canapi, Alagoas`), {
      x: M + 28,
      y: 25,
      size: 8.2,
      font: bold,
      color: purpleDeep,
    });
    p.drawText(safeWinAnsi(`vivaparaservir.com · ${code}`), {
      x: M + 28,
      y: 15,
      size: 7.4,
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
  drawSoftBackdrop(page);

  // Top-right: TRANSPARENT logo floating cleanly (no solid box, no "Programa VPS" label!)
  const logoSize = 68;
  page.drawImage(logoImg, {
    x: W - M - logoSize - 2,
    y: H - 96,
    width: logoSize,
    height: logoSize,
  });

  // Top-left: Soft participant & sponsor info block + letter code & subtle barcode
  // Pill tag for letter type
  const typeTag = safeWinAnsi(letterType.toUpperCase());
  const typeTagW = bold.widthOfTextAtSize(typeTag, 7.6) + 18;
  drawRoundedRect(page, {
    x: cardX,
    y: H - 46,
    width: typeTagW,
    height: 17,
    radius: 8.5,
    color: purplePill,
  });
  page.drawText(typeTag, {
    x: cardX + 9,
    y: H - 40.5,
    size: 7.6,
    font: bold,
    color: purpleDeep,
  });

  // Code pill right beside type tag (keeps letter code clearly visible!)
  const codeTag = safeWinAnsi(code);
  const codeTagW = bold.widthOfTextAtSize(codeTag, 7.8) + 16;
  drawRoundedRect(page, {
    x: cardX + typeTagW + 8,
    y: H - 46,
    width: codeTagW,
    height: 17,
    radius: 8.5,
    color: white,
    borderColor: lineSoft,
    borderWidth: 0.8,
  });
  page.drawText(codeTag, {
    x: cardX + typeTagW + 16,
    y: H - 40.5,
    size: 7.8,
    font: bold,
    color: purpleMain,
  });

  // Warm editorial headline
  const headline = headlineForVpsType(letterType, sponsorIsFem);
  page.drawText(safeWinAnsi(headline), {
    x: cardX,
    y: H - 76,
    size: 22,
    font: serifBold,
    color: purpleDeep,
  });

  // Clean sponsor + sponsored child summary card + compact barcode (no participant sex/age clutter)
  const infoTop = H - 90;
  const infoBottom = H - 162;
  const infoW = cardW - logoSize - 16;
  drawRoundedRect(page, {
    x: cardX,
    y: infoBottom,
    width: infoW,
    height: infoTop - infoBottom,
    radius: 12,
    color: white,
    borderColor: lineSoft,
    borderWidth: 0.8,
  });

  const bcW = 104;
  const bcX = cardX + infoW - bcW - 14;
  const textBoxW = bcX - (cardX + 16) - 12;

  const drawFittedLine = (text: string, x: number, y: number, maxSize: number, f: any, color: any) => {
    const clean = safeWinAnsi(text);
    let sz = maxSize;
    while (sz > 8 && f.widthOfTextAtSize(clean, sz) > textBoxW) sz -= 0.4;
    page.drawText(clean, { x, y, size: sz, font: f, color });
  };

  page.drawText(safeWinAnsi(sponsorLabel.toUpperCase()), {
    x: cardX + 16,
    y: infoTop - 15,
    size: 7.2,
    font: bold,
    color: purpleMain,
  });
  drawFittedLine(sponsorName, cardX + 16, infoTop - 29.5, 11.4, bold, purpleDeep);

  page.drawLine({
    start: { x: cardX + 16, y: infoTop - 37.5 },
    end: { x: cardX + 16 + textBoxW, y: infoTop - 37.5 },
    thickness: 0.6,
    color: lineSoft,
  });

  const isChildFem = String(person?.sex || '').trim().toLowerCase().startsWith('f');
  const childLabel = isChildFem ? 'APADRINHADA' : 'APADRINHADO';
  page.drawText(safeWinAnsi(childLabel), {
    x: cardX + 16,
    y: infoTop - 48.5,
    size: 7.2,
    font: bold,
    color: purpleMain,
  });
  drawFittedLine(participantName, cardX + 16, infoTop - 63, 11.4, bold, ink);

  // Compact barcode tucked gracefully on the right side of the info card
  drawVisualBarcode(page, code, bcX, infoBottom + 27, bcW, 20, purpleDeep);
  page.drawText(safeWinAnsi(code), {
    x: bcX + Math.max(0, (bcW - font.widthOfTextAtSize(safeWinAnsi(code), 6.8)) / 2),
    y: infoBottom + 14,
    size: 6.8,
    font,
    color: muted,
  });

  // Date & Canapi location line right above the writing card
  const locDate = dateFilled
    ? `Canapi, AL · ${dateFilled}`
    : 'Canapi, AL · _____ / _____ / ________';
  page.drawText(safeWinAnsi(locDate), {
    x: cardX + cardW - font.widthOfTextAtSize(safeWinAnsi(locDate), 9),
    y: page1CardTop + 10,
    size: 9,
    font: italic,
    color: muted,
  });

  // Main rounded white writing card
  drawRoundedRect(page, {
    x: cardX,
    y: page1CardBottom,
    width: cardW,
    height: page1CardTop - page1CardBottom,
    radius: 14,
    color: white,
    borderColor: lineSoft,
    borderWidth: 0.9,
  });
  // Soft lavender inner top bar accent
  drawRoundedRect(page, {
    x: cardX + 18,
    y: page1CardTop - 4,
    width: 72,
    height: 3.5,
    radius: 1.75,
    color: purpleMain,
  });

  // Soft writing lines + body text (starts freely from line 1, no preset greeting)
  for (let i = 0; i < page1Lines; i++) {
    const ly = page1FirstLineY - i * lineSpacing;
    page.drawLine({
      start: { x: cardX + 22, y: ly - 5 },
      end: { x: cardX + cardW - 22, y: ly - 5 },
      thickness: 0.45,
      color: ruleDot,
    });
    if (wrappedLines[i]) {
      page.drawText(wrappedLines[i], {
        x: cardX + 22,
        y: ly,
        size: bodySize,
        font,
        color: ink,
      });
    }
  }

  if (textPageCount === 1) {
    const sigText = bodyText
      ? `Com carinho, ${participantTwoNames}`
      : 'Com carinho, ___________________________________________';
    page.drawText(safeWinAnsi(sigText), {
      x: cardX + 22,
      y: page1CardBottom + 12,
      size: 10.5,
      font: serifItalic,
      color: purpleMain,
    });
  } else {
    page.drawText(safeWinAnsi('Continua na próxima página...'), {
      x: cardX + cardW - italic.widthOfTextAtSize('Continua na próxima página...', 9) - 22,
      y: page1CardBottom + 12,
      size: 9,
      font: italic,
      color: muted,
    });
  }

  // Soft bottom verse / prayer card (rounded, gentle lilac tint)
  const bCardTop = page1CardBottom - 14;
  const bCardBottom = 58;
  drawRoundedRect(page, {
    x: cardX,
    y: bCardBottom,
    width: cardW,
    height: bCardTop - bCardBottom,
    radius: 12,
    color: purpleMist,
    borderColor: lineSoft,
    borderWidth: 0.75,
  });
  page.drawText('VERSÍCULO, PEDIDO DE ORAÇÃO OU RECADO ESPECIAL', {
    x: cardX + 20,
    y: bCardTop - 19,
    size: 7.8,
    font: bold,
    color: purpleMain,
  });
  for (let i = 0; i < 3; i++) {
    const ly = bCardTop - 40 - i * 21;
    if (ly > bCardBottom + 10) {
      page.drawLine({
        start: { x: cardX + 20, y: ly - 4 },
        end: { x: cardX + cardW - 20, y: ly - 4 },
        thickness: 0.45,
        color: ruleDot,
      });
    }
  }
  if (verseText) {
    // Wrap verse up to 2 lines cleanly
    const vWords = safeWinAnsi(verseText).split(/\s+/);
    const vLines: string[] = [];
    let vc = '';
    for (const w of vWords) {
      const cand = vc ? `${vc} ${w}` : w;
      if (serifItalic.widthOfTextAtSize(cand, 10.8) > cardW - 44 && vc) {
        vLines.push(vc);
        vc = w;
      } else {
        vc = cand;
      }
    }
    if (vc) vLines.push(vc);
    vLines.slice(0, 3).forEach((vl, idx) => {
      page.drawText(vl, {
        x: cardX + 20,
        y: bCardTop - 40 - idx * 21,
        size: 10.8,
        font: serifItalic,
        color: ink,
      });
    });
  }
  drawFooter(page, 1);

  // === CONTINUATION TEXT PAGES (if letter text overflows page 1) ===
  let cursor = page1Lines;
  for (let pNum = 2; pNum <= textPageCount; pNum++) {
    const p2 = pdf.addPage([W, H]);
    drawSoftBackdrop(p2);
    p2.drawImage(logoImg, { x: W - M - 40, y: H - 68, width: 38, height: 38 });
    p2.drawText(safeWinAnsi(`${participantName} · ${code}`), {
      x: cardX,
      y: H - 48,
      size: 11,
      font: bold,
      color: purpleDeep,
    });
    p2.drawText(safeWinAnsi(`${letterType} · Continuação`), {
      x: cardX,
      y: H - 62,
      size: 8.5,
      font: italic,
      color: muted,
    });

    const cTop = H - 80;
    const cBottom = 60;
    drawRoundedRect(p2, {
      x: cardX,
      y: cBottom,
      width: cardW,
      height: cTop - cBottom,
      radius: 14,
      color: white,
      borderColor: lineSoft,
      borderWidth: 0.9,
    });
    const startY = cTop - 30;
    for (let i = 0; i < extraLinesPerPage; i++) {
      const ly = startY - i * lineSpacing;
      if (ly < cBottom + 32) break;
      p2.drawLine({
        start: { x: cardX + 22, y: ly - 5 },
        end: { x: cardX + cardW - 22, y: ly - 5 },
        thickness: 0.45,
        color: ruleDot,
      });
      if (wrappedLines[cursor]) {
        p2.drawText(wrappedLines[cursor], { x: cardX + 22, y: ly, size: bodySize, font, color: ink });
      }
      cursor += 1;
    }
    if (pNum === textPageCount) {
      p2.drawText(safeWinAnsi(`Com carinho, ${participantTwoNames}`), {
        x: cardX + 22,
        y: cBottom + 14,
        size: 10.5,
        font: serifItalic,
        color: purpleMain,
      });
    }
    drawFooter(p2, pNum);
  }

  // === PHOTO ATTACHMENT PAGES (appended right after the letter!) ===
  for (let i = 0; i < embeddedPhotos.length; i += 2) {
    const pageIdx = textPageCount + Math.floor(i / 2) + 1;
    const pPhoto = pdf.addPage([W, H]);
    drawSoftBackdrop(pPhoto);

    // Clean transparent logo top-right + subtle header
    pPhoto.drawImage(logoImg, { x: W - M - 52, y: H - 82, width: 50, height: 50 });
    const badgeTxt = 'REGISTROS ANEXADOS À CARTA';
    const bw = bold.widthOfTextAtSize(badgeTxt, 7.6) + 18;
    drawRoundedRect(pPhoto, { x: cardX, y: H - 48, width: bw, height: 17, radius: 8.5, color: purplePill });
    pPhoto.drawText(badgeTxt, { x: cardX + 9, y: H - 42.5, size: 7.6, font: bold, color: purpleDeep });

    pPhoto.drawText(safeWinAnsi(participantName), {
      x: cardX,
      y: H - 74,
      size: 18,
      font: serifBold,
      color: purpleDeep,
    });
    pPhoto.drawText(safeWinAnsi(`${code} · ${letterType}`), {
      x: cardX,
      y: H - 90,
      size: 8.8,
      font,
      color: muted,
    });

    const pair = embeddedPhotos.slice(i, i + 2);
    const areaTop = H - 110;
    const areaBottom = 62;
    const totalAvailH = areaTop - areaBottom;

    if (pair.length === 1) {
      const item = pair[0];
      const frameH = Math.min(540, totalAvailH - 20);
      const frameY = areaBottom + (totalAvailH - frameH) / 2;
      drawRoundedRect(pPhoto, {
        x: cardX,
        y: frameY,
        width: cardW,
        height: frameH,
        radius: 16,
        color: white,
        borderColor: lineSoft,
        borderWidth: 0.9,
      });

      const pad = 20;
      const captionSpace = 30;
      const maxImgW = cardW - pad * 2;
      const maxImgH = frameH - pad * 2 - captionSpace;
      const dims = item.img.scale(1);
      const ratio = Math.min(maxImgW / Math.max(1, dims.width), maxImgH / Math.max(1, dims.height));
      const drawW = dims.width * ratio;
      const drawH = dims.height * ratio;
      const drawX = cardX + (cardW - drawW) / 2;
      const drawY = frameY + captionSpace + pad + (maxImgH - drawH) / 2;

      pPhoto.drawImage(item.img, { x: drawX, y: drawY, width: drawW, height: drawH });
      const cap = safeWinAnsi(item.caption || `${participantName} · Projeto Viva para Servir`);
      pPhoto.drawText(cap, {
        x: cardX + (cardW - serifItalic.widthOfTextAtSize(cap, 10.5)) / 2,
        y: frameY + 14,
        size: 10.5,
        font: serifItalic,
        color: muted,
      });
    } else {
      const gap = 16;
      const slotH = (totalAvailH - gap) / 2;
      pair.forEach((item, slotIdx) => {
        const frameY = slotIdx === 0 ? areaBottom + slotH + gap : areaBottom;
        drawRoundedRect(pPhoto, {
          x: cardX,
          y: frameY,
          width: cardW,
          height: slotH,
          radius: 14,
          color: white,
          borderColor: lineSoft,
          borderWidth: 0.9,
        });
        const pad = 14;
        const captionSpace = 22;
        const maxImgW = cardW - pad * 2;
        const maxImgH = slotH - pad * 2 - captionSpace;
        const dims = item.img.scale(1);
        const ratio = Math.min(maxImgW / Math.max(1, dims.width), maxImgH / Math.max(1, dims.height));
        const drawW = dims.width * ratio;
        const drawH = dims.height * ratio;
        const drawX = cardX + (cardW - drawW) / 2;
        const drawY = frameY + captionSpace + pad + (maxImgH - drawH) / 2;

        pPhoto.drawImage(item.img, { x: drawX, y: drawY, width: drawW, height: drawH });
        const cap = safeWinAnsi(item.caption || `${participantName} · Registro ${i + slotIdx + 1}`);
        pPhoto.drawText(cap, {
          x: cardX + (cardW - serifItalic.widthOfTextAtSize(cap, 9.5)) / 2,
          y: frameY + 10,
          size: 9.5,
          font: serifItalic,
          color: muted,
        });
      });
    }

    drawFooter(pPhoto, pageIdx);
  }

  pdf.setTitle(safeWinAnsi(`${code} · Viva para Servir`));
  const bytes = await pdf.save();
  const suffix = options?.blank ? '-em-branco' : '';
  return { bytes, filename: `${code}${suffix}.pdf`, code };
}

export async function downloadLetter(
  letter: any,
  person: any,
  sponsor: any,
  format: string,
  options?: { blank?: boolean; bodyOverride?: string; verse?: string; attachments?: VpsPdfPhotoAttachment[] }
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

  // Cartas do VPS: layout editorial roxo acolhedor com logo vazada e fotos anexadas na próxima página
  const { bytes, filename } = await buildVpsLetterPdfBytes(letter, person, sponsor, options);
  download(bytes, filename, 'application/pdf');
}
