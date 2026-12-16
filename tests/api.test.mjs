import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile,mkdir,writeFile,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const sql=new DatabaseSync(':memory:');sql.exec(await readFile(new URL('../drizzle/0000_small_bromley.sql',import.meta.url),'utf8'));
const wrap=(query,args=[])=>({bind:(...values)=>wrap(query,values),async all(){return {results:sql.prepare(query).all(...args)}},async first(){return sql.prepare(query).get(...args)||null},async run(){const r=sql.prepare(query).run(...args);return {meta:{changes:Number(r.changes)}}},query,args});
const db={prepare:q=>wrap(q),async batch(statements){sql.exec('BEGIN');try{const result=[];for(const s of statements){const r=sql.prepare(s.query).run(...s.args);result.push({meta:{changes:Number(r.changes)}})}sql.exec('COMMIT');return result}catch(e){sql.exec('ROLLBACK');throw e}}};
globalThis.__VPS_TEST_ENV={DB:db,VPS_OWNER_EMAIL:'owner@example.invalid',BUCKET:{}};
await mkdir(new URL('../.sites-runtime/tests/',import.meta.url),{recursive:true});
const input=(await readFile(new URL('../server/api.ts',import.meta.url),'utf8')).replace("import {runtimeEnv as env} from './runtime-env';","const env=globalThis.__VPS_TEST_ENV;");
const result=await build({stdin:{contents:input,resolveDir:fileURLToPath(new URL('../server',import.meta.url)),loader:'ts'},bundle:true,packages:'external',platform:'node',format:'esm',write:false});
const path=new URL('../.sites-runtime/tests/api.mjs',import.meta.url);await writeFile(path,result.outputFiles[0].contents);const {handle}=await import(path.href);
let assertions=0;
async function call(body,profile='daniel',extra={}){const r=await handle(new Request('https://test.invalid/api/vps2',{method:body?'POST':'GET',headers:{'oai-authenticated-user-id':'test-owner','oai-authenticated-user-email':'owner@example.invalid','x-vps-profile':profile,'content-type':'application/json',origin:'https://test.invalid',...extra},body:body?JSON.stringify(body):undefined}));return {status:r.status,data:await r.json()}}
let state;
await test('unauthenticated access is rejected; setup is explicit and repeat-safe',async()=>{const r=await handle(new Request('https://test.invalid/api/vps2'));assert.equal(r.status,401);assert.equal((await call()).data.ready,false);assert.equal((await call({action:'setup'},'professor')).status,403);assert.equal((await call({action:'setup'})).status,200);state=(await call()).data;assert.equal(state.people.length,18);assert.equal((await call({action:'setup'})).status,409);assert.equal((await call()).data.people.length,18)});
await test('correct schedule updates stable class IDs; repeated apply does not change records',async()=>{assert.equal(state.schedule.sha256,'7eed3414fdb34a6b604c0237dccd2c4e72aa58d3a47f5ed3d9e49fcf1d3240a4');const c=state.classes.find(c=>c.id==='C');assert.match(c.schedule,/Qua · 14h00/);assert.match(state.classes.find(c=>c.id==='ingles-qua').schedule,/Sex · 15h30/);assert.match(state.classes.find(c=>c.id==='jiu-sab1530').schedule,/Sáb · 15h00/);const before=JSON.stringify({people:state.people,attendance:state.attendance});const r=await call({action:'applySchedule'});assert.equal(r.data.updated,0);const after=(await call()).data;assert.equal(JSON.stringify({people:after.people,attendance:after.attendance}),before)});
await test('teacher data and mutations are scoped at server boundary',async()=>{const t=(await call(undefined,'professor')).data;assert.equal(t.health.length,0);assert.equal(t.sponsors.length,0);assert.equal(t.users.length,0);assert(t.classes.every(c=>['F','ingles-ter'].includes(c.id)));assert.equal(t.people.length,state.people.length);assert(t.people.every(p=>'phone' in p&&!('address' in p)));const outside=state.people.find(p=>p.classIds.includes('lar'));assert.equal((await call({action:'attendance',classId:'lar',day:state.today,entries:[{personId:outside.id,status:'P'}]},'professor')).status,403);assert.equal((await call({action:'save',kind:'health',data:{}},'professor')).status,403);assert.equal((await call({action:'user',data:{id:'doje',role:'diretor'}},'professor')).status,403)});
await test('role header cannot impersonate owner for another verified account',async()=>{const r=await call(undefined,'daniel',{'oai-authenticated-user-id':'unknown','oai-authenticated-user-email':'not-authorized@example.invalid'});assert.equal(r.status,403)});
await test('Jonathas can export only attendance',async()=>{for(const kind of ['people','health','letters']){const r=await handle(new Request('https://test.invalid/api/vps2?action=export&kind='+kind+'&format=json',{headers:{'oai-authenticated-user-id':'test-owner','oai-authenticated-user-email':'owner@example.invalid','x-vps-profile':'jonathas'}}));assert.equal(r.status,403)}const r=await handle(new Request('https://test.invalid/api/vps2?action=export&kind=attendance&format=json',{headers:{'oai-authenticated-user-id':'test-owner','oai-authenticated-user-email':'owner@example.invalid','x-vps-profile':'jonathas'}}));assert.equal(r.status,200)});
await test('optimistic locking preserves an earlier change and records the audit',async()=>{const p=state.people[0],r=await call({action:'save',kind:'people',data:{...p,notes:'Edited in test'}});assert.equal(r.status,200);assert.equal(r.data.record.version,2);const old=await call({action:'save',kind:'people',data:{...p,notes:'Stale overwrite'}});assert.equal(old.status,409);const next=(await call()).data;assert.equal(next.people.find(x=>x.id===p.id).notes,'Edited in test');assert(next.audit.some(x=>x.action==='salvar'&&x.record_id===p.id))});
await test('import dry-run does not write; exact IDs and duplicate codes are checked',async()=>{const before=(await call()).data;const p=before.people[0],rows=[{codigo:p.codeBr,nome:'Importação de exemplo'}];const r=await call({action:'importPreview',kind:'people',rows});assert.equal(r.data.errors.length,0);assert.equal((await call()).data.people.find(x=>x.id===p.id).name,p.name);const duplicate=await call({action:'importPreview',kind:'people',rows:[...rows,...rows]});assert.equal(duplicate.data.errors.length,1);const bad=await call({action:'importPreview',kind:'health',rows:[{codigo:'BR0665999999',data:before.today,profissional:'Teste'}]});assert.equal(bad.data.errors.length,1);assert.equal((await call()).data.health.length,before.health.length)});
await test('attendance import allows the same person on different dates',async()=>{const p=state.people[0],rows=[{codigo:p.codeBr,turma:'F',data:'2026-10-01',presenca:'P'},{codigo:p.codeBr,turma:'F',data:'2026-10-02',presenca:'F'}];const r=await call({action:'importPreview',kind:'attendance',rows});assert.equal(r.data.errors.length,0);assert.equal(r.data.plan.length,2)});
await test('only director may approve; archival and restoration preserve data/history',async()=>{let p=(await call()).data.people[0];assert.equal((await call({action:'requestDelete',kind:'people',id:p.id,reason:'Teste de arquivamento reversível'},'doje')).status,200);const req=(await call()).data.requests[0];assert.equal((await call({action:'decide',id:req.id,decision:'aprovada',confirmation:'ARQUIVAR'},'doje')).status,403);assert.equal((await call({action:'decide',id:req.id,decision:'aprovada',confirmation:'ERRADO'})).status,400);assert.equal((await call({action:'decide',id:req.id,decision:'aprovada',confirmation:'ARQUIVAR'})).status,200);assert(!(await call()).data.people.some(x=>x.id===p.id));const arch=(await call({action:'archives'})).data.records.find(x=>x.id===p.id);assert.equal(arch.notes,p.notes);assert.equal((await call({action:'restore',kind:'people',id:p.id})).status,200);const restored=(await call()).data;assert.equal(restored.people.find(x=>x.id===p.id).notes,p.notes);assert.equal(restored.attendance.length,state.attendance.length)});
await test('frequency corrections remain auditable and JF needs justification',async()=>{const p=(await call()).data.people[0];const bad=await call({action:'attendance',classId:'F',day:state.today,entries:[{personId:p.id,status:'JF',reason:''}]});assert.equal(bad.status,400);const good=await call({action:'attendance',classId:'F',day:state.today,entries:[{personId:p.id,status:'P'}]});assert.equal(good.status,200);const row=(await call()).data.attendance.find(x=>x.personId===p.id&&x.day===state.today&&x.classId==='F');assert.equal((await call({action:'attendance',classId:'F',day:state.today,entries:[{personId:p.id,status:'JF',reason:'Teste justificado',version:row.version}]})).status,200);const log=sql.prepare('SELECT before,after FROM vps2_audit WHERE resource=? AND record_id=? ORDER BY created DESC LIMIT 1').get('attendance',row.id);assert.equal(JSON.parse(log.before).status,'P');assert.equal(JSON.parse(log.after).status,'JF')});
await test('external email never pretends to send a letter',async()=>{const before=(await call()).data.letters;const r=await call({action:'prepareEmail',id:before[0].id});assert.equal(r.status,409);assert.deepEqual((await call()).data.letters,before)});


