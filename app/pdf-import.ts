// Browser-side text PDF parser for Letters (Cartas) and Gifts (Presentes / Presente de Natal).

function toIsoDate(raw: string): string {
  const m1 = /(\d{2})[/.-](\d{2})[/.-](\d{4})/.exec(raw);
  if (m1) return `${m1[3]}-${m1[2]}-${m1[1]}`;
  const m2 = /(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (m2) return `${m2[1]}-${m2[2]}-${m2[3]}`;
  return '';
}

function norm(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export async function readLettersOrGiftsPDF(
  file: File,
  kind: 'letters' | 'gifts',
  options?: { christmas?: boolean; year?: string }
): Promise<Record<string, string>[]> {
  if (file.size > 10 * 1024 * 1024) throw Error('Use um PDF de até 10 MB.');
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const year = options?.year || String(new Date().getFullYear());

  try {
    const pdf = await task.promise;
    if (pdf.numPages > 50) throw Error('Use PDF de até 50 páginas.');

    const allLines: string[] = [];
    for (let page = 1; page <= pdf.numPages; page++) {
      const text = await (await pdf.getPage(page)).getTextContent();
      const lines = new Map<number, any[]>();
      for (const item of text.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const y = Math.round(item.transform[5] / 4) * 4;
        lines.set(y, [...(lines.get(y) || []), item]);
      }
      for (const [, items] of [...lines].sort(([a], [b]) => b - a)) {
        items.sort((a, b) => a.transform[4] - b.transform[4]);
        const line = items.map((a) => a.str.trim()).filter(Boolean).join(' ');
        if (line) allLines.push(line);
      }
    }

    const fullTextNorm = norm(allLines.join(' '));
    const isChristmasDoc = Boolean(options?.christmas || /natal|christmas|xmas/.test(fullTextNorm));

    const rows: Record<string, string>[] = [];
    const seen = new Set<string>();

    for (let i = 0; i < allLines.length; i++) {
      const line = allLines[i];
      const codeMatches = [...line.matchAll(/\b((?:BR|VPS)\s*0665\s*\d{4,6})\b/gi)];
      if (!codeMatches.length) continue;

      for (const cm of codeMatches) {
        const participantCode = cm[1].replace(/\s+/g, '').toUpperCase();
        const context = [line, allLines[i + 1] && !/\b(?:BR|VPS)\s*0665\s*\d{4,6}\b/i.test(allLines[i + 1]) ? allLines[i + 1] : '']
          .filter(Boolean)
          .join(' ');
        const contextNorm = norm(context);
        const dateMatch = /\b(\d{2}[/.-]\d{2}[/.-]\d{4}|\d{4}-\d{2}-\d{2})\b/.exec(context);
        const due = dateMatch ? toIsoDate(dateMatch[1]) : '';

        if (kind === 'gifts') {
          const explicitGiftCode =
            /\b((?:NATAL|GIFT|PRES|B2S|CG|FG|BG)[-_]?[A-Z0-9-]{3,20})\b/i.exec(context)?.[1]?.toUpperCase() || '';
          const giftCode = explicitGiftCode || (isChristmasDoc ? `NATAL-${year}-${participantCode}` : `PRES-${year}-${participantCode}`);
          const dedupKey = `${participantCode}:${giftCode}`;
          if (seen.has(dedupKey)) continue;
          seen.add(dedupKey);

          const status = /\bentregue\b/.test(contextNorm) ? 'entregue' : 'pendente';
          const description = isChristmasDoc
            ? `Presente de Natal ${year}`
            : /anivers[aá]rio|birthday/.test(contextNorm)
              ? 'Presente de Aniversário'
              : /fam[ií]lia|family/.test(contextNorm)
                ? 'Presente de Família'
                : 'Presente de Padrinho';

          rows.push({
            codigo: participantCode,
            codigo_presente: giftCode,
            descricao: description,
            categoria: isChristmasDoc ? 'natal' : 'padrinho',
            situacao: status,
            pendencias: '',
            prazo: due,
          });
        } else {
          const explicitLetterCode =
            /\b((?:CARTA|SL|RL|CL|B2S|S2B|L)[-_]?[A-Z0-9-]{4,22})\b/i.exec(context)?.[1]?.toUpperCase() || '';
          const letterCode = explicitLetterCode || `CARTA-${participantCode}-${due || i + 1}`;
          const dedupKey = `${participantCode}:${letterCode}`;
          if (seen.has(dedupKey)) continue;
          seen.add(dedupKey);

          const program = participantCode.startsWith('VPS') ? 'VPS' : 'BR';
          const type = /agradec|thank|presente|gift/.test(contextNorm)
            ? 'Agradecimento'
            : /primeiro|boas.?vindas|welcome|novo/.test(contextNorm)
              ? 'Primeiro contato'
              : 'Relacionamento';
          const status = /\b(finalizada|enviado|produzida|revisada)\b/.exec(contextNorm)?.[1] || 'pendente';

          rows.push({
            codigo: participantCode,
            codigo_carta: letterCode,
            programa: program,
            tipo: type,
            situacao: status,
            prazo: due,
          });
        }
      }
    }

    if (!rows.length) {
      throw Error(
        `Não encontrei códigos de participantes (BR0665... ou VPS0665...) selecionáveis neste PDF de ${
          kind === 'gifts' ? 'presentes' : 'cartas'
        }. Se o PDF for uma foto escaneada, use um PDF com texto ou exporte em Excel/CSV.`
      );
    }
    if (rows.length > 500) throw Error('Use até 500 registros por importação.');
    return rows;
  } finally {
    await task.destroy();
  }
}
