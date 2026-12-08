// Text PDFs are read in the browser; medical files never go to a third-party service.
export async function readHealthPDF(file:File){
 if(file.size>5*1024*1024)throw Error('Use um PDF de até 5 MB.');
 const pdfjs=await import('pdfjs-dist');pdfjs.GlobalWorkerOptions.workerSrc='/pdf.worker.min.mjs';
 const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())});
 try{
  const pdf=await task.promise;if(pdf.numPages>30)throw Error('Use PDF de até 30 páginas.');
  const rows:Record<string,string>[]=[];
  const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const known=new Set(['codigo','id','data','profissional','tipo','necessidade','encaminhamento','observacoes','situacao','retorno']);
  for(let page=1;page<=pdf.numPages;page++){
   const text=await (await pdf.getPage(page)).getTextContent();
   const lines=new Map<number,any[]>();
   for(const item of text.items){if(!('str'in item)||!item.str.trim())continue;const y=Math.round(item.transform[5]/3)*3;lines.set(y,[...(lines.get(y)||[]),item])}
   let columns:{name:string;x:number}[]=[];let previous:Record<string,string>|null=null;
   for(const [,items]of [...lines].sort(([a],[b])=>b-a)){
    items.sort((a,b)=>a.transform[4]-b.transform[4]);
    const header=items.map(a=>({name:normalize(a.str),x:a.transform[4]})).filter(a=>known.has(a.name));
    if(header.some(a=>a.name==='codigo')&&header.length>=3){columns=header;previous=null;continue}
    // PDFs exported as semicolon-separated text can use the spreadsheet model directly.
    if(!columns.length)continue;
    const record:Record<string,string>={};
    for(const item of items){let col=columns[0];for(const c of columns)if(item.transform[4]>=c.x-4)col=c;record[col.name]=[record[col.name],item.str].filter(Boolean).join(' ')}
    if(/^(BR0665|VPS0665)\d+$/.test((record.codigo||'').replace(/\s/g,''))){record.codigo=record.codigo.replace(/\s/g,'');rows.push(record);previous=record}
    else if(previous&&!record.codigo){for(const [k,v]of Object.entries(record))previous[k]=[previous[k],v].filter(Boolean).join(' ')}
    else if(record.codigo&&/\d/.test(record.codigo))throw Error('Não foi possível identificar o código de uma linha do PDF. Exporte como Excel para conferir com segurança.');
   }
  }
  if(!rows.length)throw Error('Não encontrei uma tabela de saúde com texto selecionável e cabeçalhos código, data e profissional. Use o modelo Excel/CSV; PDFs digitalizados precisam ser convertidos primeiro.');
  if(rows.length>500)throw Error('Use até 500 registros por importação.');return rows;
 }finally{await task.destroy()}
}