function fixture(kind,value){sql.prepare('INSERT OR REPLACE INTO vps2_entities(id,kind,data,version,archived,updated) VALUES(?,?,?,1,0,?)').run(kind+':'+value.id,kind,JSON.stringify(value),new Date().toISOString())}
await test('workshop requests stay pending until grouped approval; director changes apply immediately',async()=>{
 const base=(await call()).data.people[0];
 for(const [id,type]of [['work-a','oficina'],['work-b','oficina'],['not-mine','oficina']])fixture('classes',{id,name:id,type,teacher:'Teacher',teacherId:'professor',program:'VPS',capacity:0,schedule:'Quarta'});
 fixture('users',{id:'professor',name:'Professor',role:'professor',groups:['work-a','work-b'],active:true});
 fixture('people',{...base,id:'wp1',codeBr:'BR066599991',codeVps:'',classIds:['work-a'],version:undefined});fixture('people',{...base,id:'wp2',codeBr:'BR066599992',codeVps:'',classIds:['work-a'],version:undefined});
 fixture('enrollments',{id:'link1',personId:'wp1',groupId:'work-a',status:'ativo'});
 const denied=await call({action:'workshopChange',personId:'wp1',fromId:'work-a',toId:'not-mine',reason:'Teste'},'professor');assert.equal(denied.status,400);
 const first=await call({action:'workshopChange',personId:'wp1',fromId:'work-a',toId:'work-b',reason:'Mudar horário'},'professor');assert.equal(first.status,200);assert.equal(first.data.applied,false);
 const second=await call({action:'workshopChange',personId:'wp2',fromId:'work-a',toId:'',reason:'Solicitação da família'},'professor');assert.equal(second.status,200);
 let next=(await call()).data;assert.deepEqual(next.people.find(p=>p.id==='wp1').classIds,['work-a']);
 const ids=[first.data.request.id,second.data.request.id];assert.equal((await call({action:'decideVolunteer',ids,volunteerId:'professor',decision:'aprovada'},'professor')).status,403);
 const decision=await call({action:'decideVolunteer',ids,volunteerId:'professor',decision:'aprovada'});assert(decision.data.results.every(r=>r.ok));next=(await call()).data;
 assert.deepEqual(next.people.find(p=>p.id==='wp1').classIds,['work-b']);assert.deepEqual(next.people.find(p=>p.id==='wp2').classIds,[]);assert.equal(next.enrollments.find(e=>e.id==='link1').status,'inativo');assert(next.enrollments.some(e=>e.personId==='wp1'&&e.groupId==='work-b'&&e.status==='ativo'));
 assert.equal((await call({action:'decideVolunteer',ids,volunteerId:'professor',decision:'aprovada'})).status,409);
 const count=next.requests.length;const own=await call({action:'workshopChange',personId:'wp1',fromId:'work-b',toId:'work-a',reason:'Ajuste da direção'});assert.equal(own.data.applied,true);assert.equal((await call()).data.requests.length,count);
});
await test('Sunday and workshop presence change the actual regular lesson to P only in the same week',async()=>{
 const base=(await call()).data.people[0];fixture('people',{...base,id:'freq-person',codeBr:'BR066599993',codeVps:'',classIds:['F','work-a'],version:undefined});
 const mark=async(classId,day,status,version)=>call({action:'attendance',classId,day,entries:[{personId:'freq-person',status,version}]});
 assert.equal((await mark('F','2026-11-05','F')).status,200);assert.equal((await mark('F','2026-11-12','F')).status,200);
 const source=await mark('F','2026-11-15','P');assert.equal(source.status,200);let next=(await call()).data;
 let regular=next.attendance.find(a=>a.personId==='freq-person'&&a.day==='2026-11-12');assert.equal(regular.status,'P');assert.equal(regular.autoCompensated,true);assert.equal(next.attendance.find(a=>a.personId==='freq-person'&&a.day==='2026-11-05').status,'F');assert.equal(next.replacements.filter(r=>r.personId==='freq-person').length,1);
 // Withdrawing a mistaken source retracts that compensation. Explicit director corrections stay P.
 const sunday=next.attendance.find(a=>a.personId==='freq-person'&&a.day==='2026-11-15');assert.equal((await mark('F',sunday.day,'F',sunday.version)).status,200);next=(await call()).data;regular=next.attendance.find(a=>a.id===regular.id);assert.equal(regular.status,'F');
 const workshop=await mark('work-a','2026-11-14','P');assert.equal(workshop.status,200);next=(await call()).data;assert.equal(next.attendance.find(a=>a.id===regular.id).status,'P');
 assert.equal((await mark('F','2026-11-05','P',next.attendance.find(a=>a.personId==='freq-person'&&a.day==='2026-11-05').version)).status,200);
 assert(next.audit.some(a=>a.action==='registrar presença por compensação'));
});
await test('Doje imports health with detailed preview and participant sheet linkage; volunteer edits persist',async()=>{
 const current=(await call()).data,p=current.people[0],rows=[{codigo:p.codeBr||p.codeVps,data:current.today,profissional:'Dra. Exemplo',tipo:'Avaliação',necessidade:'Retorno',situacao:'em acompanhamento'}];
 const preview=await call({action:'importPreview',kind:'health',rows},'doje');assert.equal(preview.status,200);assert.equal(preview.data.errors.length,0);assert.equal(preview.data.plan[0].details.profissional,'Dra. Exemplo');
 const result=await call({action:'importApply',kind:'health',rows,confirm:true,revision:preview.data.revision},'doje');assert.equal(result.status,200);const after=(await call(undefined,'doje')).data;assert(after.health.some(h=>h.personId===p.id&&h.professional==='Dra. Exemplo'));
 const user=(await call()).data.users.find(u=>u.id==='doje');const edit=await call({action:'user',data:{...user,name:'Doje atualizado',phone:'82900000000',notes:'Cadastro completo'}});assert.equal(edit.status,200);assert.equal(edit.data.record.name,'Doje atualizado');assert.equal(edit.data.record.phone,'82900000000');
});



