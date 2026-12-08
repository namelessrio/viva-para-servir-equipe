import {runtimeEnv as env} from './runtime-env';
const json=(body:any,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const hash=async(b:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b as BufferSource))).map(x=>x.toString(16).padStart(2,'0')).join('');
const allowedKinds=new Set(['people','classes','users','enrollments','attendance','sponsors','letters','points','reviews','monthlyPlans','attendanceNotes','sponsorEvents','notifications','replacements','noProject']);
// Temporary bounded importer. Requires owner-private Sites service access plus
// an exact manifest digest configured by the owner. Never accepts arbitrary SQL.
export async function migration(req:Request){try{
 const expected=String((env as any).VPS_MIGRATION_MANIFEST_SHA||'');if(!/^[a-f0-9]{64}$/.test(expected))return json({error:'Importação assistida desativada.'},403);
 if(req.method!=='POST'||!env.DB||!env.BUCKET)return json({error:'Operação indisponível.'},405);
 const d=env.DB,bucket=env.BUCKET,url=new URL(req.url),action=url.searchParams.get('action');const bytes=new Uint8Array(await req.arrayBuffer());if(bytes.length>12000000)return json({error:'Parte excede o limite.'},413);
 const key='migration/'+expected+'/';
 if(action==='append'){
  if(await hash(bytes)!==expected)return json({error:'Lote não autorizado.'},403);
  const delta=JSON.parse(new TextDecoder().decode(bytes));
  const previous=await d.prepare("SELECT value FROM vps2_settings WHERE id='migration_complete'").first<any>();
  if(previous?.value!==delta.base)return json({error:'A cópia inicial não corresponde ao lote.'},409);
  const receiptKey='migration_delta:'+expected;
  const receipt=await d.prepare('SELECT value FROM vps2_settings WHERE id=?').bind(receiptKey).first<any>();
  if(receipt)return json({ok:true,verified:JSON.parse(receipt.value)});
  const at=new Date().toISOString(), statements:any[]=[];
  for(const row of delta.entities){
   if(!['points','attendance'].includes(row.kind)||!row.data?.id)throw Error('Tipo não permitido para este lote.');
   if(row.kind==='attendance'){
    const a=row.data;
    const match=await d.prepare("SELECT id FROM vps2_entities WHERE kind='attendance' AND json_extract(data,'$.personId')=? AND json_extract(data,'$.classId')=? AND json_extract(data,'$.day')=? AND coalesce(json_extract(data,'$.slot'),1)=? LIMIT 1").bind(a.personId,a.classId,a.day,a.slot||1).first();
    if(match)return json({error:'Uma chamada já lançada no destino requer conciliação.'},409);
   }
   statements.push(d.prepare('INSERT INTO vps2_entities(id,kind,data,version,archived,updated) VALUES(?,?,?,1,0,?)').bind(row.kind+':'+row.data.id,row.kind,JSON.stringify(row.data),at));
  }
  for(const r of delta.legacy)statements.push(d.prepare('INSERT INTO vps2_legacy(id,kind,data,snapshot) VALUES(?,?,?,?)').bind(r.id,r.kind,typeof r.data==='string'?r.data:JSON.stringify(r.data),expected));
  for(const r of delta.audit)statements.push(d.prepare('INSERT INTO vps2_audit(id,actor,profile,action,resource,record_id,before,after,created) VALUES(?,?,?,?,?,?,?,?,?)').bind('legacy:'+r.id,r.actor||'original',r.actor||'original',r.action,'legacy','original:'+r.id,null,JSON.stringify(r),r.created));
  const counts={attendance:delta.entities.filter((r:any)=>r.kind==='attendance').length,points:delta.entities.filter((r:any)=>r.kind==='points').length,audit:delta.audit.length,sourceExportedAt:delta.at};
  statements.push(d.prepare('INSERT INTO vps2_settings(id,value) VALUES(?,?)').bind(receiptKey,JSON.stringify(counts)));
  await bucket.put(key+'delta.json',bytes);
  await d.batch(statements);
  return json({ok:true,verified:counts});
 }
 if(action==='manifest'){
  if(await hash(bytes)!==expected)return json({error:'Manifesto não autorizado.'},409);const manifest=JSON.parse(new TextDecoder().decode(bytes));if(manifest.sourceProject!=='appgprj_6ab42b87f3a8819192c39079e939fb56'||!manifest.sourceSha256||!Array.isArray(manifest.parts)||manifest.parts.length>1000)throw Error('Manifesto inválido.');
  const current=await d.prepare("SELECT COUNT(*) AS n FROM vps2_entities WHERE kind='people'").first<any>();const previous=await d.prepare("SELECT value FROM vps2_settings WHERE id='migration_manifest'").first<any>();if(current.n>0&&previous?.value!==expected)return json({error:'A base de destino já tem participantes. Nenhum dado foi substituído.'},409);
  await bucket.put(key+'manifest.json',bytes,{httpMetadata:{contentType:'application/json'}});await d.prepare("INSERT INTO vps2_settings(id,value) VALUES('migration_manifest',?) ON CONFLICT(id) DO UPDATE SET value=excluded.value").bind(expected).run();return json({ok:true,parts:manifest.parts.length});
 }
 const object=await bucket.get(key+'manifest.json');if(!object)throw Error('Prepare o manifesto.');const manifest=await object.json<any>();
 if(action==='part'){
  const partId=url.searchParams.get('id'),part=manifest.parts.find((p:any)=>p.id===partId);if(!part||await hash(bytes)!==part.sha256)return json({error:'Parte não corresponde ao manifesto.'},409);
  const exists=await d.prepare('SELECT sha256 FROM vps2_migration_parts WHERE id=?').bind(expected+':'+part.id).first<any>();if(exists){if(exists.sha256!==part.sha256)throw Error('Conflito de parte.');return json({ok:true,alreadyApplied:true,id:part.id})}
  const statements:any[]=[];const at=new Date().toISOString();
  if(part.type==='snapshot'){await bucket.put(key+'source.json',bytes,{httpMetadata:{contentType:'application/json'}})}
  else if(part.type==='blob'){
   if(!['people','letters','health'].includes(part.kind)||!['image/jpeg','image/png','application/pdf'].includes(part.mime))throw Error('Metadados de arquivo inválidos.');const storageKey=key+'files/'+part.sha256;await bucket.put(storageKey,bytes,{httpMetadata:{contentType:part.mime}});statements.push(d.prepare('INSERT OR IGNORE INTO vps2_files(id,kind,record_id,name,mime,size,storage_key,actor,created) VALUES(?,?,?,?,?,?,?,?,?)').bind(part.fileId,part.kind,part.recordId,part.name,part.mime,bytes.length,storageKey,'migration:original',at));
  }else{
   const rows=JSON.parse(new TextDecoder().decode(bytes));if(!Array.isArray(rows)||rows.length>80)throw Error('Lote inválido.');
   if(part.type==='entities')for(const row of rows){if(!allowedKinds.has(row.kind)||!row.data?.id)throw Error('Registro inválido.');const k=row.kind+':'+row.data.id,serialized=JSON.stringify(row.data);if(row.kind==='classes')statements.push(d.prepare('INSERT INTO vps2_entities(id,kind,data,version,archived,updated) VALUES(?,?,?,1,0,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=vps2_entities.version+1,updated=excluded.updated').bind(k,row.kind,serialized,at));else statements.push(d.prepare('INSERT OR IGNORE INTO vps2_entities(id,kind,data,version,archived,updated) VALUES(?,?,?,1,0,?)').bind(k,row.kind,serialized,at))}
   else if(part.type==='legacy')for(const row of rows)statements.push(d.prepare('INSERT OR IGNORE INTO vps2_legacy(id,kind,data,snapshot) VALUES(?,?,?,?)').bind(row.id,row.kind,typeof row.data==='string'?row.data:JSON.stringify(row.data),manifest.sourceSha256));
   else if(part.type==='audit')for(const row of rows)statements.push(d.prepare('INSERT OR IGNORE INTO vps2_audit(id,actor,profile,action,resource,record_id,before,after,created) VALUES(?,?,?,?,?,?,?,?,?)').bind('legacy:'+row.id,row.actor||'original',row.actor||'original',row.action,'legacy','original:'+row.id,null,typeof row.data==='string'?row.data:JSON.stringify(row.data),row.created));
   else throw Error('Tipo de parte inválido.');
  }
  statements.push(d.prepare('INSERT INTO vps2_migration_parts(id,sha256,created) VALUES(?,?,?)').bind(expected+':'+part.id,part.sha256,at));await d.batch(statements);return json({ok:true,id:part.id,rows:part.count||0});
 }
 if(action==='finish'){
  const parts=(await d.prepare('SELECT id FROM vps2_migration_parts WHERE id>=? AND id<?').bind(expected+':',expected+';').all()).results;if(parts.length!==manifest.parts.length)return json({error:'A cópia ainda tem partes pendentes.',applied:parts.length,total:manifest.parts.length},409);
  const expectedCounts:any={people:manifest.counts.participants,classes:manifest.counts.classes,enrollments:manifest.counts.enrollments,attendance:manifest.counts.attendance,users:manifest.counts.users,points:manifest.counts.points,letters:manifest.counts.letters,sponsors:manifest.counts.sponsors};const counts:any={};for(const [kind,n]of Object.entries(expectedCounts)){const row=await d.prepare('SELECT COUNT(*) AS n FROM vps2_entities WHERE kind=?').bind(kind).first<any>();counts[kind]=row.n;if(row.n!==n)return json({error:'Contagem divergente: '+kind,expected:n,actual:row.n},409)}
  const fileCount=await d.prepare('SELECT COUNT(*) AS n FROM vps2_files').first<any>();if(fileCount.n!==manifest.counts.photos+manifest.counts.letterFiles)return json({error:'Contagem de anexos divergente.'},409);
  const at=new Date().toISOString();await d.batch([d.prepare("INSERT INTO vps2_settings(id,value) VALUES('migration_complete',?),('initialized',?),('migration_report',?) ON CONFLICT(id) DO UPDATE SET value=excluded.value").bind(expected,at,JSON.stringify({...manifest.counts,sourceSha256:manifest.sourceSha256,completedAt:at})),d.prepare("DELETE FROM vps2_settings WHERE id='demo'"),d.prepare('INSERT INTO vps2_audit(id,actor,profile,action,resource,record_id,before,after,created) VALUES(?,?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),'migration:original','system','Cópia do aplicativo original concluída','migration',expected,null,JSON.stringify(counts),at)]);return json({ok:true,counts,files:fileCount.n,originalUnchanged:true});
 }
 return json({error:'Ação não encontrada.'},404);
 }catch(e:any){return json({error:e.message||'Importação interrompida.'},400)}}
