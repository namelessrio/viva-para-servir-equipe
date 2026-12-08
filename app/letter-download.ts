import { download, documentHTML, escapeHTML } from './spreadsheets';

export async function downloadLetter(letter: any, person: any, sponsor: any, format: string) {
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

  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const image = await pdf.embedPng(logo);
  const safe = (text: any) => String(text ?? '').replace(/[^\u0020-\u007e\u00a0-\u00ff\n]/g, ' ');

  // Cartas do BR mantêm exatamente o layout original já pronto
  if (letter.program !== 'VPS') {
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

  // Cartas do sistema VPS (adolescentes): layout editorial moderno
  const W = 595.28;
  const H = 841.89;
  const M = 46;
  const purple = rgb(0.33, 0.18, 0.58);
  const lilac = rgb(0.56, 0.42, 0.82);
  const softBg = rgb(0.965, 0.95, 0.99);
  const border = rgb(0.84, 0.78, 0.93);
  const ink = rgb(0.16, 0.13, 0.22);
  const muted = rgb(0.42, 0.37, 0.5);

  const drawFooter = (p: any, pageNum: number) => {
    p.drawLine({ start: { x: M, y: 48 }, end: { x: W - M, y: 48 }, thickness: 0.75, color: border });
    p.drawText(
      safe(`Viva para Servir · Programa VPS · ${code} · Página ${pageNum}`),
      { x: M, y: 33, size: 8.5, font, color: muted }
    );
    p.drawText(safe('Primeira Igreja Batista em Canapi · Alagoas'), {
      x: W - M - font.widthOfTextAtSize('Primeira Igreja Batista em Canapi · Alagoas', 8.5),
      y: 33,
      size: 8.5,
      font,
      color: muted,
    });
  };

  let pageNum = 1;
  let page = pdf.addPage([W, H]);

  // Top header band
  page.drawRectangle({ x: 0, y: H - 104, width: W, height: 104, color: purple });
  page.drawRectangle({ x: 0, y: H - 109, width: W, height: 5, color: lilac });
  page.drawImage(image, { x: M, y: H - 86, width: 64, height: 64 });
  page.drawText('VIVA PARA SERVIR · PROGRAMA VPS', {
    x: M + 80,
    y: H - 44,
    size: 9.5,
    font: bold,
    color: rgb(0.87, 0.82, 0.97),
  });
  page.drawText('Correspondência de Apadrinhamento', {
    x: M + 80,
    y: H - 64,
    size: 17,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText(safe(`Carta ${code} · ${letter.type || 'Relacionamento'}`), {
    x: M + 80,
    y: H - 82,
    size: 10,
    font,
    color: rgb(0.92, 0.88, 0.99),
  });

  // Structured metadata card
  const cardTop = H - 130;
  const cardHeight = 96;
  page.drawRectangle({
    x: M,
    y: cardTop - cardHeight,
    width: W - M * 2,
    height: cardHeight,
    color: softBg,
    borderColor: border,
    borderWidth: 1,
  });

  const leftColX = M + 16;
  const rightColX = M + 275;
  const rows = [
    ['Jovem / Participante', person.name || 'Não informado', 'Código VPS', person.codeVps || person.codeBr || 'Não informado'],
    ['Padrinho / Madrinha', sponsor?.name || 'Não informado', 'Código do Padrinho', sponsor?.code || sponsor?.sponsorCode || sponsor?.id || 'Não informado'],
    ['Tipo de Carta', letter.type || 'Relacionamento', 'Prazo / Data', letter.due ? String(letter.due).split('-').reverse().join('/') : new Date().toLocaleDateString('pt-BR')],
  ];

  let ry = cardTop - 22;
  for (const [l1, v1, l2, v2] of rows) {
    page.drawText(safe(l1.toUpperCase()), { x: leftColX, y: ry, size: 7.5, font: bold, color: lilac });
    page.drawText(safe(v1).slice(0, 38), { x: leftColX, y: ry - 11, size: 10, font: bold, color: ink });
    page.drawText(safe(l2.toUpperCase()), { x: rightColX, y: ry, size: 7.5, font: bold, color: lilac });
    page.drawText(safe(v2).slice(0, 34), { x: rightColX, y: ry - 11, size: 10, font, color: ink });
    ry -= 28;
  }

  let y = cardTop - cardHeight - 28;
  page.drawText('MENSAGEM', { x: M, y, size: 9, font: bold, color: purple });
  page.drawLine({ start: { x: M, y: y - 6 }, end: { x: W - M, y: y - 6 }, thickness: 1, color: border });
  y -= 26;

  drawFooter(page, pageNum);

  const maxLineWidth = W - M * 2;
  const bodySize = 11.5;
  const lineStep = 18;

  const drawBodyLine = (text: string) => {
    if (y < 70) {
      pageNum += 1;
      page = pdf.addPage([W, H]);
      page.drawRectangle({ x: 0, y: H - 46, width: W, height: 46, color: purple });
      page.drawText(safe(`Viva para Servir · VPS · ${code} · ${person.name}`), {
        x: M,
        y: H - 28,
        size: 10,
        font: bold,
        color: rgb(1, 1, 1),
      });
      drawFooter(page, pageNum);
      y = H - 76;
    }
    page.drawText(safe(text), { x: M, y, size: bodySize, font, color: ink });
    y -= lineStep;
  };

  for (const paragraph of safe(letter.body || '').split('\n')) {
    if (!paragraph.trim()) {
      y -= 8;
      continue;
    }
    let current = '';
    for (const word of paragraph.split(/\s+/)) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, bodySize) > maxLineWidth && current) {
        drawBodyLine(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) drawBodyLine(current);
    y -= 6;
  }

  pdf.setTitle(code + ' · VPS · Viva para Servir');
  download(await pdf.save(), code + '.pdf', 'application/pdf');
}
