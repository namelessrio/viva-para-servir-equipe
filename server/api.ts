import {contactRows} from './contacts';
import {monthlyAttendance,monthMeetings,cancelledDay} from './monthly-attendance';
import {compensatedAttendance} from './attendance-compensation';
import {validCPF,completeProfile,letterCode} from './volunteer-profile';
import {checkWorkshopChange} from './workshop-changes';
import {appendPoint,pointCount} from './points';
import {scheduledClasses,scheduleSource,scheduleNotes,sessions,staff} from './schedule';
import {formatTeachersDisplay} from './schedule-view';
import {runtimeEnv as env} from './runtime-env';
import {readSessionFromRequest,hashPassword} from './auth';
import {can,canAssignClassTeachers,isDirector,ownPerson,personView,formatKimono,projectState,profiles,validDay,canTransition,letterStage,validateReplacement,csvCell,monday,age,type Actor} from './policy';
import {demonstration} from './demo';
import {BR_DEFAULTS,applySharedFamilyData,availableBrGapCodes,brAddressLine,brToExcelRow,computeBrDerived,determineBrPrograms,evaluateBrCompleteness,findMatchingFamilyRecords,isBiaStaffName,nextBrCode,nextVpsCode,normalizeBrCodeInput,normalizeBrStaffName,normalizeSex} from './br-registrations';
import {healthStageLabel,isHealthCompletedStatus,nextVpsLetterCode,normalizeHealthStatus,normalizeVpsLetterType,planVpsLetterRenumbering,replaceLetterCodeText,resolveHealthStage} from './vps-letters';
import {buildVpsLetterEmail,emailProviderStatusAsync,sendExternalEmail} from './vps-email';
import {canUseMailbox} from './mailbox';
const db=()=>env.DB!;
const stamp=()=>new Date().toISOString();
async function globalRevision(){const r=await db().prepare("SELECT COALESCE((SELECT MAX(rowid) FROM vps2_audit),0) || ':' || CASE WHEN EXISTS(SELECT 1 FROM vps2_settings WHERE id='migration_complete') THEN 'copied' WHEN EXISTS(SELECT 1 FROM vps2_settings WHERE id='migration_manifest') THEN 'copying' ELSE 'none' END AS value").first<any>();return String(r?.value||'0:none')} 
export const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
const str=(v:any,max=500)=>String(v??'').trim().slice(0,max);
const id=()=>crypto.randomUUID();
const isAnaActor=(u:Actor)=>u.id==='anna'||String(u.username||'').toLowerCase()==='ana';
const isRamonActor=(u:Actor)=>u.id==='ramon'||String(u.username||'').toLowerCase()==='ramon';
const isBiaActor=(u:Actor)=>u.id==='bia'||String(u.username||'').toLowerCase()==='bia'||isBiaStaffName(u.name);
const brDefaultStaffName=(u:Actor)=>isBiaActor(u)?'Daniel Tenório':normalizeBrStaffName(u.name,'Daniel Tenório');
const stripEntityMeta=(rec:any)=>{if(!rec||typeof rec!=='object')return null;const copy={...rec};delete copy.version;delete copy.archived;delete copy.derived;return copy};
const DIFF_LABELS:Record<string,string>={name:'Nome',codeBr:'Código BR',codeVps:'Código VPS',birth:'Nascimento',sex:'Sexo',status:'Situação',phone:'Telefone',mother:'Mãe',motherPhone:'Tel. mãe',father:'Pai',fatherPhone:'Tel. pai',guardian:'Responsável',guardianName:'Responsável',guardianPhone:'Tel. responsável',guardianCpf:'CPF responsável',street:'Endereço',address:'Endereço',weight:'Peso',height:'Altura',schoolName:'Escola',grade:'Série',schoolShift:'Turno',education:'Escolaridade',kimono:'Kimono',body:'Texto',type:'Tipo',due:'Prazo',letterCode:'Código da carta',notes:'Observações',ppiAnswers:'Respostas PPI',household:'Moradores',governmentBenefitAmount:'Benefício',householdNetIncome:'Renda'};
function summarizePostChange(kind:string,before:any,after:any):string{
 if(!before){
  if(kind==='people')return `Novo participante cadastrado: ${after?.name||'Sem nome'}${after?.codeVps||after?.codeBr?` (${after.codeVps||after.codeBr})`:''}.`;
  if(kind==='brRegistrations')return `Nova inscrição BR criada: ${after?.name||'Sem nome'}${after?.codeBr?` (${after.codeBr})`:' (sem código BR)'}.`;
  if(kind==='letters')return `Nova carta registrada: ${after?.letterCode||after?.id} (${after?.type||''}).`;
  return 'Novo registro criado.';
 }
 const skip=new Set(['version','archived','updatedAt','updatedBy','lastProfileUpdatedAt','lastProfileUpdatedBy','derived','createdAt']);
 const parts:string[]=[];
 const keys=[...new Set([...Object.keys(before||{}),...Object.keys(after||{})])];
 for(const k of keys){
  if(skip.has(k))continue;
  const bv=before?.[k],av=after?.[k];
  if(JSON.stringify(bv??'')===JSON.stringify(av??''))continue;
  const lbl=DIFF_LABELS[k]||k;
  if(typeof bv==='object'||typeof av==='object'){parts.push(`${lbl} atualizado`);continue;}
  const bs=String(bv??'').trim()||'vazio',as=String(av??'').trim()||'vazio';
  parts.push(`${lbl}: ${bs.slice(0,40)} → ${as.slice(0,40)}`);
  if(parts.length>=6)break;
 }
 return parts.length?parts.join(' · '):'Registro atualizado.';
}
async function recordPostChangeReview(u:Actor,opts:{kind:string;recordId:string;label:string;summary:string;beforeData:any;afterData:any;isCreate:boolean;fileId?:string;storageKey?:string}){
 const reqRec=await write(u,'requests',{
  id:id(),
  operation:'postChangeReview',
  kind:opts.kind,
  recordId:opts.recordId,
  label:opts.label,
  reason:opts.summary,
  isCreate:!!opts.isCreate,
  beforeData:stripEntityMeta(opts.beforeData),
  afterData:stripEntityMeta(opts.afterData),
  fileId:opts.fileId||'',
  storageKey:opts.storageKey||'',
  requestedBy:u.id,
  requestedName:u.name||'Ana Marcelly',
  requestedAt:stamp(),
  status:'pendente',
 },null,'registrar alteração para conferência da direção');
 await write(u,'notifications',{id:id(),profile:'daniel',text:`Conferir alteração de ${u.name||'Ana Marcelly'}: ${opts.label}`,created:stamp(),read:false,requestId:reqRec.id},null,'notificar direção sobre alteração');
 return reqRec;
}
async function applyPostChangeDecision(u:Actor,r:any,decision:'aprovada'|'rejeitada',note=''){
 const at=stamp();
 if(decision==='rejeitada'){
  if(r.fileId){
   await db().prepare('DELETE FROM vps2_files WHERE id=?').bind(r.fileId).run();
   if(r.storageKey&&env.BUCKET&&typeof env.BUCKET.delete==='function'){try{await env.BUCKET.delete(r.storageKey)}catch{}}
   if(r.kind==='people'&&r.beforeData){
    const cur=await get('people',r.recordId);
    if(cur){
     const restored:any={...cur,hasPhoto:!!r.beforeData.hasPhoto,photoUpdatedAt:r.beforeData.photoUpdatedAt||''};
     delete restored.version;delete restored.archived;
     await db().batch([
      db().prepare("UPDATE vps2_entities SET data=?,version=version+1,updated=? WHERE id=? AND kind='people'").bind(JSON.stringify(restored),at,'people:'+r.recordId),
      auditStatement(u,'reverter foto rejeitada na conferência','people',r.recordId,cur,restored,false),
     ]);
    }
   }else{
    await auditStatement(u,'reverter anexo rejeitado na conferência',r.kind,r.recordId,{fileId:r.fileId},{reverted:true},false).run();
   }
  }else if(r.isCreate){
   const cur=await get(r.kind,r.recordId);
   if(cur&&!cur.archived){
    const archivedRec:any={...cur,revertedBy:u.id,revertedAt:at,archiveReason:note||'Criação revertida na conferência pela direção'};
    delete archivedRec.version;delete archivedRec.archived;
    await db().batch([
     db().prepare('UPDATE vps2_entities SET data=?,version=version+1,archived=1,updated=? WHERE id=? AND kind=?').bind(JSON.stringify(archivedRec),at,r.kind+':'+r.recordId,r.kind),
     auditStatement(u,'reverter criação rejeitada na conferência',r.kind,r.recordId,cur,archivedRec,false),
    ]);
   }
  }else if(r.beforeData){
   const cur=await get(r.kind,r.recordId);
   const restored:any={...r.beforeData,id:r.recordId};
   delete restored.version;delete restored.archived;delete restored.derived;
   await db().batch([
    db().prepare('UPDATE vps2_entities SET data=?,version=version+1,archived=0,updated=? WHERE id=? AND kind=?').bind(JSON.stringify(restored),at,r.kind+':'+r.recordId,r.kind),
    auditStatement(u,'reverter alteração rejeitada na conferência',r.kind,r.recordId,cur,restored,false),
   ]);
  }
 }
 await write(u,'requests',{...r,status:decision,decisionNote:str(note,2000),decidedBy:u.id,decidedAt:at},r,decision==='aprovada'?'aprovar alteração na conferência':'rejeitar e reverter alteração na conferência');
}
const fail=(message:string,status=400):never=>{throw Object.assign(Error(message),{status})};
const json=(body:any,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const kinds=['people','classes','attendance','letters','gifts','health','sponsors','requests','replacements','notifications','users','enrollments','points','reviews','rosterChecks','profileUpdates','brRegistrations','monthlyPlans','attendanceNotes','sponsorEvents','noProject','staff'];
export async function rows(kind:string,archived=false){const r=await db().prepare('SELECT data,version,archived FROM vps2_entities WHERE kind=?'+(archived?'':' AND archived=0')).bind(kind).all();return r.results.map((r:any)=>{const data=JSON.parse(r.data);data.version=r.version;data.archived=!!r.archived;return data})}
async function entityRowsByPersonIds(kind:string,personIds:string[]){
 const ids=[...new Set(personIds.filter(Boolean))];
 if(!ids.length)return [];
 const out:any[]=[];
 for(let i=0;i<ids.length;i+=80){
  const chunk=ids.slice(i,i+80);
  const marks=chunk.map(()=>'?').join(',');
  const r=await db().prepare(`SELECT data,version,archived FROM vps2_entities WHERE kind=? AND archived=0 AND json_extract(data,'$.personId') IN (${marks})`).bind(kind,...chunk).all();
  for(const row of r.results as any[]){const data=JSON.parse(row.data);data.version=row.version;data.archived=!!row.archived;out.push(data);}
 }
 return out;
}
async function attendanceByClassDay(classId:string,day:string){
 const r=await db().prepare("SELECT data,version,archived FROM vps2_entities WHERE kind='attendance' AND archived=0 AND json_extract(data,'$.classId')=? AND json_extract(data,'$.day')=?").bind(classId,day).all();
 return r.results.map((row:any)=>{const data=JSON.parse(row.data);data.version=row.version;data.archived=!!row.archived;return data;});
}
async function get(kind:string,recordId:string){const r:any=await db().prepare('SELECT data,version,archived FROM vps2_entities WHERE id=? AND kind=?').bind(kind+':'+recordId,kind).first();return r?{...JSON.parse(r.data),version:r.version,archived:!!r.archived}:null}
export async function actor(req:Request):Promise<Actor>{
 const session=readSessionFromRequest(req);
 const identity=session?.userId||req.headers.get('oai-authenticated-user-id');
 const email=(session?.email||req.headers.get('oai-authenticated-user-email')||'').toLowerCase();
 if(!identity)fail('Entre com seu usuário e senha para acessar o VPS 2.0.',401);
 const ownerEmail=String((env as any).VPS_OWNER_EMAIL??'').toLowerCase();
 const owner=!!session?.owner||(!!ownerEmail&&email===ownerEmail);
 if(owner){const selected=req.headers.get('x-vps-profile')||session?.userId||'daniel';let stored=await get('users',selected);const migrated=await db().prepare("SELECT value FROM vps2_settings WHERE id='migration_complete'").first();const profile=stored??(!migrated?profiles.find(p=>p.id===selected):null);if(!profile||stored?.active===false)fail('Perfil indisponível.',403);return {...profile,identity:identity!,owner:true} as Actor}
 const u=(await rows('users')).find((u:any)=>(u.id===identity||(email&&u.email?.toLowerCase()===email))&&u.active);if(!u)fail('Seu acesso ainda não foi autorizado pela direção.',403);return {...u,identity:identity!,owner:false};
}
function auditStatement(u:Actor,action:string,kind:string,recordId:string,before:any,after:any,conditional=false){return db().prepare('INSERT INTO vps2_audit(id,actor,profile,action,resource,record_id,before,after,created) '+(conditional?'SELECT ?,?,?,?,?,?,?,?,? WHERE changes()>0':'VALUES(?,?,?,?,?,?,?,?,?)')).bind(id(),u.identity,u.id,action,kind,recordId,before?JSON.stringify(before):null,after?JSON.stringify(after):null,stamp())}
async function write(u:Actor,kind:string,value:any,previous:any,action='salvar',archived=false){
 const data={...value,id:value.id||id()};delete data.version;delete data.archived;const at=stamp();let change:any;
 if(previous){if(Number(value.version)!==previous.version)fail('O registro foi atualizado em outra tela. Recarregue antes de salvar.',409);change=db().prepare('UPDATE vps2_entities SET data=?,version=version+1,archived=?,updated=? WHERE id=? AND version=?').bind(JSON.stringify(data),archived?1:0,at,kind+':'+data.id,previous.version)}
 else change=db().prepare('INSERT INTO vps2_entities(id,kind,data,version,archived,updated) VALUES(?,?,?,1,?,?)').bind(kind+':'+data.id,kind,JSON.stringify(data),archived?1:0,at);
 const r=await db().batch([change,auditStatement(u,action,kind,data.id,previous,data,true)]);if(!r[0].meta.changes)fail('Conflito de versão. Recarregue o registro.',409);return {...data,version:(previous?.version??0)+1};
}
async function accessible(u:Actor,kind:string,record:any,forWrite=false){if(!record||record.archived)fail('Registro não encontrado.',404);if(!can(u,'view',kind))fail('Este perfil não tem acesso ao módulo.',403);if(kind==='people'&&forWrite&&!ownPerson(u,record))fail('Participante fora das suas turmas.',403);if(['attendance','letters'].includes(kind)){const p=await get('people',record.personId);if(!p||!ownPerson(u,p)||u.role==='professor'&&kind==='attendance'&&!u.groups.includes(record.classId))fail('Registro fora do seu acesso.',403)}}
function required(v:any,name:string,max=500){const s=str(v,max);if(!s)fail('Informe '+name+'.');return s}
async function validate(u:Actor,kind:string,value:any,previous:any){
 const b={...previous,...value,id:previous?.id||value.id||id()};if(!can(u,'save',kind))fail('Você não pode alterar este módulo.',403);
 if(kind==='people'){
  if(u.role==='professor'){
   if(!previous)fail('A criação de novos cadastros cabe à equipe da secretaria.',403);
   const allowedPatch={name:value.name??previous.name,guardian:value.guardian??previous.guardian,mother:value.mother??previous.mother,father:value.father??previous.father,phone:value.phone??previous.phone,motherPhone:value.motherPhone??previous.motherPhone,fatherPhone:value.fatherPhone??previous.fatherPhone,birth:value.birth??previous.birth,sex:value.sex??previous.sex,weight:value.weight??previous.weight,height:value.height??previous.height,schoolName:value.schoolName??previous.schoolName,grade:value.grade??previous.grade,schoolShift:value.schoolShift??previous.schoolShift,education:value.education??previous.education,kimono:value.kimono??previous.kimono};
   Object.assign(b,{...previous,...allowedPatch,id:previous.id,version:value.version??previous.version});
  }
  b.name=required(b.name,'o nome',150);b.codeBr=str(b.codeBr,30);b.codeVps=str(b.codeVps,30);
  if(previous?.codeLocked&&previous?.codeBr&&b.codeBr!==previous.codeBr)fail('O código BR já foi ativado e não pode mais ser alterado.');
  if(b.codeBr&&!/^BR0665\d+$/.test(b.codeBr)||b.codeVps&&!/^VPS0665\d+$/.test(b.codeVps))fail('Use códigos BR0665 ou VPS0665 com números, sem espaços.');
  if(!b.codeBr&&!b.codeVps&&!previous?.imported)fail('Informe ao menos um código BR ou VPS.');
  const others=(await rows('people',true)).filter(p=>p.id!==b.id);if(others.some(p=>b.codeBr&&p.codeBr===b.codeBr||b.codeVps&&p.codeVps===b.codeVps))fail('O código já pertence a outro cadastro. Não é permitido duplicar participantes.');
  if(b.birth&&(!validDay(b.birth)||b.birth>today()))fail('Data de nascimento inválida.');
  if(!['masculino','feminino','não informado'].includes(b.sex))fail('Informe o sexo.');
  b.programs=Array.isArray(b.programs)?[...new Set(b.programs.filter((p:string)=>['VPS','BR','Sobrevivência'].includes(p)))]:[];if(!b.programs.length)fail('Escolha ao menos um programa.');if(b.programs.includes('Sobrevivência')&&!b.programs.includes('BR'))b.programs.push('BR');
  const classes=await rows('classes');b.classIds=Array.isArray(b.classIds)?[...new Set(b.classIds)]:[];if(b.classIds.some((c:string)=>!classes.some(g=>g.id===c)))fail('Turma não encontrada.');
  for(const key of ['guardian','mother','father','phone','motherPhone','fatherPhone','email','address','cpf','guardianCpf','sus','weight','height','schoolName','grade','schoolShift','education','kimono','sponsorship','sportsConsent','notes'])b[key]=str(b[key],key==='notes'?3000:500);
  if(value.signed!==undefined)b.signed=value.signed===true||value.signed==='true'||value.signed==='Sim';
  b.lastProfileUpdatedAt=stamp();b.lastProfileUpdatedBy=u.id;
  b.status=['ativo','inativo','em acompanhamento','pré-matrícula'].includes(b.status)?b.status:'ativo';b.sponsorshipConsent=['autorizado','pendente','não autorizado'].includes(b.sponsorshipConsent)?b.sponsorshipConsent:'pendente';
 }
 if(kind==='classes'){
  b.name=required(b.name,'o nome da turma',150);if(!['regular','oficina','lar','regular_jiu'].includes(b.type))fail('Tipo de turma inválido.');
  if(!['VPS','BR','Sobrevivência'].includes(b.program))fail('Programa inválido.');
  if(Array.isArray(b.teacherIds)&&b.teacherIds.length>0){
   const allUsers=(await rows('users')).filter((x:any)=>x.active!==false);
   const wanted=[...new Set<string>(b.teacherIds.map((x:any)=>str(x,100)).filter(Boolean))];
   const picked=wanted.map(tid=>allUsers.find((x:any)=>x.id===tid||String(x.username||'').toLowerCase()===tid.toLowerCase())).filter(Boolean) as any[];
   if(picked.length){
    b.teacherIds=picked.map((x:any)=>x.id);
    b.teacherLogins=picked.map((x:any)=>x.username||x.id);
    b.teacherId=picked[0].id;
    b.teacher=formatTeachersDisplay(picked.map((x:any)=>x.name||x.username||x.id));
   }
  }
  b.teacher=required(b.teacher,'o professor',100);b.teacherId=required(b.teacherId,'o perfil do professor',100);b.capacity=Number(b.capacity||0);if(!Number.isInteger(b.capacity)||b.capacity<0||b.capacity>500)fail('Capacidade deve ser de 0 a 500.');b.schedule=required(b.schedule,'o horário',1500);b.location=str(b.location,300);b.notes=str(b.notes,3000);for(const key of ['minAge','maxAge'])if(b[key]!==''&&b[key]!=null){b[key]=Number(b[key]);if(!Number.isInteger(b[key])||b[key]<0||b[key]>120)fail('Faixa etária inválida.')}if(b.minAge!=null&&b.maxAge!=null&&b.minAge!==''&&b.maxAge!==''&&b.minAge>b.maxAge)fail('Confira a faixa etária.');if(b.sessions!=null){if(!Array.isArray(b.sessions)||b.sessions.length>14)fail('Use até 14 encontros semanais.');b.sessions=b.sessions.map((entry:any)=>{if(!Number.isInteger(entry.day)||entry.day<0||entry.day>6||entry.time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(entry.time))fail('Dia ou horário do encontro inválido.');return {...entry,day:entry.day,time:str(entry.time,5),activity:str(entry.activity,200),teacher:str(b.teacher||entry.teacher,100),classIds:[b.id]}})}
 }
 if(['letters','gifts','health','attendance'].includes(kind)){
  const p=await get('people',required(b.personId,'o participante',100));if(!p||p.archived)fail('Participante não encontrado.');if(kind!=='gifts'&&!ownPerson(u,p))fail('Participante fora das suas turmas.',403);
  if(kind==='attendance'){if(cancelledDay(b.day,b.classId,await rows('noProject')))fail('Não houve atividade nesta data. Corrija o calendário antes de lançar frequência.');if(!validDay(b.day)||b.day>today())fail('Use uma data válida até hoje.');if(!['P','F','JF'].includes(b.status))fail('Marcação inválida.');const g=await get('classes',b.classId);if(!g||!p.classIds?.includes(g.id)||u.role==='professor'&&!u.groups.includes(g.id))fail('Turma ou vínculo não autorizado.',403);b.slot=Number(b.slot||1);if(![1,2].includes(b.slot)||g.type!=='lar'&&b.slot!==1)fail('Atendimento inválido.');b.reason=str(b.reason,1000);if(b.status==='JF'&&b.reason.length<3)fail('Informe a justificativa da falta.');if(!previous)b.originalStatus=b.status;else b.originalStatus=previous.originalStatus||previous.status;b.actor=u.id;delete b.autoCompensated;delete b.autoSourceId}
  if(kind==='gifts'){
   b.giftCode=required(b.giftCode,'o código do presente',80);
   if((await rows('gifts',true)).some(x=>x.id!==b.id&&x.giftCode===b.giftCode))fail('Código de presente já cadastrado.');
   b.description=str(b.description,3000);
   b.pending=str(b.pending,3000);
   b.status=required(b.status,'a situação',100);
   if(b.due&&!validDay(b.due))fail('Prazo inválido.');
   if(b.day&&!validDay(b.day))fail('Data inválida.');
   const nextSigned=Boolean(b.guardianSigned);
   b.guardianSigned=nextSigned;
   if(nextSigned){
    b.guardianSignedAt=previous?.guardianSigned&&previous?.guardianSignedAt?previous.guardianSignedAt:(str(b.guardianSignedAt,40)||stamp());
    b.guardianSignedBy=previous?.guardianSigned&&previous?.guardianSignedBy?previous.guardianSignedBy:(str(b.guardianSignedBy,100)||u.name);
   }else{
    b.guardianSignedAt='';
    b.guardianSignedBy='';
   }
   const rawGiftStatus=String(b.status||'').trim().toLowerCase();
   const isDeliveredNow=rawGiftStatus==='entregue';
   const isNotDeliveredNow=rawGiftStatus==='nao_entregue'||rawGiftStatus==='não entregue';
   if(isDeliveredNow){
    b.status='entregue';
    b.deliveredAt=previous?.status==='entregue'&&previous?.deliveredAt?previous.deliveredAt:(str(b.deliveredAt,40)||stamp());
    b.deliveredBy=previous?.status==='entregue'&&previous?.deliveredBy?previous.deliveredBy:(str(b.deliveredBy,100)||u.name);
    b.notDeliveredAt='';
    b.notDeliveredBy='';
   }else if(isNotDeliveredNow){
    b.status='nao_entregue';
    b.deliveredAt='';
    b.deliveredBy='';
    b.notDeliveredAt=previous?.status==='nao_entregue'&&previous?.notDeliveredAt?previous.notDeliveredAt:(str(b.notDeliveredAt,40)||stamp());
    b.notDeliveredBy=previous?.status==='nao_entregue'&&previous?.notDeliveredBy?previous.notDeliveredBy:(str(b.notDeliveredBy,100)||u.name);
   }else{
    b.deliveredAt='';
    b.deliveredBy='';
    b.notDeliveredAt='';
    b.notDeliveredBy='';
   }
   const actorKey=String(u.username||u.id||'').toLowerCase();
   const isFullGiftManager=isDirector(u)||['doje','doge','valeria','bia'].includes(actorKey);
   if(isAnaActor(u)||isRamonActor(u)){
    if(!previous)fail('A criação de presentes cabe à equipe de gestão.',403);
    const allowedStatus=isDeliveredNow?'entregue':isNotDeliveredNow?'nao_entregue':'pendente';
    b.status=allowedStatus;
    b.giftCode=previous.giftCode;b.personId=previous.personId;b.description=previous.description;b.pending=previous.pending;b.due=previous.due;b.day=previous.day;b.category=previous.category;b.skipSignatureNotice=previous.skipSignatureNotice;b.legacyFields=previous.legacyFields;
   }else if(!isFullGiftManager){
    if(!previous)fail('A criação de presentes cabe à equipe de gestão.',403);
    b.giftCode=previous.giftCode;b.personId=previous.personId;b.description=previous.description;b.pending=previous.pending;b.status=previous.status;b.deliveredAt=previous.deliveredAt||'';b.deliveredBy=previous.deliveredBy||'';b.notDeliveredAt=previous.notDeliveredAt||'';b.notDeliveredBy=previous.notDeliveredBy||'';b.due=previous.due;b.day=previous.day;b.category=previous.category;b.skipSignatureNotice=previous.skipSignatureNotice;b.legacyFields=previous.legacyFields;
   }
  }
  if(kind==='letters'){
   const allLetters=await rows('letters');
   if(!['VPS','BR'].includes(b.program))fail('Selecione VPS ou BR para a carta.');if(!(p.programs?.includes(b.program)||(b.program==='BR'&&p.programs?.includes('Sobrevivência'))))fail('O participante não pertence ao programa da carta.');
   b.type=b.program==='VPS'?normalizeVpsLetterType(b.type||'Carta de Relacionamento'):required(b.type||'Carta Programada','o tipo de carta',200);
   if(b.program==='VPS'&&!str(b.letterCode,100)){b.letterCode=nextVpsLetterCode(p,b.type,allLetters,b.id);}
   b.letterCode=required(b.letterCode||letterCode(b),'o código da carta',100);if(allLetters.some(x=>x.id!==b.id&&letterCode(x)===b.letterCode))fail('Código de carta já cadastrado.');
   if(b.due&&!validDay(b.due))fail('Prazo inválido.');
   if(!canTransition(u,previous?.status??'pendente',b.status))fail('Transição de situação não permitida para este perfil.',403);
   b.body=str(b.body,15000);b.teacherId=str(b.teacherId||u.id,100);b.sponsorId=str(b.sponsorId,100);
   if(b.sponsorId){const s=await get('sponsors',b.sponsorId);if(!s||!s.personIds?.includes(p.id))fail('O padrinho precisa estar vinculado ao participante.');}
   if(u.role==='professor'){if(!previous)fail('A criação da solicitação de carta cabe à equipe.',403);b.letterCode=letterCode(previous);b.program=previous.program;b.personId=previous.personId;b.sponsorId=previous.sponsorId;b.type=previous.type;b.due=previous.due;b.teacherId=previous.teacherId}
  }
  if(kind==='health'){if((b.day||previous?.recordKind!=='summary')&&(!validDay(b.day)||b.day>today()))fail('Data do atendimento inválida.');if(b.nextDay&&!validDay(b.nextDay))fail('Data de retorno inválida.');b.professional=previous?.recordKind==='summary'?str(b.professional,150):required(b.professional,'o profissional',150);b.type=required(b.type,'o tipo de atendimento',100);for(const k of ['needs','referral','notes'])b[k]=str(b[k],5000);if(!['pendente','atrasado','realizado','realizada','em acompanhamento','agendado','concluído'].includes(b.status))fail('Situação inválida.')}
 }
 if(kind==='sponsors'){b.name=required(b.name,'o nome',150);b.email=required(b.email,'o e-mail',254).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email))fail('E-mail inválido.');if((await rows('sponsors')).some(s=>s.id!==b.id&&s.email===b.email))fail('E-mail de padrinho já cadastrado.');b.phone=str(b.phone,60);b.country=required(b.country,'o país',80);b.notes=str(b.notes,2000);b.personIds=Array.isArray(b.personIds)?[...new Set(b.personIds)]:[];const ps=await rows('people');if(b.personIds.some((personId:string)=>!ps.some(p=>p.id===personId&&p.programs?.includes('VPS'))))fail('Vincule somente participantes do programa próprio VPS.');if(!['ativo','pendente','inativo'].includes(b.status))fail('Situação inválida.')}
 return b;
}
// A workshop/Sunday presence changes an existing regular absence in that teaching week to P.
// Original history remains only in the audit trail, not as an absence in the interface.
async function syncCompensation(u:Actor,personIds:string[]){
 const uniqueIds=[...new Set(personIds.filter(Boolean))];
 if(!uniqueIds.length)return;
 const [attendance,classes,replacements]=await Promise.all([entityRowsByPersonIds('attendance',uniqueIds),rows('classes'),entityRowsByPersonIds('replacements',uniqueIds)]);
 const classTypes=new Map(classes.map(c=>[c.id,c.type]));
 for(const personId of uniqueIds){
  const marks=attendance.filter(a=>a.personId===personId),manual=replacements.filter(r=>r.personId===personId&&!r.automatic),automatic=replacements.filter(r=>r.personId===personId&&r.automatic);
  const used=new Set(manual.map(r=>r.sourceId)),taken=new Set(manual.map(r=>r.regularId));
  const sources=marks.filter(a=>a.status==='P'&&(['oficina','regular_jiu','ebd'].includes(classTypes.get(a.classId))||classTypes.get(a.classId)==='regular'&&new Date(a.day+'T12:00:00Z').getUTCDay()===0)).sort((a,b)=>a.day.localeCompare(b.day)||a.id.localeCompare(b.id));
  const wanted:any[]=[];
  for(const regular of marks.filter(a=>(a.status==='F'||a.autoCompensated)&&classTypes.get(a.classId)==='regular'&&new Date(a.day+'T12:00:00Z').getUTCDay()!==0&&!taken.has(a.id)).sort((a,b)=>a.day.localeCompare(b.day)||a.id.localeCompare(b.id))){
   const source=sources.find(a=>!used.has(a.id)&&monday(a.day)===monday(regular.day));
   if(source){used.add(source.id);wanted.push({id:'auto:'+regular.id,personId,regularId:regular.id,sourceId:source.id,automatic:true,reason:'Presença em oficina ou EBD na mesma semana.',actor:u.id});
    if(regular.status!=='P'||regular.autoSourceId!==source.id)await write(u,'attendance',{...regular,status:'P',autoCompensated:true,autoSourceId:source.id},regular,'registrar presença por compensação');
   }else if(regular.autoCompensated){const value={...regular,status:'F'};delete value.autoCompensated;delete value.autoSourceId;await write(u,'attendance',value,regular,'corrigir compensação após alteração da presença de origem')}
  }
  for(const old of automatic)if(!wanted.some(w=>w.id===old.id))await write(u,'replacements',old,old,'recalcular compensação',true);
  for(const value of wanted){const old=await get('replacements',value.id);if(old&&!old.archived&&old.sourceId===value.sourceId)continue;await write(u,'replacements',{...value,version:old?.version},old,'compensar frequência automaticamente')}
 }
}
async function applyWorkshop(u:Actor,p:any,fromId:string,toId:string,reason:string,request:any=null){
 const classes=await rows('classes');const next=checkWorkshopChange({...u,role:'diretor',id:'daniel'},p,classes,fromId,toId);
 if(toId){const dest=classes.find(c=>c.id===toId)!;if(dest.capacity>0&&(await rows('people')).filter(x=>x.classIds?.includes(toId)).length>=dest.capacity)fail('Oficina de destino sem vagas.',409)}
 const at=stamp(),data={...next};delete data.version;delete data.archived;
 const statements:any[]=[];
 // Both the pending request and participant version must still match in the same D1 transaction.
 const requestClause=request?" AND EXISTS(SELECT 1 FROM vps2_entities WHERE id=? AND version=? AND json_extract(data,'$.status')='pendente')":'';
 const args:any[]=[JSON.stringify(data),at,'people:'+p.id,p.version];if(request)args.push('requests:'+request.id,request.version);
 statements.push(db().prepare('UPDATE vps2_entities SET data=?,version=version+1,updated=? WHERE id=? AND version=? AND archived=0'+requestClause).bind(...args));
 statements.push(auditStatement(u,'alterar vínculo de oficina','people',p.id,p,{...data,fromId,toId,reason},true));
 // Mark the request only if the exact participant update above was applied.
 if(request){const resolved={...request,status:'aprovada',decidedBy:u.id,decidedAt:at};delete resolved.version;delete resolved.archived;statements.push(db().prepare("UPDATE vps2_entities SET data=?,version=version+1,updated=? WHERE id=? AND version=? AND EXISTS(SELECT 1 FROM vps2_entities WHERE id=? AND version=? AND data=?)").bind(JSON.stringify(resolved),at,'requests:'+request.id,request.version,'people:'+p.id,p.version+1,JSON.stringify(data)))}
 const links=await rows('enrollments');
 for(const link of links.filter(e=>e.personId===p.id&&e.groupId===fromId)){const value={...link,status:'inativo',endedAt:at,changeReason:reason};delete value.version;delete value.archived;statements.push(db().prepare('UPDATE vps2_entities SET data=?,version=version+1,updated=? WHERE id=? AND EXISTS(SELECT 1 FROM vps2_entities WHERE id=? AND version=? AND data=?)').bind(JSON.stringify(value),at,'enrollments:'+link.id,'people:'+p.id,p.version+1,JSON.stringify(data)))}
 if(toId){const linkId=id(),value={id:linkId,personId:p.id,groupId:toId,status:'ativo',startedAt:at,changeReason:reason};statements.push(db().prepare('INSERT INTO vps2_entities(id,kind,data,version,archived,updated) SELECT ?,?,?,1,0,? WHERE EXISTS(SELECT 1 FROM vps2_entities WHERE id=? AND version=? AND data=?)').bind('enrollments:'+linkId,'enrollments',JSON.stringify(value),at,'people:'+p.id,p.version+1,JSON.stringify(data)))}
 const result=await db().batch(statements);if(!result[0].meta.changes)fail('O vínculo mudou em outra tela. Confira a solicitação novamente.',409);
 return {...data,version:p.version+1};
}
async function state(u:Actor,month=today().slice(0,7)){
 const all:any={};await Promise.all(kinds.map(async kind=>{all[kind]=await rows(kind)}));all.audit=isDirector(u)?(await db().prepare('SELECT id,profile,action,resource,record_id,created FROM vps2_audit ORDER BY created DESC LIMIT 150').all()).results:[];
 const effective=compensatedAttendance(all.attendance.filter((a:any)=>!cancelledDay(a.day,a.classId,all.noProject)),all.classes,all.replacements);all.attendance=effective.attendance;all.replacements=effective.replacements;all.letters=all.letters.map((l:any)=>({...l,letterCode:letterCode(l)}));const projected=projectState(u,all);projected.regularMonthly=monthlyAttendance(all.people,all.classes,all.attendance,all.monthlyPlans,all.noProject,month,today()).filter(r=>u.role!=='professor'||u.groups.includes(r.groupId));const me=all.users.find((x:any)=>x.id===u.id)||u;projected.selfProfile={id:me.id,name:me.name,birth:me.birth||'',email:me.email||'',phone:me.phone||'',cpf:me.cpf||'',version:me.version,profileCompletedAt:me.profileCompletedAt};projected.onboardingRequired=false;projected.files=[];const localHour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',hour12:false}).format(new Date()));projected.reviewTime={hour:18,timeZone:'America/Sao_Paulo',available:localHour>=18,date:today()};if(isDirector(u)&&localHour>=18&&projected.requests.some((r:any)=>r.status==='pendente'))projected.notifications.unshift({id:'daily-review:'+today(),profile:'daniel',text:'Relatório das 18h: '+projected.requests.filter((r:any)=>r.status==='pendente').length+' solicitações para conferir por voluntário.',created:today()+'T21:00:00.000Z',read:false});
 if(can(u,'view','letters')||can(u,'view','health')){
  const fs=(await db().prepare('SELECT id,kind,record_id,name,mime,size,created FROM vps2_files ORDER BY created DESC').all()).results;
  projected.files=fs.filter((f:any)=>f.kind==='health'?can(u,'view','health')&&projected.health.some((r:any)=>r.id===f.record_id):f.kind==='letters'&&projected.letters.some((r:any)=>r.id===f.record_id));
 }
 const migrationReport:any=await db().prepare("SELECT value FROM vps2_settings WHERE id='migration_report'").first();const importing=!!(await db().prepare("SELECT value FROM vps2_settings WHERE id='migration_manifest'").first())&&!(await db().prepare("SELECT value FROM vps2_settings WHERE id='migration_complete'").first());const revision=await globalRevision()+':'+today()+':'+(localHour>=18?'closed':'open');
 if(Array.isArray(projected.users))projected.users=projected.users.map(({passwordHash,...rest}:any)=>({...rest,hasPassword:Boolean(passwordHash)}));
 const visiblePeople=projected.people||[];
 const activePeople=visiblePeople.filter((p:any)=>p.status!=='inativo');
 const statuses={ativo:0,inativo:0,'em acompanhamento':0,'pré-matrícula':0};
 for(const p of visiblePeople){const k=(p.status||'ativo') as keyof typeof statuses;if(k in statuses)statuses[k]++;}
 const participantTotals={total:activePeople.length,vps:activePeople.filter((p:any)=>p.programs?.includes('VPS')&&!p.programs?.includes('BR')).length,br:activePeople.filter((p:any)=>p.programs?.includes('BR')&&!p.programs?.includes('Sobrevivência')).length,survival:activePeople.filter((p:any)=>p.programs?.includes('Sobrevivência')).length,other:activePeople.filter((p:any)=>!p.programs?.length).length,inactive:statuses.inativo,preEnrollment:{total:statuses['pré-matrícula'],enrolled:visiblePeople.filter((p:any)=>p.status==='pré-matrícula'&&(p.classIds||[]).length>0).length},statuses};
 const allPeopleMap=new Map<string,any>(all.people.map((p:any)=>[p.id,p]));
 const allClassMap=new Map<string,any>(all.classes.map((c:any)=>[c.id,c]));
 const allUserMap=new Map<string,any>(all.users.map((x:any)=>[x.id,x]));
 const allBrRows=(all.brRegistrations||[])
  .filter((r:any)=>r.isTest||/^BR0665\d+$/i.test(String(r.codeBr||'').trim())||Boolean(String(r.name||r.guardianName||r.motherName||'').trim()))
  .map((r:any)=>({...r,derived:computeBrDerived(r,today())}))
  .sort((a:any,b:any)=>{
   const ac=String(a.codeBr||'').trim();
   const bc=String(b.codeBr||'').trim();
   if(ac&&!bc)return -1;
   if(!ac&&bc)return 1;
   return ac.localeCompare(bc)||String(a.name||'').localeCompare(String(b.name||''))||String(a.createdAt||'').localeCompare(String(b.createdAt||''));
  });
 const realBr=allBrRows.filter((r:any)=>!r.isTest);
 const brActiveCount=realBr.filter((r:any)=>r.status==='ativo').length;
 const brPreCount=realBr.filter((r:any)=>(r.status||'pré-cadastro')==='pré-cadastro').length;
 const brCapacity=35;
 const brStaffName=brDefaultStaffName(u);
 const brRegistrations=can(u,'view','brRegistrations')?{rows:allBrRows,capacity:brCapacity,active:brActiveCount,remaining:Math.max(0,brCapacity-brActiveCount),preregistrations:brPreCount,nextCodeBr:nextBrCode(all.people,allBrRows),availableGaps:availableBrGapCodes(all.people,allBrRows),nextCodeVps:nextVpsCode(all.people),canActivate:isDirector(u)||['doje','valeria','jonathas'].includes(u.username||u.id),defaults:{...BR_DEFAULTS,completedOn:today(),ppiDate:today(),completedBy:brStaffName,ppiInterviewer:brStaffName,...(isBiaActor(u)?{witnessName:'Daniel Tenório'}:{})}}:null;
 const enrichedPu=(all.profileUpdates||[]).map((item:any)=>{
  const person=allPeopleMap.get(item.personId)||all.people.find((p:any)=>item.code&&(p.codeBr===item.code||p.codeVps===item.code));
  const classIds=person?.classIds?.length?person.classIds:(item.assignedClassIds||[]);
  const classObjs=classIds.map((cid:string)=>allClassMap.get(cid)).filter(Boolean);
  const teacherIds=[...new Set([...classObjs.flatMap((c:any)=>Array.isArray(c.teacherIds)&&c.teacherIds.length?c.teacherIds:[c.teacherId]).filter(Boolean),...(item.teacherIds||[])])];
  const teacherNames=[...new Set([...classObjs.map((c:any)=>c.teacher||(allUserMap.get(c.teacherId)?.name)).filter(Boolean),...(item.assignedTeacherNames||[])])];
  return {...item,personId:person?.id||item.personId||'',name:person?.name||item.name,code:person?.codeBr||person?.codeVps||item.code||'',personStatus:person?.status||'ativo',weight:person?.weight||'',height:person?.height||'',schoolName:person?.schoolName||'',grade:person?.grade||'',schoolShift:person?.schoolShift||'',education:person?.education||'',lastProfileUpdatedAt:person?.lastProfileUpdatedAt||item.lastProfileUpdatedAt||'',assignedClassIds:classIds,assignedClassNames:classObjs.length?classObjs.map((c:any)=>c.name):(item.assignedClassNames||[]),teacherIds,assignedTeacherNames:teacherNames};
 }).filter((item:any)=>u.role!=='professor'||(item.assignedClassIds||[]).some((cid:string)=>u.groups.includes(cid))||(item.teacherIds||[]).includes(u.id));
 const activePu=enrichedPu.filter((x:any)=>x.personStatus!=='inativo');
 const inactivePu=enrichedPu.filter((x:any)=>x.personStatus==='inativo');
 const profileUpdates={rows:activePu,inactive:inactivePu,sourceDate:activePu[0]?.sourceDate||today(),sourceCount:activePu.length,canManage:can(u,'save','profileUpdates'),counts:{total:activePu.length,pending:activePu.filter((x:any)=>x.status==='pending').length,reported:activePu.filter((x:any)=>x.status==='reported').length,completed:activePu.filter((x:any)=>x.status==='completed').length}};
 const participantPendingSummary:Record<string,{hasPending:boolean;letters:number;health:number;profileUpdate:number;gifts:number;compassionPhoto:boolean;pendingSignature:boolean}>={};
 for(const p of visiblePeople){
  const lCount=(all.letters||[]).filter((l:any)=>l.personId===p.id&&['pendente','entrega_conferir'].includes(letterStage(l.status))).length;
  const pHealth=(all.health||[]).filter((h:any)=>h.personId===p.id);
   const hasSummaryHealth=pHealth.some((h:any)=>h.recordKind==='summary'||h.type==='Avaliação médica anual');
   const hCount=pHealth.filter((h:any)=>!(hasSummaryHealth&&h.recordKind==='appointment')&&!isHealthCompletedStatus(h.status)).length;
  const matchedPu=(all.profileUpdates||[]).filter((uItem:any)=>(uItem.personId===p.id||(uItem.code&&(uItem.code===p.codeBr||uItem.code===p.codeVps)))&&uItem.status!=='completed');
  const puCount=matchedPu.length;
  const compassionPhoto=matchedPu.some((item:any)=>{const d=new Set(item.doneItems||[]);return (item.needs||[]).some((n:string)=>/foto/i.test(n)&&!d.has(n));});
  const gCount=(all.gifts||[]).filter((g:any)=>g.personId===p.id&&String(g.status||'').toLowerCase()!=='entregue'&&Boolean(String(g.pending||'').trim())).length;
  const pendingSignature=(all.gifts||[]).some((g:any)=>g.personId===p.id&&!g.guardianSigned&&!g.skipSignatureNotice);
  participantPendingSummary[p.id]={hasPending:lCount+hCount+puCount+gCount>0,letters:lCount,health:hCount,profileUpdate:puCount,gifts:gCount,compassionPhoto,pendingSignature};
 }
 const canAssignTeachers=canAssignClassTeachers(u);
 const teacherAccounts=canAssignTeachers
  ?(all.users||[])
   .filter((x:any)=>x.active!==false)
   .map((x:any)=>({id:x.id,username:x.username||x.id,name:x.name,role:x.role,groups:Array.isArray(x.groups)?x.groups:[]}))
   .sort((a:any,b:any)=>(a.role==='professor'?0:1)-(b.role==='professor'?0:1)||String(a.name||'').localeCompare(String(b.name||''),'pt-BR'))
  :[];
 return {revision,importing,migration:isDirector(u)&&migrationReport?JSON.parse(migrationReport.value):null,schedule:{received:scheduleSource.received,sha256:scheduleSource.sha256,notes:scheduleNotes,sessions:sessions.filter(s=>u.role!=='professor'||s.classIds.some(id=>u.groups.includes(id))),staff:u.role==='professor'?[]:staff},actor:{id:u.id,name:u.name,role:u.role,groups:u.groups,owner:u.owner,username:u.username||u.id},today:today(),demo:!(await db().prepare("SELECT value FROM vps2_settings WHERE id='demo'").first())?false:true,ready:all.classes.length>0,profiles:u.owner?(all.users.length?all.users:profiles).map(({id,name,role,groups}:any)=>({id,name,role,groups})):[],canAssignTeachers,teacherAccounts,permissions:Object.fromEntries([...kinds,'calendar','contacts'].map(k=>[k,{view:can(u,'view',k),save:can(u,'save',k)&&!(k==='points'&&u.owner),export:can(u,'export',k),import:can(u,'import',k),request:can(u,'request',k)}])),participantTotals,participantPendingSummary,brRegistrations,profileUpdates,emailStatus:await emailProviderStatusAsync(),mailboxEnabled:canUseMailbox(u),...projected};
}
function exportRows(kind:string,s:any,start='',end='',group=''){
 const names=new Map(s.people.map((p:any)=>[p.id,p]));
 if(kind==='attendance'){const replacements=new Map(s.replacements.map((r:any)=>[r.regularId,r]));return s.attendance.filter((a:any)=>(!start||a.day>=start)&&(!end||a.day<=end)&&(!group||a.classId===group)).map((a:any)=>({Data:a.day,Participante:(names.get(a.personId) as any)?.name,Código:(names.get(a.personId) as any)?.codeBr||(names.get(a.personId) as any)?.codeVps,Turma:s.classes.find((c:any)=>c.id===a.classId)?.name,Atendimento:a.slot,Presença:replacements.has(a.id)?'P':a.status,Justificativa:a.reason||'',Responsável:a.actor}))}
 if(kind==='monthlyAttendance')return monthlyAttendance(s.people,s.classes,s.attendance,s.monthlyPlans,s.noProject,(start||s.today).slice(0,7),s.today,group).map(r=>({Mês:r.month,Turma:r.className,Participante:r.name,Código:r.code,Previstos:r.scheduled,Suspensos:r.cancelled,Válidos:r.expected,Presenças:r.present,Faltas:r.absent,Justificadas:r.justified,Sem_lançamento:r.unmarked,Percentual:r.percentage===null?'Sem encontros':r.percentage+'%'}));
 if(kind==='contacts'&&group&&!s.classes.some((c:any)=>c.id===group))fail('Turma fora do seu acesso.',403);
 if(kind==='contacts')return contactRows(s.people,s.classes,group).map(r=>{const g=r.guardian||'';const mae=r.mother&&r.mother.trim().toLowerCase()!==g.trim().toLowerCase()?r.mother:'';const pai=r.father&&r.father.trim().toLowerCase()!==g.trim().toLowerCase()?r.father:'';return {Participante:r.name,Código:r.code,Responsável:g,Mãe:mae,Pai:pai,Telefone:r.phone||r.rawPhone||'',Turmas:r.classes,Situação:r.status,Conferir_telefone:r.valid?'Não':'Sim'};});
 if(kind==='points')return s.points.filter((p:any)=>(!start||p.day>=start)&&(!end||p.day<=end)).map((p:any)=>({Data:p.day,Voluntário:p.name,Usuário:p.username,Manhã:(p.events||[]).some((e:any)=>e.status==='in'&&e.period==='manhã')?'P':'—',Tarde:(p.events||[]).some((e:any)=>e.status==='in'&&e.period==='tarde')?'P':'—',Turnos:pointCount(p),Eventos:JSON.stringify(p.events||[])}));
 if(kind==='people'){const seen=new Set<string>();const classMap=new Map<string,string>(s.classes.map((c:any)=>[c.id,c.name]));const healthMap=new Map<string,any>();for(const h of (s.health||[])){if(h.recordKind==='summary'||h.type==='Avaliação médica anual'||!healthMap.has(h.personId))healthMap.set(h.personId,h);}return s.people.filter((p:any)=>p.status!=='inativo').filter((p:any)=>{const key=p.id||[p.codeBr,p.codeVps,p.name].filter(Boolean).join(':');if(seen.has(key))return false;seen.add(key);return true;}).map((p:any)=>{const turmas=[...new Set((p.classIds||[]).map((cid:string)=>classMap.get(cid)||cid).filter(Boolean))].join(', ');const programas=[...new Set((p.programs||[]).map((pr:string)=>pr==='Sobrevivência'?'Atendimento no lar':pr))].join(', ');const idade=age(p.birth,s.today);const h=healthMap.get(p.id);return {'Código BR':p.codeBr||'','Código VPS':p.codeVps||'','Nome completo':p.name||'',Situação:p.status||'',Nascimento:p.birth||'',Idade:idade!==null?idade:'',Sexo:p.sex||'',Modalidades:programas,Turmas:turmas,'Avaliação médica':h?healthStageLabel(resolveHealthStage(h,s.today)):'','Peso (kg)':p.weight||'','Altura':p.height||'','Escola':p.schoolName||'','Série / Ano':p.grade||'','Turno escolar':p.schoolShift||'','Escolaridade':p.education||'','Kimono':formatKimono(p.kimono),Responsável:p.guardian||'',Mãe:p.mother||'','Tel. mãe':p.motherPhone||'',Pai:p.father||'','Tel. pai':p.fatherPhone||'',Telefone:p.phone||'','E-mail':p.email||'',Endereço:p.address||'',CPF:p.cpf||'','CPF responsável':p.guardianCpf||'','Cartão SUS':p.sus||'','Autorização de apadrinhamento':p.sponsorshipConsent||'',Apadrinhamento:p.sponsorship||'','Autorização esportiva':p.sportsConsent||'','Matrícula assinada':p.signed?'Sim':'Não',Observações:p.notes||''};});}
 if(kind==='brRegistrations')return (s.brRegistrations?.rows||[]).filter((r:any)=>!r.isTest).map((r:any)=>brToExcelRow(r,s.today));
 if(kind==='profileUpdates')return (s.profileUpdates?.rows||[]).map((u:any)=>({Código:u.code,Participante:u.name,Turmas:(u.assignedClassNames||[]).join(', '),Professores:(u.assignedTeacherNames||[]).join(', '),'Peso (kg)':u.weight||'','Altura':u.height||'','Escola':u.schoolName||'','Série / Ano':u.grade||'','Escolaridade':u.education||'',Situação:u.status==='completed'?'Sem pendências (Concluído)':u.status==='reported'?'Informado pelo professor':'Pendente',Revisão:u.reviewStatus||'',Pendências:(u.needs||[]).join(' | '),Realizados:(u.doneItems||[]).join(' | '),Motivos_retorno:u.returnReasons||'',Última_foto:u.lastPhotoDate||'',Método_observação:[u.completionMethod,u.comments].filter(Boolean).join(' · '),Concluído_em:u.completedAt||'',Atualizado_em:u.updatedAt||''}));
 if(kind==='health'){const summaryPeople=new Set((s.health||[]).filter((h:any)=>h.recordKind==='summary'||h.type==='Avaliação médica anual').map((h:any)=>h.personId));return s.health.filter((h:any)=>{const p=names.get(h.personId) as any;return p&&p.status!=='inativo'&&(p.programs?.includes('BR')||p.programs?.includes('Sobrevivência'))&&!(summaryPeople.has(h.personId)&&h.recordKind==='appointment')}).map((h:any)=>({'Código BR':(names.get(h.personId) as any)?.codeBr||'',Participante:(names.get(h.personId) as any)?.name,'Peso (kg)':(names.get(h.personId) as any)?.weight||'','Altura':(names.get(h.personId) as any)?.height||'',Data:h.day,Profissional:h.professional,Tipo:h.type,Necessidade:h.needs,Encaminhamento:h.referral,Observações:h.notes,Situação:healthStageLabel(resolveHealthStage(h,s.today)),Retorno:h.nextDay}));}
 if(kind==='gifts')return s.gifts.map((g:any)=>({Código:g.giftCode,Participante:(names.get(g.personId) as any)?.name,Descrição:g.description,Situação:g.status,Pendências:g.pending,Prazo:g.due,Data:g.day}));
 if(kind==='letters')return s.letters.filter((l:any)=>(names.get(l.personId) as any)?.status!=='inativo').map((l:any)=>{const st=letterStage(l.status);return {Carta:letterCode(l),Participante:(names.get(l.personId) as any)?.name,Código:(names.get(l.personId) as any)?.codeBr||(names.get(l.personId) as any)?.codeVps||'',Programa:l.program,Tipo:l.type,Prazo:l.due,Situação:st==='enviada'?'Enviada à Compassion':st==='conferida'?'Conferida':st==='entrega_conferir'?'Entrega a conferir':'Pendente',Texto:l.body}});
 fail('Exportação indisponível.');
}
function parseImport(kind:string,input:any[],people:any[],existing:any[]){
 if(!Array.isArray(input)||input.length===0||input.length>500)fail('Envie de 1 a 500 linhas por importação.');
 const normal=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');let plan:any[]=[],errors:any[]=[],seen=new Set();
 input.forEach((raw:any,i:number)=>{try{
  const r=Object.fromEntries(Object.entries(raw).map(([k,v])=>[normal(k),v]));const val=(...keys:string[])=>{for(const k of keys)if(r[normal(k)]!==undefined&&r[normal(k)]!=='')return r[normal(k)];return undefined};
  const rawIdAsCode=str(val('id'),30).toUpperCase();
  const code=str(val('codigo','codigo_participante','codigo do participante','BR','VPS','codeBr','codeVps'),30)||(/^(BR|VPS)\d+$/i.test(rawIdAsCode)?rawIdAsCode:'');if(!code)throw Error('Informe um código BR ou VPS.');
  const rowKey=kind==='attendance'?code+':'+str(val('data','day'))+':'+str(val('turma','classId'))+':'+str(val('atendimento','slot')||1):kind==='people'?code:code+':'+(str(val('id','codigo_carta','codigo da carta','codigo_presente','codigo do presente'))||i);if(seen.has(rowKey))throw Error('Registro repetido no arquivo.');seen.add(rowKey);
  const p=people.find(p=>p.codeBr===code||p.codeVps===code);let data:any;
  if(kind==='people'){
   data={...p,id:p?.id||id(),name:val('nome','name')??p?.name,codeBr:code.startsWith('BR')?code:p?.codeBr||'',codeVps:code.startsWith('VPS')?code:p?.codeVps||'',birth:(val('nascimento','birth')??p?.birth)||'',sex:(val('sexo','sex')??p?.sex)||'não informado',programs:val('programa')?String(val('programa')).split(/[|,;]/).map(s=>s.trim()):p?.programs||[code.startsWith('BR')?'BR':'VPS'],classIds:p?.classIds||[],status:(val('situacao','status')??p?.status)||'ativo',guardian:(val('responsavel')??p?.guardian)||'',phone:(val('telefone')??p?.phone)||'',address:(val('endereco')??p?.address)||'',notes:p?.notes||'',demo:true,legacyFields:{...p?.legacyFields,...raw}};
  }else{
   if(!p)throw Error('Código não encontrado. Nenhuma correspondência por nome será feita.');const recordId=str(val('id'),100);const externalCode=str(kind==='letters'?val('codigo_carta','codigo da carta'):kind==='gifts'?val('codigo_presente','codigo do presente'):'',100);const old=recordId?existing.find(x=>x.id===recordId):externalCode?existing.find(x=>(kind==='letters'?letterCode(x):x.giftCode)===externalCode):undefined;if(recordId&&!old)throw Error('Identificador não encontrado.');if(old&&old.personId!==p.id)throw Error('Este código pertence a outro participante.');
   data={...old,id:old?.id||id(),personId:p.id,legacyFields:{...old?.legacyFields,...raw}};
   if(kind==='attendance'){const day=str(val('data','day'),10),classId=str(val('turma','classId'),100),slot=Number(val('atendimento','slot')||1);data={...data,id:p.id+':'+classId+':'+day+':'+slot,day,classId,slot,status:str(val('presenca','status')),reason:str(val('justificativa','reason'),1000)};const current=existing.find(x=>x.personId===p.id&&x.classId===classId&&x.day===day&&Number(x.slot||1)===slot);if(current){data.id=current.id;data.version=current.version}}
   if(kind==='letters')data={...data,letterCode:externalCode||old?.letterCode,program:(val('programa')??old?.program)||p.programs[0],type:(val('tipo')??old?.type)||'Relacionamento',status:(val('situacao')??old?.status)||'pendente',due:(val('prazo')??old?.due)||'',body:(val('texto')??old?.body)||'',sponsorId:old?.sponsorId||''};
   if(kind==='gifts')data={...data,giftCode:externalCode||old?.giftCode||'',description:(val('descricao','presente')??old?.description)||'',category:(val('categoria','tipo')??old?.category)||(/natal|christmas/i.test(String(val('descricao','presente')||externalCode||''))?'natal':'padrinho'),pending:(val('pendencias','pendencia')??old?.pending)||'',status:(val('situacao','status')??old?.status)||'pendente',due:(val('prazo')??old?.due)||'',day:(val('data')??old?.day)||''};
   if(kind==='health'){const medEval=val('avaliacao_medica','avaliacao medica','AVALIAÇÃO MEDICA');const existingSummary=medEval!==undefined?existing.find(x=>x.personId===p.id&&(x.recordKind==='summary'||x.type==='Avaliação médica anual')):undefined;const target=old||existingSummary;data={...(target||{}),id:target?.id||data.id,personId:p.id,legacyFields:{...(target?.legacyFields||{}),...raw},day:(val('data')??target?.day)||'',professional:(val('profissional')??target?.professional)||'',type:(val('tipo')??target?.type)||(medEval!==undefined?'Avaliação médica anual':'Atendimento'),needs:(val('necessidade')??target?.needs)||'',referral:(val('encaminhamento')??target?.referral)||'',notes:(val('observacoes')??target?.notes)||'',status:medEval!==undefined?normalizeHealthStatus(medEval):(val('situacao')?normalizeHealthStatus(val('situacao')):(target?.status||'pendente')),sourceMedicalValue:medEval!==undefined?str(medEval,100):target?.sourceMedicalValue,recordKind:medEval!==undefined?'summary':target?.recordKind,nextDay:(val('retorno')??target?.nextDay)||''};}
  }
  plan.push({line:i+2,data,operation:existing.some(x=>x.id===data.id)?'atualizar':'criar',label:p?.name||data.name||code,code});
 }catch(e:any){errors.push({line:i+2,message:e.message})}});
 return {plan,errors};
}
export function isSameOrigin(req:Request,url:URL){
 const origin=req.headers.get('origin');
 if(!origin)return true;
 if(origin===url.origin)return true;
 const fwdHost=req.headers.get('x-forwarded-host')||req.headers.get('host');
 const fwdProto=req.headers.get('x-forwarded-proto')||url.protocol.replace(':','');
 if(fwdHost&&origin===`${fwdProto}://${fwdHost}`)return true;
 return false;
}
// When a gift is marked as signed by the guardian, automatically count the participant as Present (P)
// for all scheduled class meetings in that week (regular, oficina, regular_jiu, and Atendimento no lar).
async function syncGiftSignatureWeeklyAttendance(u:Actor,gift:any,signed:boolean){
 const person=await get('people',gift.personId);
 if(!person||person.archived||person.status==='inativo')return;
 const [allClasses,allPlans,allNoProject,personAttendance]=await Promise.all([rows('classes'),rows('monthlyPlans'),rows('noProject'),entityRowsByPersonIds('attendance',[person.id])]);
 const signedDay=/^\d{4}-\d{2}-\d{2}/.test(String(gift.guardianSignedAt||''))?String(gift.guardianSignedAt).slice(0,10):today();
 const weekStart=monday(signedDay);
 const baseDate=new Date(weekStart+'T12:00:00Z');
 const weekDates=Array.from({length:7},(_,i)=>{const d=new Date(baseDate.getTime()+i*86400000);return d.toISOString().slice(0,10)});
 const months=[...new Set(weekDates.map(d=>d.slice(0,7)))];
 const personClasses=allClasses.filter((c:any)=>(person.classIds||[]).includes(c.id));
 const at=stamp();
 const stmts:any[]=[];
 if(!signed){
  for(const a of personAttendance){
   if(a.giftSignedAuto&&a.giftId===gift.id){
    const clean={...a};delete clean.version;delete clean.archived;
    stmts.push(db().prepare("UPDATE vps2_entities SET data=?,version=version+1,archived=1,updated=? WHERE id=? AND kind='attendance'").bind(JSON.stringify(clean),at,'attendance:'+a.id));
    stmts.push(auditStatement(u,'remover presença automática após desmarcar assinatura de presente','attendance',a.id,a,clean,false));
   }
  }
  if(stmts.length)await db().batch(stmts);
  return;
 }
 for(const c of personClasses){
  if(c.type==='lar'){
   const mKey=signedDay.slice(0,7);
   const monthVisits=personAttendance.filter((a:any)=>a.classId===c.id&&String(a.day||'').startsWith(mKey));
   if(monthVisits.some((a:any)=>monday(a.day)===weekStart))continue;
   const usedSlots=new Set(monthVisits.map((a:any)=>Number(a.slot||1)));
   const freeSlot=!usedSlots.has(1)?1:(!usedSlots.has(2)?2:0);
   if(!freeSlot)continue;
   const recId=`survival:${person.id}:${c.id}:${mKey}:${freeSlot}`;
   const rec={id:recId,personId:person.id,classId:c.id,day:signedDay,slot:freeSlot,status:'P',reason:'Presença automática por assinatura de presente na semana',actor:u.id,survivalVisit:true,giftSignedAuto:true,giftId:gift.id,originalStatus:'P'};
   stmts.push(db().prepare("INSERT INTO vps2_entities(id,kind,data,version,archived,updated) VALUES(?,'attendance',?,1,0,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=version+1,archived=0,updated=excluded.updated").bind('attendance:'+recId,JSON.stringify(rec),at));
   stmts.push(auditStatement(u,'presença automática semanal por assinatura de presente','attendance',recId,null,rec,false));
   continue;
  }
  let targetDays:string[]=[];
  if(c.type==='regular'){
   for(const m of months){
    for(const mt of monthMeetings(c,m,allClasses,allPlans,allNoProject)){
     if(mt.week===weekStart&&!mt.cancelled)targetDays.push(mt.day);
    }
   }
  }else{
   const wds=new Set<number>((c.sessions||[]).map((s:any)=>Number(s.day)).filter((d:number)=>Number.isInteger(d)&&d>=0&&d<=6));
   if(wds.size){
    targetDays=weekDates.filter(d=>wds.has(new Date(d+'T12:00:00Z').getUTCDay())&&!cancelledDay(d,c.id,allNoProject));
   }
  }
  for(const d of [...new Set(targetDays)]){
   const existing=personAttendance.find((a:any)=>a.classId===c.id&&a.day===d&&Number(a.slot||1)===1);
   if(existing&&existing.status==='P'&&!existing.giftSignedAuto)continue;
   const recId=existing?.id||`${person.id}:${c.id}:${d}:1`;
   const rec={id:recId,personId:person.id,classId:c.id,day:d,slot:1,status:'P',reason:'Presença automática por assinatura de presente na semana',actor:u.id,giftSignedAuto:true,giftId:gift.id,originalStatus:existing?.originalStatus||'P'};
   stmts.push(db().prepare("INSERT INTO vps2_entities(id,kind,data,version,archived,updated) VALUES(?,'attendance',?,1,0,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=version+1,archived=0,updated=excluded.updated").bind('attendance:'+recId,JSON.stringify(rec),at));
   stmts.push(auditStatement(u,'presença automática semanal por assinatura de presente','attendance',recId,existing||null,rec,false));
  }
 }
 if(stmts.length)await db().batch(stmts);
}

