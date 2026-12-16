export const profiles=[
 {id:'daniel',name:'Daniel',role:'diretor',email:'',groups:[]},
 {id:'doje',name:'Doje',role:'gestao',email:'doje@example.invalid',groups:[]},
 {id:'valeria',name:'Valéria',role:'gestao',email:'valeria@example.invalid',groups:[]},
 {id:'jonathas',name:'Jonathas',role:'gestao',email:'jonathas@example.invalid',groups:[]},
 {id:'martins',name:'Martins',role:'gestao',email:'martins@example.invalid',groups:[]},
 {id:'bia',name:'Bia',role:'acompanhamento',email:'bia@example.invalid',groups:[]},
 {id:'professor',name:'Professor de teste',role:'professor',email:'professor@example.invalid',groups:['F','ingles-ter']},
 {id:'marilene',name:'Marilene · teste',role:'professor',email:'marilene@example.invalid',groups:['lar']}
];
export type Actor={id:string;name:string;role:string;groups:string[];identity:string;owner:boolean;active?:boolean;email?:string;username?:string};
export const isDirector=(u:Actor)=>u.role==='diretor'&&u.id==='daniel';
export function canAssignClassTeachers(u:Actor):boolean{
 if(isDirector(u))return true;
 const key=(u.username||u.id).toLowerCase();
 return ['doje','doge','valeria','bia'].includes(key);
}
 export function can(u:Actor,action:string,kind=''):boolean{
 if(isDirector(u))return true;
 if(kind==='people'&&action==='view')return true;
 if(kind==='gifts'&&['view','save'].includes(action))return true;
 const key=(u.username||u.id).toLowerCase();
 const isAna=key==='ana'||u.id==='anna';
 const isRamon=key==='ramon'||u.id==='ramon';
 if(kind==='calendar')return ['doje','jonathas'].includes(key)&&['view','save'].includes(action);
 if(kind==='contacts')return action==='view'&&can(u,'view','people')||action==='export'&&can(u,'export','attendance');
 if(kind==='staff')return false;
 if(kind==='brRegistrations')return (['doje','valeria','jonathas'].includes(key)||isAna||isRamon)&&['view','save','export'].includes(action)||key==='bia'&&['view','save'].includes(action);
 if(kind==='profileUpdates')return action==='view'||action==='save'&&['doje','valeria','jonathas','bia'].includes(key)||action==='export'&&['doje','valeria','bia'].includes(key)||action==='request'&&u.role==='professor';
 if(kind==='rosterChecks')return ['diretor','gestao','acompanhamento','professor'].includes(u.role)&&['view','save'].includes(action);
 if(kind==='points')return action==='view'||action==='save'&&!['daniel','marcio','bia'].includes(key); 
 if(u.role==='consulta'&&!['valeria','doje','jonathas'].includes(key))return action==='view'&&['people','classes','attendance','reports'].includes(kind);
 if(u.role==='professor'&&kind==='requests')return ['view','request'].includes(action);
 if(u.role==='professor')return action==='view'&&['people','classes','attendance','letters','gifts','reports','profileUpdates','rosterChecks'].includes(kind)||action==='save'&&['people','attendance','letters','gifts','rosterChecks'].includes(kind)||action==='export'&&['attendance','gifts'].includes(kind);
 if(action==='users'||action==='audit'||action==='approve'||action==='setup'||action==='restore')return false;
 if(action==='export')return kind==='attendance'?(['gestao','acompanhamento','professor'].includes(u.role)||['doje','valeria','bia','jonathas'].includes(key)):((isAna&&['letters','gifts'].includes(kind))||(isRamon&&kind==='gifts'))||(key!=='jonathas'&&['doje','valeria','martins','bia'].includes(key)&&can(u,'view',kind));
 if(kind==='gifts')return (['doje','valeria','bia'].includes(key)&&['view','save','import','export'].includes(action))||((isAna||isRamon)&&['view','save','export'].includes(action));
 if(kind==='health')return ['doje','valeria','jonathas'].includes(key)&&['view','save','import','request'].includes(action);
 if(kind==='sponsors')return ['doje','valeria','bia'].includes(key)&&['view','save','request'].includes(action);
 if(kind==='letters')return ['doje','valeria','jonathas','bia'].includes(key)||isAna&&['view','save','import','export'].includes(action)||u.role==='professor'&&['view','save'].includes(action);
 if(kind==='requests')return ['gestao','acompanhamento'].includes(u.role)&&['view','request'].includes(action);
 if(kind==='notifications')return action==='view';
 if(action==='view')return ['people','classes','attendance','reports'].includes(kind);
 if(kind==='attendance')return (['gestao','acompanhamento','professor'].includes(u.role)||['doje','valeria','bia','jonathas'].includes(key))&&['save','replace','import'].includes(action);
 if(kind==='people')return ['doje','valeria','jonathas','martins','bia'].includes(key)&&['save','import','request'].includes(action)||(isAna||isRamon)&&action==='save';
 if(kind==='classes')return (['doje','valeria','martins'].includes(key)&&['save','request'].includes(action))||(key==='bia'&&action==='save');
 if(action==='import')return ['gestao','acompanhamento'].includes(u.role)&&can(u,'save',kind);
 return false;
}
export function formatKimono(v:any):string{
 if(!v)return '';
 if(typeof v==='string')return v.trim();
 if(typeof v==='object'){
  const size=String(v.size||'').trim();
  if(v.owns===true&&size)return `Possui (${size})`;
  if(v.owns===true)return 'Possui';
  if(v.owns===false&&size)return `Não possui (${size})`;
  if(v.owns===false)return 'Não possui';
  return size;
 }
 return String(v);
}
export function ownPerson(u:Actor,p:any){return u.role!=='professor'||p.classIds?.some((id:string)=>u.groups.includes(id))}
export function personView(u:Actor,p:any){
 const kimono=formatKimono(p.kimono);
 const programs=Array.isArray(p.programs)?p.programs:[];
 const classIds=Array.isArray(p.classIds)?p.classIds:[];
 const base={id:p.id,name:p.name,codeBr:p.codeBr,codeVps:p.codeVps,birth:p.birth,sex:p.sex,programs,classIds,status:p.status,version:p.version,demo:p.demo,hasPhoto:p.hasPhoto,photoUpdatedAt:p.photoUpdatedAt,guardian:p.guardian,mother:p.mother,father:p.father,phone:p.phone,motherPhone:p.motherPhone,fatherPhone:p.fatherPhone,weight:p.weight,height:p.height,schoolName:p.schoolName,grade:p.grade,schoolShift:p.schoolShift,education:p.education,kimono};
 return u.role==='professor'?base:{...p,programs,classIds,kimono};
}
export function projectState(u:Actor,all:any){
 const ownPeople=all.people.filter((p:any)=>ownPerson(u,p));const ids=new Set(ownPeople.map((p:any)=>p.id));
 const classDirectory=(all.classes||[]).map(({id,name,type,teacher,schedule}:any)=>({id,name,type,teacher,schedule}));
 const result:any={points:(all.points||[]).filter((r:any)=>isDirector(u)||r.userId===u.id||r.username===(u.username||u.id)),enrollments:(all.enrollments||[]).filter((r:any)=>ids.has(r.personId)&&(u.role!=='professor'||u.groups.includes(r.groupId))),reviews:isDirector(u)?all.reviews||[]:[],rosterChecks:(all.rosterChecks||[]).filter((r:any)=>u.role!=='professor'||u.groups.includes(r.classId)),monthlyPlans:(all.monthlyPlans||[]).filter((r:any)=>u.role!=='professor'||u.groups.includes(r.groupId)),noProject:(all.noProject||[]).filter((r:any)=>u.role!=='professor'||r.groupId==='all'||u.groups.includes(r.groupId)),attendanceNotes:(all.attendanceNotes||[]).filter((r:any)=>ids.has(r.personId)&&(u.role!=='professor'||u.groups.includes(r.groupId))),sponsorEvents:can(u,'view','sponsors')?all.sponsorEvents||[]:[],people:all.people.map((p:any)=>personView(u,p)),classes:all.classes.filter((c:any)=>u.role!=='professor'||u.groups.includes(c.id)),classDirectory,attendance:all.attendance.filter((a:any)=>ids.has(a.personId)&&(u.role!=='professor'||u.groups.includes(a.classId))),replacements:all.replacements.filter((r:any)=>ids.has(r.personId)),letters:can(u,'view','letters')?all.letters.filter((r:any)=>ids.has(r.personId)):[],gifts:can(u,'view','gifts')?(all.gifts||[]):[],health:can(u,'view','health')?all.health:[],sponsors:can(u,'view','sponsors')?all.sponsors:[],requests:can(u,'view','requests')?all.requests.filter((r:any)=>isDirector(u)||r.requestedBy===u.id):[],notifications:all.notifications.filter((r:any)=>isDirector(u)||r.profile===u.id),users:isDirector(u)?all.users:[],audit:isDirector(u)?all.audit:[]};
 if(u.role==='professor')result.letters=result.letters.map((r:any)=>({id:r.id,personId:r.personId,program:r.program,type:r.type,status:r.status,due:r.due,body:r.body,letterCode:r.letterCode,version:r.version}));
 return result;
}
export function age(birth:string,day:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(birth||''))return null;const date=new Date(birth+'T12:00:00Z');if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==birth||birth>day)return null;return +day.slice(0,4)-date.getUTCFullYear()-(day.slice(5)<birth.slice(5)?1:0)}
export function validDay(day:string){return /^\d{4}-\d{2}-\d{2}$/.test(day||'')&&Number.isFinite(Date.parse(day+'T12:00:00Z'))&&new Date(day+'T12:00:00Z').toISOString().slice(0,10)===day}
export function letterStage(status:string):'pendente'|'entrega_conferir'|'conferida'|'enviada'{
 const s=String(status||'').trim().toLowerCase();
 if(s==='enviada'||s==='enviado')return 'enviada';
 if(s==='conferida'||s==='revisada'||s==='finalizada')return 'conferida';
 if(s==='entrega_conferir'||s==='produzida'||s==='recebida'||s==='em revisão'||s==='em revisao')return 'entrega_conferir';
 return 'pendente';
}
export function canTransition(u:Actor,previous:string,next:string){
 const key=(u.username||u.id).toLowerCase();
 const canConfer=isDirector(u)||['doje','doge','valeria','bia','ana','anna'].includes(key)||u.id==='anna';
 const prevStage=letterStage(previous);
 const nextStage=letterStage(next);
 if(u.role==='professor'){
  if(prevStage==='conferida'||prevStage==='enviada')return false;
  return ['pendente','entrega_conferir'].includes(nextStage)&&['pendente','em produção','produzida','entrega_conferir'].includes(next);
 }
 if(next==='enviado'||next==='enviada')return canConfer||(previous==='enviado'&&u.role!=='professor');
 return ['pendente','entrega_conferir','conferida','enviada','em produção','produzida','recebida','em revisão','revisada','devolvida','finalizada'].includes(next);
}
export function monday(day:string){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10)}
export function closedWeek(day:string,today:string){const d=new Date(monday(day)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+7);return d.toISOString().slice(0,10)<=today}
export function validateReplacement(rows:any[],classes:any[],replacements:any[],regularId:string,sourceId:string,today:string){
 const regular=rows.find(a=>a.id===regularId),source=rows.find(a=>a.id===sourceId);
 if(!regular||!source||regular.personId!==source.personId)throw Error('Selecione registros do mesmo participante.');
 if(regular.status!=='F'||source.status!=='P')throw Error('A reposição exige uma falta e uma presença.');
 if(classes.find(c=>c.id===regular.classId)?.type!=='regular'||!['oficina','regular_jiu'].includes(classes.find(c=>c.id===source.classId)?.type))throw Error('Use falta do regular e presença de oficina ou jiu-jitsu do regular.');
 if(!closedWeek(regular.day,today)||!closedWeek(source.day,today))throw Error('Aguarde o fechamento das semanas envolvidas.');
 if(regular.day.slice(0,7)!==source.day.slice(0,7))throw Error('A reposição deve ocorrer no mesmo mês.');
 if(replacements.some(r=>r.regularId===regularId||r.sourceId===sourceId))throw Error('Uma falta ou presença já está vinculada a outra reposição.');
 return {personId:regular.personId,regularId,sourceId,sameWeek:monday(regular.day)===monday(source.day)};
}
export function csvCell(v:any){const s=String(v??'');return '"'+(/^[=+@\-\t\r]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'}
