const xml=(s:any)=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function readCSV(text:string){const sep=(text.split(/\r?\n/)[0].match(/;/g)||[]).length>(text.split(/\r?\n/)[0].match(/,/g)||[]).length?';':',';let out:string[][]=[],row:string[]=[],cell='',quoted=false;for(let i=0;i<text.length;i++){let c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}else if(c===sep&&!quoted){row.push(cell);cell=''}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(Boolean))out.push(row);row=[];cell=''}else cell+=c}if(quoted)throw Error('Há aspas não fechadas no CSV.');if(cell||row.length){row.push(cell);out.push(row)}const headers=out.shift()?.map(h=>h.replace(/^\ufeff/,'').trim());if(!headers?.length||new Set(headers).size!==headers.length)throw Error('Confira os nomes e a duplicação de colunas.');return out.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]??''])))}
export async function readSpreadsheet(file:File){
 if(file.size>5*1024*1024)throw Error('Use planilha de até 5 MB.');if(/\.csv$/i.test(file.name))return readCSV(await file.text());if(!/\.xlsx$/i.test(file.name))throw Error('Envie arquivo .csv ou .xlsx.');
 const buffer=await file.arrayBuffer(),view=new DataView(buffer),bytes=new Uint8Array(buffer);let eocd=-1;for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--)if(view.getUint32(p,true)===0x06054b50){eocd=p;break}if(eocd<0)throw Error('XLSX inválido.');let offset=view.getUint32(eocd+16,true);const entries=new Map<string,{offset:number,size:number,method:number,expanded:number}>();
 for(let n=0;n<view.getUint16(eocd+10,true);n++){if(offset+46>bytes.length||view.getUint32(offset,true)!==0x02014b50)throw Error('Estrutura XLSX inválida.');const nameLength=view.getUint16(offset+28,true),name=new TextDecoder().decode(bytes.slice(offset+46,offset+46+nameLength));entries.set(name,{offset:view.getUint32(offset+42,true),size:view.getUint32(offset+20,true),expanded:view.getUint32(offset+24,true),method:view.getUint16(offset+10,true)});offset+=46+nameLength+view.getUint16(offset+30,true)+view.getUint16(offset+32,true)}
 async function content(name:string){const entry=entries.get(name);if(!entry)return '';if(entry.expanded>5*1024*1024||entry.size>5*1024*1024)throw Error('A planilha descompactada excede o limite.');const start=entry.offset+30+view.getUint16(entry.offset+26,true)+view.getUint16(entry.offset+28,true);const compressed=bytes.slice(start,start+entry.size);let result:Uint8Array;if(entry.method===0)result=compressed;else if(entry.method===8){const reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();let chunks:Uint8Array[]=[],size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>5*1024*1024){await reader.cancel();throw Error('Planilha descompactada muito grande.')}chunks.push(value)}result=new Uint8Array(size);let p=0;for(const chunk of chunks){result.set(chunk,p);p+=chunk.length}}else throw Error('Compressão não suportada. Salve a planilha como CSV.');return new TextDecoder().decode(result)}
 const parse=(text:string)=>{if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('XML não permitido.');const d=new DOMParser().parseFromString(text,'application/xml');if(d.querySelector('parsererror'))throw Error('Conteúdo XML inválido.');return d};
 const sharedText=await content('xl/sharedStrings.xml'),shared=sharedText?Array.from(parse(sharedText).getElementsByTagName('si')).map(n=>n.textContent||''):[];
 const workbook=await content('xl/workbook.xml'),rels=await content('xl/_rels/workbook.xml.rels');let sheetName='xl/worksheets/sheet1.xml';
 if(workbook&&rels){const sheet=parse(workbook).getElementsByTagName('sheet')[0],relId=sheet?.getAttribute('r:id');const relation=Array.from(parse(rels).getElementsByTagName('Relationship')).find(r=>r.getAttribute('Id')===relId);const target=relation?.getAttribute('Target');if(target)sheetName=target.startsWith('/')?target.slice(1):'xl/'+target.replace(/^\.\//,'')}
 const sheet=parse(await content(sheetName));const rows=Array.from(sheet.getElementsByTagName('row')).slice(0,502).map(row=>{const cells:string[]=[];for(const c of Array.from(row.getElementsByTagName('c'))){const ref=c.getAttribute('r')||'',letters=ref.replace(/\d/g,'');let index=0;for(const l of letters)index=index*26+l.charCodeAt(0)-64;let value=c.getElementsByTagName('v')[0]?.textContent||'';if(c.getAttribute('t')==='s')value=shared[Number(value)]||'';if(c.getAttribute('t')==='inlineStr')value=c.getElementsByTagName('is')[0]?.textContent||'';cells[Math.max(0,index-1)]=value}return cells});
 const headers=rows.shift()?.map(s=>s.trim());if(!headers?.length||new Set(headers).size!==headers.length)throw Error('Confira o cabeçalho da primeira planilha.');return rows.filter(row=>row.some(Boolean)).map(row=>Object.fromEntries(headers.map((h,i)=>{let value=row[i]??'';if(/nascimento|data|prazo|retorno/i.test(h)&&/^\d{5}(\.\d+)?$/.test(value))value=new Date(Date.UTC(1899,11,30)+Number(value)*86400000).toISOString().slice(0,10);return [h,value]})));
}
const crcTable=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
function crc(bytes:Uint8Array){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0}
function zip(files:Record<string,string>){const parts:Uint8Array[]=[],central:Uint8Array[]=[];let offset=0;const enc=new TextEncoder();for(const [name,text]of Object.entries(files)){const n=enc.encode(name),data=enc.encode(text),hash=crc(data),local=new Uint8Array(30+n.length),v=new DataView(local.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,hash,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,n.length,true);local.set(n,30);parts.push(local,data);const c=new Uint8Array(46+n.length),d=new DataView(c.buffer);d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);d.setUint32(16,hash,true);d.setUint32(20,data.length,true);d.setUint32(24,data.length,true);d.setUint16(28,n.length,true);d.setUint32(42,offset,true);c.set(n,46);central.push(c);offset+=local.length+data.length}const size=central.reduce((n,c)=>n+c.length,0),end=new Uint8Array(22),d=new DataView(end.buffer);d.setUint32(0,0x06054b50,true);d.setUint16(8,central.length,true);d.setUint16(10,central.length,true);d.setUint32(12,size,true);d.setUint32(16,offset,true);return new Blob([...parts,...central,end] as BlobPart[],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
export type XlsxOptions={statusTheme?:'default'|'health'|'letters'};
function normExcelText(v:any){return String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()}
function cellStyleIndex(header:string,value:any,rowIndex:number,isSummaryRow:boolean,theme:'default'|'health'|'letters'):number{
 if(rowIndex===0)return 1;
 if(isSummaryRow)return 10;
 const base=rowIndex%2===0?3:2;
 const raw=String(value??'').trim();
 if(!raw)return base;
 const h=normExcelText(header);
 const v=normExcelText(raw);
 if(raw==='P'||v==='presente')return 8;
 if(raw==='F'||v==='falta')return 6;
 const isStatusCol=/situac|status|avaliac|pendenc|presenc|etapa|resultado|assinat|preench/.test(h);
 const isModalityCol=/modalidade|programa/.test(h);
 if(isModalityCol&&(v==='br'||v==='vps'||v.includes('atendimento no lar')||v.includes('atendimento no projeto')))return 9;
 if(isStatusCol){
  if(v.includes('atrasad')||v==='inativo'||v.startsWith('falta')||v.includes('sem assinatura'))return 6;
  if(v.includes('realizado')||v.includes('realizada')||v.includes('enviada')||v.includes('enviado')||v==='completo')return 4;
  if(v.includes('conferida'))return 7;
  if(v.includes('entrega a conferir')||v==='entregue'||v.includes('acompanhamento')||v.includes('pre-matricula')||v.includes('pre-cadastro')||v.includes('informado'))return 5;
  if(v.includes('pendente')||v.includes('pendencia')){
   return theme==='letters'?6:5;
  }
  if(v.includes('agendad'))return 7;
  if(v==='ativo'||v==='assinado'||v==='assinada'||v.includes('concluid')||v.includes('sem pendencia'))return 8;
 }
 return base;
}
const XLSX_STYLES=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="8">
 <font><sz val="10"/><color rgb="FF1F2430"/><name val="Calibri"/></font>
 <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
 <font><b/><sz val="10"/><color rgb="FF1D4ED8"/><name val="Calibri"/></font>
 <font><b/><sz val="10"/><color rgb="FFC2410C"/><name val="Calibri"/></font>
 <font><b/><sz val="10"/><color rgb="FFB91C1C"/><name val="Calibri"/></font>
 <font><b/><sz val="10"/><color rgb="FF854D0E"/><name val="Calibri"/></font>
 <font><b/><sz val="10"/><color rgb="FF15803D"/><name val="Calibri"/></font>
 <font><b/><sz val="10"/><color rgb="FF533481"/><name val="Calibri"/></font>
</fonts>
<fills count="11">
 <fill><patternFill patternType="none"/></fill>
 <fill><patternFill patternType="gray125"/></fill>
 <fill><patternFill patternType="solid"><fgColor rgb="FF6743A2"/><bgColor indexed="64"/></patternFill></fill>
 <fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill>
 <fill><patternFill patternType="solid"><fgColor rgb="FFF8F9FC"/><bgColor indexed="64"/></patternFill></fill>
 <fill><patternFill patternType="solid"><fgColor rgb="FFDBEAFE"/><bgColor indexed="64"/></patternFill></fill>
 <fill><patternFill patternType="solid"><fgColor rgb="FFFFEDD5"/><bgColor indexed="64"/></patternFill></fill>
 <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/><bgColor indexed="64"/></patternFill></fill>
 <fill><patternFill patternType="solid"><fgColor rgb="FFFEF9C3"/><bgColor indexed="64"/></patternFill></fill>
 <fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/><bgColor indexed="64"/></patternFill></fill>
 <fill><patternFill patternType="solid"><fgColor rgb="FFF1ECF8"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="3">
 <border><left/><right/><top/><bottom/><diagonal/></border>
 <border><left style="thin"><color rgb="FFE5E7EB"/></left><right style="thin"><color rgb="FFE5E7EB"/></right><top style="thin"><color rgb="FFE5E7EB"/></top><bottom style="thin"><color rgb="FFE5E7EB"/></bottom><diagonal/></border>
 <border><left style="thin"><color rgb="FFD8CCF0"/></left><right style="thin"><color rgb="FFD8CCF0"/></right><top style="medium"><color rgb="FF6743A2"/></top><bottom style="thin"><color rgb="FFD8CCF0"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="11">
 <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
 <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
 <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
 <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
 <xf numFmtId="0" fontId="2" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
 <xf numFmtId="0" fontId="3" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
 <xf numFmtId="0" fontId="4" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
 <xf numFmtId="0" fontId="5" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
 <xf numFmtId="0" fontId="6" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
 <xf numFmtId="0" fontId="7" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
 <xf numFmtId="0" fontId="7" fillId="10" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
</cellXfs>
</styleSheet>`;
export function xlsx(rows:Record<string,any>[],title?:string,options?:XlsxOptions){
 const headers=Object.keys(rows[0]||{Resultado:'Sem registros'});
 const data=[headers,...rows.map(row=>headers.map(h=>row[h]))];
 const col=(i:number)=>{let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s};
 const cleanTitle=(title||'Relatório VPS').replace(/[:\\/?*\[\]]/g,'').trim().slice(0,31)||'Relatório VPS';
 const inferredTheme:'default'|'health'|'letters'=options?.statusTheme||(/saude|medic/i.test(normExcelText(cleanTitle))?'health':/carta|correspond/i.test(normExcelText(cleanTitle))?'letters':'default');
 const widths=headers.map((h,j)=>{let max=String(h).length+3;for(let i=1;i<Math.min(data.length,300);i++){const len=String(data[i][j]??'').split('\n')[0].length+3;if(len>max)max=len}return Math.max(10,Math.min(44,max))});
 const colsXml='<cols>'+widths.map((w,j)=>`<col min="${j+1}" max="${j+1}" width="${w}" customWidth="1"/>`).join('')+'</cols>';
 const lastRef=`${col(Math.max(0,headers.length-1))}${data.length}`;
 const sheet='<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'+colsXml+'<sheetData>'+data.map((r,i)=>{const firstNorm=normExcelText(r[0]);const isSummary=i>0&&(firstNorm.startsWith('resumo')||firstNorm.startsWith('total'));const ht=i===0?' ht="26" customHeight="1"':' ht="20" customHeight="1"';return `<row r="${i+1}"${ht}>`+r.map((v,j)=>`<c r="${col(j)}${i+1}" s="${cellStyleIndex(headers[j],v,i,isSummary,inferredTheme)}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`).join('')+'</row>'}).join('')+`</sheetData><autoFilter ref="A1:${lastRef}"/></worksheet>`;
 return zip({
  '[Content_Types].xml':'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
  '_rels/.rels':'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  'xl/workbook.xml':`<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(cleanTitle)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels':'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
  'xl/styles.xml':XLSX_STYLES,
  'xl/worksheets/sheet1.xml':sheet
 });
}
export function download(data:string|Blob|Uint8Array,name:string,mime='application/octet-stream'){const blob=data instanceof Blob?data:new Blob([data] as BlobPart[],{type:mime});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000)}
export function documentHTML(title:string,content:string){return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${xml(title)}</title><style>body{font:10.5pt/1.55 Inter,Segoe UI,Arial,sans-serif;color:#1f2430;margin:14mm}header{border-bottom:2.5px solid #6743a2;padding-bottom:10px;margin-bottom:18px;display:flex;justify-content:space-between;align-items:flex-end}header strong{color:#6743a2;font-size:13pt}h1{font-size:15pt;color:#292d3d;margin:0 0 8px}p{margin:0 0 12px;color:#5b6070;font-size:9.5pt}table{border-collapse:collapse;width:100%;font-size:8.5pt}th{background:#6743a2;color:#fff;font-weight:700;padding:7px 6px;text-align:left;border:1px solid #533481}td{border:1px solid #e5e7eb;padding:6px;text-align:left;vertical-align:top}tbody tr:nth-child(even){background:#f8f9fc}.pill{display:inline-block;padding:2px 8px;border-radius:999px;font-weight:700;font-size:8pt}.pill.blue{background:#dbeafe;color:#1d4ed8}.pill.orange{background:#ffedd5;color:#c2410c}.pill.red{background:#fee2e2;color:#b91c1c}.pill.green{background:#dcfce7;color:#15803d}.pill.purple{background:#f1ecf8;color:#6743a2}footer{margin-top:24px;font-size:8.5pt;color:#7b7e8e;border-top:1px solid #ececf2;padding-top:8px}@media print{@page{margin:10mm}button{display:none}}</style></head><body><header><div><strong>VIVA PARA SERVIR</strong><br><span style="font-size:9pt;color:#6b7280">Primeira Igreja Batista em Canapi · Alagoas</span></div><span style="font-size:8.5pt;color:#6b7280">${new Date().toLocaleDateString('pt-BR')}</span></header><h1>${xml(title)}</h1>${content}<footer>Viva para Servir · Documento gerado em ${new Date().toLocaleDateString('pt-BR')}</footer></body></html>`}
export function printDocument(html:string){const w=window.open('','_blank');if(!w)return false;w.document.write(html);w.document.close();setTimeout(()=>{w.focus();w.print()},300);return true}
export const escapeHTML=xml;