export async function handle(req:Request){try{
 if(!env.DB)return json({error:'Banco de teste ainda em preparação.'},503);
 const u=await actor(req),url=new URL(req.url);
 if(req.method==='GET'){
  if(url.searchParams.get('action')==='monthlySummary'){const month=url.searchParams.get('month')||today().slice(0,7);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))fail('Mês inválido.');const s=await state(u,month),group=url.searchParams.get('group');return json({rows:s.regularMonthly.filter((r:any)=>!group||r.groupId===group)})}
  if(url.searchParams.get('action')==='attendanceMonth'){
   const month=url.searchParams.get('month')||today().slice(0,7);
   if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))fail('Mês inválido.');
   const [attRes,classes,noProject,replacements,people]=await Promise.all([
    db().prepare("SELECT json_group_array(json_set(json_remove(data, '$.legacyFields', '$.importSource', '$.importSourceHash'), '$.version', version, '$.archived', json('false'))) AS entries FROM vps2_entities WHERE archived=0 AND kind='attendance' AND json_extract(data,'$.day') LIKE ?").bind(month+'-%').first<{entries:string|null}>(),
    rows('classes'),
    rows('noProject'),
    rows('replacements'),
    u.role==='professor'?rows('people'):Promise.resolve([]),
   ]);
   const rawAtt=attRes?.entries?JSON.parse(attRes.entries):[];
   const effective=compensatedAttendance(rawAtt.filter((a:any)=>!cancelledDay(a.day,a.classId,noProject)),classes,replacements);
   if(u.role==='professor'){
    const ownIds=new Set(people.filter((p:any)=>ownPerson(u,p)).map((p:any)=>p.id));
    return json({month,attendance:effective.attendance.filter((a:any)=>ownIds.has(a.personId)&&u.groups.includes(a.classId)),replacements:effective.replacements.filter((r:any)=>ownIds.has(r.personId))});
   }
   return json({month,attendance:effective.attendance,replacements:effective.replacements});
  }
  if(url.searchParams.get('action')==='revision')return json({revision:await globalRevision()+':'+today()+':'+(Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',hour12:false}).format(new Date()))>=18?'closed':'open')});
  if(url.searchParams.get('action')==='export'){
   const kind=url.searchParams.get('kind')||'';if(!can(u,'export',kind==='monthlyAttendance'?'attendance':kind))fail('Este perfil não pode exportar esses dados.',403);
   const s=await state(u),out=exportRows(kind,s,url.searchParams.get('start')||'',url.searchParams.get('end')||'',url.searchParams.get('group')||'');await auditStatement(u,'exportar',kind,'relatório',null,{count:out!.length}).run();
   if(url.searchParams.get('format')==='json')return json({rows:out});
   const keys=out!.length?Object.keys(out![0]):['Sem registros'];return new Response('\ufeff'+[keys,...out!.map((r:any)=>keys.map(k=>r[k]))].map(row=>row.map(csvCell).join(';')).join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="VPS-${kind}.csv"`,'Cache-Control':'no-store'}});
  }
  return json(await state(u));
 }
 if(req.method!=='POST')return json({error:'Método não permitido.'},405);
 if(!isSameOrigin(req,url))fail('Origem não autorizada.',403);
 const raw=await req.text();if(raw.length>1500000)fail('Envie um arquivo menor.',413);let b:any;try{b=JSON.parse(raw)}catch{fail('Solicitação inválida.')}
 if((await db().prepare("SELECT value FROM vps2_settings WHERE id='migration_manifest'").first())&&!(await db().prepare("SELECT value FROM vps2_settings WHERE id='migration_complete'").first()))fail('Cópia dos dados em andamento. Aguarde a conclusão para alterar registros.',409);
 if(b.action==='calendarPlan'){
  if(!can(u,'save','calendar'))fail('Somente Daniel, Jonathas e Doje podem alterar o calendário.',403);
  const groupId=required(b.groupId,'a turma',100),month=str(b.month,7);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))fail('Mês inválido.');const c=await get('classes',groupId);if(c?.type!=='regular')fail('Selecione uma turma regular.');
  const weekdays=Array.isArray(b.weekdays)?[...new Set(b.weekdays)]:[];if(weekdays.length!==2||weekdays.some((d:any)=>!Number.isInteger(d)||d<1||d>6))fail('Selecione dois dias diferentes, de segunda a sábado. Domingo é EBD complementar.');
  const recordId='calendar:'+groupId+':'+month,old=await get('monthlyPlans',recordId);if(old&&b.version!==old.version)fail('O calendário mudou em outra tela. Atualize antes de salvar.',409);
  return json({ok:true,record:await write(u,'monthlyPlans',{id:recordId,groupId,month,weekdays,version:old?.version,updatedBy:u.id},old,'definir dois encontros semanais')});
 }
 if(b.action==='calendarException'){
  if(!can(u,'save','calendar'))fail('Somente Daniel, Jonathas e Doje podem justificar dias sem atividade.',403);
  const day=str(b.day,10),groupId=str(b.groupId||'all',100);if(!validDay(day))fail('Data inválida.');if(groupId!=='all'&&!(await rows('classes')).some(c=>c.id===groupId&&c.type==='regular'))fail('Turma regular inválida.');
  const recordId=str(b.id,150)||'calendar:'+groupId+':'+day,old=await get('noProject',recordId);if(old&&b.version!==old.version)fail('A justificativa mudou em outra tela. Atualize os dados.',409);
  const reason=required(b.reason,'a justificativa',2000);return json({ok:true,record:await write(u,'noProject',{id:recordId,day,groupId,reason,active:b.active!==false,actor:u.id,version:old?.version},old,b.active===false?'reativar dia no calendário':'justificar dia sem atividade')});
 }
 if(b.action==='selfProfile'){
  if(u.owner)fail('A simulação não altera o cadastro pessoal de outro usuário.',403);
  const old=await get('users',u.id);if(!old)fail('Voluntário não encontrado.',404);
  const data={...old,version:b.data?.version,name:required(b.data?.name,'o nome completo',150),birth:str(b.data?.birth,10),phone:str(b.data?.phone,100),cpf:str(b.data?.cpf,20).replace(/\D/g,''),email:required(b.data?.email,'o e-mail',254).toLowerCase(),profileCompletedAt:stamp()};
  if(!data.name.includes(' '))fail('Informe seu nome completo.');if(!validDay(data.birth)||data.birth>=today())fail('Data de nascimento inválida.');if(!validCPF(data.cpf))fail('CPF inválido.');if(data.phone.replace(/\D/g,'').length<10)fail('Informe um telefone com DDD.');const authEmail=(readSessionFromRequest(req)?.email||req.headers.get('oai-authenticated-user-email')||'').toLowerCase();if(authEmail&&data.email!==authEmail)fail('Use o e-mail da sua conta de acesso autorizada.');
  return json({ok:true,record:await write(u,'users',data,old,'completar cadastro pessoal')});
 }
 // Direct entry: teachers go straight into the app without mandatory profile onboarding.
 if(b.action==='setup'){
  if(await db().prepare("SELECT value FROM vps2_settings WHERE id='migration_manifest'").first())fail('A base contém a cópia dos dados reais. A demonstração está desativada.',409);
  if(!isDirector(u)||!u.owner)fail('Somente a direção pode preparar a base de teste.',403);
  if(await db().prepare("SELECT value FROM vps2_settings WHERE id='initialized'").first())fail('A base já foi preparada. Os dados existentes foram preservados.',409);
  const sample=demonstration(today());const statements:any[]=[];
  for(const [kind,items]of Object.entries(sample))for(const item of items as any[])statements.push(db().prepare('INSERT OR IGNORE INTO vps2_entities(id,kind,data,version,archived,updated) VALUES(?,?,?,1,0,?)').bind(kind+':'+item.id,kind,JSON.stringify(item),stamp()));
  for(let i=0;i<statements.length;i+=60)await db().batch(statements.slice(i,i+60));
  await db().batch([db().prepare("INSERT INTO vps2_settings(id,value) VALUES('initialized',?),('demo','true')").bind(stamp()),auditStatement(u,'preparar demonstração','settings','demo',null,{synthetic:true})]);return json({ok:true});
 }
 if(b.action==='point'){
  if(!can(u,'save','points'))fail('Este perfil não registra ponto.',403);if(u.owner)fail('A simulação de perfis não registra ponto de voluntários.',403);
  const old=(await rows('points')).find(p=>(p.userId===u.id||p.username===(u.username||u.id))&&p.day===today());const result=appendPoint(u,old,b.status);if(result.unchanged)return json({ok:true,alreadyMarked:true});return json({ok:true,record:await write(u,'points',result.record,old,'registrar ponto')});
 }
 if(b.action==='applySchedule'){
  if(!isDirector(u))fail('Somente a direção pode atualizar o horário.',403);const previous=await rows('classes');let updated=0,created=0;
  for(const patch of scheduledClasses){const old=previous.find(c=>c.id===patch.id);if(old?.scheduleSource===scheduleSource.sha256)continue;const value=old?{...old,schedule:patch.schedule,sessions:patch.sessions,scheduleSource:patch.scheduleSource,scheduleReceived:patch.scheduleReceived}:{...patch};await write(u,'classes',value,old,'atualizar horário por planilha');old?updated++:created++}
  return json({ok:true,updated,created,preserved:previous.filter(c=>!scheduledClasses.some(p=>p.id===c.id)).length});
 }
 if(b.action==='assignClassTeachers'){
  if(!canAssignClassTeachers(u))fail('Somente Daniel, Valéria, Bia e Doje podem alterar os professores responsáveis pelas turmas.',403);
  const classId=required(b.classId,'a turma',100);
  const cls=await get('classes',classId);if(!cls||cls.archived)fail('Turma não encontrada.',404);
  const rawIds=Array.isArray(b.teacherIds)?b.teacherIds:(b.teacherId?[b.teacherId]:[]);
  const wanted=[...new Set<string>(rawIds.map((x:any)=>str(x,100)).filter(Boolean))];
  if(!wanted.length||wanted.length>10)fail('Selecione de 1 a 10 logins responsáveis pela turma.');
  const allUsers=await rows('users');
  const activeUsers=allUsers.filter((x:any)=>x.active!==false);
  const selected=wanted.map(tid=>activeUsers.find((x:any)=>x.id===tid||String(x.username||'').toLowerCase()===tid.toLowerCase())).filter(Boolean) as any[];
  if(selected.length!==wanted.length)fail('Um ou mais logins selecionados não estão ativos.');
  const selectedIdSet=new Set(selected.map((x:any)=>x.id));
  const prevTeacherIds=new Set<string>([
   ...(Array.isArray(cls.teacherIds)?cls.teacherIds:[]),
   ...(cls.teacherId?[cls.teacherId]:[]),
  ].filter(Boolean));
  const teacherDisplay=formatTeachersDisplay(selected.map((x:any)=>x.name||x.username||x.id));
  const teacherLogins=selected.map((x:any)=>x.username||x.id);
  const nextSessions=Array.isArray(cls.sessions)?cls.sessions.map((s:any)=>({...s,teacher:teacherDisplay})):cls.sessions;
  const at=stamp();
  const nextClass:any={...cls,teacher:teacherDisplay,teacherId:selected[0].id,teacherIds:selected.map((x:any)=>x.id),teacherLogins,sessions:nextSessions,updatedAt:at,updatedBy:u.id};
  delete nextClass.version;delete nextClass.archived;
  const stmts:any[]=[
   db().prepare("UPDATE vps2_entities SET data=?,version=version+1,updated=? WHERE id=? AND kind='classes'").bind(JSON.stringify(nextClass),at,'classes:'+cls.id),
   auditStatement(u,'alterar professores responsáveis da turma','classes',cls.id,{teacher:cls.teacher,teacherId:cls.teacherId,teacherIds:cls.teacherIds||[]},{teacher:teacherDisplay,teacherId:nextClass.teacherId,teacherIds:nextClass.teacherIds,teacherLogins},false),
  ];
  const syncedUsers:Array<{id:string;username:string;name:string;linked:boolean}>=[];
  for(const usr of allUsers){
   const curGroups=Array.isArray(usr.groups)?usr.groups:[];
   const hasClass=curGroups.includes(cls.id);
   const shouldHave=selectedIdSet.has(usr.id);
   let nextGroups:string[]|null=null;
   if(usr.role==='professor'){
    if(shouldHave&&!hasClass)nextGroups=[...curGroups,cls.id];
    else if(!shouldHave&&hasClass)nextGroups=curGroups.filter((g:string)=>g!==cls.id);
   }else if(usr.id!=='daniel'){
    if(shouldHave&&!hasClass)nextGroups=[...curGroups,cls.id];
    else if(!shouldHave&&hasClass&&prevTeacherIds.has(usr.id))nextGroups=curGroups.filter((g:string)=>g!==cls.id);
   }
   if(nextGroups){
    const updatedUser:any={...usr,groups:nextGroups,updated:at};
    delete updatedUser.version;delete updatedUser.archived;
    stmts.push(db().prepare("UPDATE vps2_entities SET data=?,version=version+1,updated=? WHERE id=? AND kind='users'").bind(JSON.stringify(updatedUser),at,'users:'+usr.id));
    stmts.push(auditStatement(u,shouldHave?'vincular professor à turma':'desvincular professor da turma','users',usr.id,{groups:curGroups},{groups:nextGroups,classId:cls.id},false));
    syncedUsers.push({id:usr.id,username:usr.username||usr.id,name:usr.name,linked:shouldHave});
   }
  }
  await db().batch(stmts);
  return json({ok:true,record:{...nextClass,version:(cls.version||0)+1},syncedUsers});
 }
 if(b.action==='save'){
  const kind=str(b.kind,30);if(!['people','classes','letters','gifts','health','sponsors'].includes(kind))fail('Recurso inválido.');const old=b.data?.id?await get(kind,b.data.id):null;if(old?.archived)fail('Registro arquivado. Restaure antes de editar.',409);if(old)await accessible(u,kind,old,true);const value=await validate(u,kind,b.data||{},old);const saved=await write(u,kind,value,old);
  if(kind==='gifts'&&Boolean(saved.guardianSigned)!==Boolean(old?.guardianSigned)){
   await syncGiftSignatureWeeklyAttendance(u,saved,Boolean(saved.guardianSigned));
  }
  if(kind==='classes'&&Array.isArray(saved.teacherIds)&&saved.teacherIds.length>0&&canAssignClassTeachers(u)){
   const allUsers=await rows('users');
   const selectedIdSet=new Set(saved.teacherIds);
   const prevIds=new Set<string>([...(Array.isArray(old?.teacherIds)?old.teacherIds:[]),...(old?.teacherId?[old.teacherId]:[])].filter(Boolean));
   const at=stamp();
   const uStmts:any[]=[];
   for(const usr of allUsers){
    const curGroups=Array.isArray(usr.groups)?usr.groups:[];
    const hasClass=curGroups.includes(saved.id);
    const shouldHave=selectedIdSet.has(usr.id);
    let nextGroups:string[]|null=null;
    if(usr.role==='professor'){
     if(shouldHave&&!hasClass)nextGroups=[...curGroups,saved.id];
     else if(!shouldHave&&hasClass)nextGroups=curGroups.filter((g:string)=>g!==saved.id);
    }else if(usr.id!=='daniel'){
     if(shouldHave&&!hasClass)nextGroups=[...curGroups,saved.id];
     else if(!shouldHave&&hasClass&&prevIds.has(usr.id))nextGroups=curGroups.filter((g:string)=>g!==saved.id);
    }
    if(nextGroups){
     const updatedUser:any={...usr,groups:nextGroups,updated:at};
     delete updatedUser.version;delete updatedUser.archived;
     uStmts.push(db().prepare("UPDATE vps2_entities SET data=?,version=version+1,updated=? WHERE id=? AND kind='users'").bind(JSON.stringify(updatedUser),at,'users:'+usr.id));
     uStmts.push(auditStatement(u,shouldHave?'vincular professor à turma':'desvincular professor da turma','users',usr.id,{groups:curGroups},{groups:nextGroups,classId:saved.id},false));
    }
   }
   if(uStmts.length)await db().batch(uStmts);
  }
  if(kind==='people'){
   const changedAddr=saved.address&&saved.address!==old?.address;
   const changedPhone=saved.phone&&saved.phone!==old?.phone;
   const changedEmail=saved.email&&saved.email!==old?.email;
   if(changedAddr||changedPhone||changedEmail){
    const allPeople=(await rows('people')).filter(p=>p.id!==saved.id);
    const sibPeople=findMatchingFamilyRecords(saved,[],allPeople).filter(m=>m.sourceKind==='person');
    for(const m of sibPeople){
     const sib=m.record;
     const nextSib:any={...sib};
     let touched=false;
     if(changedAddr&&sib.address!==saved.address){nextSib.address=saved.address;touched=true}
     if(changedPhone&&sib.phone!==saved.phone){nextSib.phone=saved.phone;touched=true}
     if(changedEmail&&sib.email!==saved.email){nextSib.email=saved.email;touched=true}
     if(touched){
      await write(u,'people',nextSib,sib,`sincronizar endereço/contato familiar a partir de ${saved.name}`);
     }
    }
   }
  }
  if(isAnaActor(u)){
   const kindLbl=kind==='people'?'Participante':kind==='letters'?'Carta':kind;
   const title=kind==='letters'?(saved.letterCode||saved.id):(saved.name||saved.id);
   await recordPostChangeReview(u,{kind,recordId:saved.id,label:`${kindLbl} · ${title}`,summary:summarizePostChange(kind,old,saved),beforeData:old,afterData:saved,isCreate:!old});
  }
  return json({ok:true,record:kind==='people'?personView(u,saved):saved});
 }
 if(b.action==='attendance'){
  if(!Array.isArray(b.entries)||b.entries.length>500||!b.entries.length)fail('Selecione as marcações da turma.');if(!can(u,'save','attendance'))fail('Chamada não autorizada.',403);
  const existingAttendance=await attendanceByClassDay(str(b.classId,100),str(b.day,10));const checked:any[]=[];for(const entry of b.entries){const naturalId=entry.personId+':'+b.classId+':'+b.day+':'+(b.slot||1);const old=existingAttendance.find(a=>a.id===naturalId||(a.personId===entry.personId&&a.classId===b.classId&&a.day===b.day&&Number(a.slot||1)===Number(b.slot||1)))||await get('attendance',naturalId);const entryId=old?.id||naturalId;const value=await validate(u,'attendance',{...entry,id:entryId,classId:b.classId,day:b.day,slot:b.slot||1,version:entry.version},old);checked.push({value,old})}
  const records=[];let saved=0;try{for(const {value,old}of checked){records.push(await write(u,'attendance',value,old,'registrar frequência'));saved++}}catch(e:any){return json({error:e.message,saved,total:checked.length,partial:saved>0},e.status||409)}
  const touchedIds=[...new Set(checked.map(x=>x.value.personId))];
  await syncCompensation(u,touchedIds);
  const [updatedAtt,updatedRep]=await Promise.all([entityRowsByPersonIds('attendance',touchedIds),entityRowsByPersonIds('replacements',touchedIds)]);
  return json({ok:true,saved,records:updatedAtt.filter(a=>u.role!=='professor'||u.groups.includes(a.classId)),replacements:updatedRep});
 }
 if(b.action==='larVisit'){
  if(!can(u,'save','attendance'))fail('Lançamento não autorizado.',403);
  const personId=required(b.personId,'o participante',100),classId=required(b.classId,'a turma',100),month=str(b.month,7),slot=Number(b.slot||1),day=str(b.day,10);
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))fail('Mês inválido.');
  if(![1,2].includes(slot))fail('Atendimento inválido.');
  const p=await get('people',personId),g=await get('classes',classId);
  if(!p||p.archived)fail('Participante não encontrado.',404);
  if(!g||g.type!=='lar'||!p.classIds?.includes(g.id)||(u.role==='professor'&&!u.groups.includes(g.id)))fail('Turma de atendimento no lar não autorizada.',403);
  if(!ownPerson(u,p))fail('Participante fora das suas turmas.',403);
  const naturalId=`survival:${personId}:${classId}:${month}:${slot}`;
  const personAtt=await entityRowsByPersonIds('attendance',[personId]);
  const old=await get('attendance',naturalId)||personAtt.find(a=>a.classId===classId&&String(a.day||'').startsWith(month)&&Number(a.slot||1)===slot);
  if(!day){
   if(old&&!old.archived)await write(u,'attendance',old,old,`remover data de atendimento no lar ${slot}`,true);
   return json({ok:true,cleared:true});
  }
  if(!validDay(day)||day>today())fail('Use uma data válida até hoje.');
  if(!day.startsWith(month))fail('A data do atendimento precisa estar dentro do mês selecionado.');
  const nextId=old?.id||naturalId;
  const next={id:nextId,personId,classId,day,slot,status:'P',reason:'',actor:u.id,survivalVisit:true,originalStatus:old?.originalStatus||'P',version:old?.version};
  const saved=await write(u,'attendance',next,old?.archived?null:old,`registrar atendimento no lar ${slot}`,false);
  return json({ok:true,record:saved});
 }
 if(b.action==='replace'){
  if(!can(u,'replace','attendance'))fail('Reposição não autorizada.',403);
  const [regMark,srcMark,classes]=await Promise.all([get('attendance',str(b.regularId,200)),get('attendance',str(b.sourceId,200)),rows('classes')]);
  const rs=[regMark,srcMark].filter((x):x is any=>Boolean(x&&!x.archived));
  const replacements=regMark?.personId?await entityRowsByPersonIds('replacements',[regMark.personId]):[];
  const value=validateReplacement(rs,classes,replacements,b.regularId,b.sourceId,today());const p=await get('people',value.personId);if(!ownPerson(u,p))fail('Participante fora do seu acesso.',403);if(u.role==='professor')fail('A reposição é aplicada pela gestão.',403);return json({ok:true,record:await write(u,'replacements',{...value,id:id(),reason:required(b.reason,'a justificativa',1000),actor:u.id},null,'aplicar reposição')});
 }
 if(b.action==='workshopChange'){
  const p=await get('people',str(b.personId,100)),fromId=str(b.fromId,100),toId=str(b.toId,100),reason=required(b.reason,'o motivo',2000);
  checkWorkshopChange(u,p,await rows('classes'),fromId,toId);
  if(isDirector(u))return json({ok:true,applied:true,record:await applyWorkshop(u,p,fromId,toId,reason)});
  if((await rows('requests')).some(r=>r.status==='pendente'&&r.operation==='workshopChange'&&r.recordId===p.id&&r.fromId===fromId))fail('Já existe solicitação pendente para este vínculo.',409);
  const request=await write(u,'requests',{id:id(),operation:'workshopChange',kind:'people',recordId:p.id,fromId,toId,label:p.name+' · '+(toId?'transferência de oficina':'remoção de oficina'),reason,requestedBy:u.id,requestedName:u.name,requestedAt:stamp(),status:'pendente'},null,'solicitar alteração de oficina');return json({ok:true,request,applied:false});
 }
 if(b.action==='decideVolunteer'){
  if(!isDirector(u))fail('Somente a direção pode aprovar.',403);
  if(!['aprovada','rejeitada'].includes(b.decision))fail('Decisão inválida.');
  if(!Array.isArray(b.ids)||!b.ids.length||b.ids.length>100)fail('Selecione até 100 solicitações.');
  const pending=(await rows('requests')).filter(r=>b.ids.includes(r.id));
  if(pending.length!==new Set(b.ids).size||pending.some(r=>r.status!=='pendente'||r.requestedBy!==b.volunteerId||!['workshopChange','postChangeReview'].includes(r.operation)))fail('Confira as solicitações deste voluntário.',409);
  const ordered=b.decision==='rejeitada'?[...pending].sort((a,b)=>String(b.requestedAt||'').localeCompare(String(a.requestedAt||''))):pending;
  const results=[];for(const r of ordered){try{if(r.operation==='postChangeReview'){await applyPostChangeDecision(u,r,b.decision,b.note||'')}else if(b.decision==='aprovada'){await applyWorkshop(u,await get('people',r.recordId),r.fromId,r.toId,r.reason,r)}else{await write(u,'requests',{...r,status:'rejeitada',decidedBy:u.id,decidedAt:stamp()},r,'rejeitar alteração de oficina')}results.push({id:r.id,ok:true})}catch(e:any){results.push({id:r.id,ok:false,error:e.message})}}
  return json({ok:true,results});
 }
 if(b.action==='requestDelete'){
  const kind=str(b.kind,30);if(!['people','classes','letters','gifts','health','sponsors'].includes(kind)||!can(u,'request',kind))fail('Solicitação não autorizada.',403);const r=await get(kind,b.id);await accessible(u,kind,r,true);if(isDirector(u)){if(kind==='classes'&&(await rows('people')).some(p=>p.classIds?.includes(r.id)))fail('Transfira os vínculos antes de arquivar a turma.');await write(u,kind,{...r,archiveReason:required(b.reason,'a justificativa',2000),archivedAt:stamp(),archivedBy:u.id},r,'arquivar pela direção',true);return json({ok:true,applied:true})}const pending=(await rows('requests')).some(x=>x.kind===kind&&x.recordId===r.id&&x.status==='pendente');if(pending)fail('Já existe solicitação pendente para este registro.');
  const request=await write(u,'requests',{id:id(),kind,recordId:r.id,label:r.name||r.type||r.id,reason:required(b.reason,'a justificativa',2000),requestedBy:u.id,requestedName:u.name,requestedAt:stamp(),status:'pendente'},null,'solicitar exclusão');await write(u,'notifications',{id:id(),profile:'daniel',text:'Nova solicitação de exclusão: '+request.label,created:stamp(),read:false,requestId:request.id},null,'notificar direção');return json({ok:true});
 }
 if(b.action==='decide'){
  if(!isDirector(u))fail('Somente a direção pode aprovar.',403);const r=await get('requests',b.id);if(!r||r.status!=='pendente')fail('Solicitação não está pendente.',409);if(!['aprovada','rejeitada'].includes(b.decision))fail('Decisão inválida.');
  if(r.operation==='postChangeReview'){await applyPostChangeDecision(u,r,b.decision,b.note||'');return json({ok:true,reverted:b.decision==='rejeitada'})}
  if(r.operation==='workshopChange'){if(b.decision==='aprovada')await applyWorkshop(u,await get('people',r.recordId),r.fromId,r.toId,r.reason,r);else await write(u,'requests',{...r,status:b.decision,decidedBy:u.id,decidedAt:stamp(),decisionNote:str(b.note,2000)},r,'decidir alteração de oficina');return json({ok:true})}
  if(b.decision==='aprovada'){if(b.confirmation!=='ARQUIVAR')fail('Digite ARQUIVAR para confirmar.');const target=await get(r.kind,r.recordId);if(!target||target.archived)fail('Registro já arquivado.',409);if(r.kind==='classes'&&(await rows('people')).some(p=>p.classIds?.includes(target.id)))fail('Transfira os vínculos antes de arquivar a turma.');await write(u,r.kind,{...target,archiveReason:r.reason,archivedAt:stamp(),archivedBy:u.id},target,'arquivar por aprovação',true)}
  await write(u,'requests',{...r,status:b.decision,decisionNote:str(b.note,2000),decidedBy:u.id,decidedAt:stamp()},r,'decidir solicitação');return json({ok:true});
 }
 if(b.action==='archives'){if(!isDirector(u))fail('Acesso não autorizado.',403);const records=(await db().prepare('SELECT kind,data,version FROM vps2_entities WHERE archived=1').all()).results.map((r:any)=>({kind:r.kind,...JSON.parse(r.data),version:r.version}));return json({records})}
 if(b.action==='restore'){if(!isDirector(u))fail('Acesso não autorizado.',403);const old=await get(b.kind,b.id);if(!old?.archived)fail('Registro não arquivado.');return json({ok:true,record:await write(u,b.kind,{...old,restoredAt:stamp()},old,'restaurar',false)})}
 if(b.action==='user'){if(b.data?.password&&String(b.data.password).length>=6){b.data.passwordHash=await hashPassword(String(b.data.password));}if(b.data)delete b.data.password;
  if(!isDirector(u))fail('Somente a direção pode alterar acessos.',403);const old=await get('users',b.data?.id);if(!old)fail('Perfil de teste não encontrado.');if(old.id==='daniel'&&(b.data.role!=='diretor'||b.data.active===false))fail('A direção deve manter seu acesso ativo.');const allowed=['gestao','acompanhamento','professor','consulta','estagiario'];if(!(old.id==='daniel'&&b.data.role==='diretor')&&!allowed.includes(b.data.role))fail('Perfil inválido.');const email=str(b.data.email??old.email,254).toLowerCase();if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('E-mail inválido.');if(email&&(await rows('users')).some(x=>x.id!==old.id&&x.email===email))fail('Conta já vinculada a outro perfil.');if(b.data.birth&&(!validDay(b.data.birth)||b.data.birth>=today()))fail('Nascimento inválido.');if(b.data.cpf&&b.data.cpf!==old.cpf&&!validCPF(String(b.data.cpf)))fail('CPF inválido.');const groups=Array.isArray(b.data.groups)?b.data.groups:[];const classes=await rows('classes');if(groups.some((g:string)=>!classes.some(c=>c.id===g)))fail('Turma inválida.');const saved=await write(u,'users',{...old,version:b.data.version,name:required(b.data.name??old.name,'o nome',150),birth:str(b.data.birth??old.birth,10),cpf:str(b.data.cpf??old.cpf,20),phone:str(b.data.phone??old.phone,100),notes:str(b.data.notes??old.notes,3000),role:b.data.role,email,groups,active:!!b.data.active,passwordHash:b.data.passwordHash??old.passwordHash},old,'alterar permissão');const {passwordHash,...safeRecord}=saved as any;return json({ok:true,record:{...safeRecord,hasPassword:Boolean(passwordHash)}});
 }
 if(['importPreview','importApply'].includes(b.action)){
  const kind=str(b.kind,30);if(!['people','attendance','letters','gifts','health'].includes(kind)||!can(u,'import',kind))fail('Importação não autorizada.',403);const existing=await rows(kind),ps=await rows('people');const revision=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({kind,rows:b.rows,existing:existing.map(x=>[x.id,x.version]),people:ps.map(x=>[x.id,x.version])}))))).map(x=>x.toString(16).padStart(2,'0')).join('');if(b.action==='importApply'&&b.revision!==revision)fail('A base mudou desde a prévia. Confira a planilha novamente antes de importar.',409);const result=parseImport(kind,b.rows,ps,existing);const checked:any[]=[];
  for(const item of result.plan)try{const old=existing.find(x=>x.id===item.data.id);checked.push({...item,data:await validate(u,kind,item.data,old)})}catch(e:any){result.errors.push({line:item.line,message:e.message})}
  if(b.action==='importPreview')return json({revision,plan:checked.map(x=>({line:x.line,label:x.label,code:x.code,operation:x.operation,details:kind==='letters'?{carta:x.data.letterCode,tipo:x.data.type,situacao:x.data.status,prazo:x.data.due}:kind==='gifts'?{presente:x.data.giftCode,situacao:x.data.status,pendencias:x.data.pending,prazo:x.data.due,campos:JSON.stringify(x.data.legacyFields)}:kind==='health'?{data:x.data.day,profissional:x.data.professional,tipo:x.data.type,necessidade:x.data.needs,encaminhamento:x.data.referral,observacoes:x.data.notes,situacao:x.data.status,retorno:x.data.nextDay}:null})),errors:result.errors});
  if(result.errors.length||b.confirm!==true)fail('Corrija os problemas e confirme a prévia antes de importar.');let applied=0;
  try{for(const item of checked){const oldItem=existing.find(x=>x.id===item.data.id);const savedItem=await write(u,kind,item.data,oldItem,'importar planilha');if(isAnaActor(u)){await recordPostChangeReview(u,{kind,recordId:savedItem.id,label:`Importação (${kind}) · ${item.label||item.code||savedItem.id}`,summary:summarizePostChange(kind,oldItem,savedItem),beforeData:oldItem||null,afterData:savedItem,isCreate:!oldItem})}applied++}}catch(e:any){return json({error:e.message,applied,total:checked.length,partial:applied>0},e.status||409)}if(kind==='attendance')await syncCompensation(u,checked.map(x=>x.data.personId));return json({ok:true,applied});
 }
 if(b.action==='saveBrRegistration'){
  if(!can(u,'save','brRegistrations'))fail('Você não pode editar inscrições BR.',403);
  const input=b.data||{};const old=input.id?await get('brRegistrations',input.id):null;
  if(old?.archived)fail('Inscrição arquivada.',409);
  const allPeople=await rows('people',true),allRegs=await rows('brRegistrations',true);
  const activePeople=allPeople.filter(p=>!p.archived);
  const activeRegs=allRegs.filter(r=>!r.archived&&!r.isTest);
  const locked=!!old?.codeLocked||old?.status==='ativo';
  const rawCodeProvided=input.codeBr!==undefined;
  let codeBr=normalizeBrCodeInput(rawCodeProvided?input.codeBr:old?.codeBr);
  if(locked&&old?.codeBr&&codeBr!==old.codeBr)fail('O código BR já foi ativado e não pode mais ser alterado.');
  const draftCheck={...BR_DEFAULTS,...old,...input,codeBr};
  const comp=evaluateBrCompleteness(draftCheck,today());
  // Pending pre-registrations stay with blank BR so they don't reserve codes in the queue.
  // Once complete (and not explicitly cleared by the user), auto-assign the next available BR (gaps first, then max+1).
  if(!codeBr&&!input.isTest&&!old?.isTest&&comp.isComplete&&!b.keepBlankCode){
   codeBr=nextBrCode(activePeople,activeRegs);
  }
  if(codeBr&&!input.isTest&&!old?.isTest&&!/^BR0665\d+$/.test(codeBr))fail('Use o formato BR0665 seguido de números (ex.: BR066500382).');
  if(codeBr&&!input.isTest&&!old?.isTest){
   const dupReg=activeRegs.find(r=>r.id!==old?.id&&String(r.codeBr||'').toUpperCase()===codeBr);
   const dupPerson=activePeople.find(p=>String(p.codeBr||'').toUpperCase()===codeBr&&p.id!==old?.linkedPersonId);
   if(dupReg||dupPerson)fail(`O código ${codeBr} já está em uso por outro cadastro.`);
  }
  const at=stamp();
  const nextHousehold=Array.isArray(input.household??old?.household)?(input.household??old?.household).map((m:any)=>m&&m.source==='child'?{...m,codeBr}:m):[];
  const rawCompletedBy=str(input.completedBy??old?.completedBy??brDefaultStaffName(u),150);
  const rawPpiInterviewer=str(input.ppiInterviewer??old?.ppiInterviewer??brDefaultStaffName(u),150);
  const rawWitnessName=str(input.witnessName??old?.witnessName??'',150);
  const filledByBia=(!old&&isBiaActor(u))||isBiaStaffName(rawCompletedBy)||isBiaStaffName(rawPpiInterviewer)||isBiaStaffName(rawWitnessName);
  const completedBy=normalizeBrStaffName(rawCompletedBy,'Daniel Tenório');
  const ppiInterviewer=normalizeBrStaffName(rawPpiInterviewer,completedBy);
  const witnessName=rawWitnessName?normalizeBrStaffName(rawWitnessName,'Daniel Tenório'):(filledByBia?'Daniel Tenório':'');
  const rawLastFilledByName=input.lastFilledByName??old?.lastFilledByName;
  const next={...BR_DEFAULTS,...old,...input,id:old?.id||id(),codeBr,household:nextHousehold,status:old?.status||'pré-cadastro',codeLocked:locked,createdAt:old?.createdAt||at,updatedAt:at,updatedBy:u.id,completedBy,ppiInterviewer,witnessName,...(rawLastFilledByName?{lastFilledByName:normalizeBrStaffName(rawLastFilledByName,'Daniel Tenório')}:{}),completedOn:str(input.completedOn??old?.completedOn??today(),10)};
  delete next.derived;
  const saved=await write(u,'brRegistrations',next,old,old?'atualizar inscrição BR':'criar inscrição BR');
  if(isAnaActor(u)){
   await recordPostChangeReview(u,{kind:'brRegistrations',recordId:saved.id,label:`Inscrição BR · ${saved.name||'Sem nome'}${saved.codeBr?` (${saved.codeBr})`:''}`,summary:summarizePostChange('brRegistrations',old,saved),beforeData:old,afterData:saved,isCreate:!old});
  }
  const syncedSiblings:Array<{id:string;codeBr:string;name:string}>=[];
  const touchedRegs:any[]=[saved];
  if(b.syncFamily!==false&&!saved.isTest){
   const activeRegs=allRegs.filter(r=>!r.archived&&!r.isTest&&r.id!==saved.id);
   const sibMatches=findMatchingFamilyRecords(saved,activeRegs,[]);
   for(const sib of sibMatches){
    if(sib.sourceKind!=='br')continue;
    const merged=applySharedFamilyData(sib.record,{sourceKind:'br',id:saved.id,code:saved.codeBr||'',name:saved.name||'',record:saved},today(),{overwrite:true});
    if(merged.appliedFields.length>0){
     const updatedSib:any={...merged.next,updatedAt:at,updatedBy:u.id};
     delete updatedSib.derived;
     const savedSib=await write(u,'brRegistrations',updatedSib,sib.record,`sincronizar núcleo familiar a partir de ${saved.codeBr||saved.name}`);
     touchedRegs.push(savedSib);
     syncedSiblings.push({id:sib.record.id,codeBr:sib.record.codeBr||'',name:sib.record.name||''});
    }
   }
  }
  const sharedAddrLine=brAddressLine(saved);
  const sharedPhone=str(saved.guardianPhone||saved.motherPhone||saved.fatherPhone,100);
  if((sharedAddrLine||sharedPhone)&&!saved.isTest){
   for(const regItem of touchedRegs){
    const person=activePeople.find(p=>(regItem.linkedPersonId&&p.id===regItem.linkedPersonId)||(regItem.codeBr&&p.codeBr===regItem.codeBr));
    if(!person)continue;
    const nextP:any={...person};let ch=false;
    if(sharedAddrLine&&person.address!==sharedAddrLine){nextP.address=sharedAddrLine;ch=true}
    if(sharedPhone&&person.phone!==sharedPhone){nextP.phone=sharedPhone;ch=true}
    if(ch)await write(u,'people',nextP,person,`sincronizar endereço/telefone via inscrição BR de ${saved.name}`);
   }
  }
  return json({ok:true,record:saved,syncedSiblings});
 }
 if(b.action==='activateBrRegistration'){
  if(!(isDirector(u)||['doje','valeria','jonathas'].includes(u.username||u.id)))fail('Somente direção ou gestão pode ativar inscrições BR.',403);
  const reg=await get('brRegistrations',str(b.id,100));if(!reg||reg.archived)fail('Inscrição BR não encontrada.',404);
  if(reg.isTest)fail('Registros de teste não podem ser ativados como participantes.');
  if(reg.status==='ativo'&&reg.linkedPersonId)fail('Esta inscrição já foi ativada.',409);
  if(reg.status==='migrado_vps')fail('Esta inscrição já foi migrada para o VPS.',409);
  const childName=required(reg.name,'o nome da criança na inscrição antes de ativar',150);
  const allPeople=await rows('people',true),allRegs=await rows('brRegistrations',true),classes=await rows('classes');
  const codeBr=str(reg.codeBr,30).toUpperCase()||nextBrCode(allPeople,allRegs);
  if(!/^BR0665\d+$/.test(codeBr))fail('Código BR inválido para ativação.');
  const classIds=Array.isArray(b.classIds)?[...new Set(b.classIds.filter((cid:string)=>classes.some(c=>c.id===cid)))]:[];
  const existingPerson=allPeople.find(p=>p.codeBr===codeBr||p.id===codeBr);
  const at=stamp();
  const guardianIsMother=String(reg.guardianIsMother||'Sim').toLowerCase()==='sim';
  const personPayload={...(existingPerson||{}),id:existingPerson?.id||codeBr,name:childName,codeBr,codeLocked:true,codeVps:existingPerson?.codeVps||'',birth:str(reg.birth,10),sex:normalizeSex(reg.sex),programs:determineBrPrograms(reg,today()),classIds:classIds.length?classIds:(existingPerson?.classIds||[]),status:'ativo',guardian:str(reg.guardianName||(guardianIsMother?reg.motherName:''),200),mother:str(reg.motherName,200),father:str(reg.fatherName,200),phone:str(reg.guardianPhone||reg.motherPhone||reg.fatherPhone,100),email:str(reg.contactEmail,254),address:brAddressLine(reg),sus:str(reg.sus,60),sponsorshipConsent:'autorizado',notes:str([existingPerson?.notes,reg.generalComments,reg.observations].filter(Boolean).join('\n'),3000),brRegistrationId:reg.id,activatedAt:at,activatedBy:u.id};
  delete personPayload.version;delete personPayload.archived;
  const updatedReg={...reg,codeBr,codeLocked:true,status:'ativo',linkedPersonId:personPayload.id,activatedAt:at,activatedBy:u.id,updatedAt:at,updatedBy:u.id};
  delete updatedReg.version;delete updatedReg.archived;delete updatedReg.derived;
  const stmts:any[]=[];
  if(existingPerson)stmts.push(db().prepare('UPDATE vps2_entities SET data=?,version=version+1,archived=0,updated=? WHERE id=?').bind(JSON.stringify(personPayload),at,'people:'+personPayload.id));
  else stmts.push(db().prepare('INSERT INTO vps2_entities(id,kind,data,version,archived,updated) VALUES(?,?,?,1,0,?)').bind('people:'+personPayload.id,'people',JSON.stringify(personPayload),at));
  stmts.push(db().prepare('UPDATE vps2_entities SET data=?,version=version+1,archived=0,updated=? WHERE id=? AND version=?').bind(JSON.stringify(updatedReg),at,'brRegistrations:'+reg.id,reg.version));
  for(const cid of classIds){const linkId=id();stmts.push(db().prepare('INSERT INTO vps2_entities(id,kind,data,version,archived,updated) VALUES(?,?,?,1,0,?)').bind('enrollments:'+linkId,'enrollments',JSON.stringify({id:linkId,personId:personPayload.id,groupId:cid,status:'ativo',startedAt:at,changeReason:'Ativação de inscrição BR'}),at))}
  stmts.push(auditStatement(u,'ativar inscrição BR','brRegistrations',reg.id,reg,updatedReg,false));
  const res=await db().batch(stmts);if(!res[1].meta.changes)fail('A inscrição mudou em outra tela. Recarregue antes de ativar.',409);
  return json({ok:true,person:personPayload,registration:updatedReg});
 }
 if(b.action==='migrateBrToVps'){
  if(!(isDirector(u)||['doje','valeria','jonathas'].includes(u.username||u.id)))fail('Somente direção ou gestão pode migrar inscrições para o VPS.',403);
  const reg=await get('brRegistrations',str(b.id,100));if(!reg)fail('Inscrição não encontrada.',404);
  if(reg.isTest)fail('Registros de teste não podem ser migrados.');
  if(reg.status==='ativo')fail('Inscrição já ativa no BR. Não pode ser migrada como não aceita.',409);
  if(reg.status==='migrado_vps'&&reg.linkedPersonId)fail('Esta inscrição já foi migrada para o VPS.',409);
  const childName=required(reg.name,'o nome da criança antes de migrar para o VPS',150);
  const allPeople=await rows('people',true),classes=await rows('classes');
  const codeVps=nextVpsCode(allPeople);
  const classIds=Array.isArray(b.classIds)?[...new Set(b.classIds.filter((cid:string)=>classes.some(c=>c.id===cid)))]:[];
  const at=stamp(),personId=codeVps;
  const guardianIsMother=String(reg.guardianIsMother||'Sim').toLowerCase()==='sim';
  const personPayload={id:personId,name:childName,codeBr:'',codeVps,birth:str(reg.birth,10),sex:normalizeSex(reg.sex),programs:['VPS'],classIds,status:'ativo',guardian:str(reg.guardianName||(guardianIsMother?reg.motherName:''),200),mother:str(reg.motherName,200),father:str(reg.fatherName,200),phone:str(reg.guardianPhone||reg.motherPhone||reg.fatherPhone,100),email:str(reg.contactEmail,254),address:brAddressLine(reg),sus:str(reg.sus,60),sponsorshipConsent:'pendente',notes:str(['Migrado de pré-cadastro BR ('+(reg.codeBr||'sem código')+') para o programa próprio VPS.',str(b.reason,500),reg.generalComments,reg.observations].filter(Boolean).join('\n'),3000),migratedFromBrId:reg.id,migratedAt:at,migratedBy:u.id};
  const updatedReg={...reg,status:'migrado_vps',linkedPersonId:personId,migratedCodeVps:codeVps,migrationReason:str(b.reason,1000),migratedAt:at,migratedBy:u.id,updatedAt:at,updatedBy:u.id};
  delete updatedReg.version;delete updatedReg.archived;delete updatedReg.derived;
  const stmts:any[]=[
   db().prepare('INSERT INTO vps2_entities(id,kind,data,version,archived,updated) VALUES(?,?,?,1,0,?)').bind('people:'+personId,'people',JSON.stringify(personPayload),at),
   db().prepare('UPDATE vps2_entities SET data=?,version=version+1,archived=0,updated=? WHERE id=? AND version=?').bind(JSON.stringify(updatedReg),at,'brRegistrations:'+reg.id,reg.version),
   auditStatement(u,'migrar inscrição BR para VPS','brRegistrations',reg.id,reg,updatedReg,false)
  ];
  for(const cid of classIds){const linkId=id();stmts.push(db().prepare('INSERT INTO vps2_entities(id,kind,data,version,archived,updated) VALUES(?,?,?,1,0,?)').bind('enrollments:'+linkId,'enrollments',JSON.stringify({id:linkId,personId,groupId:cid,status:'ativo',startedAt:at,changeReason:'Migração de pré-cadastro BR para VPS'}),at))}
  const res=await db().batch(stmts);if(!res[1].meta.changes)fail('A inscrição mudou em outra tela. Recarregue antes de migrar.',409);
  return json({ok:true,person:personPayload,registration:updatedReg});
 }
 if(b.action==='archiveBrRegistration'){
  if(!(isDirector(u)||['doje','valeria','jonathas'].includes(u.username||u.id)))fail('Ação não autorizada.',403);
  const reg=await get('brRegistrations',str(b.id,100));if(!reg)fail('Inscrição não encontrada.',404);
  if(reg.status==='ativo')fail('Inscrição já ativada no BR não pode ser marcada como não aceita.',409);
  const nextStatus=b.restore?'pré-cadastro':'arquivado';
  const at=stamp();
  const next={...reg,status:nextStatus,archiveReason:b.restore?'':str(b.reason||'Não aceito / arquivado para migração ao VPS',1000),updatedAt:at,updatedBy:u.id};
  delete next.derived;
  return json({ok:true,record:await write(u,'brRegistrations',next,reg,b.restore?'reabrir inscrição BR':'arquivar inscrição BR')});
 }
 if(b.action==='saveProfileUpdate'){
  const old=await get('profileUpdates',str(b.id,100));if(!old||old.archived)fail('Pendência não encontrada.',404);
  const person=old.personId?await get('people',old.personId):null;
  if(u.role==='professor'&&(!person||!ownPerson(u,person)))fail('Participante fora das suas turmas.',403);
  const canManage=can(u,'save','profileUpdates');
  if(!canManage&&u.role!=='professor')fail('Você não pode alterar pendências.',403);
  let nextStatus=str(b.status||old.status,30);
  if(!['pending','reported','completed'].includes(nextStatus))fail('Situação de pendência inválida.');
  if(!canManage&&nextStatus==='completed')nextStatus='reported';
  const at=stamp();
  const doneItems=Array.isArray(b.doneItems)?[...new Set(b.doneItems.map((x:any)=>str(x,150)).filter(Boolean))]:(old.doneItems||[]);
  const needs=Array.isArray(b.needs)&&canManage?[...new Set(b.needs.map((x:any)=>str(x,150)).filter(Boolean))]:(old.needs||[]);
  const next={...old,version:b.version??old.version,status:nextStatus,needs,doneItems,comments:str(b.comments??old.comments,3000),completionMethod:str(b.completionMethod??old.completionMethod??(nextStatus==='completed'?'conferência da direção':nextStatus==='reported'?'informado pela equipe':''),200),completedAt:nextStatus==='completed'?(old.completedAt||at):'',updatedAt:at,updatedBy:u.id,completionEvidence:nextStatus==='completed'?{complete:true,done:needs.length?needs:doneItems,open:[],reviewedAt:at,reviewedBy:u.id}:old.completionEvidence};
  return json({ok:true,record:await write(u,'profileUpdates',next,old,nextStatus==='completed'?'concluir atualização cadastral':nextStatus==='reported'?'informar atualização concluída':'atualizar pendência cadastral')});
 }
 if(b.action==='createProfileUpdate'){
  if(!can(u,'save','profileUpdates'))fail('Somente direção, gestão ou acompanhamento pode registrar pendências.',403);
  const p=await get('people',required(b.personId,'o participante',100));if(!p||p.archived)fail('Participante não encontrado.',404);
  const needs=Array.isArray(b.needs)?[...new Set(b.needs.map((x:any)=>str(x,150)).filter(Boolean))]:[];
  if(!needs.length)fail('Selecione ao menos um item pendente (foto, peso/altura, escolaridade, etc.).');
  const at=stamp();
  const next={id:id(),personId:p.id,code:p.codeBr||p.codeVps||'',name:p.name,reviewStatus:str(b.reviewStatus||'Returned to FCP',80),lastPhotoDate:str(b.lastPhotoDate,20),returnReasons:str(b.returnReasons,500),comments:str(b.comments,3000),sourceDate:today(),status:'pending',needs,doneItems:[],completedAt:'',updatedAt:at,updatedBy:u.id,completionEvidence:null,completionMethod:''};
  return json({ok:true,record:await write(u,'profileUpdates',next,null,'registrar pendência cadastral')});
 }
 if(b.action==='prepareEmail'){
  if(!can(u,'save','letters'))fail('Ação não autorizada.',403);return json({error:'O envio externo ainda não está conectado neste ambiente. A carta continua preservada em sua situação atual; use o documento gerado para validar o fluxo.'},409);
 }
 if(b.action==='sendVpsLetterEmail'){
  if(!can(u,'save','letters')||u.role==='professor')fail('Somente direção, gestão ou acompanhamento pode enviar cartas por e-mail.',403);
  const letter=await get('letters',str(b.id,100));if(!letter||letter.archived)fail('Carta não encontrada.',404);
  if(letter.program!=='VPS')fail('O envio direto por e-mail é exclusivo do programa VPS.',400);
  const person=await get('people',letter.personId);if(!person||person.archived)fail('Participante não encontrado.',404);
  const sponsors=await rows('sponsors');
  const sponsor=(b.sponsorId?sponsors.find((sp:any)=>sp.id===b.sponsorId):null)||(letter.sponsorId?sponsors.find((sp:any)=>sp.id===letter.sponsorId):null)||sponsors.find((sp:any)=>(sp.personIds||[]).includes(person.id))||null;
  const toEmail=str(b.toEmail||sponsor?.email||'',254);
  if(!toEmail||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail))fail('Informe um e-mail válido do padrinho ou madrinha.');
  const attachments:{filename:string;contentType:string;contentBase64:string}[]=[];
  let attachmentKind:'pdf'|'image'='pdf';
  let savedFileId='';
  if(b.mode==='file_attach'&&b.fileId){
   if(!env.BUCKET)fail('Armazenamento indisponível.',503);
   const meta:any=await db().prepare("SELECT * FROM vps2_files WHERE id=? AND kind='letters' AND record_id=?").bind(str(b.fileId,100),letter.id).first();
   if(!meta)fail('Anexo não encontrado nesta carta.',404);
   const obj=await env.BUCKET!.get(meta.storage_key);if(!obj)fail('Arquivo do anexo não encontrado.',404);
   const arrBuf=await new Response(obj!.body).arrayBuffer();
   const b64=Buffer.from(arrBuf).toString('base64');
   attachmentKind=/^image\//i.test(meta.mime||'')?'image':'pdf';
   attachments.push({filename:meta.name||`${letter.letterCode||letter.id}.pdf`,contentType:meta.mime||'application/pdf',contentBase64:b64});
  }else if(b.generatedPdfBase64){
   const rawB64=String(b.generatedPdfBase64||'').replace(/^data:[^;]+;base64,/,'').trim();
   const pdfBuf=Buffer.from(rawB64,'base64');
   if(pdfBuf.length<100||pdfBuf.length>5*1024*1024||pdfBuf.subarray(0,5).toString('ascii')!=='%PDF-')fail('PDF gerado inválido.');
   const filename=str(b.generatedFilename||`${letter.letterCode||letter.id}.pdf`,150).replace(/[\r\n]/g,'');
   attachments.push({filename,contentType:'application/pdf',contentBase64:rawB64});
   if(env.BUCKET){
    savedFileId=id();
    const storageKey='vps2/letters/'+letter.id+'/'+savedFileId;
    await env.BUCKET!.put(storageKey,new Uint8Array(pdfBuf),{httpMetadata:{contentType:'application/pdf'}});
    await db().batch([
     db().prepare('INSERT INTO vps2_files(id,kind,record_id,name,mime,size,storage_key,actor,created) VALUES(?,?,?,?,?,?,?,?,?)').bind(savedFileId,'letters',letter.id,filename,'application/pdf',pdfBuf.length,storageKey,u.identity,stamp()),
     auditStatement(u,'gerar PDF da carta VPS','letters',letter.id,null,{fileId:savedFileId,name:filename,size:pdfBuf.length})
    ]);
   }
  }else{
   fail('Envie o texto da carta para gerar o PDF ou selecione um anexo (JPEG/PNG/PDF).');
  }
  const built=buildVpsLetterEmail({
   letterType:letter.type,
   letterCode:letter.letterCode||letter.id,
   participantName:person.name,
   participantCode:person.codeVps||person.codeBr||'',
   participantSex:person.sex||'',
   sponsorName:str(b.sponsorName||sponsor?.name||'Padrinho / Madrinha',150),
   attachmentKind,
   customNote:str(b.customNote,1000),
  });
  const finalSubject=str(b.subject||built.subject,240);
  const finalText=str(b.emailText||built.text,12000);
  const sendRes=await sendExternalEmail({to:toEmail,subject:finalSubject,text:finalText,html:built.html,attachments});
  if(!sendRes.ok){
   return json({error:sendRes.error,configured:sendRes.configured,savedFileId:savedFileId||undefined},sendRes.configured?502:409);
  }
  const nextLetter={
   ...letter,
   status:'enviada',
   body:b.body!==undefined?str(b.body,10000):letter.body,
   verse:b.verse!==undefined?str(b.verse,400):letter.verse,
   sponsorId:sponsor?.id||letter.sponsorId||'',
   sentAt:stamp(),
   sentTo:toEmail,
   sentProvider:sendRes.provider,
   sentMessageId:sendRes.messageId||'',
  };
  const updated=await write(u,'letters',nextLetter,letter,'enviar carta VPS por e-mail');
  return json({ok:true,sentTo:toEmail,provider:sendRes.provider,messageId:sendRes.messageId,savedFileId:savedFileId||undefined,record:updated});
 }
 if(b.action==='sendSponsorMessage'){
  if(!can(u,'save','sponsors'))fail('Você não pode enviar mensagens para padrinhos.',403);
  const sponsor=await get('sponsors',str(b.sponsorId,100));
  if(!sponsor||sponsor.archived)fail('Padrinho não encontrado.',404);
  const toEmail=str(b.toEmail||sponsor.email,254).toLowerCase();
  if(!toEmail||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail))fail('Informe um e-mail válido para o padrinho.');
  const subject=required(b.subject||'Convite Especial: Culto de Natal · Projeto Viva para Servir','o assunto',200);
  const text=required(b.text,'a mensagem',12000);
  const escHtml=(v:string)=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const htmlBody=text.split(/\n{2,}/).map(p=>`<p style="margin:0 0 14px;line-height:1.65;color:#1f2430;font-size:15px;">${escHtml(p).replace(/\n/g,'<br/>')}</p>`).join('');
  const html=`<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#f5f3fa;font-family:'Segoe UI',Arial,sans-serif;"><div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e7e1f4;"><div style="background:linear-gradient(135deg,#533481,#7b52b8);padding:24px 28px;color:#ffffff;"><div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.85;">Projeto Viva para Servir</div><h1 style="margin:6px 0 0;font-size:21px;font-weight:700;">${escHtml(subject)}</h1></div><div style="padding:26px 28px;">${htmlBody}<div style="margin-top:22px;padding-top:16px;border-top:1px solid #ece7f6;display:flex;gap:12px;flex-wrap:wrap;"><a href="https://wa.me/5582987864817" style="display:inline-block;background:#15803d;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:999px;font-weight:600;font-size:14px;">Falar no WhatsApp · (82) 98786-4817</a><a href="https://vivaparaservir.com/" style="display:inline-block;background:#6743a2;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:999px;font-weight:600;font-size:14px;">Site Viva para Servir</a></div></div></div></body></html>`;
  const sendRes=await sendExternalEmail({to:toEmail,subject,text,html});
  if(!sendRes.ok){
   return json({error:sendRes.error,configured:sendRes.configured},sendRes.configured?502:409);
  }
  await db().batch([auditStatement(u,'enviar convite/mensagem ao padrinho','sponsors',sponsor.id,null,{to:toEmail,subject})]);
  return json({ok:true,provider:sendRes.provider,messageId:sendRes.messageId,savedToSent:sendRes.savedToSent,sentWarning:sendRes.sentWarning});
 }
 if(b.action==='deleteVpsLetters'){
  if(!can(u,'save','letters')||u.role==='professor')fail('Somente direção, gestão ou acompanhamento pode excluir cartas VPS.',403);
  const rawIds=Array.isArray(b.ids)?b.ids:(b.id?[b.id]:[]);
  const targetIds=[...new Set(rawIds.map((x:any)=>str(x,100)).filter(Boolean))];
  if(!targetIds.length||targetIds.length>100)fail('Selecione de 1 a 100 cartas VPS para excluir.');
  const activeLetters=await rows('letters');
  const activePeople=await rows('people');
  const peopleById=new Map<string,any>(activePeople.map((p:any)=>[p.id,p]));
  const targets=targetIds.map(tid=>activeLetters.find((l:any)=>l.id===tid)).filter(Boolean) as any[];
  if(targets.length!==targetIds.length)fail('Uma ou mais cartas selecionadas não foram encontradas.',404);
  if(targets.some((l:any)=>String(l.program||'').toUpperCase()!=='VPS'))fail('A exclusão com renumeração automática é exclusiva de cartas do programa VPS.',400);
  const renumberPlan=planVpsLetterRenumbering(targets,activeLetters,peopleById);
  const at=stamp();
  const stmts:any[]=[];
  const storageKeysToDelete:string[]=[];
  for(const del of targets){
   const delFiles=(await db().prepare("SELECT id,storage_key FROM vps2_files WHERE kind='letters' AND record_id=?").bind(del.id).all()).results as any[];
   for(const f of delFiles)if(f.storage_key)storageKeysToDelete.push(f.storage_key);
   stmts.push(db().prepare("DELETE FROM vps2_files WHERE kind='letters' AND record_id=?").bind(del.id));
   stmts.push(db().prepare("DELETE FROM vps2_entities WHERE id=? AND kind='letters'").bind('letters:'+del.id));
   stmts.push(auditStatement(u,'excluir carta VPS','letters',del.id,del,{deletedCode:del.letterCode||del.code||'',program:'VPS'},false));
  }
  const allRequests=await rows('requests');
  for(const ch of renumberPlan){
   const updatedLetter:any={...ch.letter,letterCode:ch.newCode,updatedAt:at,updatedBy:u.id};
   if(updatedLetter.code&&String(updatedLetter.code).toUpperCase()===ch.oldCode.toUpperCase())updatedLetter.code=ch.newCode;
   if(updatedLetter.legacyFields&&typeof updatedLetter.legacyFields==='object'){
    const lf:Record<string,any>={...updatedLetter.legacyFields};
    for(const [k,v] of Object.entries(lf)){
     if(typeof v==='string'&&v.toUpperCase().includes(ch.oldCode.toUpperCase()))lf[k]=replaceLetterCodeText(v,ch.oldCode,ch.newCode);
    }
    updatedLetter.legacyFields=lf;
   }
   delete updatedLetter.version;delete updatedLetter.archived;
   stmts.push(db().prepare("UPDATE vps2_entities SET data=?,version=version+1,updated=? WHERE id=? AND kind='letters'").bind(JSON.stringify(updatedLetter),at,'letters:'+ch.letter.id));
   const sibFiles=(await db().prepare("SELECT id,name FROM vps2_files WHERE kind='letters' AND record_id=?").bind(ch.letter.id).all()).results as any[];
   for(const sf of sibFiles){
    const nextName=replaceLetterCodeText(sf.name||'',ch.oldCode,ch.newCode);
    if(nextName!==sf.name){
     stmts.push(db().prepare('UPDATE vps2_files SET name=? WHERE id=?').bind(nextName,sf.id));
    }
   }
   for(const reqRow of allRequests.filter((r:any)=>r.kind==='letters'&&r.recordId===ch.letter.id&&typeof r.label==='string'&&r.label.toUpperCase().includes(ch.oldCode.toUpperCase()))){
    const nextReq={...reqRow,label:replaceLetterCodeText(reqRow.label,ch.oldCode,ch.newCode)};
    delete nextReq.version;delete nextReq.archived;
    stmts.push(db().prepare("UPDATE vps2_entities SET data=?,version=version+1,updated=? WHERE id=? AND kind='requests'").bind(JSON.stringify(nextReq),at,'requests:'+reqRow.id));
   }
   stmts.push(auditStatement(u,'renumerar carta VPS','letters',ch.letter.id,{letterCode:ch.oldCode},{letterCode:ch.newCode},false));
  }
  await db().batch(stmts);
  if(env.BUCKET&&storageKeysToDelete.length){
   for(const sk of storageKeysToDelete){
    try{await env.BUCKET.delete(sk);}catch{}
   }
  }
  return json({
   ok:true,
   deleted:targets.map((t:any)=>({id:t.id,letterCode:t.letterCode||t.code||''})),
   renumbered:renumberPlan.map(c=>({id:c.letter.id,oldCode:c.oldCode,newCode:c.newCode})),
  });
 }
 fail('Ação não encontrada.',404);
 }catch(e:any){return json({error:e.message||'Não foi possível concluir.',...e.partial},e.status||400)}}

export async function files(req:Request){try{
 const u=await actor(req);if(!env.BUCKET)fail('Armazenamento indisponível.',503);const url=new URL(req.url);
 if(req.method==='GET'){const photo=url.searchParams.get('photo');if(photo){const p=await get('people',photo);await accessible(u,'people',p);const meta:any=await db().prepare("SELECT * FROM vps2_files WHERE kind='people' AND record_id=? ORDER BY created DESC LIMIT 1").bind(photo).first();if(!meta)fail('Foto não encontrada.',404);const etag=`"${meta.id}"`;const cacheHeaders={'Cache-Control':'private, max-age=2592000, stale-while-revalidate=86400','ETag':etag,'X-Content-Type-Options':'nosniff'};if(req.headers.get('if-none-match')===etag)return new Response(null,{status:304,headers:cacheHeaders});const obj=await env.BUCKET!.get(meta.storage_key);if(!obj)fail('Foto não encontrada.',404);return new Response(obj!.body,{headers:{'Content-Type':meta.mime,...cacheHeaders}})}const file:any=await db().prepare('SELECT * FROM vps2_files WHERE id=?').bind(url.searchParams.get('id')||'').first();if(!file)fail('Arquivo não encontrado.',404);await accessible(u,file.kind,await get(file.kind,file.record_id));const etag=`"${file.id}"`;const inline=url.searchParams.get('inline')==='1'&&file.mime==='application/pdf';const fileHeaders={'Cache-Control':'private, max-age=604800','ETag':etag,'Content-Disposition':`${inline?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,'X-Content-Type-Options':'nosniff'};if(req.headers.get('if-none-match')===etag)return new Response(null,{status:304,headers:fileHeaders});const obj=await env.BUCKET!.get(file.storage_key);if(!obj)fail('Arquivo não encontrado.',404);return new Response(obj!.body,{headers:{'Content-Type':file.mime,...fileHeaders}})}
 if(req.method!=='POST')fail('Método não permitido.',405);if(!isSameOrigin(req,url))fail('Origem não autorizada.',403);const form=await req.formData(),kind=String(form.get('kind')),recordId=String(form.get('recordId'));
 if(kind==='people'){
  if(!can(u,'save','people'))fail('Você não pode alterar fotos de participantes.',403);
  const p=await get('people',recordId);
  await accessible(u,'people',p,true);
  const file=form.get('file');if(!(file instanceof File)||file.size<1||file.size>10*1024*1024)fail('Envie uma foto JPEG, PNG ou WebP com até 10 MB.');
  const upload=file as File;const bytes=new Uint8Array(await upload.arrayBuffer());
  let mime='',ext='jpg';
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255){mime='image/jpeg';ext='jpg';}
  else if(bytes.slice(0,8).join(',')==='137,80,78,71,13,10,26,10'){mime='image/png';ext='png';}
  else if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP'){mime='image/webp';ext='webp';}
  else fail('O arquivo enviado não é uma imagem JPEG, PNG ou WebP válida.');
  const fileId=id(),at=stamp(),key=`vps2/people/${recordId}/photo-${fileId}.${ext}`,name=`${recordId}.${ext}`;
  await env.BUCKET!.put(key,bytes,{httpMetadata:{contentType:mime}});
  try{
   const updatedPerson={...p,hasPhoto:true,photoUpdatedAt:at};
   delete updatedPerson.version;delete updatedPerson.archived;
   const photoBatch:any[]=[];
   if(!isAnaActor(u)){photoBatch.push(db().prepare("DELETE FROM vps2_files WHERE kind='people' AND record_id=?").bind(recordId))}
   photoBatch.push(
    db().prepare('INSERT INTO vps2_files(id,kind,record_id,name,mime,size,storage_key,actor,created) VALUES(?,?,?,?,?,?,?,?,?)').bind(fileId,'people',recordId,name,mime,upload.size,key,u.identity,at),
    db().prepare('UPDATE vps2_entities SET data=?,version=version+1,updated=? WHERE id=? AND archived=0').bind(JSON.stringify(updatedPerson),at,'people:'+recordId),
    auditStatement(u,'atualizar foto do beneficiário','people',recordId,null,{fileId,name,size:upload.size})
   );
   await db().batch(photoBatch);
   if(isAnaActor(u)){
    await recordPostChangeReview(u,{kind:'people',recordId,label:`Foto do participante · ${p.name||recordId}`,summary:`Foto atualizada (${name}). Rejeitar remove esta foto e restaura a anterior.`,beforeData:{hasPhoto:!!p.hasPhoto,photoUpdatedAt:p.photoUpdatedAt||''},afterData:{hasPhoto:true,photoUpdatedAt:at},isCreate:false,fileId,storageKey:key});
   }
  }catch(e){await env.BUCKET!.delete(key);throw e}
  return json({ok:true,id:fileId,photoUpdatedAt:at});
 }
 if(!['letters','health'].includes(kind)||!can(u,'save',kind))fail('Envio não autorizado.',403);const targetRec=await get(kind,recordId);await accessible(u,kind,targetRec);const file=form.get('file');if(!(file instanceof File)||file.size<1||file.size>10*1024*1024)fail('Envie PDF, JPEG ou PNG com até 10 MB.');const upload=file as File;const bytes=new Uint8Array(await upload.arrayBuffer());let mime='';if(String.fromCharCode(...bytes.slice(0,5))==='%PDF-')mime='application/pdf';else if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)mime='image/jpeg';else if(bytes.slice(0,8).join(',')==='137,80,78,71,13,10,26,10')mime='image/png';else fail('O conteúdo do arquivo não é PDF, JPEG ou PNG.');
 const fileId=id(),key='vps2/'+kind+'/'+recordId+'/'+fileId,name=str(upload.name,150).replace(/[\r\n]/g,'');await env.BUCKET!.put(key,bytes,{httpMetadata:{contentType:mime}});
 try{await db().batch([db().prepare('INSERT INTO vps2_files(id,kind,record_id,name,mime,size,storage_key,actor,created) VALUES(?,?,?,?,?,?,?,?,?)').bind(fileId,kind,recordId,name,mime,upload.size,key,u.identity,stamp()),auditStatement(u,'anexar arquivo',kind,recordId,null,{fileId,name,size:upload.size})]);if(isAnaActor(u)){await recordPostChangeReview(u,{kind,recordId,label:`Anexo (${kind==='letters'?'Carta':'Saúde'}) · ${targetRec?.letterCode||targetRec?.type||recordId}`,summary:`Arquivo enviado: ${name}. Rejeitar remove este anexo.`,beforeData:null,afterData:{fileName:name},isCreate:true,fileId,storageKey:key})}}catch(e){await env.BUCKET!.delete(key);throw e}return json({ok:true,id:fileId});
 }catch(e:any){return json({error:e.message},e.status||400)}}

// Shared global metadata endpoint. Hosted only behind Sites owner-private access.
// Dispatch consumes its existing service bearer; it does not impersonate a visitor.
// No arbitrary records, fields, files, or identities are accepted here.
export async function scheduleSync(req:Request){try{
 if(req.method!=='POST')return json({error:'Método não permitido.'},405);
 if(!env.DB)fail('Banco indisponível.',503);
 const enabled=String((env as any).VPS_PRIVATE_SCHEDULE_SYNC||'')==='enabled';if(!enabled)fail('Atualização por serviço desativada.',403);
 const input=await req.json() as any;if(input.sourceSha256!==scheduleSource.sha256)fail('Referência de horário não corresponde ao arquivo autorizado.',409);
 const u:Actor={id:'system:schedule',name:'Atualização autorizada de horário',role:'system',groups:[],identity:'service:horario-vps-2026-11-19',owner:false};
 const existing=await rows('classes');let updated=0,created=0;
 for(const patch of scheduledClasses){const old=existing.find(c=>c.id===patch.id);if(old?.scheduleSource===scheduleSource.sha256)continue;const value=old?{...old,schedule:patch.schedule,sessions:patch.sessions,scheduleSource:patch.scheduleSource,scheduleReceived:patch.scheduleReceived}:{...patch};await write(u,'classes',value,old,'atualizar horário autorizado por serviço');old?updated++:created++}
 return json({ok:true,source:scheduleSource.sha256,created,updated,preserved:existing.filter(c=>!scheduledClasses.some(p=>p.id===c.id)).length});
}catch(e:any){return json({error:e.message},e.status||400)}}