await test('letter and gift spreadsheet codes update the same record and preserve extra columns',async()=>{
 const state=(await call()).data,p=state.people[0];
 for(const [kind,codeKey,extra]of [['letters','codigo_carta',{tipo:'Relacionamento',programa:p.programs.includes('VPS')?'VPS':'BR',prazo:state.today}],['gifts','codigo_presente',{descricao:'Material escolar',pendencias:'Confirmar entrega',prazo:state.today,campo_extra:'Recibo em conferência'}]]){
  const source=[{codigo:p.codeBr||p.codeVps,[codeKey]:'TESTE-'+kind,situacao:'pendente',...extra}];
  let preview=await call({action:'importPreview',kind,rows:source},'doje');assert.equal(preview.data.errors.length,0);assert.equal((await call({action:'importApply',kind,rows:source,confirm:true,revision:preview.data.revision},'doje')).status,200);
  let data=(await call()).data;const record=data[kind].find(r=>(kind==='letters'?r.letterCode:r.giftCode)==='TESTE-'+kind);assert(record);if(kind==='gifts')assert.equal(record.legacyFields.campo_extra,'Recibo em conferência');
  preview=await call({action:'importPreview',kind,rows:source},'doje');assert.equal(preview.data.plan[0].operation,'atualizar');
 }
});
await test('teachers enter the app directly without mandatory onboarding; optional own profile updates still work',async()=>{
 fixture('users',{id:'onboarding-teacher',name:'Nome provisório',role:'professor',groups:['F'],active:true,email:'teacher@example.invalid'});
 const identity={'oai-authenticated-user-id':'teacher-id','oai-authenticated-user-email':'teacher@example.invalid'};
 const before=await call(undefined,'daniel',identity);assert.equal(before.data.actor.id,'onboarding-teacher');assert.equal(before.data.onboardingRequired,false);assert.equal(before.data.users.length,0);
 const data={...before.data.selfProfile,name:'Professor de Exemplo',birth:'1990-03-20',phone:'82900000000',cpf:'11144477735'};
 assert.equal((await call({action:'selfProfile',data:{...data,cpf:'123'}},'daniel',identity)).status,400);
 assert.equal((await call({action:'selfProfile',data},'daniel',identity)).status,200);
 const after=(await call(undefined,'daniel',identity)).data;assert.equal(after.onboardingRequired,false);assert.equal(after.selfProfile.name,'Professor de Exemplo');
 const director=(await call()).data;assert.equal(director.users.find(u=>u.id==='onboarding-teacher').cpf,'11144477735');
 assert.equal((await call({action:'selfProfile',data},'daniel')).status,403);
});



await test('only Daniel, Jonathas and Doje can manage two weekly meetings and justified closures',async()=>{
 const state=(await call()).data,month=state.today.slice(0,7),day=month+'-01';
 assert.equal((await call({action:'calendarPlan',groupId:'F',month,weekdays:[3,6]},'valeria')).status,403);
 assert.equal((await call({action:'calendarPlan',groupId:'F',month,weekdays:[3,3]},'doje')).status,400);
 assert.equal((await call({action:'calendarPlan',groupId:'F',month,weekdays:[3,6]},'doje')).status,200);
 assert.equal((await call({action:'calendarException',day,groupId:'all',reason:''},'jonathas')).status,400);
 const closed=await call({action:'calendarException',day,groupId:'all',reason:'Feriado do projeto'},'jonathas');assert.equal(closed.status,200);
 const p=(await call()).data.people.find(p=>p.classIds.includes('F'));assert.equal((await call({action:'attendance',classId:'F',day,entries:[{personId:p.id,status:'P'}]})).status,400);
 assert.equal((await call({action:'calendarException',...closed.data.record,active:false},'doje')).status,200);
 const stateAfter=(await call()).data;assert(stateAfter.regularMonthly.every(r=>r.expected===r.scheduled-r.cancelled));
});


await test('director can add, move and remove regular enrollments without archiving the participant',async()=>{
 const state=(await call()).data,base=state.people[0];fixture('people',{...base,id:'roster-person',codeBr:'BR066599995',codeVps:'',classIds:['F','work-a'],guardian:'Responsável de teste',phone:'82999991111'});fixture('enrollments',{id:'regular-link',personId:'roster-person',groupId:'F',status:'ativo'});
 const count=state.requests.length;
 assert.equal((await call({action:'workshopChange',personId:'roster-person',fromId:'F',toId:'C',reason:'Troca de turma'},'professor')).status,400);
 assert.equal((await call({action:'workshopChange',personId:'roster-person',fromId:'F',toId:'C',reason:'Troca de turma'})).status,200);
 let after=(await call()).data;assert.deepEqual(after.people.find(p=>p.id==='roster-person').classIds,['work-a','C']);assert.equal(after.requests.length,count);assert.equal(after.enrollments.find(e=>e.id==='regular-link').status,'inativo');
 assert.equal((await call({action:'workshopChange',personId:'roster-person',fromId:'C',toId:'',reason:'Saída desta turma'})).status,200);
 assert.equal((await call({action:'workshopChange',personId:'roster-person',fromId:'',toId:'F',reason:'Nova matrícula'})).status,200);
 assert((await call()).data.people.some(p=>p.id==='roster-person'));
 const exportContacts=async profile=>handle(new Request('https://test.invalid/api/vps2?action=export&kind=contacts&format=json&group=F',{headers:{'oai-authenticated-user-id':'test-owner','oai-authenticated-user-email':'owner@example.invalid','x-vps-profile':profile}}));
 const director=await exportContacts('daniel');assert.equal(director.status,200);const rows=(await director.json()).rows;assert(rows.some(r=>r.Participante===base.name&&r.Telefone==='+5582999991111'));assert.equal((await exportContacts('professor')).status,403);
});
await test('larVisit records slot 1 and slot 2 dates as presence P and enforces class scoping',async()=>{
 const cur=(await call()).data,larClass=cur.classes.find(c=>c.type==='lar');
 const larPerson=cur.people.find(p=>p.classIds.includes(larClass.id));
 const month=cur.today.slice(0,7);
 const r1=await call({action:'larVisit',personId:larPerson.id,classId:larClass.id,month,slot:1,day:cur.today});
 assert.equal(r1.status,200);assert.equal(r1.data.record.status,'P');assert.equal(r1.data.record.slot,1);
 assert.equal((await call({action:'larVisit',personId:larPerson.id,classId:larClass.id,month,slot:1,day:cur.today},'professor')).status,403);
 const clear=await call({action:'larVisit',personId:larPerson.id,classId:larClass.id,month,slot:1,day:''});
 assert.equal(clear.status,200);assert.equal(clear.data.cleared,true);
});
await test('teachers can edit contacts of own participants without losing restricted fields, and cannot edit outside students',async()=>{
 const dirBefore=(await call()).data;
 const profData=(await call(undefined,'professor')).data;
 const own=profData.people.find(p=>(p.classIds||[]).some(c=>profData.actor.groups.includes(c)));
 const dirOwn=dirBefore.people.find(p=>p.id===own.id);
 const outside=dirBefore.people.find(p=>!(p.classIds||[]).some(c=>profData.actor.groups.includes(c)));
 const ok=await call({action:'save',kind:'people',data:{...own,phone:'82998887766',guardian:'Responsável Atualizado'}},'professor');
 assert.equal(ok.status,200);
 assert.equal(ok.data.record.phone,'82998887766');
 assert.equal('address' in ok.data.record,false);
 const dirAfter=(await call()).data.people.find(p=>p.id===own.id);
 assert.equal(dirAfter.phone,'82998887766');
 assert.equal(dirAfter.address,dirOwn.address);
 assert.equal(dirAfter.codeBr,dirOwn.codeBr);
 assert.equal((await call({action:'save',kind:'people',data:{...outside,phone:'82991112222'}},'professor')).status,403);
});
await test('Ana Marcelly changes reflect immediately in the app and Daniel can accept or reject/revert in Conferência',async()=>{
 fixture('users',{id:'anna',username:'ana',name:'Ana Marcelly',role:'estagiario',groups:[],active:true,email:'ana@example.invalid'});
 const anaId={'oai-authenticated-user-id':'anna','oai-authenticated-user-email':'ana@example.invalid'};
 const dirBefore=(await call()).data;
 const target=dirBefore.people[0];
 const origPhone=target.phone||'';
 // 1. Ana edits participant -> immediately reflected in live app AND queued in Conferência
 const editRes=await call({action:'save',kind:'people',data:{...target,phone:'82990001111'}},'daniel',anaId);
 assert.equal(editRes.status,200);
 let dirNow=(await call()).data;
 assert.equal(dirNow.people.find(p=>p.id===target.id).phone,'82990001111');
 const pRev=dirNow.requests.find(r=>r.operation==='postChangeReview'&&r.recordId===target.id&&r.status==='pendente');
 assert.ok(pRev);
 // Daniel rejects -> reverts participant back to exact previous state!
 const rejRes=await call({action:'decide',id:pRev.id,decision:'rejeitada'});
 assert.equal(rejRes.status,200);
 assert.equal(rejRes.data.reverted,true);
 dirNow=(await call()).data;
 assert.equal(dirNow.people.find(p=>p.id===target.id).phone,origPhone);

 // 2. Ana updates a letter status -> immediately reflected; Daniel approves -> stays updated!
 const letter=dirNow.letters[0];
 const lRes=await call({action:'save',kind:'letters',data:{...letter,status:'conferida'}},'daniel',anaId);
 assert.equal(lRes.status,200);
 dirNow=(await call()).data;
 assert.equal(dirNow.letters.find(l=>l.id===letter.id).status,'conferida');
 const lRev=dirNow.requests.find(r=>r.operation==='postChangeReview'&&r.recordId===letter.id&&r.status==='pendente');
 assert.ok(lRev);
 const appRes=await call({action:'decide',id:lRev.id,decision:'aprovada'});
 assert.equal(appRes.status,200);
 dirNow=(await call()).data;
 assert.equal(dirNow.letters.find(l=>l.id===letter.id).status,'conferida');

 // 3. Ana creates a new BR registration -> immediately reflected; Daniel rejects -> reverted/removed!
 const brRes=await call({action:'saveBrRegistration',data:{name:'Teste Ana BR',birth:'2022-01-10',sex:'Masculino'}},'daniel',anaId);
 assert.equal(brRes.status,200);
 const createdBrId=brRes.data.record.id;
 dirNow=(await call()).data;
 assert.ok(dirNow.brRegistrations.rows.some(r=>r.id===createdBrId));
 const brRev=dirNow.requests.find(r=>r.operation==='postChangeReview'&&r.recordId===createdBrId&&r.status==='pendente');
 assert.ok(brRev);
 assert.equal((await call({action:'decide',id:brRev.id,decision:'rejeitada'})).status,200);
 dirNow=(await call()).data;
 assert.equal(dirNow.brRegistrations.rows.some(r=>r.id===createdBrId),false);
});
await test('gifts guardianSigned persists with metadata and all volunteers can view all gifts and toggle signature',async()=>{
 const dirBefore=(await call()).data;
 const profBefore=(await call(undefined,'professor')).data;
 const ownStudent=dirBefore.people.find(p=>(p.classIds||[]).some(c=>['F','ingles-ter'].includes(c)));
 const outsideStudent=dirBefore.people.find(p=>!(p.classIds||[]).some(c=>['F','ingles-ter'].includes(c)));
 assert.ok(ownStudent&&outsideStudent);
 assert.equal(profBefore.people.length,dirBefore.people.length);
 const gOwnRes=await call({action:'save',kind:'gifts',data:{personId:ownStudent.id,giftCode:'NATAL-SIG-OWN',description:'Presente de Natal',category:'natal',status:'pendente'}});
 assert.equal(gOwnRes.status,200);
 assert.equal(gOwnRes.data.record.guardianSigned,false);
 const gOutRes=await call({action:'save',kind:'gifts',data:{personId:outsideStudent.id,giftCode:'NATAL-SIG-OUT',description:'Presente de Natal',category:'natal',status:'pendente'}});
 assert.equal(gOutRes.status,200);

 // Teacher toggles guardianSigned on own student -> allowed, cannot alter status/description
 const tSign=await call({action:'save',kind:'gifts',data:{...gOwnRes.data.record,guardianSigned:true,status:'entregue',description:'Hacked'}},'professor');
 assert.equal(tSign.status,200);
 assert.equal(tSign.data.record.guardianSigned,true);
 assert.ok(tSign.data.record.guardianSignedAt);
 assert.equal(tSign.data.record.status,'pendente');
 assert.equal(tSign.data.record.description,'Presente de Natal');

 // Teacher can also toggle guardianSigned on outside student's gift (still cannot alter status/description)
 const tOut=await call({action:'save',kind:'gifts',data:{...gOutRes.data.record,guardianSigned:true,status:'entregue'}},'professor');
 assert.equal(tOut.status,200);
 assert.equal(tOut.data.record.guardianSigned,true);
 assert.equal(tOut.data.record.status,'pendente');

 // Director can clear signature
 const dClear=await call({action:'save',kind:'gifts',data:{...tSign.data.record,guardianSigned:false}});
 assert.equal(dClear.status,200);
 assert.equal(dClear.data.record.guardianSigned,false);
 assert.equal(dClear.data.record.guardianSignedAt,'');

 // Ana and Ramon can mark BOTH guardianSigned and status='entregue', but cannot alter description/giftCode
 fixture('users',{id:'ramon',username:'ramon',name:'José Ramon',role:'estagiario',groups:[],email:'ramon@example.invalid',active:true});
 const ramonId={'oai-authenticated-user-id':'ramon-test','oai-authenticated-user-email':'ramon@example.invalid'};
 const rDeliver=await call({action:'save',kind:'gifts',data:{...dClear.data.record,guardianSigned:true,status:'entregue',description:'BlockedEdit'}},'daniel',ramonId);
 assert.equal(rDeliver.status,200);
 assert.equal(rDeliver.data.record.guardianSigned,true);
 assert.equal(rDeliver.data.record.status,'entregue');
 assert.ok(rDeliver.data.record.deliveredAt);
 assert.equal(rDeliver.data.record.deliveredBy,'José Ramon');
 assert.equal(rDeliver.data.record.description,'Presente de Natal');

 // Marking guardianSigned=true automatically records P for the student's scheduled classes that week
 const regStudent=dirBefore.people.find(p=>p.classIds.includes('F'));
 assert.ok(regStudent);
 const gReg=await call({action:'save',kind:'gifts',data:{personId:regStudent.id,giftCode:'NATAL-WEEK-ATT',description:'Presente de Natal',category:'natal',status:'pendente',guardianSigned:true}});
 assert.equal(gReg.status,200);
 const afterSign=(await call()).data;
 const autoMarks=afterSign.attendance.filter(a=>a.personId===regStudent.id&&a.giftSignedAuto&&a.giftId===gReg.data.record.id);
 assert.ok(autoMarks.length>=1&&autoMarks.every(a=>a.status==='P'));
 // Unchecking guardianSigned removes only the auto-created marks
 const gUn=await call({action:'save',kind:'gifts',data:{...gReg.data.record,guardianSigned:false}});
 assert.equal(gUn.status,200);
 const afterUn=(await call()).data;
 assert.equal(afterUn.attendance.filter(a=>a.personId===regStudent.id&&a.giftSignedAuto&&a.giftId===gReg.data.record.id).length,0);
});
after(()=>sql.close());
